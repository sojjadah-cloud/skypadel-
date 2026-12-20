import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma, type Tx } from './prisma.js';

/** Record an administrative action. Called for every admin/staff mutation. */
export async function audit(
  req: Request,
  action: string,
  entity: string,
  entityId: string | null,
  data?: Prisma.InputJsonValue,
  tx: Tx = prisma,
) {
  await tx.auditLog.create({
    data: { actorId: req.user?.id ?? null, action, entity, entityId, data, ip: req.ip ?? null },
  });
}
