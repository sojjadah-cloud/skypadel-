import type { Promotion, PromotionScope } from '@prisma/client';
import { prisma, type Tx } from '../../common/prisma.js';
import { percentOf } from '../../common/money.js';
import { badRequest } from '../../common/errors.js';

export interface DiscountResult {
  promotion: Promotion | null;
  discountBaisa: number;
}

function isLive(p: Promotion, now: Date, scope: PromotionScope, amount: number) {
  return (
    p.isActive &&
    (p.scope === 'ALL' || p.scope === scope) &&
    (!p.startsAt || p.startsAt <= now) &&
    (!p.endsAt || p.endsAt > now) &&
    (p.maxUses == null || p.usedCount < p.maxUses) &&
    amount >= p.minAmountBaisa
  );
}

export function discountFor(p: Promotion, amount: number): number {
  const d = p.type === 'PERCENT' ? percentOf(amount, Math.min(p.value, 100)) : p.value;
  return Math.max(0, Math.min(d, amount));
}

/**
 * Resolve the discount for an amount. With a code, that promotion must be valid; without a
 * code, the best automatic (code-less) offer currently running is applied.
 */
export async function resolveDiscount(
  scope: PromotionScope,
  amountBaisa: number,
  code?: string | null,
  tx: Tx = prisma,
): Promise<DiscountResult> {
  const now = new Date();
  if (code) {
    const p = await tx.promotion.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!p || !isLive(p, now, scope, amountBaisa)) throw badRequest('INVALID_PROMO', 'This promo code is not valid');
    return { promotion: p, discountBaisa: discountFor(p, amountBaisa) };
  }
  const auto = await tx.promotion.findMany({ where: { code: null, isActive: true } });
  let best: DiscountResult = { promotion: null, discountBaisa: 0 };
  for (const p of auto) {
    if (!isLive(p, now, scope, amountBaisa)) continue;
    const d = discountFor(p, amountBaisa);
    if (d > best.discountBaisa) best = { promotion: p, discountBaisa: d };
  }
  return best;
}

/** Count a use atomically; fails if the promotion ran out in the meantime. */
/** Give back one use of a promotion (booking/order cancelled or expired before payment). */
export async function releasePromotion(tx: Tx, promotionId: string) {
  await tx.$executeRaw`UPDATE "Promotion" SET "usedCount" = GREATEST("usedCount" - 1, 0) WHERE id = ${promotionId}`;
}

export async function consumePromotion(tx: Tx, promotionId: string) {
  const res = await tx.$executeRaw`
    UPDATE "Promotion" SET "usedCount" = "usedCount" + 1
    WHERE id = ${promotionId} AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`;
  if (res !== 1) throw badRequest('PROMO_EXHAUSTED', 'This offer is no longer available');
}
