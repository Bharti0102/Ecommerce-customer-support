import {
  EscalationDecision,
  OrderStatus,
  Priority,
  Prisma,
  Refund,
  RefundStatus,
  Role,
  SenderType,
  TicketCategory,
  TicketStatus,
} from '@prisma/client';
import { ApiError, businessRule, conflict, notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { isStaff } from '../middleware/auth';
import { parsePagination } from '../utils/pagination';
import { AuditService } from './audit.service';
import { OrderService } from './order.service';
import { SimulatedPaymentService } from './payment.simulated';

export const RETURN_WINDOW_DAYS = 14;
export const AUTO_APPROVAL_LIMIT = 5000;

const ACTIVE_REFUND_STATUSES: RefundStatus[] = [
  RefundStatus.PENDING_REVIEW,
  RefundStatus.APPROVED,
  RefundStatus.ESCALATED,
  RefundStatus.PROCESSED,
];

const ALLOWED_REFUND_TRANSITIONS: Record<RefundStatus, RefundStatus[]> = {
  PENDING_REVIEW: [RefundStatus.APPROVED, RefundStatus.REJECTED, RefundStatus.ESCALATED],
  ESCALATED: [RefundStatus.APPROVED, RefundStatus.REJECTED],
  APPROVED: [RefundStatus.PROCESSED, RefundStatus.FAILED],
  REJECTED: [],
  PROCESSED: [],
  FAILED: [RefundStatus.APPROVED],
};

function formatRefund(r: Refund) {
  return {
    ...r,
    amount: Number(r.amount),
  };
}

export class RefundService {
  static async validateEligibility(
    orderIdOrDisplayId: string,
    requester: { id: string; role: Role },
    requestedAmount?: number,
  ) {
    const order = await OrderService.findOrderByIdOrDisplayId(orderIdOrDisplayId);
    if (!order) {
      throw notFound('Order not found');
    }
    if (!isStaff(requester.role) && order.customerId !== requester.id) {
      throw notFound('Order not found');
    }

    const activeRefunds = order.refunds.filter((r) => ACTIVE_REFUND_STATUSES.includes(r.status));
    const refundedSoFar = activeRefunds.reduce((sum, r) => sum + Number(r.amount), 0);
    const refundableAmount = Math.max(0, Number(order.totalAmount) - refundedSoFar);

    const daysSinceDelivery = order.deliveryDate
      ? Math.floor((Date.now() - order.deliveryDate.getTime()) / (1000 * 60 * 60 * 24))
      : null;

    const reasons: string[] = [];
    let isNotDelivered = false;
    let isExpiredWindow = false;
    let hasActiveRefund = false;
    let isInvalidAmount = false;

    if (order.status !== OrderStatus.DELIVERED) {
      isNotDelivered = true;
      reasons.push('Order has not been delivered');
    }

    if (order.status === OrderStatus.DELIVERED) {
      if (daysSinceDelivery === null || daysSinceDelivery > RETURN_WINDOW_DAYS) {
        isExpiredWindow = true;
        reasons.push(`Return window of ${RETURN_WINDOW_DAYS} days since delivery has expired`);
      }
    }

    if (activeRefunds.length > 0) {
      hasActiveRefund = true;
      reasons.push('A refund is already in progress or processed for this order');
    }

    if (requestedAmount !== undefined) {
      if (requestedAmount <= 0 || requestedAmount > refundableAmount) {
        isInvalidAmount = true;
        reasons.push(`Amount exceeds refundable balance of ₹${refundableAmount}`);
      }
    }

    return {
      eligible: reasons.length === 0,
      reasons,
      returnWindowDays: RETURN_WINDOW_DAYS,
      daysSinceDelivery,
      refundableAmount,
      order,
      flags: { isNotDelivered, isExpiredWindow, hasActiveRefund, isInvalidAmount },
    };
  }

  static async requestRefund(input: {
    orderId: string;
    amount: number;
    reason: string;
    idempotencyKey: string;
    ticketId?: string;
    requester: { id: string; role: Role };
    recordRejectedOnExpired?: boolean;
  }) {
    const order = await OrderService.findOrderByIdOrDisplayId(input.orderId);
    if (!order) {
      throw notFound('Order not found');
    }
    if (!isStaff(input.requester.role) && order.customerId !== input.requester.id) {
      throw notFound('Order not found');
    }

    // R6: Idempotency check
    const existingByKey = await prisma.refund.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existingByKey) {
      if (
        existingByKey.orderId === order.id &&
        Number(existingByKey.amount) === Number(input.amount) &&
        (existingByKey.requestedBy === input.requester.id || isStaff(input.requester.role))
      ) {
        return {
          refund: formatRefund(existingByKey),
          idempotentReplay: true,
        };
      }
      throw conflict('Idempotency key has already been used with a different refund payload');
    }

    // Verify optional ticket ownership
    let linkedTicketId = input.ticketId;
    if (linkedTicketId) {
      const ticket = await prisma.ticket.findUnique({ where: { id: linkedTicketId } });
      if (!ticket || (!isStaff(input.requester.role) && ticket.customerId !== input.requester.id)) {
        throw notFound('Ticket not found');
      }
    }

    const eligibility = await this.validateEligibility(order.id, input.requester, input.amount);

    if (eligibility.flags.isNotDelivered) {
      throw businessRule('Order has not been delivered');
    }
    if (eligibility.flags.hasActiveRefund) {
      throw conflict('A refund is already in progress or processed for this order');
    }
    if (eligibility.flags.isExpiredWindow) {
      if (input.recordRejectedOnExpired) {
        const rejected = await prisma.refund.create({
          data: {
            orderId: order.id,
            ticketId: linkedTicketId ?? null,
            amount: input.amount,
            reason: input.reason.trim(),
            status: RefundStatus.REJECTED,
            requestedBy: input.requester.id,
            idempotencyKey: input.idempotencyKey,
          },
        });
        AuditService.log(input.requester.id, 'REFUND_REJECTED', 'Refund', rejected.id, {
          reason: 'Expired return window',
          daysSinceDelivery: eligibility.daysSinceDelivery,
        });
        return {
          refund: formatRefund(rejected),
          idempotentReplay: false,
          rejectedReason: `Return window of ${RETURN_WINDOW_DAYS} days since delivery has expired (${eligibility.daysSinceDelivery} days since delivery).`,
        };
      }
      throw businessRule(
        `Return window of ${RETURN_WINDOW_DAYS} days since delivery has expired`,
      );
    }
    if (eligibility.flags.isInvalidAmount) {
      throw businessRule(
        `Requested amount ₹${input.amount} exceeds refundable balance of ₹${eligibility.refundableAmount}`,
      );
    }

    // R7: Above ₹5,000 -> Escalate to human review; do not execute
    if (input.amount > AUTO_APPROVAL_LIMIT) {
      const result = await prisma.$transaction(async (tx) => {
        let targetTicketId = linkedTicketId;
        if (!targetTicketId) {
          const createdTicket = await tx.ticket.create({
            data: {
              customerId: order.customerId,
              orderId: order.id,
              category: TicketCategory.RETURN_REFUND,
              subject: `Refund escalation for ${order.displayId}`,
              description: input.reason.trim(),
              status: TicketStatus.ESCALATED,
              priority: Priority.HIGH,
            },
          });
          targetTicketId = createdTicket.id;
        } else {
          await tx.ticket.update({
            where: { id: targetTicketId },
            data: { status: TicketStatus.ESCALATED, priority: Priority.HIGH },
          });
        }

        const refund = await tx.refund.create({
          data: {
            orderId: order.id,
            ticketId: targetTicketId,
            amount: input.amount,
            reason: input.reason.trim(),
            status: RefundStatus.ESCALATED,
            requestedBy: input.requester.id,
            idempotencyKey: input.idempotencyKey,
          },
        });

        const escalation = await tx.escalation.create({
          data: {
            ticketId: targetTicketId,
            summary: `Refund request of ₹${input.amount} for ${order.displayId} exceeds ₹${AUTO_APPROVAL_LIMIT} auto-approval limit. Reason: ${input.reason.trim()}`,
            priority: Priority.HIGH,
            decision: EscalationDecision.PENDING,
          },
        });

        await tx.message.create({
          data: {
            ticketId: targetTicketId,
            senderType: SenderType.SYSTEM,
            content: `Refund request for ₹${input.amount} (${order.displayId}) has been escalated for human approval.`,
          },
        });

        return { refund, escalation };
      });

      AuditService.log(input.requester.id, 'REFUND_REQUESTED', 'Refund', result.refund.id, {
        amount: input.amount,
        status: RefundStatus.ESCALATED,
      });
      AuditService.log(input.requester.id, 'ESCALATION_CREATED', 'Escalation', result.escalation.id, {
        refundId: result.refund.id,
        amount: input.amount,
      });

      return {
        refund: formatRefund(result.refund),
        escalation: result.escalation,
        idempotentReplay: false,
      };
    }

    // R8: Eligible and ≤ ₹5,000 -> create APPROVED, then execute simulated payment
    const approved = await prisma.refund.create({
      data: {
        orderId: order.id,
        ticketId: linkedTicketId ?? null,
        amount: input.amount,
        reason: input.reason.trim(),
        status: RefundStatus.APPROVED,
        requestedBy: input.requester.id,
        idempotencyKey: input.idempotencyKey,
      },
    });

    AuditService.log(input.requester.id, 'REFUND_REQUESTED', 'Refund', approved.id, {
      amount: input.amount,
      status: RefundStatus.APPROVED,
    });
    AuditService.log(input.requester.id, 'REFUND_APPROVED', 'Refund', approved.id, {
      autoApproved: true,
    });

    const executed = await this.executeRefund(approved.id, input.requester.id);
    return {
      refund: executed,
      idempotentReplay: false,
    };
  }

  static async executeRefund(refundId: string, actorId: string) {
    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: { order: true },
    });
    if (!refund) {
      throw notFound('Refund not found');
    }
    if (refund.status !== RefundStatus.APPROVED) {
      throw businessRule(`Refund in status ${refund.status} cannot be executed`);
    }

    const amountNum = Number(refund.amount);
    const paymentResult = await SimulatedPaymentService.execute(
      amountNum,
      refund.idempotencyKey,
      refund.reason,
    );

    if (!paymentResult.success) {
      const failed = await prisma.refund.update({
        where: { id: refund.id },
        data: { status: RefundStatus.FAILED },
      });

      if (refund.ticketId) {
        await prisma.message.create({
          data: {
            ticketId: refund.ticketId,
            senderType: SenderType.SYSTEM,
            content: `Refund execution failed for ₹${amountNum}. Support staff will review and retry.`,
          },
        });
      }

      AuditService.log(actorId, 'REFUND_FAILED', 'Refund', refund.id, {
        reason: paymentResult.failureReason,
        amount: amountNum,
      });

      throw new ApiError(
        502,
        'PAYMENT_FAILED',
        paymentResult.failureReason ?? 'Simulated payment execution failed',
      );
    }

    const processed = await prisma.$transaction(async (tx) => {
      const updated = await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: RefundStatus.PROCESSED,
          paymentRef: paymentResult.paymentRef,
        },
      });

      if (amountNum >= Number(refund.order.totalAmount)) {
        await tx.order.update({
          where: { id: refund.orderId },
          data: { status: OrderStatus.RETURNED },
        });
      }

      if (refund.ticketId) {
        await tx.message.create({
          data: {
            ticketId: refund.ticketId,
            senderType: SenderType.SYSTEM,
            content: `Refund of ₹${amountNum} processed (${paymentResult.paymentRef}).`,
          },
        });
        await tx.ticket.update({
          where: { id: refund.ticketId },
          data: { status: TicketStatus.RESOLVED },
        });
      }

      return updated;
    });

    AuditService.log(actorId, 'REFUND_EXECUTED', 'Refund', refund.id, {
      paymentRef: paymentResult.paymentRef,
      amount: amountNum,
    });

    return formatRefund(processed);
  }

  static async listRefunds(
    requester: { id: string; role: Role },
    query: { status?: RefundStatus; orderSearch?: string; page?: unknown; limit?: unknown },
  ) {
    const { page, limit, skip } = parsePagination(query);
    const where: Prisma.RefundWhereInput = {};

    if (!isStaff(requester.role)) {
      where.order = { customerId: requester.id };
    }
    if (query.status) {
      where.status = query.status;
    }
    if (isStaff(requester.role) && query.orderSearch) {
      const s = query.orderSearch.trim();
      where.order = {
        OR: [
          { displayId: { contains: s, mode: 'insensitive' } },
          { customer: { email: { contains: s, mode: 'insensitive' } } },
          { customer: { name: { contains: s, mode: 'insensitive' } } },
        ],
      };
    }

    const [refunds, total] = await Promise.all([
      prisma.refund.findMany({
        where,
        include: {
          order: {
            select: {
              id: true,
              displayId: true,
              totalAmount: true,
              status: true,
              customer: { select: { id: true, name: true, email: true } },
            },
          },
          reviewer: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.refund.count({ where }),
    ]);

    return {
      data: refunds.map((r) => ({
        ...formatRefund(r),
        order: { ...r.order, totalAmount: Number(r.order.totalAmount) },
      })),
      page,
      limit,
      total,
    };
  }

  static async getRefund(refundId: string, requester: { id: string; role: Role }) {
    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: {
        order: {
          include: {
            customer: { select: { id: true, name: true, email: true } },
          },
        },
        ticket: { select: { id: true, subject: true, status: true } },
        reviewer: { select: { id: true, name: true, email: true } },
      },
    });
    if (!refund) {
      throw notFound('Refund not found');
    }
    if (!isStaff(requester.role) && refund.order.customerId !== requester.id) {
      throw notFound('Refund not found');
    }

    return {
      ...formatRefund(refund),
      order: { ...refund.order, totalAmount: Number(refund.order.totalAmount) },
    };
  }

  static async reviewRefund(
    refundId: string,
    staffId: string,
    input: { decision: 'APPROVED' | 'REJECTED' | 'NEEDS_INFO'; note?: string },
  ) {
    const refund = await prisma.refund.findUnique({ where: { id: refundId } });
    if (!refund) {
      throw notFound('Refund not found');
    }

    if (input.decision === 'NEEDS_INFO') {
      if (refund.ticketId && input.note) {
        await prisma.message.create({
          data: {
            ticketId: refund.ticketId,
            senderId: staffId,
            senderType: SenderType.STAFF,
            content: input.note.trim(),
          },
        });
      }
      return formatRefund(refund);
    }

    const targetStatus = input.decision === 'APPROVED' ? RefundStatus.APPROVED : RefundStatus.REJECTED;
    const allowed = ALLOWED_REFUND_TRANSITIONS[refund.status] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw businessRule(`Cannot ${input.decision.toLowerCase()} refund in status ${refund.status}`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: targetStatus,
          reviewedBy: staffId,
        },
      });

      if (refund.ticketId) {
        await tx.escalation.updateMany({
          where: { ticketId: refund.ticketId, decision: EscalationDecision.PENDING },
          data: {
            decision: input.decision === 'APPROVED' ? EscalationDecision.APPROVED : EscalationDecision.REJECTED,
            assignedToId: staffId,
            ...(input.note ? { internalNote: input.note.trim() } : {}),
          },
        });

        if (input.decision === 'REJECTED') {
          await tx.ticket.update({
            where: { id: refund.ticketId },
            data: { status: TicketStatus.RESOLVED },
          });
          await tx.message.create({
            data: {
              ticketId: refund.ticketId,
              senderId: staffId,
              senderType: SenderType.SYSTEM,
              content: `Refund request of ₹${Number(refund.amount)} was rejected.${input.note ? ` Note: ${input.note.trim()}` : ''}`,
            },
          });
        }
      }

      return r;
    });

    if (input.decision === 'REJECTED') {
      AuditService.log(staffId, 'REFUND_REJECTED', 'Refund', refund.id, { note: input.note });
      return formatRefund(updated);
    }

    AuditService.log(staffId, 'REFUND_APPROVED', 'Refund', refund.id, { note: input.note });
    return this.executeRefund(refund.id, staffId);
  }
}
