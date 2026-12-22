import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/common/prisma.js';
import { client, createUser, futureDate, login, resetDb, seedCourt, slotsFor } from './helpers.js';

async function seedProduct(stock = 3) {
  const cat = await prisma.productCategory.create({ data: { slug: 'balls', nameEn: 'Balls', nameAr: 'كرات' } });
  return prisma.product.create({
    data: {
      slug: 'test-balls',
      nameEn: 'Test Balls',
      nameAr: 'كرات',
      categoryId: cat.id,
      basePriceBaisa: 3_500,
      status: 'ACTIVE',
      variants: { create: [{ sku: 'TB-1', inventory: { create: { quantity: stock } } }] },
    },
    include: { variants: true },
  });
}

const checkout = (key = randomUUID()) => ({
  idempotencyKey: key,
  name: 'Shopper',
  phone: '+96890000009',
  fulfillmentMethod: 'PICKUP',
  paymentMethod: 'PAY_AT_PICKUP',
});

describe('store', () => {
  beforeEach(resetDb);

  it('lists products and serves product detail', async () => {
    await seedProduct();
    const c = await client();
    const list = await c.get('/api/products');
    expect(list.body.products).toHaveLength(1);
    expect(list.body.products[0]).toMatchObject({ slug: 'test-balls', minPriceBaisa: 3_500, inStock: true });
    expect((await c.get('/api/products/test-balls')).body.product.variants[0].stock).toBe(3);
    expect((await c.get('/api/products/nope')).status).toBe(404);
  });

  it('adds, updates and removes cart items with stock checks', async () => {
    const p = await seedProduct(3);
    const c = await client();
    const add = await c.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 2 });
    expect(add.status).toBe(201);
    expect(add.body.cart.subtotalBaisa).toBe(7_000);
    const itemId = add.body.cart.items[0].id;
    expect((await c.patch(`/api/cart/items/${itemId}`).send({ quantity: 5 })).body.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await c.patch(`/api/cart/items/${itemId}`).send({ quantity: 3 })).body.cart.subtotalBaisa).toBe(10_500);
    expect((await c.del(`/api/cart/items/${itemId}`)).body.cart.items).toHaveLength(0);
  });

  it('checks out, decrements stock, and is idempotent', async () => {
    const p = await seedProduct(3);
    const c = await client();
    await c.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 2 });
    const body = checkout();
    const order = await c.post('/api/orders').send(body);
    expect(order.status).toBe(201);
    expect(order.body.order).toMatchObject({ totalBaisa: 7_000, status: 'PENDING', paymentStatus: 'UNPAID' });
    expect(order.body.order.orderNumber).toMatch(/^SPO-/);
    expect((await prisma.inventory.findFirst())!.quantity).toBe(1);
    // Retry with the same key returns the same order.
    const again = await c.post('/api/orders').send(body);
    expect(again.status).toBe(200);
    expect(again.body.order.id).toBe(order.body.order.id);
    expect(await prisma.order.count()).toBe(1);
    expect((await c.get('/api/cart')).body.cart.items).toHaveLength(0);
  });

  it('never oversells when two shoppers race for the last item', async () => {
    const p = await seedProduct(1);
    const a = await client();
    const b = await client();
    await a.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 1 });
    await b.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 1 });
    const [ra, rb] = await Promise.all([a.post('/api/orders').send(checkout()), b.post('/api/orders').send({ ...checkout(), phone: '+96890000010' })]);
    expect([ra.status, rb.status].sort()).toEqual([201, 409]);
    expect((await prisma.inventory.findFirst())!.quantity).toBe(0);
  });

  it('lets staff move an order through fulfilment and restocks on cancel', async () => {
    const p = await seedProduct(3);
    await createUser('staff@test.local', 'STAFF');
    const c = await client();
    await c.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 2 });
    const order = (await c.post('/api/orders').send(checkout())).body.order;
    const staff = await login('staff@test.local');
    expect((await staff.patch(`/api/admin/orders/${order.id}/status`).send({ status: 'CONFIRMED' })).body.order.status).toBe('CONFIRMED');
    expect((await staff.patch(`/api/admin/orders/${order.id}/status`).send({ status: 'CANCELLED' })).body.order.status).toBe('CANCELLED');
    expect((await prisma.inventory.findFirst())!.quantity).toBe(3);
  });
});

