import { mailer } from '../../common/mailer.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { audit } from '../../common/audit.js';
import { badRequest, notFound } from '../../common/errors.js';
import { PaginationSchema, paginate } from '../../common/http.js';
import { requireAdmin } from '../auth/auth.middleware.js';
import { hashPassword } from '../auth/auth.routes.js';
import { orderInclude, serializeOrder, updateOrderStatus } from '../orders/orders.service.js';
import { getSetting, setSetting } from '../settings/settings.service.js';
import { SETTINGS, type SettingKey } from '../settings/settings.schema.js';
import { activeProvider } from '../payments/provider.js';

// ─────────────── Orders ───────────────
export const ordersAdmin = Router();

const FULFILMENT = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'COMPLETED', 'CANCELLED'] as const;

ordersAdmin.get('/', async (req, res) => {
  const q = PaginationSchema.extend({
    q: z.string().trim().max(80).optional(),
    status: z.enum(FULFILMENT).optional(),
    paymentStatus: z.enum(['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUND_DUE', 'REFUNDED']).optional(),
  }).parse(req.query);
  const where: Prisma.OrderWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.paymentStatus ? { paymentStatus: q.paymentStatus } : {}),
    ...(q.q
      ? { OR: [{ orderNumber: { contains: q.q, mode: 'insensitive' } }, { contactName: { contains: q.q, mode: 'insensitive' } }, { contactPhone: { contains: q.q } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: 'desc' }, ...paginate(q) }),
    prisma.order.count({ where }),
  ]);
  res.json({ orders: rows.map(serializeOrder), total, page: q.page, pageSize: q.pageSize });
});

ordersAdmin.get('/:id', async (req, res) => {
  const o = await prisma.order.findUnique({ where: { id: String(req.params.id) }, include: orderInclude });
  if (!o) throw notFound('Order');
  const history = await prisma.order.findMany({
    where: { customerId: o.customerId, id: { not: o.id } },
    select: { id: true, orderNumber: true, totalBaisa: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
  res.json({ order: serializeOrder(o), customerHistory: history });
});

ordersAdmin.patch('/:id/status', async (req, res) => {
  const body = z
    .object({ status: z.enum(FULFILMENT).optional(), paymentStatus: z.enum(['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUND_DUE', 'REFUNDED']).optional() })
    .parse(req.body);
  const before = await prisma.order.findUnique({ where: { id: String(req.params.id) } });
  if (!before) throw notFound('Order');
  if (body.status) await updateOrderStatus(String(req.params.id), body.status);
  if (body.paymentStatus) await prisma.order.update({ where: { id: String(req.params.id) }, data: { paymentStatus: body.paymentStatus } });
  await audit(req, 'order.status', 'Order', String(req.params.id), { orderNumber: before.orderNumber, from: { status: before.status, paymentStatus: before.paymentStatus }, to: body });
  const o = await prisma.order.findUniqueOrThrow({ where: { id: String(req.params.id) }, include: orderInclude });
  res.json({ order: serializeOrder(o) });
});

// ─────────────── Promotions ───────────────
export const promotionsAdmin = Router();
promotionsAdmin.use(requireAdmin);

const PromoSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/).nullable().optional().or(z.literal('')),
  nameEn: z.string().trim().min(1).max(80),
  nameAr: z.string().trim().min(1).max(80),
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.number().int().min(1).max(10_000_000),
  scope: z.enum(['BOOKING', 'ORDER', 'ALL']),
  minAmountBaisa: z.number().int().min(0).default(0),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  maxUses: z.number().int().min(1).nullable().optional(),
  isActive: z.boolean().default(true),
});
const promoData = (b: Partial<z.infer<typeof PromoSchema>>) => {
  if (b.type === 'PERCENT' && b.value !== undefined && b.value > 100) throw badRequest('INVALID_PERCENT', 'Percent cannot exceed 100');
  return {
    ...b,
    ...(b.code !== undefined ? { code: b.code || null } : {}),
    ...(b.startsAt !== undefined ? { startsAt: b.startsAt ? new Date(b.startsAt) : null } : {}),
    ...(b.endsAt !== undefined ? { endsAt: b.endsAt ? new Date(b.endsAt) : null } : {}),
  };
};

promotionsAdmin.get('/', async (_req, res) => {
  res.json({ promotions: await prisma.promotion.findMany({ orderBy: { createdAt: 'desc' } }) });
});
promotionsAdmin.post('/', async (req, res) => {
  const body = PromoSchema.parse(req.body);
  const p = await prisma.promotion.create({ data: promoData(body) as Prisma.PromotionCreateInput });
  await audit(req, 'promotion.create', 'Promotion', p.id, body);
  res.status(201).json({ promotion: p });
});
promotionsAdmin.patch('/:id', async (req, res) => {
  const body = PromoSchema.partial().parse(req.body);
  const p = await prisma.promotion.update({ where: { id: String(req.params.id) }, data: promoData(body) });
  await audit(req, 'promotion.update', 'Promotion', p.id, body);
  res.json({ promotion: p });
});
promotionsAdmin.delete('/:id', async (req, res) => {
  const used = await prisma.promotion.findUnique({ where: { id: String(req.params.id) }, include: { _count: { select: { bookings: true, orders: true } } } });
  if (!used) throw notFound('Promotion');
  if (used._count.bookings + used._count.orders > 0) {
    await prisma.promotion.update({ where: { id: used.id }, data: { isActive: false } });
  } else {
    await prisma.promotion.delete({ where: { id: used.id } });
  }
  await audit(req, 'promotion.delete', 'Promotion', String(req.params.id));
  res.status(204).end();
});

