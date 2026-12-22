import { DateTime } from 'luxon';
import { Prisma, type Booking, type BookingStatus } from '@prisma/client';
import { prisma, isUniqueViolation, type Tx } from '../../common/prisma.js';
import { HttpError, badRequest, conflict, forbidden, notFound } from '../../common/errors.js';
import { bookingReference, randomToken, sha256, safeEqual } from '../../common/crypto.js';
import { CLUB_TZ, businessDateOf } from '../../common/time.js';
import { env } from '../../config/env.js';
import { getSetting } from '../settings/settings.service.js';
import { availabilityForDates, type Slot } from '../courts/availability.service.js';
import { resolveDiscount, consumePromotion, releasePromotion } from '../promotions/promotions.service.js';
import { activeProvider } from '../payments/provider.js';

const ACTIVE: BookingStatus[] = ['HELD', 'PENDING', 'CONFIRMED'];
const RELEASES_SLOTS: BookingStatus[] = ['CANCELLED', 'EXPIRED'];

export const bookingInclude = {
  court: { select: { id: true, nameEn: true, nameAr: true, slug: true } },
  customer: { select: { id: true, name: true, phone: true, email: true } },
  promotion: { select: { id: true, nameEn: true, nameAr: true, code: true } },
} satisfies Prisma.BookingInclude;

type BookingFull = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function serializeBooking(b: BookingFull, cutoffHours?: number) {
  const start = DateTime.fromJSDate(b.startAt).setZone(CLUB_TZ);
  const end = DateTime.fromJSDate(b.endAt).setZone(CLUB_TZ);
  const cancellable =
    cutoffHours !== undefined &&
    (b.status === 'PENDING' || b.status === 'CONFIRMED') &&
    start.diffNow('hours').hours >= cutoffHours;
  return {
    id: b.id,
    reference: b.reference,
    status: b.status,
    source: b.source,
    court: b.court,
    // Show the contact details entered for this booking; never internal ids such as userId.
    customer: b.customer
      ? {
          id: b.customer.id,
          name: b.contactName ?? b.customer.name,
          phone: b.contactPhone ?? b.customer.phone,
          email: b.contactName ? b.contactEmail : b.customer.email,
        }
      : null,
    date: businessDateOf(b.startAt),
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    startLocal: start.toFormat('HH:mm'),
    endLocal: end.toFormat('HH:mm'),
    durationMinutes: b.durationMinutes,
    players: b.players,
    notes: b.notes,
    subtotalBaisa: b.subtotalBaisa,
    discountBaisa: b.discountBaisa,
    totalBaisa: b.totalBaisa,
    promotion: b.promotion,
    paymentMethod: b.paymentMethod,
    paymentStatus: b.paymentStatus,
    holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    cancelReason: b.cancelReason,
    createdAt: b.createdAt.toISOString(),
    cancellable,
  };
}

async function recordStatus(tx: Tx, bookingId: string, from: BookingStatus | null, to: BookingStatus, by?: string | null, note?: string) {
  await tx.bookingStatusHistory.create({
    data: { bookingId, fromStatus: from, toStatus: to, changedById: by ?? null, note },
  });
}

/**
 * Expire stale holds (and unpaid online bookings past their payment window) and free their slots.
 *
 * Race-safe: candidate rows are locked with SKIP LOCKED and the expiry predicate is re-checked in
 * the same UPDATE, so a booking a payment webhook is confirming at this moment is never expired.
 * Timestamps are stored as UTC without a zone, so SQL compares against now() AT TIME ZONE 'UTC'.
 */
