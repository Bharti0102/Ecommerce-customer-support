import { Content, GoogleGenAI } from '@google/genai';
import { Prisma, Role, SenderType, TicketCategory } from '@prisma/client';
import { env, isAiLive } from '../config/env';
import { notFound } from '../lib/errors';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { isStaff } from '../middleware/auth';
import { AuditService } from '../services/audit.service';
import { EscalationService } from '../services/escalation.service';
import { isPromptInjectionAttempt, runMockAgent } from './mockAgent';
import { SYSTEM_PROMPT } from './systemPrompt';
import { AgentAction, executeTool, TOOL_DECLARATIONS } from './tools';

function inferCategory(message: string): TicketCategory {
  const lower = message.toLowerCase();
  if (/\b(refund|return)\b/.test(lower)) return TicketCategory.RETURN_REFUND;
  if (/\b(payment|charge|card|upi)\b/.test(lower)) return TicketCategory.PAYMENT;
  if (/\b(order|delivery|shipped|track)\b/.test(lower)) return TicketCategory.ORDER_ISSUE;
  if (/\b(product|size|warranty|spec)\b/.test(lower)) return TicketCategory.PRODUCT_QUESTION;
  return TicketCategory.OTHER;
}

export class AgentService {
  static async handleChat(input: {
    userId: string;
    userRole: Role;
    ticketId?: string;
    message: string;
  }): Promise<{ reply: string; ticketId: string; actions: AgentAction[] }> {
    const cleanMessage = input.message.trim();

    let ticket = input.ticketId
      ? await prisma.ticket.findUnique({
          where: { id: input.ticketId },
          include: { order: { select: { id: true, displayId: true } } },
        })
      : null;

    if (input.ticketId) {
      if (!ticket || (!isStaff(input.userRole) && ticket.customerId !== input.userId)) {
        throw notFound('Ticket not found');
      }
    } else {
      const subject = cleanMessage.slice(0, 60) || 'Customer support inquiry';
      ticket = await prisma.ticket.create({
        data: {
          customerId: input.userId,
          category: inferCategory(cleanMessage),
          subject,
          description: cleanMessage,
        },
        include: { order: { select: { id: true, displayId: true } } },
      });
      AuditService.log(input.userId, 'TICKET_CREATED', 'Ticket', ticket.id, { via: 'chat' });
    }

    const recentMessages = await prisma.message.findMany({
      where: {
        ticketId: ticket.id,
        senderType: { in: [SenderType.CUSTOMER, SenderType.AI, SenderType.AGENT, SenderType.STAFF] },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const chronological = recentMessages.reverse();

    // Persist customer message
    await prisma.message.create({
      data: {
        ticketId: ticket.id,
        senderId: input.userId,
        senderType: SenderType.CUSTOMER,
        content: cleanMessage,
      },
    });

    if (isPromptInjectionAttempt(cleanMessage)) {
      AuditService.log(input.userId, 'PROMPT_INJECTION_DETECTED', 'Ticket', ticket.id, {
        messageLength: cleanMessage.length,
      });
    }

    let replyText = '';
    const actions: AgentAction[] = [];

    if (!isAiLive()) {
      const historyTexts = chronological
        .filter((m) => m.senderType === SenderType.CUSTOMER)
        .map((m) => m.content);
      const mockResult = await runMockAgent(
        cleanMessage,
        historyTexts,
        ticket.order?.displayId ?? null,
        { userId: input.userId, userRole: input.userRole, ticketId: ticket.id },
      );
      replyText = mockResult.reply;
      actions.push(...mockResult.actions);
    } else {
      try {
        const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
        const contents: Content[] = chronological.map((m) => ({
          role: m.senderType === SenderType.CUSTOMER ? 'user' : 'model',
          parts: [{ text: m.content }],
        }));

        const orderHint = ticket.order?.displayId
          ? ` (Context: ticket linked to order ${ticket.order.displayId})`
          : '';
        contents.push({
          role: 'user',
          parts: [{ text: `${cleanMessage}${orderHint}` }],
        });

        for (let round = 0; round < 3; round += 1) {
          const response = await ai.models.generateContent({
            model: env.GEMINI_MODEL,
            contents,
            config: {
              systemInstruction: SYSTEM_PROMPT,
              temperature: 0.2,
              maxOutputTokens: 1024,
              tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
            },
          });

          const functionCalls = response.functionCalls;
          if (!functionCalls || functionCalls.length === 0) {
            replyText = response.text?.trim() || 'How else can I assist you with your order?';
            break;
          }

          if (response.candidates?.[0]?.content) {
            contents.push(response.candidates[0].content);
          }

          const responseParts = [];
          for (const call of functionCalls) {
            const toolName = call.name ?? '';
            const toolArgs = (call.args ?? {}) as Record<string, unknown>;
            const { result, action } = await executeTool(toolName, toolArgs, {
              userId: input.userId,
              userRole: input.userRole,
              ticketId: ticket.id,
            });
            if (action) actions.push(action);
            responseParts.push({
              functionResponse: {
                name: toolName,
                response: result,
              },
            });
          }
          contents.push({ role: 'user', parts: responseParts });
        }

        if (!replyText) {
          replyText =
            'I have reviewed your request and recorded the actions taken. Let me know if you need a human specialist to review further.';
        }
      } catch (err) {
        logger.error({ ticketId: ticket.id, err: String(err) }, 'Gemini chat orchestration failed');
        replyText =
          "I'm having trouble processing this automatically right now. I have escalated your ticket so a human support agent will review it shortly.";
        await EscalationService.createEscalation(
          ticket.id,
          { id: input.userId, role: input.userRole },
          { summary: 'Auto-escalated due to AI service error', priority: 'HIGH' },
        ).catch(() => undefined);
      }
    }

    // Persist action summaries + AI reply
    const messagesToCreate: Prisma.MessageCreateManyInput[] = actions.map((a) => ({
      ticketId: ticket.id,
      senderType: SenderType.SYSTEM,
      content: `[${a.type}] ${a.summary}`,
    }));
    messagesToCreate.push({
      ticketId: ticket.id,
      senderType: SenderType.AI,
      content: replyText,
    });

    await prisma.message.createMany({ data: messagesToCreate });

    return {
      reply: replyText,
      ticketId: ticket.id,
      actions,
    };
  }
}
