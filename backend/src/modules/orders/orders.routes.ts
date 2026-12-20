import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../common/prisma.js';
import { noStore } from '../../common/http.js';
import { writeLimiter } from '../../common/security.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { resolveCart } from '../cart/cart.service.js';
import { PhoneSchema } from '../bookings/bookings.routes.js';
import { getAccessibleOrder, orderInclude, placeOrder, quote, serializeOrder } from './orders.service.js';
import { badRequest } from '../../common/errors.js';

export const ordersRouter = Router();
ordersRouter.use(noStore);

const CheckoutSchema = z.object({
  idempotencyKey: z.string().min(16).max(80),
  name: z.string().trim().min(2).max(80),
  phone: PhoneSchema,
  email: z.string().trim().toLowerCase().email().max(160).optional().or(z.literal('')).nullable(),
  fulfillmentMethod: z.enum(['PICKUP', 'DELIVERY']),
  addressLine: z.string().trim().max(250).optional().nullable(),
  city: z.string().trim().max(60).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  paymentMethod: z.enum(['CASH_ON_DELIVERY', 'PAY_AT_PICKUP', 'ONLINE']),
  promoCode: z.string().trim().max(40).optional().nullable(),
});

ordersRouter.post('/quote', async (req, res) => {
  const body = z
    .object({ fulfillmentMethod: z.enum(['PICKUP', 'DELIVERY']), promoCode: z.string().trim().max(40).optional().nullable() })
    .parse(req.body);
  const cart = await resolveCart(req, res, false);
  if (!cart || cart.items.length === 0) throw badRequest('CART_EMPTY', 'Your cart is empty');
  const q = await quote(cart, body);
  res.json({
    subtotalBaisa: q.subtotal,
    deliveryFeeBaisa: q.fee,
    discountBaisa: q.discountBaisa,
    totalBaisa: q.total,
    promotion: q.promotion && { code: q.promotion.code, nameEn: q.promotion.nameEn, nameAr: q.promotion.nameAr },
  });
});

ordersRouter.post('/', writeLimiter, async (req, res) => {
  const body = CheckoutSchema.parse(req.body);
  const cart = await resolveCart(req, res, false);
  const result = await placeOrder(cart, body, req.user?.id);
  res.status(result.duplicate ? 200 : 201).json(result);
});

ordersRouter.get('/my-orders', requireAuth, async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { customer: { userId: req.user!.id } },
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ orders: orders.map(serializeOrder) });
});

ordersRouter.get('/:orderNumber', async (req, res) => {
  const token = typeof req.query.t === 'string' ? req.query.t : undefined;
  const staff = req.user?.role === 'ADMIN' || req.user?.role === 'STAFF';
  const o = await getAccessibleOrder(String(req.params.orderNumber), { token, userId: req.user?.id, staff });
  res.json({ order: serializeOrder(o) });
});