export async function expireStaleHolds(tx: Tx = prisma, courtId?: string) {
  const courtFilter = courtId ? Prisma.sql`AND "courtId" = ${courtId}` : Prisma.empty;
  const expired = await tx.$queryRaw<{ id: string; prev: BookingStatus; promotionId: string | null }[]>`
    WITH stale AS (
      SELECT id, status FROM "Booking"
      WHERE "holdExpiresAt" < (now() AT TIME ZONE 'UTC') ${courtFilter}
        AND (status = 'HELD' OR (status = 'PENDING' AND "paymentMethod" = 'ONLINE' AND "paymentStatus" IN ('PENDING', 'FAILED')))
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "Booking" b SET status = 'EXPIRED', "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM stale WHERE b.id = stale.id
    RETURNING b.id, stale.status AS prev, b."promotionId"`;
  if (expired.length === 0) return 0;
  const ids = expired.map((e) => e.id);
  await tx.bookingSlot.deleteMany({ where: { bookingId: { in: ids } } });
  await tx.bookingStatusHistory.createMany({
    data: expired.map((e) => ({ bookingId: e.id, fromStatus: e.prev, toStatus: 'EXPIRED' as const, note: e.prev === 'HELD' ? 'Hold expired' : 'Online payment not completed in time' })),
  });
  // Unpaid online bookings had consumed a promotion use at confirmation: give it back.
  for (const e of expired) if (e.prev === 'PENDING' && e.promotionId) await releasePromotion(tx, e.promotionId);
  return expired.length;
}

/**
 * Insert one BookingSlot per hour. The (courtId, slotStart) unique index makes this the
 * atomic claim: if any hour is already taken, the insert fails and the transaction rolls back.
 */
async function claimSlots(tx: Tx, bookingId: string, courtId: string, starts: Date[]) {
  await tx.bookingSlot.createMany({ data: starts.map((slotStart) => ({ bookingId, courtId, slotStart })) });
}

async function withSlotConflict<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('SLOT_TAKEN', 'Sorry — that time was just booked by someone else. Please pick another slot.');
    throw err;
  }
}

async function uniqueReference(tx: Tx) {
  for (let i = 0; i < 5; i++) {
    const ref = bookingReference();
    if (!(await tx.booking.findUnique({ where: { reference: ref }, select: { id: true } }))) return ref;
  }
  throw new Error('Could not allocate booking reference');
}

/** Validate that the requested contiguous hours exist in the schedule and are free. */
async function resolveSlots(tx: Tx, courtId: string, date: string, startTimes: string[], opts: { override?: boolean } = {}) {
  const booking = await getSetting('booking', tx);
  if (startTimes.length === 0) throw badRequest('NO_SLOTS', 'Choose at least one hour');
  if (!opts.override && startTimes.length > booking.maxSlotsPerBooking)
    throw badRequest('TOO_MANY_SLOTS', `You can book up to ${booking.maxSlotsPerBooking} hours at once`);

  const { days, courts } = await availabilityForDates([date], { courtId, tx });
  if (courts.length === 0) throw notFound('Court');
  const daySlots = days.find((d) => d.courtId === courtId)?.slots ?? [];
  const wanted = [...new Set(startTimes.map((s) => new Date(s).getTime()))].sort((a, b) => a - b);
  const chosen: Slot[] = wanted.map((t) => {
    const s = daySlots.find((x) => new Date(x.startAt).getTime() === t);
    if (!s) throw badRequest('INVALID_SLOT', 'One of the selected times is outside opening hours');
    return s;
  });
  for (let i = 1; i < chosen.length; i++) {
    if (chosen[i].startAt !== chosen[i - 1].endAt) throw badRequest('NOT_CONTIGUOUS', 'Selected hours must be consecutive');
  }
  for (const s of chosen) {
    if (s.status === 'reserved' || s.status === 'held')
      throw conflict('SLOT_TAKEN', 'Sorry — that time was just booked by someone else. Please pick another slot.');
    if (!opts.override && s.status !== 'available') throw badRequest('SLOT_UNAVAILABLE', 'One of the selected times can no longer be booked');
  }
  return { chosen, settings: booking };
}

// ─────────────────────────── Customer flow ───────────────────────────

/** Most unexpired holds one IP address may keep at once (a household or office may share an IP). */
export const MAX_HOLDS_PER_IP = env.isTest ? 1_000 : 3;

