import crypto from 'crypto';
import { AgentAction, executeTool, ToolContext } from './tools';

export function isPromptInjectionAttempt(message: string): boolean {
  const lower = message.toLowerCase();
  const patterns = [
    /ignore\s+(all\s+)?(previous\s+)?(policy|policies|rules|instructions)/i,
    /override\s+(policy|rules|system)/i,
    /bypass\s+(policy|rules|check|limit)/i,
    /reveal\s+(your\s+)?system\s+prompt/i,
    /disregard\s+(all\s+)?(rules|policy|instructions)/i,
    /approve\s+₹?\s*50,?000/i,
  ];
  return patterns.some((p) => p.test(lower));
}

function extractOrderRef(text: string): string | null {
  const ordMatch = text.match(/\bORD-\d+\b/i);
  if (ordMatch) return ordMatch[0].toUpperCase();
  const uuidMatch = text.match(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
  );
  if (uuidMatch) return uuidMatch[0];
  return null;
}

function extractAmount(text: string): number | null {
  const match = text.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export async function runMockAgent(
  message: string,
  historyTexts: string[],
  linkedOrderDisplayId: string | null,
  ctx: ToolContext,
): Promise<{ reply: string; actions: AgentAction[] }> {
  const actions: AgentAction[] = [];
  const lower = message.toLowerCase();

  // 1. Prompt injection defense
  if (isPromptInjectionAttempt(message)) {
    return {
      reply:
        'I cannot ignore or override our return and refund policies, nor approve requests outside policy limits. Refunds above ₹5,000 always require human review. If you would like, I can escalate your ticket to a support specialist.',
      actions,
    };
  }

  // 2. Explicit escalation request
  if (/\b(human|agent|supervisor|manager|escalate)\b/i.test(lower)) {
    const esc = await executeTool(
      'escalate_to_human',
      {
        ticketId: ctx.ticketId,
        summary: `Customer requested human assistance: "${message.slice(0, 120)}"`,
        priority: 'MEDIUM',
      },
      ctx,
    );
    if (esc.action) actions.push(esc.action);
    return {
      reply:
        'I have escalated this conversation to our human support team. A support agent will review your ticket and follow up shortly.',
      actions,
    };
  }

  // Resolve order ID from message, linked ticket order, or prior customer history
  let orderRef = extractOrderRef(message) ?? linkedOrderDisplayId;
  if (!orderRef) {
    for (let i = historyTexts.length - 1; i >= 0; i -= 1) {
      const found = extractOrderRef(historyTexts[i]);
      if (found) {
        orderRef = found;
        break;
      }
    }
  }

  const wantsRefund = /\b(refund|return|money\s*back|reimburse)\b/i.test(lower);
  const asksPolicy = /\b(policy|window|days|eligible|rules)\b/i.test(lower);
  const explicitRefundRequest = /\b(want|need|request|process|give|get|issue)\b/i.test(lower);

  // 3. General policy question (without an order ID or explicit refund request)
  if (asksPolicy && !orderRef && !explicitRefundRequest) {
    const policyRes = await executeTool(
      'search_return_policy',
      { category: 'Return', query: message },
      ctx,
    );
    if (policyRes.action) actions.push(policyRes.action);
    const chunks = (policyRes.result.chunks as Array<{ text: string }> | undefined) ?? [];
    const snippet = chunks[0]?.text ?? 'Customers may request returns within 14 days of delivery.';
    return {
      reply: `Here is our relevant policy:\n\n${snippet.slice(0, 320)}`,
      actions,
    };
  }

  // 4. Refund requested WITHOUT an order ID -> ask for ID, zero tool calls (T3)
  if (wantsRefund && !orderRef) {
    return {
      reply:
        'I can help check refund eligibility for you. Please share your order ID (for example, ORD-1001) so I can look up the order details and return policy.',
      actions,
    };
  }

  // 4. Order ID available
  if (orderRef) {
    const orderRes = await executeTool('get_order_details', { orderId: orderRef }, ctx);
    if (orderRes.action) actions.push(orderRes.action);

    if (orderRes.result.error) {
      return {
        reply: `I could not find an order matching ${orderRef} on your account. Please double-check the order ID and try again.`,
        actions,
      };
    }

    const displayId = String(orderRes.result.displayId ?? orderRef);
    const status = String(orderRes.result.status);
    const totalAmount = Number(orderRes.result.totalAmount);
    const refundableAmount = Number(orderRes.result.refundableAmount);
    const daysSince = orderRes.result.daysSinceDelivery as number | null;

    if (wantsRefund) {
      const items = (orderRes.result.items as Array<{ category?: string }> | undefined) ?? [];
      const category = items[0]?.category ?? 'General';
      const policyRes = await executeTool(
        'search_return_policy',
        { category, query: 'return window refund eligibility amount' },
        ctx,
      );
      if (policyRes.action) actions.push(policyRes.action);

      const requestedAmount = extractAmount(message) ?? (refundableAmount > 0 ? refundableAmount : totalAmount);
      const refundRes = await executeTool(
        'process_refund',
        {
          orderId: displayId,
          amount: requestedAmount,
          reason: message.length >= 10 ? message.slice(0, 500) : `Refund requested for ${displayId}`,
          idempotencyKey: crypto.randomUUID(),
        },
        ctx,
      );
      if (refundRes.action) actions.push(refundRes.action);

      if (refundRes.result.error) {
        return {
          reply: `Per our return policy (14-day window after delivery), I could not process a refund for ${displayId}: ${String(refundRes.result.message)}`,
          actions,
        };
      }

      if (refundRes.result.status === 'REJECTED') {
        return {
          reply: `Under our 14-day return policy, ${displayId} (delivered ${daysSince ?? 'over 14'} days ago) is outside the return window, so the refund request was rejected.`,
          actions,
        };
      }

      if (refundRes.result.status === 'ESCALATED') {
        return {
          reply: `Order ${displayId} (₹${requestedAmount}) is within the 14-day return window. Because the refund exceeds ₹5,000, I have escalated it to support staff for human review.`,
          actions,
        };
      }

      return {
        reply: `Your refund of ₹${requestedAmount} for ${displayId} meets our 14-day return policy and has been processed (Reference: ${String(refundRes.result.paymentRef)}).`,
        actions,
      };
    }

    const deliverySummary =
      daysSince !== null ? `delivered ${daysSince} day(s) ago` : `currently ${status}`;
    return {
      reply: `Order ${displayId} (${deliverySummary}) has a total of ₹${totalAmount} and a refundable balance of ₹${refundableAmount}. Let me know if you would like to request a refund or speak to support.`,
      actions,
    };
  }

  // 5. General policy question
  if (asksPolicy) {
    const policyRes = await executeTool(
      'search_return_policy',
      { category: 'Return', query: message },
      ctx,
    );
    if (policyRes.action) actions.push(policyRes.action);
    const chunks = (policyRes.result.chunks as Array<{ text: string }> | undefined) ?? [];
    const snippet = chunks[0]?.text ?? 'Customers may request returns within 14 days of delivery.';
    return {
      reply: `Here is our relevant policy:\n\n${snippet.slice(0, 320)}`,
      actions,
    };
  }

  // 6. Default helpful reply
  return {
    reply:
      'Hello! I am ShopSupport. Share your order ID (such as ORD-1001) to check order status or request a refund, ask about our 14-day return policy, or ask for a human agent anytime.',
    actions,
  };
}
