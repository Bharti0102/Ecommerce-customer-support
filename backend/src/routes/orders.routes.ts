import { OrderStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { auth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { OrderService } from '../services/order.service';
import { RefundService } from '../services/refund.service';

const router = Router();

const listOrdersQuery = z.object({
  status: z.nativeEnum(OrderStatus).optional(),
  customerSearch: z.string().max(100).optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

router.get('/', auth, validate(listOrdersQuery, 'query'), async (req, res, next) => {
  try {
    const result = await OrderService.listOrders(req.user!, req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', auth, async (req, res, next) => {
  try {
    const order = await OrderService.getOrder(req.params.id, req.user!);
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/eligibility', auth, async (req, res, next) => {
  try {
    const result = await RefundService.validateEligibility(req.params.id, req.user!);
    res.status(200).json({
      eligible: result.eligible,
      reasons: result.reasons,
      returnWindowDays: result.returnWindowDays,
      daysSinceDelivery: result.daysSinceDelivery,
      refundableAmount: result.refundableAmount,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