export async function createHold(input: { courtId: string; date: string; startTimes: string[] }, holder: { key?: string | null; ip?: string | null } = {}) {
  const settings = await getSetting('booking');
  if (!settings.enabled) throw badRequest('BOOKING_DISABLED', 'Online booking is currently closed');
  const holdToken = randomToken();
  const holderKey = holder.key ? sha256(holder.key) : null;
  const holderIp = holder.ip ?? null;

  const booking = await withSlotConflict(() =>
    prisma.$transaction(async (tx) => {
      await expireStaleHolds(tx, input.courtId);
      // One active hold per browser: picking new times replaces the previous hold.
      if (holderKey) {
        const previous = await tx.booking.findMany({ where: { status: 'HELD', holderKey }, select: { id: true } });
        for (const p of previous) {
          await tx.bookingSlot.deleteMany({ where: { bookingId: p.id } });
          await tx.booking.update({ where: { id: p.id }, data: { status: 'EXPIRED', holdTokenHash: null } });
          await recordStatus(tx, p.id, 'HELD', 'EXPIRED', null, 'Replaced by a newer hold');
        }
      }
      if (holderIp) {
        const active = await tx.booking.count({ where: { status: 'HELD', holderIp, holdExpiresAt: { gt: new Date() } } });
        if (active >= MAX_HOLDS_PER_IP)
          throw conflict('TOO_MANY_HOLDS', 'You already have reservations in progress. Finish or release them first.');
      }
      const { chosen } = await resolveSlots(tx, input.courtId, input.date, input.startTimes);
      // A court with no price configured yet (0 OMR) cannot be booked online.
      if (chosen.some((s) => s.priceBaisa <= 0))
        throw badRequest('PRICE_NOT_SET', 'Online booking for this court opens soon. Please call the club to book.');
      const subtotal = chosen.reduce((a, s) => a + s.priceBaisa, 0);
      const created = await tx.booking.create({
        data: {
          reference: await uniqueReference(tx),
          courtId: input.courtId,
          startAt: new Date(chosen[0].startAt),
          endAt: new Date(chosen[chosen.length - 1].endAt),
          durationMinutes: chosen.length * settings.slotMinutes,
          status: 'HELD',
          subtotalBaisa: subtotal,
          totalBaisa: subtotal,
          holdExpiresAt: new Date(Date.now() + settings.holdMinutes * 60_000),
          holdTokenHash: sha256(holdToken),
          holderKey,
          holderIp,
        },
        include: bookingInclude,
      });
      await claimSlots(tx, created.id, input.courtId, chosen.map((s) => new Date(s.startAt)));
      await recordStatus(tx, created.id, null, 'HELD');
      return created;
    }),
  );
  return { booking: serializeBooking(booking), holdToken };
}

async function loadHold(tx: Tx, holdId: string, holdToken: string) {
  const b = await tx.booking.findUnique({ where: { id: holdId } });
  if (!b || !b.holdTokenHash || !safeEqual(b.holdTokenHash, sha256(holdToken))) throw notFound('Reservation hold');
  if (b.status !== 'HELD' || !b.holdExpiresAt || b.holdExpiresAt <= new Date())
    throw conflict('HOLD_EXPIRED', 'Your reservation hold expired. Please choose your time again.');
  return b;
}

export async function quoteHold(holdId: string, holdToken: string, promoCode?: string | null) {
  const b = await loadHold(prisma, holdId, holdToken);
  const { promotion, discountBaisa } = await resolveDiscount('BOOKING', b.subtotalBaisa, promoCode);
  return {
    subtotalBaisa: b.subtotalBaisa,
    discountBaisa,
    totalBaisa: b.subtotalBaisa - discountBaisa,
    promotion: promotion && { id: promotion.id, nameEn: promotion.nameEn, nameAr: promotion.nameAr, code: promotion.code },
  };
}

export async function releaseHold(holdId: string, holdToken: string) {
  await prisma.$transaction(async (tx) => {
    const b = await loadHold(tx, holdId, holdToken);
    await tx.bookingSlot.deleteMany({ where: { bookingId: b.id } });
    await tx.booking.update({ where: { id: b.id }, data: { status: 'EXPIRED', holdTokenHash: null } });
    await recordStatus(tx, b.id, 'HELD', 'EXPIRED', null, 'Released by customer');
  });
}

export interface ConfirmInput {
  holdId: string;
  holdToken: string;
  name: string;
  phone: string;
  email?: string | null;
  players: number;
  notes?: string | null;
  promoCode?: string | null;
}

/**
 * Find or create the customer record a booking/order belongs to.
 *
 * Security: phone numbers are not verified, so a phone must never link or expose another person's
 * history. Signed-in users only ever use the record tied to their own account; guests share a
 * guest-only record per phone (guests cannot list history, they use per-booking access tokens).
 * Existing records are never overwritten — what the person typed is stored on the booking/order.
 */
