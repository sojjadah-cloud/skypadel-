import type { FulfillmentStatus, Prisma } from '@prisma/client';
import { prisma, type Tx } from '../../common/prisma.js';
import { HttpError, badRequest, conflict, notFound } from '../../common/errors.js';
import { orderNumber, randomToken, sha256, safeEqual } from '../../common/crypto.js';
import { env } from '../../config/env.js';
import { getSetting } from '../settings/settings.service.js';
import { deliveryFee, type CartFull } from '../cart/cart.service.js';
import { resolveDiscount, consumePromotion, releasePromotion } from '../promotions/promotions.service.js';
import { upsertCustomer } from '../bookings/bookings.service.js';
import { activeProvider } from '../payments/provider.js';

export const orderInclude = {
  items: true,
  customer: { select: { id: true, name: true, phone: true, email: true, userId: true } },
  promotion: { select: { id: true, code: true, nameEn: true, nameAr: true } },
  payments: { select: { id: true, provider: true, status: true, amountBaisa: true, createdAt: true } },
} satisfies Prisma.OrderInclude;
type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function serializeOrder(o: OrderFull) {
  const { accessTokenHash: _a, idempotencyKey: _i, ...rest } = o;
  return {
    ...rest,
    customer: { id: o.customer.id, name: o.contactName, phone: o.contactPhone, email: o.contactEmail },
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

export interface CheckoutInput {
  idempotencyKey: string;
  name: string;
  phone: string;
  email?: string | null;
  fulfillmentMethod: 'PICKUP' | 'DELIVERY';
  addressLine?: string | null;
  city?: string | null;
  notes?: string | null;
  paymentMethod: 'CASH_ON_DELIVERY' | 'PAY_AT_PICKUP' | 'ONLINE';
  promoCode?: string | null;
}

/** Price a cart for checkout. Used for the summary and again, authoritatively, inside the order transaction. */
export async function quote(cart: CartFull, input: Pick<CheckoutInput, 'fulfillmentMethod' | 'promoCode'>, tx: Tx = prisma) {
  const store = await getSetting('store', tx);
  const subtotal = cart.items.reduce((a, i) => a + (i.variant.priceBaisa ?? i.variant.product.basePriceBaisa) * i.quantity, 0);
  const fee = input.fulfillmentMethod === 'DELIVERY' ? deliveryFee(store, subtotal) : 0;
  const { promotion, discountBaisa } = await resolveDiscount('ORDER', subtotal, input.promoCode, tx);
  return { store, subtotal, fee, promotion, discountBaisa, total: subtotal - discountBaisa + fee };
}

export async function placeOrder(cart: CartFull | null, input: CheckoutInput, userId?: string | null) {
  const store = await getSetting('store');
  if (!store.enabled) throw badRequest('STORE_DISABLED', 'The store is currently closed');

  // A retried submission returns the order that was already created — but only to the same cart
  // or signed-in account. Anyone else holding the key learns nothing (no order data, no token).
  const existing = await prisma.order.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: orderInclude });
  if (existing) {
    const sameCart = !!cart && !!existing.idempotencyScope && existing.idempotencyScope === cart.id;
    const sameUser = !!userId && existing.customer?.userId === userId;
    if (!sameCart && !sameUser) throw conflict('IDEMPOTENCY_CONFLICT', 'This checkout was already submitted');
    const accessToken = randomToken();
    await prisma.order.update({ where: { id: existing.id }, data: { accessTokenHash: sha256(accessToken) } });
    return { order: serializeOrder(existing), accessToken, paymentUrl: null, duplicate: true };
  }

  if (!cart || cart.items.length === 0) throw badRequest('CART_EMPTY', 'Your cart is empty');
  if (input.fulfillmentMethod === 'PICKUP' && !store.pickupEnabled) throw badRequest('PICKUP_DISABLED', 'Pickup is not available');
  if (input.fulfillmentMethod === 'DELIVERY') {
    if (!store.deliveryEnabled) throw badRequest('DELIVERY_DISABLED', 'Delivery is not available');
    if (!input.addressLine || !input.city) throw badRequest('ADDRESS_REQUIRED', 'Delivery address and city are required');
    if (store.deliveryCities.length && !store.deliveryCities.some((c) => c.toLowerCase() === input.city!.trim().toLowerCase()))
      throw badRequest('CITY_NOT_SERVED', `We currently deliver to: ${store.deliveryCities.join(', ')}`);
  }
  const allowed =
    input.paymentMethod === 'ONLINE'
      ? store.onlinePayment && !!activeProvider()
      : input.paymentMethod === 'CASH_ON_DELIVERY'
        ? store.cashOnDelivery && input.fulfillmentMethod === 'DELIVERY'
        : store.payAtPickup && input.fulfillmentMethod === 'PICKUP';
  if (!allowed) throw badRequest('PAYMENT_METHOD_UNAVAILABLE', 'This payment method is not available for your order');

  const accessToken = randomToken();
  let order: OrderFull;
  try {
    order = await prisma.$transaction(async (tx) => {
      const q = await quote(cart, input, tx);
      for (const item of cart.items) {
        const v = item.variant;
        if (!v.isActive || v.product.status !== 'ACTIVE') throw conflict('ITEM_UNAVAILABLE', `${v.product.nameEn} is no longer available`);
        // Atomic conditional decrement: never sells stock that is not there, even under concurrency.
        const n = await tx.$executeRaw`
          UPDATE "Inventory" SET quantity = quantity - ${item.quantity}, "updatedAt" = (now() AT TIME ZONE 'UTC')
          WHERE "variantId" = ${v.id} AND quantity >= ${item.quantity}`;
        if (n !== 1) throw conflict('OUT_OF_STOCK', `Not enough stock for ${v.product.nameEn}${v.size ? ` (${v.size})` : ''}`, { variantId: v.id });
      }
      if (q.promotion) await consumePromotion(tx, q.promotion.id);
      const customer = await upsertCustomer(tx, { name: input.name, phone: input.phone, email: input.email, userId });

      let number = orderNumber();
      while (await tx.order.findUnique({ where: { orderNumber: number }, select: { id: true } })) number = orderNumber();

      const created = await tx.order.create({
        data: {
          orderNumber: number,
          customerId: customer.id,
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentMethod === 'ONLINE' ? 'PENDING' : 'UNPAID',
          paymentExpiresAt: input.paymentMethod === 'ONLINE' ? new Date(Date.now() + ORDER_PAYMENT_WINDOW_MIN * 60_000) : null,
          fulfillmentMethod: input.fulfillmentMethod,
          contactName: input.name,
          contactPhone: input.phone,
          contactEmail: input.email || null,
          addressLine: input.fulfillmentMethod === 'DELIVERY' ? input.addressLine : null,
          city: input.fulfillmentMethod === 'DELIVERY' ? input.city : null,
          notes: input.notes || null,
          subtotalBaisa: q.subtotal,
          deliveryFeeBaisa: q.fee,
          discountBaisa: q.discountBaisa,
          totalBaisa: q.total,
          promotionId: q.promotion?.id ?? null,
          idempotencyKey: input.idempotencyKey,
          idempotencyScope: cart.id,
          accessTokenHash: sha256(accessToken),
          items: {
            create: cart.items.map((i) => {
              const unit = i.variant.priceBaisa ?? i.variant.product.basePriceBaisa;
              return {
                productId: i.variant.productId,
                variantId: i.variant.id,
                nameEn: i.variant.product.nameEn,
                nameAr: i.variant.product.nameAr,
                variantLabel: [i.variant.size, i.variant.color].filter(Boolean).join(' / ') || null,
                sku: i.variant.sku,
                unitPriceBaisa: unit,
                quantity: i.quantity,
                lineTotalBaisa: unit * i.quantity,
              };
            }),
          },
        },
        include: orderInclude,
      });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      return created;
    });
  } catch (err) {
    // Two identical submissions racing: the loser hits the idempotency unique index.
    const dup = await prisma.order.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: orderInclude });
    if (dup) {
      if (dup.idempotencyScope !== cart.id) throw conflict('IDEMPOTENCY_CONFLICT', 'This checkout was already submitted');
      return { order: serializeOrder(dup), accessToken: null, paymentUrl: null, duplicate: true };
    }
    throw err;
  }

  let paymentUrl: string | null = null;
  const provider = input.paymentMethod === 'ONLINE' ? activeProvider() : null;
  if (provider) {
    try {
      const session = await provider.createCheckout({
        kind: 'order',
        reference: order.orderNumber,
        amountBaisa: order.totalBaisa,
        description: `Order ${order.orderNumber}`,
        customerName: input.name,
        customerPhone: input.phone,
        successUrl: `${env.PUBLIC_SITE_URL}/orders/${order.orderNumber}?t=${accessToken}&paid=1`,
        cancelUrl: `${env.PUBLIC_SITE_URL}/orders/${order.orderNumber}?t=${accessToken}&paid=0`,
      });
      await prisma.payment.create({
        data: { orderId: order.id, provider: provider.id, providerRef: session.providerRef, amountBaisa: order.totalBaisa },
      });
      paymentUrl = session.redirectUrl;
    } catch (err) {
      // The payment page could not be opened: cancel the order (stock and promotion use return)
      // and put the items back in the cart so the customer can simply try again.
      console.error(`[payments] checkout failed for order ${order.orderNumber}`, err);
      await prisma.$transaction(async (tx) => {
        await updateOrderStatus(order.id, 'CANCELLED', { tx });
        await tx.order.update({ where: { id: order.id }, data: { idempotencyKey: `${order.idempotencyKey}:failed:${order.id}` } });
        for (const item of order.items) {
          if (!item.variantId) continue;
          await tx.cartItem.upsert({
            where: { cartId_variantId: { cartId: cart!.id, variantId: item.variantId } },
            create: { cartId: cart!.id, variantId: item.variantId, quantity: item.quantity },
            update: { quantity: item.quantity },
          });
        }
      });
      throw new HttpError(502, 'PAYMENT_UNAVAILABLE', 'Online payment is temporarily unavailable. Your cart has been kept — please try again in a few minutes.');
    }
  }
  return { order: serializeOrder(order), accessToken, paymentUrl, duplicate: false };
}

