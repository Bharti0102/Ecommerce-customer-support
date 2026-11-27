import {
  Priority,
  Prisma,
  Role,
  SenderType,
  TicketCategory,
  TicketStatus,
} from '@prisma/client';
import { businessRule, notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { isStaff } from '../middleware/auth';
import { parsePagination } from '../utils/pagination';
import { AuditService } from './audit.service';

const ALLOWED_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: [TicketStatus.IN_PROGRESS, TicketStatus.ESCALATED, TicketStatus.RESOLVED],
  IN_PROGRESS: [TicketStatus.ESCALATED, TicketStatus.RESOLVED],
  ESCALATED: [TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED],
  RESOLVED: [TicketStatus.CLOSED],
  CLOSED: [],
};

export class TicketService {
  static async createTicket(
    customerId: string,
    input: {
      category: TicketCategory;
      subject: string;
      description: string;
      orderId?: string;
    },
  ) {
    let resolvedOrderId: string | undefined;
    if (input.orderId) {
      const order = await prisma.order.findFirst({
        where: {
          OR: [{ id: input.orderId }, { displayId: input.orderId.toUpperCase() }],
        },
      });
      if (!order || order.customerId !== customerId) {
        throw notFound('Referenced order not found');
      }
      resolvedOrderId = order.id;
    }

    const ticket = await prisma.ticket.create({
      data: {
        customerId,
        orderId: resolvedOrderId,
        category: input.category,
        subject: input.subject.trim(),
        description: input.description.trim(),
        status: TicketStatus.OPEN,
        priority: Priority.MEDIUM,
        messages: {
          create: {
            senderId: customerId,
            senderType: SenderType.CUSTOMER,
            content: input.description.trim(),
          },
        },
      },
      include: {
        order: true,
        messages: true,
      },
    });

    AuditService.log(customerId, 'TICKET_CREATED', 'Ticket', ticket.id);
    return ticket;
  }

  static async listTickets(
    requester: { id: string; role: Role },
    query: {
      search?: string;
      status?: TicketStatus;
      priority?: Priority;
      category?: TicketCategory;
      assigneeId?: string;
      sort?: 'newest' | 'oldest' | 'priority';
      page?: unknown;
      limit?: unknown;
    },
  ) {
    const { page, limit, skip } = parsePagination(query);
    const where: Prisma.TicketWhereInput = {};

    if (!isStaff(requester.role)) {
      where.customerId = requester.id;
    }
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.category) where.category = query.category;
    if (isStaff(requester.role) && query.assigneeId) {
      where.assigneeId = query.assigneeId;
    }
    if (query.search) {
      const s = query.search.trim();
      where.OR = [
        { id: { contains: s, mode: 'insensitive' } },
        { subject: { contains: s, mode: 'insensitive' } },
        { description: { contains: s, mode: 'insensitive' } },
      ];
    }

    let orderBy: Prisma.TicketOrderByWithRelationInput = { createdAt: 'desc' };
    if (query.sort === 'oldest') orderBy = { createdAt: 'asc' };
    if (query.sort === 'priority') orderBy = { priority: 'desc' };

    const [tickets, total] = await Promise.all([
      prisma.ticket.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          assignee: { select: { id: true, name: true, email: true } },
          order: { select: { id: true, displayId: true, status: true, totalAmount: true } },
          _count: { select: { messages: true, refunds: true, escalations: true } },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.ticket.count({ where }),
    ]);