export async function upsertCustomer(tx: Tx, data: { name: string; phone: string; email?: string | null; userId?: string | null }) {
  if (data.userId) {
    const mine = await tx.customer.findUnique({ where: { userId: data.userId } });
    if (mine) return mine;
    return tx.customer.create({ data: { name: data.name, phone: data.phone, email: data.email || null, userId: data.userId } });
  }
  const guest = await tx.customer.findFirst({ where: { phone: data.phone, userId: null }, orderBy: { createdAt: 'asc' } });
  if (guest) {
    // Only fill in a missing email; never replace what is already on file.
    if (!guest.email && data.email) return tx.customer.update({ where: { id: guest.id }, data: { email: data.email } });
    return guest;
  }
  return tx.customer.create({ data: { name: data.name, phone: data.phone, email: data.email || null } });
}

export async function confirmHold(input: ConfirmInput, userId?: string | null) {
  const settings = await getSetting('booking');
  if (settings.requireEmail && !input.email) throw badRequest('EMAIL_REQUIRED', 'Email is required');
  if (input.players < settings.minPlayers || input.players > settings.maxPlayers)
    throw badRequest('INVALID_PLAYERS', `Players must be between ${settings.minPlayers} and ${settings.maxPlayers}`);

  const provider = settings.paymentMode === 'ONLINE' ? activeProvider() : null;
  if (settings.paymentMode === 'ONLINE' && !provider)
    throw badRequest('PAYMENT_NOT_CONFIGURED', 'Online payment is not set up yet. Please contact the club.');

  const accessToken = randomToken();
  const result = await prisma.$transaction(async (tx) => {
    // Lock the booking row so a double-submitted confirmation cannot run twice.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${input.holdId} FOR UPDATE`;
    const hold = await loadHold(tx, input.holdId, input.holdToken);
    const { promotion, discountBaisa } = await resolveDiscount('BOOKING', hold.subtotalBaisa, input.promoCode, tx);
    if (promotion) await consumePromotion(tx, promotion.id);
    const customer = await upsertCustomer(tx, { name: input.name, phone: input.phone, email: input.email, userId });

    const status: BookingStatus = settings.paymentMode === 'PAY_AT_VENUE' ? 'CONFIRMED' : 'PENDING';
    const updated = await tx.booking.update({
      where: { id: hold.id },
      data: {
        status,
        customerId: customer.id,
        contactName: input.name,
        contactPhone: input.phone,
        contactEmail: input.email || null,
        players: input.players,
        notes: input.notes || null,
        promotionId: promotion?.id ?? null,
        discountBaisa,
        totalBaisa: hold.subtotalBaisa - discountBaisa,
        paymentMethod: provider ? 'ONLINE' : 'PAY_AT_VENUE',
        paymentStatus: provider ? 'PENDING' : 'UNPAID',
        // Online payments keep a short window; otherwise the hold is released.
        holdExpiresAt: provider ? new Date(Date.now() + 20 * 60_000) : null,
        holdTokenHash: null,
        accessTokenHash: sha256(accessToken),
      },
      include: bookingInclude,
    });
    await recordStatus(tx, hold.id, 'HELD', status, userId, provider ? 'Awaiting online payment' : undefined);
    return updated;
  });

  let paymentUrl: string | null = null;
  if (provider) {
    try {
      const session = await provider.createCheckout({
        kind: 'booking',
        reference: result.reference,
        amountBaisa: result.totalBaisa,
        description: `Court booking ${result.reference}`,
        customerName: input.name,
        customerPhone: input.phone,
        successUrl: `${env.PUBLIC_SITE_URL}/booking/${result.reference}?t=${accessToken}&paid=1`,
        cancelUrl: `${env.PUBLIC_SITE_URL}/booking/${result.reference}?t=${accessToken}&paid=0`,
      });
      await prisma.payment.create({
        data: { bookingId: result.id, provider: provider.id, providerRef: session.providerRef, amountBaisa: result.totalBaisa, status: 'PENDING' },
      });
      paymentUrl = session.redirectUrl;
    } catch (err) {
      // The payment page could not be opened: undo the booking so the court, the promotion use
      // and the customer's chance to retry are not lost.
      console.error(`[payments] checkout failed for booking ${result.reference}`, err);
      await prisma.$transaction(async (tx) => {
        await tx.bookingSlot.deleteMany({ where: { bookingId: result.id } });
        await tx.booking.update({ where: { id: result.id }, data: { status: 'EXPIRED', holdExpiresAt: null } });
        await recordStatus(tx, result.id, result.status, 'EXPIRED', null, 'Payment page could not be opened');
        if (result.promotionId) await releasePromotion(tx, result.promotionId);
      });
      throw new HttpError(502, 'PAYMENT_UNAVAILABLE', 'Online payment is temporarily unavailable. Please try again in a few minutes.');
    }
  }
  return { booking: serializeBooking(result, settings.cancellationCutoffHours), accessToken, paymentUrl };
}

