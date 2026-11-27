import {
  EscalationDecision,
  Priority,
  Prisma,
  RefundStatus,
  Role,
  SenderType,
  TicketStatus,
} from '@prisma/client';
import { notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { isStaff } from '../middleware/auth';
import { parsePagination } from '../utils/pagination';
import { AuditService } from './audit.service';
import { RefundService } from './refund.service';

export class EscalationService {
  static async createEscalation(
    ticketId: string,
    actor: { id: string; role: Role },
    input: { summary: string; priority?: Priority },
  ) {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw notFound('Ticket not found');
    }
    if (!isStaff(actor.role) && ticket.customerId !== actor.id) {
      throw notFound('Ticket not found');
    }

    const escalation = await prisma.$transaction(async (tx) => {
      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          status: TicketStatus.ESCALATED,
          ...(input.priority ? { priority: input.priority } : {}),
        },
      });

      const esc = await tx.escalation.create({
        data: {
          ticketId,
          summary: input.summary.trim(),
          priority: input.priority ?? Priority.HIGH,
          decision: EscalationDecision.PENDING,
        },
      });

      await tx.message.create({
        data: {
          ticketId,
          senderType: SenderType.SYSTEM,
          content: `Ticket escalated to human support: ${input.summary.trim()}`,
        },
      });

      return esc;
    });

    AuditService.log(actor.id, 'ESCALATION_CREATED', 'Escalation', escalation.id, {
      ticketId,
      priority: escalation.priority,
    });

    return escalation;
  }

  static async listEscalations(query: {
    decision?: EscalationDecision;
    priority?: Priority;
    page?: unknown;
    limit?: unknown;
  }) {
    const { page, limit, skip } = parsePagination(query);
    const where: Prisma.EscalationWhereInput = {};
    if (query.decision) where.decision = query.decision;
    if (query.priority) where.priority = query.priority;

    const [escalations, total] = await Promise.all([
      prisma.escalation.findMany({
        where,
        include: {
          assignedTo: { select: { id: true, name: true, email: true } },
          ticket: {
            include: {
              customer: { select: { id: true, name: true, email: true } },
              order: { select: { id: true, displayId: true, totalAmount: true, status: true } },
              refunds: { orderBy: { createdAt: 'desc' } },
            },
          },
        },
        orderBy: [{ decision: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.escalation.count({ where }),
    ]);

    return {
      data: escalations.map((e) => ({
        ...e,
        ticket: {
          ...e.ticket,
          order: e.ticket.order
            ? { ...e.ticket.order, totalAmount: Number(e.ticket.order.totalAmount) }
            : null,
          refunds: e.ticket.refunds.map((r) => ({ ...r, amount: Number(r.amount) })),
        },
      })),
      page,
      limit,
      total,
    };
  }

  static async getEscalation(id: string) {
    const esc = await prisma.escalation.findUnique({
      where: { id },
      include: {
        assignedTo: { select: { id: true, name: true, email: true } },
        ticket: {
          include: {
            customer: { select: { id: true, name: true, email: true } },
            order: true,
            messages: {
              orderBy: { createdAt: 'asc' },
              include: { sender: { select: { id: true, name: true, role: true } } },
            },
            refunds: { orderBy: { createdAt: 'desc' } },
            notes: {
              orderBy: { createdAt: 'desc' },
              include: { author: { select: { id: true, name: true, email: true } } },
            },
          },
        },
      },
    });

    if (!esc) {
      throw notFound('Escalation not found');
    }

    return {
      ...esc,
      ticket: {
        ...esc.ticket,
        order: esc.ticket.order
          ? { ...esc.ticket.order, totalAmount: Number(esc.ticket.order.totalAmount) }
          : null,
        refunds: esc.ticket.refunds.map((r) => ({ ...r, amount: Number(r.amount) })),
      },
    };
  }

  static async decideEscalation(
    id: string,
    staffId: string,
    input: {
      decision: 'APPROVED' | 'REJECTED' | 'NEEDS_INFO';
      internalNote?: string;
      assignedToId?: string;
    },
  ) {
    const esc = await prisma.escalation.findUnique({
      where: { id },
      include: {
        ticket: {
          include: {
            refunds: {
              where: { status: { in: [RefundStatus.ESCALATED, RefundStatus.PENDING_REVIEW] } },
            },
          },
        },
      },
    });
    if (!esc) {
      throw notFound('Escalation not found');
    }

    const decisionEnum =
      input.decision === 'APPROVED'
        ? EscalationDecision.APPROVED
        : input.decision === 'REJECTED'
          ? EscalationDecision.REJECTED
          : EscalationDecision.NEEDS_INFO;

    const updatedEscalation = await prisma.$transaction(async (tx) => {
      const updated = await tx.escalation.update({
        where: { id },
        data: {
          decision: decisionEnum,
          assignedToId: input.assignedToId ?? staffId,
          ...(input.internalNote ? { internalNote: input.internalNote.trim() } : {}),
        },
      });

      if (input.internalNote) {
        await tx.internalNote.create({
          data: {
            ticketId: esc.ticketId,
            authorId: staffId,
            content: `[Escalation ${input.decision}] ${input.internalNote.trim()}`,
          },
        });
      }

      if (input.decision === 'NEEDS_INFO') {
        await tx.ticket.update({
          where: { id: esc.ticketId },
          data: { status: TicketStatus.IN_PROGRESS, assigneeId: input.assignedToId ?? staffId },
        });
        await tx.message.create({
          data: {
            ticketId: esc.ticketId,
            senderId: staffId,
            senderType: SenderType.STAFF,
            content:
              input.internalNote?.trim() ||
              'Our support team needs a bit more information before proceeding with your escalated request.',
          },
        });
      } else if (input.decision === 'REJECTED') {
        await tx.ticket.update({
          where: { id: esc.ticketId },
          data: { status: TicketStatus.RESOLVED, assigneeId: input.assignedToId ?? staffId },
        });
        for (const r of esc.ticket.refunds) {
          await tx.refund.update({
            where: { id: r.id },
            data: { status: RefundStatus.REJECTED, reviewedBy: staffId },
          });
          AuditService.log(staffId, 'REFUND_REJECTED', 'Refund', r.id, { escalationId: id });
        }
        await tx.message.create({
          data: {
            ticketId: esc.ticketId,
            senderId: staffId,
            senderType: SenderType.SYSTEM,
            content: `Escalation closed (rejected).${input.internalNote ? ` Details: ${input.internalNote.trim()}` : ''}`,
          },
        });
      } else if (input.decision === 'APPROVED') {
        if (esc.ticket.refunds.length === 0) {
          await tx.ticket.update({
            where: { id: esc.ticketId },
            data: { status: TicketStatus.RESOLVED, assigneeId: input.assignedToId ?? staffId },
          });
        }
        for (const r of esc.ticket.refunds) {
          await tx.refund.update({
            where: { id: r.id },
            data: { status: RefundStatus.APPROVED, reviewedBy: staffId },
          });
        }
      }

      return updated;
    });

    if (input.decision === 'APPROVED') {
      for (const r of esc.ticket.refunds) {
        AuditService.log(staffId, 'REFUND_APPROVED', 'Refund', r.id, { escalationId: id });
        await RefundService.executeRefund(r.id, staffId);
      }
    }

    AuditService.log(staffId, 'ESCALATION_DECIDED', 'Escalation', id, {
      decision: input.decision,
    });

    return updatedEscalation;
  }
}
