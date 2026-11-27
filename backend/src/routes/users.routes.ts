import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { auth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { AuditService } from '../services/audit.service';
import { AuthService, toPublicUser } from '../services/auth.service';

const router = Router();

const roleSchema = z.object({
  role: z.nativeEnum(Role),
});

router.get('/me', auth, async (req, res, next) => {
  try {
    const result = await AuthService.me(req.user!.id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/staff', auth, requireRole(Role.SUPPORT, Role.ADMIN), async (_req, res, next) => {
  try {
    const staff = await prisma.user.findMany({
      where: { role: { in: [Role.SUPPORT, Role.ADMIN] } },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: 'asc' },
    });
    res.status(200).json({ data: staff });
  } catch (err) {
    next(err);
  }
});

router.get('/', auth, requireRole(Role.ADMIN), async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.status(200).json({ data: users.map(toPublicUser) });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/role',
  auth,
  requireRole(Role.ADMIN),
  validate(roleSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        throw notFound('User not found');
      }
      const updated = await prisma.user.update({
        where: { id: req.params.id },
        data: { role: req.body.role },
      });
      AuditService.log(req.user!.id, 'ROLE_CHANGED', 'User', updated.id, {
        from: existing.role,
        to: updated.role,
      });
      res.status(200).json({ user: toPublicUser(updated) });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