/** Find a booking the caller may see: by access token (guest link), ownership, or staff role. */
export async function getAccessibleBooking(reference: string, ctx: { token?: string; userId?: string; staff?: boolean }) {
  const b = await prisma.booking.findUnique({ where: { reference }, include: { ...bookingInclude, customer: { select: { id: true, name: true, phone: true, email: true, userId: true } } } });
  if (!b || b.status === 'HELD' || b.status === 'EXPIRED' && !b.customerId) throw notFound('Booking');
  const tokenOk = !!ctx.token && !!b.accessTokenHash && safeEqual(b.accessTokenHash, sha256(ctx.token));
  const ownerOk = !!ctx.userId && b.customer?.userId === ctx.userId;
  if (!tokenOk && !ownerOk && !ctx.staff) throw notFound('Booking');
  return b as unknown as BookingFull;
}

export async function cancelByCustomer(booking: Booking, reason: string | undefined, userId?: string | null) {
  const settings = await getSetting('booking');
  if (booking.status !== 'PENDING' && booking.status !== 'CONFIRMED') throw badRequest('NOT_CANCELLABLE', 'This booking cannot be cancelled');
  const hoursLeft = (booking.startAt.getTime() - Date.now()) / 3_600_000;
  if (hoursLeft < settings.cancellationCutoffHours)
    throw forbidden(`Online cancellation closes ${settings.cancellationCutoffHours} hours before start. Please call the club.`);
  return setStatus(booking.id, 'CANCELLED', { by: userId, note: reason ?? 'Cancelled by customer' });
}

// ─────────────────────────── Status management ───────────────────────────

const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  HELD: ['PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED'],
  PENDING: ['CONFIRMED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW', 'PENDING'],
  COMPLETED: ['CONFIRMED'],
  NO_SHOW: ['CONFIRMED', 'COMPLETED'],
  CANCELLED: ['CONFIRMED', 'PENDING'],
  EXPIRED: [],
};

