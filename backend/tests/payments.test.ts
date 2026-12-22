import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/common/prisma.js';
import { thawani } from '../src/modules/payments/provider.js';
import { applyPaymentEvent } from '../src/modules/payments/payments.service.js';
import { expireStaleHolds } from '../src/modules/bookings/bookings.service.js';
import { expireUnpaidOrders } from '../src/modules/orders/orders.service.js';
import { clearSettingsCache } from '../src/modules/settings/settings.service.js';
import { client, futureDate, resetDb, seedCourt, slotsFor } from './helpers.js';

/** Pretend Thawani is configured; each checkout gets a unique provider reference. */
function fakeProvider() {
  let n = 0;
  vi.spyOn(thawani, 'isConfigured').mockReturnValue(true);
  return vi.spyOn(thawani, 'createCheckout').mockImplementation(async () => {
    n += 1;
    return { providerRef: `test-session-${n}-${randomUUID()}`, redirectUrl: 'https://pay.example/session' };
  });
}

async function setSetting(key: string, value: object) {
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  clearSettingsCache();
}

const guest = { name: 'Online Payer', phone: '+96891000100', players: 2 };

/** Create a real online booking through the API: hold → confirm (PENDING, awaiting payment). */
async function onlineBooking(courtId: string, slotIndex = 0) {
  const c = await client();
  const date = futureDate();
  const slots = await slotsFor(c, date, courtId);
  const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [slots[slotIndex].startAt] });
  const conf = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });
  expect(conf.status).toBe(201);
  const booking = await prisma.booking.findUniqueOrThrow({ where: { reference: conf.body.booking.reference } });
  const payment = await prisma.payment.findFirstOrThrow({ where: { bookingId: booking.id } });
  return { c, date, slots, booking, payment };
}

const paid = (providerRef: string) => ({ providerRef, status: 'PAID' as const, raw: {} });

async function seedProduct(stock = 5) {
  const cat = await prisma.productCategory.create({ data: { slug: 'gear', nameEn: 'Gear', nameAr: 'معدات' } });
  return prisma.product.create({
    data: {
      slug: 'grip', nameEn: 'Grip', nameAr: 'لفافة', categoryId: cat.id, basePriceBaisa: 2_000, status: 'ACTIVE',
      variants: { create: [{ sku: 'GR-1', inventory: { create: { quantity: stock } } }] },
    },
    include: { variants: true },
  });
}

async function onlineOrder(variantId: string, qty = 2) {
  const c = await client();
  await c.post('/api/cart/items').send({ variantId, quantity: qty });
  const res = await c.post('/api/orders').send({
    idempotencyKey: randomUUID(), name: 'Shopper', phone: '+96891000200', fulfillmentMethod: 'PICKUP', paymentMethod: 'ONLINE',
  });
  return { c, res };
}

