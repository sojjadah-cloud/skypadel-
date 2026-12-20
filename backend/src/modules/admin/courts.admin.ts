import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../common/prisma.js';
import { audit } from '../../common/audit.js';
import { badRequest } from '../../common/errors.js';
import { requireAdmin } from '../auth/auth.middleware.js';

export const courtsAdmin = Router();

const Slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/, 'Use lowercase letters, numbers and dashes');

const CourtSchema = z.object({
  slug: Slug,
  nameEn: z.string().trim().min(1).max(80),
  nameAr: z.string().trim().min(1).max(80),
  descriptionEn: z.string().trim().max(500).nullable().optional(),
  descriptionAr: z.string().trim().max(500).nullable().optional(),
  hourlyRateBaisa: z.number().int().min(0).max(1_000_000),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

courtsAdmin.get('/', async (_req, res) => {
  const courts = await prisma.court.findMany({
    orderBy: { sortOrder: 'asc' },
    include: { availability: { orderBy: { dayOfWeek: 'asc' } }, priceRules: true, closures: { where: { endsAt: { gt: new Date() } } } },
  });
  const [globalRules, globalClosures] = await Promise.all([
    prisma.priceRule.findMany({ where: { courtId: null } }),
    prisma.courtClosure.findMany({ where: { courtId: null, endsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } }),
  ]);
  res.json({ courts, globalRules, globalClosures });
});

courtsAdmin.post('/', requireAdmin, async (req, res) => {
  const body = CourtSchema.parse(req.body);
  // New courts start with the same weekly hours as the first existing court (or closed).
  const template = await prisma.courtAvailability.findMany({ where: { court: { sortOrder: { gte: -1 } } }, distinct: ['dayOfWeek'] });
  const court = await prisma.court.create({
    data: {
      ...body,
      availability: {
        create: [1, 2, 3, 4, 5, 6, 7].map((d) => {
          const t = template.find((x) => x.dayOfWeek === d);
          return { dayOfWeek: d, openMinute: t?.openMinute ?? 960, closeMinute: t?.closeMinute ?? 1560, isClosed: t?.isClosed ?? true };
        }),
      },
    },
  });
  await audit(req, 'court.create', 'Court', court.id, body);
  res.status(201).json({ court });
});

courtsAdmin.patch('/:id', requireAdmin, async (req, res) => {
  const body = CourtSchema.partial().parse(req.body);
  const court = await prisma.court.update({ where: { id: String(req.params.id) }, data: body });
  await audit(req, 'court.update', 'Court', court.id, body);
  res.json({ court });
});

const HoursSchema = z.object({
  days: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(1).max(7),
        openMinute: z.number().int().min(0).max(1440),
        closeMinute: z.number().int().min(60).max(2880),
        isClosed: z.boolean(),
      }),
    )
    .length(7),
  applyToAll: z.boolean().default(false),
});

/** Weekly hours. closeMinute may exceed 1440 for hours past midnight (e.g. 1560 = 02:00 next day). */
courtsAdmin.put('/:id/hours', requireAdmin, async (req, res) => {
  const body = HoursSchema.parse(req.body);
  for (const d of body.days) {
    if (!d.isClosed && d.closeMinute <= d.openMinute) throw badRequest('INVALID_HOURS', 'Closing time must be after opening time');
    if (d.closeMinute - d.openMinute > 24 * 60) throw badRequest('INVALID_HOURS', 'A day cannot be longer than 24 hours');
    if ((d.openMinute % 60) || (d.closeMinute % 60)) throw badRequest('INVALID_HOURS', 'Hours must start on the hour');
  }
  const courtIds = body.applyToAll ? (await prisma.court.findMany({ select: { id: true } })).map((c) => c.id) : [String(req.params.id)];
  await prisma.$transaction(
    courtIds.flatMap((courtId) =>
      body.days.map((d) =>
        prisma.courtAvailability.upsert({
          where: { courtId_dayOfWeek: { courtId, dayOfWeek: d.dayOfWeek } },
          create: { courtId, ...d },
          update: d,
        }),
      ),
    ),
  );
  await audit(req, 'court.hours', 'Court', String(req.params.id), { ...body });
  res.json({ ok: true });
});

const ClosureSchema = z.object({
  courtId: z.string().nullable(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  reason: z.string().trim().max(200).nullable().optional(),
});

courtsAdmin.post('/closures', requireAdmin, async (req, res) => {
  const body = ClosureSchema.parse(req.body);
  if (new Date(body.endsAt) <= new Date(body.startsAt)) throw badRequest('INVALID_RANGE', 'End must be after start');
  const closure = await prisma.courtClosure.create({ data: { ...body, startsAt: new Date(body.startsAt), endsAt: new Date(body.endsAt) } });
  await audit(req, 'closure.create', 'CourtClosure', closure.id, body);
  res.status(201).json({ closure });
});

courtsAdmin.delete('/closures/:id', requireAdmin, async (req, res) => {
  await prisma.courtClosure.delete({ where: { id: String(req.params.id) } });
  await audit(req, 'closure.delete', 'CourtClosure', String(req.params.id));
  res.status(204).end();
});

const RuleSchema = z.object({
  courtId: z.string().nullable(),
  label: z.string().trim().min(1).max(60),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).max(7),
  startMinute: z.number().int().min(0).max(2880),
  endMinute: z.number().int().min(0).max(2880),
  rateBaisa: z.number().int().min(0).max(1_000_000),
  isActive: z.boolean().default(true),
  priority: z.number().int().default(0),
});

courtsAdmin.post('/price-rules', requireAdmin, async (req, res) => {
  const body = RuleSchema.parse(req.body);
  if (body.endMinute <= body.startMinute) throw badRequest('INVALID_RANGE', 'End must be after start');
  const rule = await prisma.priceRule.create({ data: body });
  await audit(req, 'price-rule.create', 'PriceRule', rule.id, body);
  res.status(201).json({ rule });
});

courtsAdmin.patch('/price-rules/:id', requireAdmin, async (req, res) => {
  const body = RuleSchema.partial().parse(req.body);
  const rule = await prisma.priceRule.update({ where: { id: String(req.params.id) }, data: body });
  await audit(req, 'price-rule.update', 'PriceRule', rule.id, body);
  res.json({ rule });
});

courtsAdmin.delete('/price-rules/:id', requireAdmin, async (req, res) => {
  await prisma.priceRule.delete({ where: { id: String(req.params.id) } });
  await audit(req, 'price-rule.delete', 'PriceRule', String(req.params.id));
  res.status(204).end();
});
