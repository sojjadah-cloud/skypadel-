import { DateTime } from 'luxon';
import type { Court, CourtAvailability, PriceRule } from '@prisma/client';
import { prisma, type Tx } from '../../common/prisma.js';
import { businessDate, nowInClub, CLUB_TZ } from '../../common/time.js';
import { getSetting } from '../settings/settings.service.js';

export type SlotStatus = 'available' | 'reserved' | 'held' | 'unavailable' | 'past';

export interface Slot {
  courtId: string;
  startAt: string; // ISO UTC
  endAt: string;
  startLocal: string; // HH:mm in club time
  endLocal: string;
  minuteOfDay: number; // minutes from 00:00 of the business date (may exceed 1440)
  priceBaisa: number;
  status: SlotStatus;
}

export const BLOCKING_STATUSES = ['HELD', 'PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] as const;

type CourtWithRules = Court & { availability: CourtAvailability[]; priceRules: PriceRule[] };

export function priceForSlot(court: CourtWithRules, globalRules: PriceRule[], dow: number, minute: number): number {
  const applicable = [...court.priceRules, ...globalRules]
    .filter((r) => r.isActive && minute >= r.startMinute && minute < r.endMinute)
    .filter((r) => r.daysOfWeek.length === 0 || r.daysOfWeek.includes(dow))
    // Court-specific rules beat club-wide rules; then higher priority wins.
    .sort((a, b) => Number(!!b.courtId) - Number(!!a.courtId) || b.priority - a.priority);
  return applicable[0]?.rateBaisa ?? court.hourlyRateBaisa;
}

/** Hourly slot skeleton (no occupancy) for one court on one business date. */
export function scheduleFor(court: CourtWithRules, globalRules: PriceRule[], date: DateTime, slotMinutes: number) {
  const dow = date.weekday;
  const day = court.availability.find((a) => a.dayOfWeek === dow);
  if (!day || day.isClosed || day.closeMinute <= day.openMinute) return [];
  const out: Array<{ start: DateTime; end: DateTime; minute: number; price: number }> = [];
  for (let m = day.openMinute; m + slotMinutes <= day.closeMinute; m += slotMinutes) {
    const start = date.plus({ minutes: m });
    out.push({ start, end: start.plus({ minutes: slotMinutes }), minute: m, price: priceForSlot(court, globalRules, dow, m) });
  }
  return out;
}

export async function loadCourts(tx: Tx = prisma, courtId?: string) {
  const [courts, globalRules] = await Promise.all([
    tx.court.findMany({
      where: { isActive: true, ...(courtId ? { id: courtId } : {}) },
      include: { availability: true, priceRules: true },
      orderBy: { sortOrder: 'asc' },
    }),
    tx.priceRule.findMany({ where: { courtId: null, isActive: true } }),
  ]);
  return { courts, globalRules };
}

/**
 * Availability for a set of business dates. Occupancy is read from BookingSlot rows, the same
 * rows whose unique constraint guards inserts, so what we show matches what can be booked.
 */
export async function availabilityForDates(dates: string[], opts: { courtId?: string; tx?: Tx } = {}) {
  const tx = opts.tx ?? prisma;
  const booking = await getSetting('booking', tx);
  const { courts, globalRules } = await loadCourts(tx, opts.courtId);
  const now = nowInClub();
  const lastDay = now.startOf('day').plus({ days: booking.maxAdvanceDays });

  const skeleton = dates.flatMap((d) => {
    const date = businessDate(d);
    return courts.map((court) => ({ date: d, dt: date, court, slots: scheduleFor(court, globalRules, date, booking.slotMinutes) }));
  });
  const all = skeleton.flatMap((s) => s.slots);
  if (all.length === 0) return { courts, days: skeleton.map((s) => ({ date: s.date, courtId: s.court.id, slots: [] as Slot[] })) };

  const minStart = all.reduce((a, b) => (a.start < b.start ? a : b)).start.toJSDate();
  const maxEnd = all.reduce((a, b) => (a.end > b.end ? a : b)).end.toJSDate();

  const [occupied, closures] = await Promise.all([
    tx.bookingSlot.findMany({
      where: { courtId: { in: courts.map((c) => c.id) }, slotStart: { gte: minStart, lt: maxEnd } },
      select: { courtId: true, slotStart: true, booking: { select: { status: true, holdExpiresAt: true } } },
    }),
    tx.courtClosure.findMany({ where: { startsAt: { lt: maxEnd }, endsAt: { gt: minStart } } }),
  ]);
  const occ = new Map(occupied.map((o) => [`${o.courtId}|${o.slotStart.getTime()}`, o.booking]));
  const nowJs = now.toJSDate();

  const days = skeleton.map(({ date, dt, court, slots }) => ({
    date,
    courtId: court.id,
    slots: slots.map<Slot>((s) => {
      const startJs = s.start.toJSDate();
      const endJs = s.end.toJSDate();
      let status: SlotStatus = 'available';
      const b = occ.get(`${court.id}|${startJs.getTime()}`);
      if (startJs <= nowJs) status = 'past';
      else if (dt > lastDay) status = 'unavailable';
      else if (closures.some((c) => (!c.courtId || c.courtId === court.id) && c.startsAt < endJs && c.endsAt > startJs))
        status = 'unavailable';
      else if (b) {
        if (b.status === 'HELD') status = b.holdExpiresAt && b.holdExpiresAt > nowJs ? 'held' : 'available';
        else if ((BLOCKING_STATUSES as readonly string[]).includes(b.status)) status = 'reserved';
      }
      return {
        courtId: court.id,
        startAt: startJs.toISOString(),
        endAt: endJs.toISOString(),
        startLocal: s.start.setZone(CLUB_TZ).toFormat('HH:mm'),
        endLocal: s.end.setZone(CLUB_TZ).toFormat('HH:mm'),
        minuteOfDay: s.minute,
        priceBaisa: s.price,
        status,
      };
    }),
  }));
  return { courts, days };
}

export type DayState = 'open' | 'full' | 'closed' | 'past' | 'beyond';

/** Per-date summary used to enable/disable days in the booking calendar. */
export async function calendarSummary(from: string, to: string, courtId?: string) {
  const start = businessDate(from);
  const end = businessDate(to);
  const span = Math.min(62, Math.max(0, Math.round(end.diff(start, 'days').days)));
  const dates = Array.from({ length: span + 1 }, (_, i) => start.plus({ days: i }).toISODate()!);
  const { days } = await availabilityForDates(dates, { courtId });
  const booking = await getSetting('booking');
  const today = nowInClub().startOf('day');
  const lastDay = today.plus({ days: booking.maxAdvanceDays });

  return dates.map((date) => {
    const dt = businessDate(date);
    const slots = days.filter((d) => d.date === date).flatMap((d) => d.slots);
    let state: DayState;
    if (dt < today) state = 'past';
    else if (dt > lastDay) state = 'beyond';
    else if (slots.length === 0) state = 'closed';
    else if (slots.some((s) => s.status === 'available')) state = 'open';
    else if (slots.every((s) => s.status === 'past' || s.status === 'unavailable')) state = 'closed';
    else state = 'full';
    return { date, state, available: slots.filter((s) => s.status === 'available').length };
  });
}