export async function getAccessibleOrder(number: string, ctx: { token?: string; userId?: string; staff?: boolean }) {
  const o = await prisma.order.findUnique({ where: { orderNumber: number }, include: orderInclude });
  if (!o) throw notFound('Order');
  const tokenOk = !!ctx.token && !!o.accessTokenHash && safeEqual(o.accessTokenHash, sha256(ctx.token));
  const ownerOk = !!ctx.userId && o.customer.userId === ctx.userId;
  if (!tokenOk && !ownerOk && !ctx.staff) throw notFound('Order');
  return o;
}

const ORDER_FLOW: Record<FulfillmentStatus, FulfillmentStatus[]> = {
  PENDING: ['CONFIRMED', 'PROCESSING', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  PROCESSING: ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_PICKUP: ['COMPLETED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** How long an online order may stay unpaid before it is cancelled and its stock returned. */
export const ORDER_PAYMENT_WINDOW_MIN = 30;

/**
 * Change fulfilment status. Cancelling returns the items to stock, gives back an unpaid order's
 * promotion use, and flags a paid order for refund.
 */
export async function updateOrderStatus(id: string, to: FulfillmentStatus, opts: { tx?: Tx } = {}) {
  const run = async (tx: Tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
    const o = await tx.order.findUnique({ where: { id }, include: { items: true } });
    if (!o) throw notFound('Order');
    if (o.status === to) return o;
    if (!ORDER_FLOW[o.status].includes(to)) throw badRequest('INVALID_TRANSITION', `Cannot move order from ${o.status} to ${to}`);
    if (to === 'CANCELLED') {
      for (const item of o.items) {
        if (item.variantId)
          await tx.inventory.updateMany({ where: { variantId: item.variantId }, data: { quantity: { increment: item.quantity } } });
      }
      if (o.promotionId && o.paymentStatus !== 'PAID') await releasePromotion(tx, o.promotionId);
    }
    return tx.order.update({
      where: { id },
      data: {
        status: to,
        ...(to === 'CANCELLED' && o.paymentStatus === 'PAID' ? { paymentStatus: 'REFUND_DUE' as const } : {}),
        ...(to === 'CANCELLED' ? { paymentExpiresAt: null } : {}),
      },
    });
  };
  return opts.tx ? run(opts.tx) : prisma.$transaction(run);
}

/** Cancel online orders whose payment window has passed (stock goes back on sale). Race-safe. */
export async function expireUnpaidOrders() {
  const due = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Order"
    WHERE "paymentMethod" = 'ONLINE' AND status = 'PENDING' AND "paymentStatus" IN ('PENDING', 'FAILED')
      AND "paymentExpiresAt" < (now() AT TIME ZONE 'UTC')
    LIMIT 100`;
  let n = 0;
  for (const { id } of due) {
    const done = await prisma.$transaction(async (tx) => {
      // Re-check under the row lock: a payment webhook may have just confirmed it.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Order" WHERE id = ${id} AND status = 'PENDING' AND "paymentStatus" IN ('PENDING', 'FAILED')
          AND "paymentExpiresAt" < (now() AT TIME ZONE 'UTC') FOR UPDATE SKIP LOCKED`;
      if (!locked.length) return false;
      await updateOrderStatus(id, 'CANCELLED', { tx });
      return true;
    });
    if (done) n++;
  }
  return n;
}
