import { EscalationDecision, Priority, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { auth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { EscalationService } from '../services/escalation.service';

const router = Router();

const listEscalationsQuery = z.object({
  decision: z.nativeEnum(EscalationDecision).optional(),
  priority: z.nativeEnum(Priority).optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

const decideSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'NEEDS_INFO']),
  internalNote: z.string().trim().max(1000).optional(),
  assignedToId: z.string().uuid().optional(),
});

router.use(auth, requireRole(Role.SUPPORT, Role.ADMIN));

router.get('/', validate(listEscalationsQuery, 'query'), async (req, res, next) => {
  try {
    const result = await EscalationService.listEscalations(req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const escalation = await EscalationService.getEscalation(req.params.id);
    res.status(200).json({ escalation });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/decision', validate(decideSchema), async (req, res, next) => {
  try {
    const escalation = await EscalationService.decideEscalation(
      req.params.id,
      req.user!.id,
      req.body,
    );
    res.status(200).json({ escalation });
  } catch (err) {
    next(err);
  }
});

export default router;
