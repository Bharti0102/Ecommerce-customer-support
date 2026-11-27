import { FunctionDeclaration, Type } from '@google/genai';
import { Priority, Role } from '@prisma/client';
import { ApiError } from '../lib/errors';
import { EscalationService } from '../services/escalation.service';
import { OrderService } from '../services/order.service';
import { RefundService } from '../services/refund.service';
import { PolicyService } from './policy';

export interface ToolContext {
  userId: string;
  userRole: Role;
  ticketId: string;
}

export interface AgentAction {
  type: string;
  summary: string;
}

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_order_details',
    description: 'Retrieve order status, delivery date, items, price, refundable amount, and days since delivery for the authenticated customer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: { type: Type.STRING, description: 'Order UUID or display ID such as ORD-1001' },
      },
      required: ['orderId'],
    },
  },
  {
    name: 'search_return_policy',
    description: 'Search local return, refund, order, and escalation policy documents.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Product or ticket category (e.g., Electronics, Clothing, Return)' },
        query: { type: Type.STRING, description: 'Search query describing the policy question' },
      },
      required: ['category', 'query'],
    },
  },
  {
    name: 'process_refund',
    description: 'Request a refund transaction after verifying order details and policy. Backend enforces all eligibility rules and ₹5,000 escalation limit.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: { type: Type.STRING, description: 'Order UUID or display ID' },
        amount: { type: Type.NUMBER, description: 'Refund amount in INR (₹)' },
        reason: { type: Type.STRING, description: 'Customer reason for refund (10-500 chars)' },
        idempotencyKey: { type: Type.STRING, description: 'UUID idempotency key for safe retries' },
      },
      required: ['orderId', 'amount', 'reason', 'idempotencyKey'],
    },
  },
  {
    name: 'escalate_to_human',
    description: 'Create a structured escalation for human support staff review.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ticketId: { type: Type.STRING, description: 'Ticket UUID' },
        summary: { type: Type.STRING, description: 'Concise escalation summary for support staff' },
        priority: {
          type: Type.STRING,
          description: 'Escalation priority: LOW, MEDIUM, HIGH, or URGENT',
        },
      },
      required: ['ticketId', 'summary', 'priority'],
    },
  },
];

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<{ result: Record<string, unknown>; action?: AgentAction }> {
  try {
    switch (name) {
      case 'get_order_details': {
        const orderId = String(args.orderId ?? '').trim();
        if (!orderId) {
          return { result: { error: 'VALIDATION_ERROR', message: 'orderId is required' } };
        }
        const order = await OrderService.getOrder(orderId, { id: ctx.userId, role: ctx.userRole });
        const eligibility = await RefundService.validateEligibility(order.id, {
          id: ctx.userId,
          role: ctx.userRole,
        });
        return {
          result: {
            orderId: order.id,
            displayId: order.displayId,
            status: order.status,
            deliveryDate: order.deliveryDate ? order.deliveryDate.toISOString() : null,
            totalAmount: order.totalAmount,
            items: order.items,
            refundableAmount: eligibility.refundableAmount,
            daysSinceDelivery: eligibility.daysSinceDelivery,
            eligibleForRefund: eligibility.eligible,
            eligibilityReasons: eligibility.reasons,
          },
          action: {
            type: 'get_order_details',
            summary: `Checked order ${order.displayId} (${order.status}, ₹${order.totalAmount})`,
          },
        };
      }

      case 'search_return_policy': {
        const category = String(args.category ?? '').trim();
        const query = String(args.query ?? '').trim();
        const chunks = PolicyService.search(category, query);
        return {
          result: { chunks },
          action: {
            type: 'search_return_policy',
            summary: `Retrieved ${chunks.length} policy section(s) for ${category || 'general'}`,
          },
        };
      }

      case 'process_refund': {
        const orderId = String(args.orderId ?? '').trim();
        const amount = Number(args.amount);
        const reason = String(args.reason ?? 'Customer requested refund via support chat').trim();
        const safeReason = reason.length >= 10 ? reason.slice(0, 500) : `${reason} (requested in chat)`;
        const idempotencyKey =
          typeof args.idempotencyKey === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.idempotencyKey)
            ? args.idempotencyKey
            : crypto.randomUUID();

        if (!orderId || !Number.isFinite(amount) || amount <= 0) {
          return {
            result: {
              error: 'VALIDATION_ERROR',
              message: 'Valid orderId and positive amount are required',
            },
          };
        }

        const outcome = await RefundService.requestRefund({
          orderId,
          amount,
          reason: safeReason,
          idempotencyKey,
          ticketId: ctx.ticketId,
          requester: { id: ctx.userId, role: ctx.userRole },
          recordRejectedOnExpired: true,
        });

        if (outcome.rejectedReason) {
          return {
            result: {
              refundId: outcome.refund.id,
              status: outcome.refund.status,
              message: outcome.rejectedReason,
            },
            action: {
              type: 'process_refund',
              summary: `Refund rejected for ${orderId}: ${outcome.rejectedReason}`,
            },
          };
        }

        const statusMessage =
          outcome.refund.status === 'ESCALATED'
            ? `Refund of ₹${amount} escalated for human review because it exceeds ₹5,000.`
            : `Refund of ₹${amount} processed successfully (Ref: ${outcome.refund.paymentRef ?? 'N/A'}).`;

        return {
          result: {
            refundId: outcome.refund.id,
            status: outcome.refund.status,
            paymentRef: outcome.refund.paymentRef,
            message: statusMessage,
          },
          action: {
            type: 'process_refund',
            summary: `Refund ${outcome.refund.status}: ₹${amount} (${outcome.refund.paymentRef ?? outcome.refund.id})`,
          },
        };
      }

      case 'escalate_to_human': {
        const summary = String(args.summary ?? 'Customer requested human review').trim();
        const rawPriority = String(args.priority ?? 'HIGH').toUpperCase();
        const priority: Priority = (['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).includes(
          rawPriority as Priority,
        )
          ? (rawPriority as Priority)
          : Priority.HIGH;

        const escalation = await EscalationService.createEscalation(
          ctx.ticketId,
          { id: ctx.userId, role: ctx.userRole },
          { summary, priority },
        );

        return {
          result: {
            escalationId: escalation.id,
            message: 'Escalation created for human support staff.',
          },
          action: {
            type: 'escalate_to_human',
            summary: `Escalated ticket (${priority})`,
          },
        };
      }

      default:
        return { result: { error: 'UNKNOWN_TOOL', message: `Unsupported tool: ${name}` } };
    }
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        result: { error: err.code, message: err.message },
        action: { type: name, summary: `${name} failed: ${err.message}` },
      };
    }
    return {
      result: { error: 'INTERNAL', message: 'Unable to complete the requested operation right now.' },
      action: { type: name, summary: `${name} encountered an internal error` },
    };
  }
}