describe('payment lifecycle', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('booking', { paymentMode: 'ONLINE' });
    await setSetting('store', { onlinePayment: true, payAtPickup: true });
  });
  afterEach(() => vi.restoreAllMocks());

  it('leaves fresh holds alone and expires only lapsed ones (UTC timestamps)', async () => {
    const courtId = (await seedCourt()).id;
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    expect(await expireStaleHolds()).toBe(0);
    await prisma.booking.update({ where: { id: hold.body.booking.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    expect(await expireStaleHolds()).toBe(1);
  });

  it('confirms a pending online booking when paid, and ignores the repeated webhook', async () => {
    fakeProvider();
    const { booking, payment } = await onlineBooking((await seedCourt()).id);
    expect(booking).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });
    expect(await applyPaymentEvent(paid(payment.providerRef!))).toBe('applied');
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', holdExpiresAt: null });
    expect(await applyPaymentEvent(paid(payment.providerRef!))).toBe('duplicate');
  });

  it('never lets the hold sweeper expire a booking that payment has confirmed', async () => {
    fakeProvider();
    const { booking, payment } = await onlineBooking((await seedCourt()).id);
    // The payment window lapses just as the payment arrives.
    await prisma.booking.update({ where: { id: booking.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    await applyPaymentEvent(paid(payment.providerRef!));
    expect(await expireStaleHolds()).toBe(0);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(await prisma.bookingSlot.count({ where: { bookingId: booking.id } })).toBe(1);
  });

  it('honours a late payment when the hours are still free', async () => {
    fakeProvider();
    const { booking, payment } = await onlineBooking((await seedCourt()).id);
    await prisma.booking.update({ where: { id: booking.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    expect(await expireStaleHolds()).toBe(1);
    expect(await applyPaymentEvent(paid(payment.providerRef!))).toBe('applied');
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(await prisma.bookingSlot.count({ where: { bookingId: booking.id } })).toBe(1);
  });

  it('flags a refund when a late payment arrives after the hours were rebooked', async () => {
    fakeProvider();
    const courtId = (await seedCourt()).id;
    const first = await onlineBooking(courtId);
    await prisma.booking.update({ where: { id: first.booking.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    await expireStaleHolds();
    const second = await onlineBooking(courtId); // someone else takes the same hour
    expect(second.booking.startAt.getTime()).toBe(first.booking.startAt.getTime());

    expect(await applyPaymentEvent(paid(first.payment.providerRef!))).toBe('refund_due');
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: first.booking.id } })).toMatchObject({ status: 'EXPIRED', paymentStatus: 'REFUND_DUE' });
    expect(await prisma.bookingSlot.count({ where: { bookingId: second.booking.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'payment.refund_due', entityId: first.booking.id } })).toBe(1);
  });

  it('flags a refund when a cancelled booking is paid, without reviving it', async () => {
    fakeProvider();
    const { booking, payment } = await onlineBooking((await seedCourt()).id);
    await prisma.booking.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } });
    await prisma.bookingSlot.deleteMany({ where: { bookingId: booking.id } });
    expect(await applyPaymentEvent(paid(payment.providerRef!))).toBe('refund_due');
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUND_DUE' });
  });

  it('rolls the booking back when the payment page cannot be opened', async () => {
    const checkout = fakeProvider();
    checkout.mockRejectedValueOnce(new Error('provider down'));
    const courtId = (await seedCourt()).id;
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const conf = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });
    expect(conf.status).toBe(502);
    expect(conf.body.error.code).toBe('PAYMENT_UNAVAILABLE');
    expect((await slotsFor(c, date, courtId))[0].status).toBe('available');
    // The customer can try again straight away.
    const retry = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    expect(retry.status).toBe(201);
  });

  it('cancels unpaid online orders after the payment window and returns stock and promo use', async () => {
    fakeProvider();
    const p = await seedProduct(5);
    const promo = await prisma.promotion.create({
      data: { nameEn: 'Ten', nameAr: 'عشرة', code: 'TEN', type: 'PERCENT', value: 10, scope: 'ORDER', isActive: true, maxUses: 5 },
    });
    const c = await client();
    await c.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 2 });
    const res = await c.post('/api/orders').send({
      idempotencyKey: randomUUID(), name: 'Shopper', phone: '+96891000200', fulfillmentMethod: 'PICKUP', paymentMethod: 'ONLINE', promoCode: 'TEN',
    });
    expect(res.status).toBe(201);
    expect((await prisma.inventory.findFirstOrThrow()).quantity).toBe(3);
    expect((await prisma.promotion.findUniqueOrThrow({ where: { id: promo.id } })).usedCount).toBe(1);

    await prisma.order.updateMany({ data: { paymentExpiresAt: new Date(Date.now() - 1000) } });
    expect(await expireUnpaidOrders()).toBe(1);
    expect(await prisma.order.findFirstOrThrow()).toMatchObject({ status: 'CANCELLED' });
    expect((await prisma.inventory.findFirstOrThrow()).quantity).toBe(5);
    expect((await prisma.promotion.findUniqueOrThrow({ where: { id: promo.id } })).usedCount).toBe(0);
  });

  it('flags a refund for a payment on a cancelled order instead of reviving it', async () => {
    fakeProvider();
    const p = await seedProduct(5);
    const { res } = await onlineOrder(p.variants[0].id, 2);
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: res.body.order.orderNumber } });
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    await prisma.order.update({ where: { id: order.id }, data: { paymentExpiresAt: new Date(Date.now() - 1000) } });
    await expireUnpaidOrders(); // cancelled, stock back to 5

    expect(await applyPaymentEvent(paid(payment.providerRef!))).toBe('refund_due');
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUND_DUE' });
    expect((await prisma.inventory.findFirstOrThrow()).quantity).toBe(5);
  });

  it('confirms a pending online order when paid', async () => {
    fakeProvider();
    const p = await seedProduct(5);
    const { res } = await onlineOrder(p.variants[0].id, 1);
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: res.body.order.orderNumber } });
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(await applyPaymentEvent(paid(payment.providerRef!))).toBe('applied');
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', paymentExpiresAt: null });
    expect(await expireUnpaidOrders()).toBe(0);
  });

  it('keeps the cart and restores stock when the order payment page cannot be opened', async () => {
    const checkout = fakeProvider();
    checkout.mockRejectedValueOnce(new Error('provider down'));
    const p = await seedProduct(5);
    const { c, res } = await onlineOrder(p.variants[0].id, 2);
    expect(res.status).toBe(502);
    expect((await prisma.inventory.findFirstOrThrow()).quantity).toBe(5);
    expect((await c.get('/api/cart')).body.cart.items[0].quantity).toBe(2);
  });

  it('flags a refund when staff cancel a paid booking', async () => {
    fakeProvider();
    const { booking, payment } = await onlineBooking((await seedCourt()).id);
    await applyPaymentEvent(paid(payment.providerRef!));
    const { setStatus } = await import('../src/modules/bookings/bookings.service.js');
    await setStatus(booking.id, 'CANCELLED', { note: 'Court maintenance' });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUND_DUE' });
  });
});
