import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../common/prisma.js';
import { CSRF_COOKIE, noStore } from '../../common/http.js';
import { holdLimiter, writeLimiter } from '../../common/security.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { availabilityForDates, calendarSummary } from '../courts/availability.service.js';
import { getSetting } from '../settings/settings.service.js';
import {
  bookingInclude,
  cancelByCustomer,
  confirmHold,
  createHold,
  getAccessibleBooking,
  quoteHold,
  releaseHold,
  serializeBooking,
} from './bookings.service.js';

export const bookingsRouter = Router();
bookingsRouter.use(noStore);

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{7,16}$/, 'Enter a valid phone number')
  .transform((p) => p.replace(/\s+/g, ''));

bookingsRouter.get('/availability', async (req, res) => {
  const q = z.object({ date: DateStr, courtId: z.string().optional() }).parse(req.query);
  const { courts, days } = await availabilityForDates([q.date], { courtId: q.courtId });
  res.json({
    date: q.date,
    courts: courts.map((c) => ({
      id: c.id,
      slug: c.slug,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      slots: days.find((d) => d.courtId === c.id)?.slots ?? [],
    })),
  });
});

bookingsRouter.get('/calendar', async (req, res) => {
  const q = z.object({ from: DateStr, to: DateStr, courtId: z.string().optional() }).parse(req.query);
  res.json({ days: await calendarSummary(q.from, q.to, q.courtId) });
});

const HoldSchema = z.object({
  courtId: z.string().min(1),
  date: DateStr,
  startTimes: z.array(z.string().datetime()).min(1).max(6),
});

bookingsRouter.post('/holds', holdLimiter, async (req, res) => {
  const body = HoldSchema.parse(req.body);
  // The CSRF cookie identifies the browser; together with the IP it caps concurrent holds.
  res.status(201).json(await createHold(body, { key: req.cookies?.[CSRF_COOKIE] ?? null, ip: req.ip ?? null }));
});

const HoldAuth = z.object({ holdToken: z.string().min(20) });

bookingsRouter.post('/holds/:id/quote', async (req, res) => {
  const body = HoldAuth.extend({ promoCode: z.string().trim().max(40).optional().nullable() }).parse(req.body);
  res.json(await quoteHold(String(req.params.id), body.holdToken, body.promoCode || null));
});

bookingsRouter.delete('/holds/:id', async (req, res) => {
  const body = HoldAuth.parse(req.body);
  await releaseHold(String(req.params.id), body.holdToken);
  res.status(204).end();
});

const ConfirmSchema = z.object({
  holdId: z.string().min(1),
  holdToken: z.string().min(20),
  name: z.string().trim().min(2).max(80),
  phone: PhoneSchema,
  email: z.string().trim().toLowerCase().email().max(160).optional().or(z.literal('')).nullable(),
  players: z.number().int().min(1).max(8),
  notes: z.string().trim().max(500).optional().nullable(),
  promoCode: z.string().trim().max(40).optional().nullable(),
});

bookingsRouter.post('/', writeLimiter, async (req, res) => {
  const body = ConfirmSchema.parse(req.body);
  res.status(201).json(await confirmHold(body, req.user?.id));
});

bookingsRouter.get('/my-bookings', requireAuth, async (req, res) => {
  const settings = await getSetting('booking');
  const rows = await prisma.booking.findMany({
    where: { customer: { userId: req.user!.id }, status: { notIn: ['HELD', 'EXPIRED'] } },
    include: bookingInclude,
    orderBy: { startAt: 'desc' },
    take: 100,
  });
  res.json({ bookings: rows.map((b) => serializeBooking(b, settings.cancellationCutoffHours)) });
});

const isStaff = (role?: string) => role === 'ADMIN' || role === 'STAFF';

bookingsRouter.get('/:reference', async (req, res) => {
  const token = typeof req.query.t === 'string' ? req.query.t : undefined;
  const b = await getAccessibleBooking(String(req.params.reference), { token, userId: req.user?.id, staff: isStaff(req.user?.role) });
  const settings = await getSetting('booking');
  res.json({ booking: serializeBooking(b, settings.cancellationCutoffHours), policy: settings.policy, cutoffHours: settings.cancellationCutoffHours });
});

bookingsRouter.patch('/:reference/cancel', writeLimiter, async (req, res) => {
  const body = z.object({ token: z.string().optional(), reason: z.string().trim().max(300).optional() }).parse(req.body ?? {});
  const b = await getAccessibleBooking(String(req.params.reference), { token: body.token, userId: req.user?.id });
  await cancelByCustomer(b, body.reason, req.user?.id);
  const fresh = await prisma.booking.findUniqueOrThrow({ where: { id: b.id }, include: bookingInclude });
  res.json({ booking: serializeBooking(fresh, 0) });
});
