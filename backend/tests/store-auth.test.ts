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