describe('auth & access control', () => {
  beforeEach(resetDb);

  it('registers, reads /me, logs out and logs back in', async () => {
    const c = await client();
    const reg = await c.post('/api/auth/register').send({ name: 'Ali', email: 'ali@test.local', password: 'a-long-password', phone: '+96890000020' });
    expect(reg.status).toBe(201);
    expect((await c.get('/api/auth/me')).body.user.email).toBe('ali@test.local');
    expect((await c.post('/api/auth/logout')).status).toBe(204);
    expect((await c.get('/api/auth/me')).body.user).toBeNull();
    expect((await c.post('/api/auth/login').send({ email: 'ali@test.local', password: 'wrong-password' })).status).toBe(401);
    expect((await c.post('/api/auth/login').send({ email: 'ali@test.local', password: 'a-long-password' })).status).toBe(200);
    expect((await c.post('/api/auth/register').send({ name: 'Ali', email: 'ali@test.local', password: 'a-long-password' })).status).toBe(409);
  });

  it('stores passwords hashed', async () => {
    const c = await client();
    await c.post('/api/auth/register').send({ name: 'Sara', email: 'sara@test.local', password: 'a-long-password' });
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'sara@test.local' } });
    expect(u.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('protects admin routes by role', async () => {
    const anon = await client();
    expect((await anon.get('/api/admin/dashboard')).status).toBe(401);
    await createUser('cust@test.local', 'CUSTOMER');
    await createUser('staff@test.local', 'STAFF');
    await createUser('admin@test.local', 'ADMIN');
    expect((await (await login('cust@test.local')).get('/api/admin/dashboard')).status).toBe(403);
    const staff = await login('staff@test.local');
    expect((await staff.get('/api/admin/dashboard')).status).toBe(200);
    expect((await staff.get('/api/admin/users')).status).toBe(403); // admin-only
    expect((await staff.put('/api/admin/settings/booking').send({})).status).toBe(403);
    expect((await (await login('admin@test.local')).get('/api/admin/users')).status).toBe(200);
  });

  it('rejects state-changing requests without the CSRF token', async () => {
    const { agent } = await client();
    const res = await agent.post('/api/auth/login').send({ email: 'x@test.local', password: 'whatever' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_FAILED');
  });

  it('only shows customers their own bookings', async () => {
    const courtId = (await seedCourt()).id;
    const a = await client();
    await a.post('/api/auth/register').send({ name: 'Amal', email: 'a@test.local', password: 'a-long-password' });
    const b = await client();
    await b.post('/api/auth/register').send({ name: 'Badr', email: 'b@test.local', password: 'a-long-password' });

    const date = futureDate();
    const [s] = await slotsFor(a, date, courtId);
    const hold = await a.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const conf = await a.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, name: 'Amal', phone: '+96890000030', players: 2 });
    expect(conf.body).toHaveProperty('booking');
    const ref = conf.body.booking.reference;

    expect((await a.get('/api/bookings/my-bookings')).body.bookings).toHaveLength(1);
    expect((await b.get('/api/bookings/my-bookings')).body.bookings).toHaveLength(0);
    expect((await a.get(`/api/bookings/${ref}`)).status).toBe(200);
    expect((await b.get(`/api/bookings/${ref}`)).status).toBe(404);
    expect((await b.patch(`/api/bookings/${ref}/cancel`).send({})).status).toBe(404);
  });
});