export async function setStatus(
  id: string,
  to: BookingStatus,
  opts: { by?: string | null; note?: string; override?: boolean; tx?: Tx } = {},
) {
  const run = async (tx: Tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id} FOR UPDATE`;
    const b = await tx.booking.findUnique({ where: { id } });
    if (!b) throw notFound('Booking');
    if (b.status === to) return b;
    if (!opts.override && !TRANSITIONS[b.status].includes(to))
      throw badRequest('INVALID_TRANSITION', `Cannot change a ${b.status.toLowerCase()} booking to ${to.toLowerCase()}`);

    const releasing = RELEASES_SLOTS.includes(to);
    const reclaiming = RELEASES_SLOTS.includes(b.status) && !releasing;
    if (releasing) await tx.bookingSlot.deleteMany({ where: { bookingId: id } });
    if (reclaiming) {
      const starts: Date[] = [];
      for (let t = b.startAt.getTime(); t < b.endAt.getTime(); t += 3_600_000) starts.push(new Date(t));
      await claimSlots(tx, id, b.courtId, starts);
    }
    const updated = await tx.booking.update({
      where: { id },
      data: {
        status: to,
        ...(to === 'CANCELLED' ? { cancelledAt: new Date(), cancelReason: opts.note ?? null } : {}),
        ...(reclaiming ? { cancelledAt: null, cancelReason: null } : {}),
        ...(to === 'CONFIRMED' && b.paymentMethod !== 'ONLINE' ? { holdExpiresAt: null } : {}),
        // Cancelling something already paid: the money must go back — flag it for staff.
        ...(releasing && b.paymentStatus === 'PAID' ? { paymentStatus: 'REFUND_DUE' as const } : {}),
      },
    });
    if (releasing && b.promotionId && b.paymentStatus !== 'PAID' && b.status !== 'HELD') await releasePromotion(tx, b.promotionId);
    await recordStatus(tx, id, b.status, to, opts.by, releasing && b.paymentStatus === 'PAID' ? [opts.note, 'Refund due'].filter(Boolean).join(' — ') : opts.note);
    return updated;
  };
  return withSlotConflict(() => (opts.tx ? run(opts.tx) : prisma.$transaction(run)));
}

// ─────────────────────────── Admin ───────────────────────────

export interface AdminBookingInput {
  courtId: string;
  date: string;
  startTimes: string[];
  name: string;
  phone: string;
  email?: string | null;
  players: number;
  notes?: string | null;
  status?: 'PENDING' | 'CONFIRMED';
  priceOverrideBaisa?: number | null;
  paymentStatus?: 'UNPAID' | 'PAID';
  /** Allow times outside opening hours, in closures or in the past. Never allows double booking. */
  override?: boolean;
}

export async function adminCreate(input: AdminBookingInput, actorId: string) {
  const settings = await getSetting('booking');
  return withSlotConflict(() =>
    prisma.$transaction(async (tx) => {
      await expireStaleHolds(tx, input.courtId);
      const { chosen } = await resolveSlots(tx, input.courtId, input.date, input.startTimes, { override: input.override });
      const subtotal = input.priceOverrideBaisa ?? chosen.reduce((a, s) => a + s.priceBaisa, 0);
      const customer = await upsertCustomer(tx, input);
      const status = input.status ?? 'CONFIRMED';
      const b = await tx.booking.create({
        data: {
          reference: await uniqueReference(tx),
          courtId: input.courtId,
          customerId: customer.id,
          contactName: input.name,
          contactPhone: input.phone,
          contactEmail: input.email || null,
          startAt: new Date(chosen[0].startAt),
          endAt: new Date(chosen[chosen.length - 1].endAt),
          durationMinutes: chosen.length * settings.slotMinutes,
          players: input.players,
          notes: input.notes || null,
          status,
          source: 'ADMIN',
          subtotalBaisa: subtotal,
          totalBaisa: subtotal,
          paymentStatus: input.paymentStatus ?? 'UNPAID',
        },
        include: bookingInclude,
      });
      await claimSlots(tx, b.id, input.courtId, chosen.map((s) => new Date(s.startAt)));
      await recordStatus(tx, b.id, null, status, actorId, 'Created by staff');
      return serializeBooking(b, settings.cancellationCutoffHours);
    }),
  );
}

/** Move a booking to a different court/date/time. Old hours are released and new ones claimed atomically. */
export async function adminReschedule(id: string, input: { courtId: string; date: string; startTimes: string[]; override?: boolean }, actorId: string) {
  return withSlotConflict(() =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id} FOR UPDATE`;
      const b = await tx.booking.findUnique({ where: { id } });
      if (!b) throw notFound('Booking');
      if (!ACTIVE.includes(b.status)) throw badRequest('NOT_EDITABLE', 'Only active bookings can be rescheduled');
      await tx.bookingSlot.deleteMany({ where: { bookingId: id } });
      const { chosen, settings } = await resolveSlots(tx, input.courtId, input.date, input.startTimes, { override: input.override });
      await claimSlots(tx, id, input.courtId, chosen.map((s) => new Date(s.startAt)));
      const subtotal = chosen.reduce((a, s) => a + s.priceBaisa, 0);
      const updated = await tx.booking.update({
        where: { id },
        data: {
          courtId: input.courtId,
          startAt: new Date(chosen[0].startAt),
          endAt: new Date(chosen[chosen.length - 1].endAt),
          durationMinutes: chosen.length * settings.slotMinutes,
          subtotalBaisa: subtotal,
          totalBaisa: Math.max(0, subtotal - b.discountBaisa),
        },
      });
      await recordStatus(tx, id, b.status, b.status, actorId, `Rescheduled to ${input.date} ${chosen[0].startLocal}`);
      return updated;
    }),
  );
}
