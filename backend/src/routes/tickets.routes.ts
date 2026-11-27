import { Priority, Role, TicketCategory, TicketStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { auth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { EscalationService } from '../services/escalation.service';
import { TicketService } from '../services/ticket.service';

const router = Router();

const createTicketSchema = z.object({
  category: z.nativeEnum(TicketCategory),
  subject: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(2000),
  orderId: z.string().trim().min(1).optional(),
});

const listTicketsQuery = z.object({
  search: z.string().max(120).optional(),
  status: z.nativeEnum(TicketStatus).optional(),
  priority: z.nativeEnum(Priority).optional(),
  category: z.nativeEnum(TicketCategory).optional(),
  assigneeId: z.string().uuid().optional(),
  sort: z.enum(['newest', 'oldest', 'priority']).optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

const updateStatusSchema = z.object({
  status: z.nativeEnum(TicketStatus).optional(),
  priority: z.nativeEnum(Priority).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
});

const messageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

const escalateSchema = z.object({
  summary: z.string().trim().min(5).max(500),
  priority: z.nativeEnum(Priority).optional(),
});

router.post('/', auth, validate(createTicketSchema), async (req, res, next) => {
  try {
    const ticket = await TicketService.createTicket(req.user!.id, req.body);
    res.status(201).json({ ticket });
  } catch (err) {
    next(err);
  }
});

router.get('/', auth, validate(listTicketsQuery, 'query'), async (req, res, next) => {
  try {
    const result = await TicketService.listTickets(req.user!, req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', auth, async (req, res, next) => {
  try {
    const ticket = await TicketService.getTicket(req.params.id, req.user!);
    res.status(200).json({ ticket });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/status',
  auth,
  requireRole(Role.SUPPORT, Role.ADMIN),
  validate(updateStatusSchema),
  async (req, res, next) => {
    try {
      const ticket = await TicketService.updateStatus(req.params.id, req.user!.id, req.body);
      res.status(200).json({ ticket });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/:id/messages', auth, validate(messageSchema), async (req, res, next) => {
  try {
    const message = await TicketService.addMessage(req.params.id, req.user!, req.body.content);
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/messages', auth, async (req, res, next) => {
  try {
    const result = await TicketService.listMessages(req.params.id, req.user!, req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/notes',
  auth,
  requireRole(Role.SUPPORT, Role.ADMIN),
  validate(messageSchema),
  async (req, res, next) => {
    try {
      const note = await TicketService.addInternalNote(
        req.params.id,
        req.user!.id,
        req.body.content,
      );
      res.status(201).json({ note });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/notes',
  auth,
  requireRole(Role.SUPPORT, Role.ADMIN),
  async (req, res, next) => {
    try {
      const notes = await TicketService.listInternalNotes(req.params.id);
      res.status(200).json({ data: notes });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/:id/escalate', auth, validate(escalateSchema), async (req, res, next) => {
  try {
    const escalation = await EscalationService.createEscalation(
      req.params.id,
      req.user!,
      req.body,
    );
    res.status(201).json({ escalation });
  } catch (err) {
    next(err);
  }
});

export default router;
