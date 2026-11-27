import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { AgentService } from '../ai/agent';
import { env } from '../config/env';
import { auth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { TicketService } from '../services/ticket.service';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 30,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many chat requests, please wait a minute' },
    });
  },
});

const chatSchema = z.object({
  ticketId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
});

router.post('/', auth, chatLimiter, validate(chatSchema), async (req, res, next) => {
  try {
    const result = await AgentService.handleChat({
      userId: req.user!.id,
      userRole: req.user!.role,
      ticketId: req.body.ticketId,
      message: req.body.message,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/history/:ticketId', auth, async (req, res, next) => {
  try {
    const result = await TicketService.listMessages(req.params.ticketId, req.user!, req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