    return {
      data: tickets.map((t) => ({
        ...t,
        order: t.order ? { ...t.order, totalAmount: Number(t.order.totalAmount) } : null,
      })),
      page,
      limit,
      total,
    };
  }

  static async getTicket(ticketId: string, requester: { id: string; role: Role }) {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        customer: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true, email: true } },
        order: true,
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { sender: { select: { id: true, name: true, role: true } } },
        },
        refunds: { orderBy: { createdAt: 'desc' } },
        escalations: {
          orderBy: { createdAt: 'desc' },
          include: { assignedTo: { select: { id: true, name: true, email: true } } },
        },
        ...(isStaff(requester.role)
          ? {
              notes: {
                orderBy: { createdAt: 'desc' },
                include: { author: { select: { id: true, name: true, email: true } } },
              },
            }
          : {}),
      },
    });

    if (!ticket) {
      throw notFound('Ticket not found');
    }
    if (!isStaff(requester.role) && ticket.customerId !== requester.id) {
      throw notFound('Ticket not found');
    }

    return {
      ...ticket,
      order: ticket.order ? { ...ticket.order, totalAmount: Number(ticket.order.totalAmount) } : null,
      refunds: ticket.refunds.map((r) => ({ ...r, amount: Number(r.amount) })),
    };
  }

  static async updateStatus(
    ticketId: string,
    staffId: string,
    input: { status?: TicketStatus; priority?: Priority; assigneeId?: string | null },
  ) {
    const existing = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!existing) {
      throw notFound('Ticket not found');
    }

    if (input.status && input.status !== existing.status) {
      const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
      if (!allowed.includes(input.status)) {
        throw businessRule(`Invalid ticket status transition from ${existing.status} to ${input.status}`);
      }
    }

    const updated = await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        ...(input.status ? { status: input.status } : {}),
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
      },
    });

    if (input.status && input.status !== existing.status) {
      AuditService.log(staffId, 'TICKET_STATUS_CHANGED', 'Ticket', ticketId, {
        from: existing.status,
        to: input.status,
      });
    }

    return updated;
  }

  static async addMessage(
    ticketId: string,
    requester: { id: string; role: Role },
    content: string,
  ) {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw notFound('Ticket not found');
    }

    const staff = isStaff(requester.role);
    if (!staff && ticket.customerId !== requester.id) {
      throw notFound('Ticket not found');
    }

    if (!staff && (ticket.status === TicketStatus.RESOLVED || ticket.status === TicketStatus.CLOSED)) {
      throw businessRule('Cannot post messages to a resolved or closed ticket');
    }

    const senderType = staff ? SenderType.STAFF : SenderType.CUSTOMER;

    const message = await prisma.$transaction(async (tx) => {
      const msg = await tx.message.create({
        data: {
          ticketId,
          senderId: requester.id,
          senderType,
          content: content.trim(),
        },
        include: {
          sender: { select: { id: true, name: true, role: true } },
        },
      });

      // Reopen NEEDS_INFO escalations back to PENDING when customer replies
      if (!staff) {
        await tx.escalation.updateMany({
          where: { ticketId, decision: 'NEEDS_INFO' },
          data: { decision: 'PENDING' },
        });
      } else if (ticket.status === TicketStatus.OPEN) {
        await tx.ticket.update({
          where: { id: ticketId },
          data: { status: TicketStatus.IN_PROGRESS },
        });
      }

      return msg;
    });

    return message;
  }

  static async listMessages(
    ticketId: string,
    requester: { id: string; role: Role },
    query: { page?: unknown; limit?: unknown },
  ) {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw notFound('Ticket not found');
    }
    if (!isStaff(requester.role) && ticket.customerId !== requester.id) {
      throw notFound('Ticket not found');
    }

    const { page, limit, skip } = parsePagination(query);
    const [messages, total] = await Promise.all([
      prisma.message.findMany({
        where: { ticketId },
        include: { sender: { select: { id: true, name: true, role: true } } },
        orderBy: { createdAt: 'asc' },
        skip,
        take: limit,
      }),
      prisma.message.count({ where: { ticketId } }),
    ]);

    return { data: messages, page, limit, total };
  }

  static async addInternalNote(ticketId: string, authorId: string, content: string) {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw notFound('Ticket not found');
    }

    return prisma.internalNote.create({
      data: {
        ticketId,
        authorId,
        content: content.trim(),
      },
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
    });
  }

  static async listInternalNotes(ticketId: string) {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw notFound('Ticket not found');
    }

    return prisma.internalNote.findMany({
      where: { ticketId },
      include: { author: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
