import { Prisma } from '@prisma/client';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';

export class AuditService {
  static log(
    userId: string | null | undefined,
    action: string,
    entity: string,
    entityId: string,
    details?: Record<string, unknown>,
  ): void {
    void prisma.auditLog
      .create({
        data: {
          userId: userId ?? null,
          action,
          entity,
          entityId,
          details: details ? (details as Prisma.InputJsonValue) : undefined,
        },
      })
      .catch((err) => {
        logger.warn({ action, entity, entityId, err: String(err) }, 'Audit log write failed');
      });
  }
}
