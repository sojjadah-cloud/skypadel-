import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { audit } from '../../common/audit.js';
import { PaginationSchema, paginate } from '../../common/http.js';
import { businessDate, CLUB_TZ } from '../../common/time.js';
import { notFound } from '../../common/errors.js';
import { getSetting } from '../settings/settings.service.js';
import { PhoneSchema } from '../bookings/bookings.routes.js';
import { adminCreate, adminReschedule, bookingInclude, serializeBooking, setStatus } from '../bookings/bookings.service.js';

export const bookingsAdmin = Router();

const STATUSES = ['HELD', 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'EXPIRED'] as const;
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

bookingsAdmin.get('/', async (req, res) => {
  const q = PaginationSchema.extend({
    q: z.string().trim().max(80).optional(),
    status: z.enum(STATUSES).optional(),
    from: DateStr.optional(),
    to: DateStr.optional(),
    courtId: z.string().optional(),
    sort: z.enum(['startAt', '-startAt', '-createdAt']).default('-startAt'),
  }).parse(req.query);

  const where: Prisma.BookingWhereInput = {
    ...(q.status ? { status: q.status } : { status: { notIn: ['HELD', 'EXPIRED'] } }),
    ...(q.courtId ? { courtId: q.courtId } : {}),
    ...(q.from || q.to
      ? {
          startAt: {
            // Business days run 06:00 → 06:00 so late-night hours stay with their evening.
            ...(q.from ? { gte: businessDate(q.from).plus({ hours: 6 }).toJSDate() } : {}),
            ...(q.to ? { lt: businessDate(q.to).plus({ days: 1, hours: 6 }).toJSDate() } : {}),
          },
        }
      : {}),
    ...(q.q
      ? {
          OR: [
            { reference: { contains: q.q, mode: 'insensitive' } },
            { customer: { name: { contains: q.q, mode: 'insensitive' } } },
            { customer: { phone: { contains: q.q.replace(/\s+/g, '') } } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.BookingOrderByWithRelationInput =
    q.sort === 'startAt' ? { startAt: 'asc' } : q.sort === '-createdAt' ? { createdAt: 'desc' } : { startAt: 'desc' };
  const [rows, total] = await Promise.all([
    prisma.booking.findMany({ where, include: bookingInclude, orderBy, ...paginate(q) }),
    prisma.booking.count({ where }),
  ]);
  res.json({ bookings: rows.map((b) => serializeBooking(b)), total, page: q.page, pageSize: q.pageSize, timezone: CLUB_TZ });
});

bookingsAdmin.get('/:id', async (req, res) => {
  const b = await prisma.booking.findUnique({
    where: { id: String(req.params.id) },
    include: {
      ...bookingInclude,
      history: { orderBy: { createdAt: 'asc' }, include: { changedBy: { select: { name: true } } } },
      payments: true,
    },
  });
  if (!b) throw notFound('Booking');
  const settings = await getSetting('booking');
  res.json({ booking: { ...serializeBooking(b, settings.cancellationCutoffHours), history: b.history, payments: b.payments } });
});

const CreateSchema = z.object({
  courtId: z.string().min(1),
  date: DateStr,
  startTimes: z.array(z.string().datetime()).min(1).max(12),
  name: z.string().trim().min(2).max(80),
  phone: PhoneSchema,
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  players: z.number().int().min(1).max(8),
  notes: z.string().trim().max(500).optional().nullable(),
  status: z.enum(['PENDING', 'CONFIRMED']).optional(),
  priceOverrideBaisa: z.number().int().min(0).max(1_000_000).optional().nullable(),
  paymentStatus: z.enum(['UNPAID', 'PAID']).optional(),
  override: z.boolean().optional(),
});

bookingsAdmin.post('/', async (req, res) => {
  const body = CreateSchema.parse(req.body);
  // Only admins may override opening hours / closures.
  if (body.override && req.user!.role !== 'ADMIN') body.override = false;
  const booking = await adminCreate(body, req.user!.id);
  await audit(req, 'booking.create', 'Booking', booking.id, { reference: booking.reference, override: !!body.override });
  res.status(201).json({ booking });
});

const PatchSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']).optional(),
  statusNote: z.string().trim().max(300).optional(),
  paymentStatus: z.enum(['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUND_DUE', 'REFUNDED']).optional(),
  players: z.number().int().min(1).max(8).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  reschedule: z
    .object({ courtId: z.string().min(1), date: DateStr, startTimes: z.array(z.string().datetime()).min(1).max(12), override: z.boolean().optional() })
    .optional(),
});

bookingsAdmin.patch('/:id', async (req, res) => {
  const body = PatchSchema.parse(req.body);
  const id = String(req.params.id);
  const before = await prisma.booking.findUnique({ where: { id } });
  if (!before) throw notFound('Booking');

  if (body.reschedule) {
    const override = body.reschedule.override && req.user!.role === 'ADMIN';
    await adminReschedule(id, { ...body.reschedule, override }, req.user!.id);
  }
  if (body.status) await setStatus(id, body.status, { by: req.user!.id, note: body.statusNote, override: req.user!.role === 'ADMIN' });
  if (body.paymentStatus || body.players !== undefined || body.notes !== undefined) {
    await prisma.booking.update({
      where: { id },
      data: {
        ...(body.paymentStatus ? { paymentStatus: body.paymentStatus } : {}),
        ...(body.players !== undefined ? { players: body.players } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });
  }
  await audit(req, 'booking.update', 'Booking', id, {
    reference: before.reference,
    changes: body,
    before: { status: before.status, paymentStatus: before.paymentStatus, startAt: before.startAt.toISOString(), courtId: before.courtId },
  });
  const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include: bookingInclude });
  res.json({ booking: serializeBooking(b) });
});
