import { RefundStatus, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { auth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { RefundService } from '../services/refund.service';

const router = Router();

const createRefundSchema = z.object({
  orderId: z.string().trim().min(1),
  amount: z.coerce
    .number()
    .positive()
    .max(10_000_000)
    .refine((v) => Math.round(v * 100) === v * 100, 'Amount must have at most 2 decimal places'),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().uuid(),
  ticketId: z.string().uuid().optional(),
});

const listRefundsQuery = z.object({
  status: z.nativeEnum(RefundStatus).optional(),
  orderSearch: z.string().max(100).optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

const reviewRefundSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'NEEDS_INFO']),
  note: z.string().trim().max(1000).optional(),
});

router.post('/', auth, validate(createRefundSchema), async (req, res, next) => {
  try {
    const result = await RefundService.requestRefund({
      ...req.body,
      requester: req.user!,
    });
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/', auth, validate(listRefundsQuery, 'query'), async (req, res, next) => {
  try {
    const result = await RefundService.listRefunds(req.user!, req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', auth, async (req, res, next) => {
  try {
    const refund = await RefundService.getRefund(req.params.id, req.user!);
    res.status(200).json({ refund });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/review',
  auth,
  requireRole(Role.SUPPORT, Role.ADMIN),
  validate(reviewRefundSchema),
  async (req, res, next) => {
    try {
      const refund = await RefundService.reviewRefund(req.params.id, req.user!.id, req.body);
      res.status(200).json({ refund });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
