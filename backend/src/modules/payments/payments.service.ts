import type { PaymentStatus } from '@prisma/client';
import { prisma, type Tx } from '../../common/prisma.js';
import { setStatus } from '../bookings/bookings.service.js';
import type { VerifiedPaymentEvent } from './provider.js';

export type PaymentOutcome = 'ignored' | 'duplicate' | 'pending' | 'applied' | 'refund_due';

async function flagRefund(tx: Tx, entity: 'Booking' | 'Order', entityId: string, reason: string) {
  await tx.auditLog.create({ data: { action: 'payment.refund_due', entity, entityId, data: { reason } } });
  console.warn(`[payments] REFUND DUE for ${entity} ${entityId}: ${reason}`);
}

/** Hours (as Date instants) covered by a booking, one per slot. */
function slotStarts(startAt: Date, endAt: Date, slotMinutes = 60) {
  const out: Date[] = [];
  for (let t = startAt.getTime(); t < endAt.getTime(); t += slotMinutes * 60_000) out.push(new Date(t));
  return out;
}

/**
 * Apply a verified provider event. Rules:
 *  - Only a PENDING booking/order is confirmed by a payment; finished ones just record it.
 *  - A payment for a booking that expired is honoured if its hours are still free (and in the
 *    future); otherwise — and for anything cancelled — the money is flagged REFUND_DUE for staff.
 *  - Rows are locked first, so the hold/order sweepers can never expire them mid-confirmation.
 *  - Idempotent: a repeated event for a final payment changes nothing.
 */
export async function applyPaymentEvent(event: VerifiedPaymentEvent): Promise<PaymentOutcome> {
  const payment = await prisma.payment.findUnique({ where: { providerRef: event.providerRef } });
  if (!payment) return 'ignored';
  if (event.status === 'PENDING') return 'pending';
  if (payment.status === 'PAID' || payment.status === event.status) return 'duplicate';

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id} FOR UPDATE`;
    const fresh = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    if (fresh.status === 'PAID') return 'duplicate' as const;
    await tx.payment.update({ where: { id: payment.id }, data: { status: event.status, raw: event.raw as object } });

    let outcome: PaymentOutcome = 'applied';
    if (payment.bookingId) outcome = await applyToBooking(tx, payment.bookingId, event.status);
    if (payment.orderId) outcome = await applyToOrder(tx, payment.orderId, event.status);
    return outcome;
  });
}

async function applyToBooking(tx: Tx, bookingId: string, status: PaymentStatus): Promise<PaymentOutcome> {
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
  const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });

  if (status !== 'PAID') {
    // A failed attempt never downgrades a booking that is already paid.
    if (b.paymentStatus !== 'PAID') await tx.booking.update({ where: { id: b.id }, data: { paymentStatus: status } });
    return 'applied';
  }

  if (b.status === 'PENDING') {
    await tx.booking.update({ where: { id: b.id }, data: { paymentStatus: 'PAID', holdExpiresAt: null } });
    await setStatus(b.id, 'CONFIRMED', { note: 'Paid online', tx });
    return 'applied';
  }
  if (b.status === 'CONFIRMED' || b.status === 'COMPLETED') {
    await tx.booking.update({ where: { id: b.id }, data: { paymentStatus: 'PAID', holdExpiresAt: null } });
    return 'applied';
  }
  if (b.status === 'EXPIRED' && b.startAt > new Date()) {
    // Paid after the payment window: take the hours back if nobody else booked them meanwhile.
    const starts = slotStarts(b.startAt, b.endAt);
    const claimed = await tx.bookingSlot.createMany({ data: starts.map((slotStart) => ({ bookingId: b.id, courtId: b.courtId, slotStart })), skipDuplicates: true });
    if (claimed.count === starts.length) {
      await tx.booking.update({ where: { id: b.id }, data: { status: 'CONFIRMED', paymentStatus: 'PAID', holdExpiresAt: null } });
      await tx.bookingStatusHistory.create({ data: { bookingId: b.id, fromStatus: 'EXPIRED', toStatus: 'CONFIRMED', note: 'Paid online after the payment window; hours were still free' } });
      return 'applied';
    }
    await tx.bookingSlot.deleteMany({ where: { bookingId: b.id } });
  }
  // Expired with the hours taken (or in the past), cancelled, or no-show: keep the record, refund.
  await tx.booking.update({ where: { id: b.id }, data: { paymentStatus: 'REFUND_DUE', holdExpiresAt: null } });
  await tx.bookingStatusHistory.create({ data: { bookingId: b.id, fromStatus: b.status, toStatus: b.status, note: 'Payment received for a booking that can no longer be honoured — refund due' } });
  await flagRefund(tx, 'Booking', b.id, `Payment received while booking was ${b.status}`);
  return 'refund_due';
}

async function applyToOrder(tx: Tx, orderId: string, status: PaymentStatus): Promise<PaymentOutcome> {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

  if (status !== 'PAID') {
    if (o.paymentStatus !== 'PAID') await tx.order.update({ where: { id: o.id }, data: { paymentStatus: status } });
    return 'applied';
  }
  if (o.status === 'CANCELLED') {
    // Stock was already returned when it was cancelled: do not revive it — refund instead.
    await tx.order.update({ where: { id: o.id }, data: { paymentStatus: 'REFUND_DUE', paymentExpiresAt: null } });
    await flagRefund(tx, 'Order', o.id, 'Payment received for a cancelled order');
    return 'refund_due';
  }
  await tx.order.update({
    where: { id: o.id },
    data: { paymentStatus: 'PAID', paymentExpiresAt: null, ...(o.status === 'PENDING' ? { status: 'CONFIRMED' as const } : {}) },
  });
  return 'applied';
}