// ─────────────── Settings ───────────────
export const settingsAdmin = Router();

settingsAdmin.get('/', async (_req, res) => {
  const keys = Object.keys(SETTINGS) as SettingKey[];
  const values = await Promise.all(keys.map((k) => getSetting(k)));
  res.json({
    settings: Object.fromEntries(keys.map((k, i) => [k, values[i]])),
    integrations: { onlinePayment: { provider: 'thawani', configured: !!activeProvider() }, email: { configured: mailer.configured } },
  });
});

settingsAdmin.put('/:key', requireAdmin, async (req, res) => {
  const key = z.enum(Object.keys(SETTINGS) as [SettingKey, ...SettingKey[]]).parse(String(req.params.key));
  if (key === 'booking' && req.body?.paymentMode === 'ONLINE' && !activeProvider())
    throw badRequest('PAYMENT_NOT_CONFIGURED', 'Configure the payment provider keys on the server before enabling online payment');
  if (key === 'store' && req.body?.onlinePayment && !activeProvider())
    throw badRequest('PAYMENT_NOT_CONFIGURED', 'Configure the payment provider keys on the server before enabling online payment');
  const value = await setSetting(key, req.body);
  await audit(req, 'settings.update', 'Setting', key, value as object);
  res.json({ value });
});

// ─────────────── Customers ───────────────
export const customersAdmin = Router();

customersAdmin.get('/', async (req, res) => {
  const q = PaginationSchema.extend({ q: z.string().trim().max(80).optional() }).parse(req.query);
  const where: Prisma.CustomerWhereInput = q.q
    ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }, { email: { contains: q.q, mode: 'insensitive' } }] }
    : {};
  const [rows, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      include: { _count: { select: { bookings: true, orders: true } }, user: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      ...paginate(q),
    }),
    prisma.customer.count({ where }),
  ]);
  res.json({ customers: rows, total, page: q.page, pageSize: q.pageSize });
});

// ─────────────── Users & roles (admin only) ───────────────
export const usersAdmin = Router();
usersAdmin.use(requireAdmin);

const userSelect = { id: true, email: true, name: true, phone: true, role: true, isActive: true, createdAt: true } as const;

usersAdmin.get('/', async (req, res) => {
  const q = PaginationSchema.extend({ q: z.string().trim().max(80).optional(), role: z.enum(['ADMIN', 'STAFF', 'CUSTOMER']).optional() }).parse(req.query);
  const where: Prisma.UserWhereInput = {
    ...(q.role ? { role: q.role } : {}),
    ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }] } : {}),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, select: userSelect, orderBy: { createdAt: 'desc' }, ...paginate(q) }),
    prisma.user.count({ where }),
  ]);
  res.json({ users, total, page: q.page, pageSize: q.pageSize });
});

usersAdmin.post('/', async (req, res) => {
  const body = z
    .object({
      name: z.string().trim().min(2).max(80),
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(10).max(128),
      role: z.enum(['ADMIN', 'STAFF']),
    })
    .parse(req.body);
  const user = await prisma.user.create({
    data: { name: body.name, email: body.email, role: body.role, passwordHash: await hashPassword(body.password) },
    select: userSelect,
  });
  await audit(req, 'user.create', 'User', user.id, { email: user.email, role: user.role });
  res.status(201).json({ user });
});

usersAdmin.patch('/:id', async (req, res) => {
  const body = z.object({ role: z.enum(['ADMIN', 'STAFF', 'CUSTOMER']).optional(), isActive: z.boolean().optional() }).parse(req.body);
  if (String(req.params.id) === req.user!.id && (body.role && body.role !== 'ADMIN' || body.isActive === false))
    throw badRequest('SELF_LOCKOUT', 'You cannot remove your own admin access');
  const user = await prisma.user.update({ where: { id: String(req.params.id) }, data: body, select: userSelect });
  if (body.isActive === false || body.role) await prisma.session.deleteMany({ where: { userId: user.id } });
  await audit(req, 'user.update', 'User', user.id, body);
  res.json({ user });
});

// ─────────────── Audit log (admin only) ───────────────
export const auditAdmin = Router();
auditAdmin.use(requireAdmin);

auditAdmin.get('/', async (req, res) => {
  const q = PaginationSchema.extend({ entity: z.string().max(40).optional() }).parse(req.query);
  const where = q.entity ? { entity: q.entity } : {};
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { actor: { select: { name: true, email: true } } }, orderBy: { createdAt: 'desc' }, ...paginate(q) }),
    prisma.auditLog.count({ where }),
  ]);
  res.json({ logs, total, page: q.page, pageSize: q.pageSize });
});