describe('security regressions (audit)', () => {
  beforeEach(resetDb);

  it("does not hand a guest's history to someone who registers with their phone", async () => {
    const courtId = (await seedCourt()).id;
    const guest = await client();
    const date = futureDate();
    const [s] = await slotsFor(guest, date, courtId);
    const hold = await guest.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const conf = await guest
      .post('/api/bookings')
      .send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, name: 'Victim Guest', phone: '+96891000001', email: 'victim@test.local', players: 2 });
    expect(conf.status).toBe(201);
    const ref = conf.body.booking.reference;

    const attacker = await client();
    const reg = await attacker.post('/api/auth/register').send({ name: 'Attacker', email: 'x@test.local', password: 'a-long-password', phone: '+96891000001' });
    expect(reg.status).toBe(201);
    expect((await attacker.get('/api/bookings/my-bookings')).body.bookings).toHaveLength(0);
    expect((await attacker.get(`/api/bookings/${ref}`)).status).toBe(404);
    expect((await attacker.patch(`/api/bookings/${ref}/cancel`).send({})).status).toBe(404);

    // Booking with the victim's phone while signed in does not touch the victim's record either.
    const [, s2] = await slotsFor(attacker, date, courtId);
    const h2 = await attacker.post('/api/bookings/holds').send({ courtId, date, startTimes: [s2.startAt] });
    await attacker.post('/api/bookings').send({ holdId: h2.body.booking.id, holdToken: h2.body.holdToken, name: 'Someone Else', phone: '+96891000001', players: 2 });
    const victim = await prisma.customer.findFirst({ where: { phone: '+96891000001', userId: null } });
    expect(victim).toMatchObject({ name: 'Victim Guest', email: 'victim@test.local' });
    expect((await attacker.get(`/api/bookings/${ref}`)).status).toBe(404);
  });

  it('keeps the contact details typed for each booking', async () => {
    const courtId = (await seedCourt()).id;
    const c = await client();
    const date = futureDate();
    const [a, b] = await slotsFor(c, date, courtId);
    for (const [slot, name] of [[a, 'First Name'], [b, 'Second Name']] as const) {
      const h = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [slot.startAt] });
      const r = await c.post('/api/bookings').send({ holdId: h.body.booking.id, holdToken: h.body.holdToken, name, phone: '+96891000005', players: 2 });
      expect(r.body.booking.customer.name).toBe(name);
      expect(r.body.booking.customer).not.toHaveProperty('userId');
    }
    expect(await prisma.customer.count({ where: { phone: '+96891000005' } })).toBe(1);
  });

  it('refuses an order idempotency key replayed from another client', async () => {
    const p = await seedProduct(3);
    const owner = await client();
    await owner.post('/api/cart/items').send({ variantId: p.variants[0].id, quantity: 1 });
    const body = checkout();
    expect((await owner.post('/api/orders').send(body)).status).toBe(201);

    const other = await client();
    const replay = await other.post('/api/orders').send({ ...body, name: 'Snooper' });
    expect(replay.status).toBe(409);
    expect(replay.body).not.toHaveProperty('order');
    expect(replay.body).not.toHaveProperty('accessToken');
    // The original customer can still retry.
    expect((await owner.post('/api/orders').send(body)).status).toBe(200);
  });
});

describe('booking abuse limits (audit)', () => {
  beforeEach(resetDb);

  it('keeps one active hold per browser: a new hold replaces the old one', async () => {
    const courtId = (await seedCourt()).id;
    const c = await client();
    const date = futureDate();
    const slots = await slotsFor(c, date, courtId);
    const first = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [slots[0].startAt] });
    const second = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [slots[3].startAt] });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await prisma.booking.count({ where: { status: 'HELD' } })).toBe(1);
    const after = await slotsFor(await client(), date, courtId);
    expect(after[0].status).toBe('available');
    expect(after[3].status).toBe('held');
    // The replaced hold can no longer be confirmed.
    const late = await c.post('/api/bookings').send({ holdId: first.body.booking.id, holdToken: first.body.holdToken, name: 'Late', phone: '+96891000009', players: 2 });
    expect(late.status).toBeGreaterThanOrEqual(400);
  });

  it('refuses online holds while the court has no price', async () => {
    const courtId = (await seedCourt(0)).id;
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const res = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PRICE_NOT_SET');
  });
});
