import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/common/prisma.js';
import { setSetting } from '../src/modules/settings/settings.service.js';
import { DEFAULT_SETTINGS } from '../src/modules/settings/settings.defaults.js';
import { client, createUser, futureDate, login, resetDb, seedCourt, slotsFor } from './helpers.js';

const guest = { name: 'Test Player', phone: '+96890000001', players: 4 };

describe('court booking', () => {
  let courtId: string;
  beforeEach(async () => {
    await resetDb();
    courtId = (await seedCourt(10_000)).id;
  });

  it('lists hourly slots from 16:00 through 02:00, crossing midnight', async () => {
    const c = await client();
    const slots = await slotsFor(c, futureDate(), courtId);
    expect(slots.map((s) => s.startLocal)).toEqual(['16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:00']);
    expect(slots.every((s) => s.status === 'available' && s.priceBaisa === 10_000)).toBe(true);
    // The 00:00 slot belongs to the next calendar day.
    expect(new Date(slots[8].startAt).getTime() - new Date(slots[7].startAt).getTime()).toBe(3_600_000);
  });

  it('holds, confirms, and shows the reservation as reserved', async () => {
    const c = await client();
    const date = futureDate();
    const slots = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [slots[6].startAt, slots[7].startAt] });
    expect(hold.status).toBe(201);
    expect(hold.body.booking.status).toBe('HELD');
    expect((await slotsFor(c, date, courtId))[6].status).toBe('held');

    const confirm = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });
    expect(confirm.status).toBe(201);
    expect(confirm.body.booking.reference).toMatch(/^SP-[A-Z0-9]{6}$/);
    expect(confirm.body.booking.status).toBe('PENDING'); // default mode: pending confirmation
    expect(confirm.body.booking.totalBaisa).toBe(20_000);
    expect(confirm.body.booking.durationMinutes).toBe(120);
    expect((await slotsFor(c, date, courtId))[6].status).toBe('reserved');

    // Guest can view it with the access token, but not without.
    const ref = confirm.body.booking.reference;
    expect((await c.get(`/api/bookings/${ref}?t=${confirm.body.accessToken}`)).status).toBe(200);
    expect((await (await client()).get(`/api/bookings/${ref}`)).status).toBe(404);
  });

  it('confirms instantly in pay-at-venue mode', async () => {
    await setSetting('booking', { ...DEFAULT_SETTINGS.booking, paymentMode: 'PAY_AT_VENUE' });
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const res = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });
    expect(res.body.booking.status).toBe('CONFIRMED');
    expect(res.body.booking.paymentStatus).toBe('UNPAID');
  });

  it('prevents double booking under concurrent requests', async () => {
    const date = futureDate();
    const c = await client();
    const [s] = await slotsFor(c, date, courtId);
    const clients = await Promise.all(Array.from({ length: 8 }, () => client()));
    const results = await Promise.all(clients.map((x) => x.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] })));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((x) => x === 201)).toHaveLength(1);
    expect(statuses.filter((x) => x === 409)).toHaveLength(7);
    expect(await prisma.bookingSlot.count({ where: { courtId, slotStart: new Date(s.startAt) } })).toBe(1);
  });

  it('rejects past, non-contiguous and out-of-hours selections', async () => {
    const c = await client();
    const date = futureDate();
    const slots = await slotsFor(c, date, courtId);
    const gap = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [slots[0].startAt, slots[2].startAt] });
    expect(gap.body.error.code).toBe('NOT_CONTIGUOUS');
    const outside = new Date(new Date(slots[0].startAt).getTime() - 3_600_000).toISOString();
    expect((await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [outside] })).body.error.code).toBe('INVALID_SLOT');
    const yesterday = futureDate(-1);
    const past = await slotsFor(c, yesterday, courtId);
    expect(past.every((s) => s.status === 'past')).toBe(true);
    expect((await c.post('/api/bookings/holds').send({ courtId, date: yesterday, startTimes: [past[0].startAt] })).status).toBe(400);
  });

  it('releases expired holds so the slot can be booked again', async () => {
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    await prisma.booking.update({ where: { id: hold.body.booking.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    expect((await slotsFor(c, date, courtId))[0].status).toBe('available');
    const again = await (await client()).post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    expect(again.status).toBe(201);
    const late = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });
    expect(late.body.error.code).toBe('HOLD_EXPIRED');
  });

  it('lets a customer cancel before the cutoff and frees the slot', async () => {
    const c = await client();
    const date = futureDate(5);
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const conf = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });
    const ref = conf.body.booking.reference;
    const cancel = await c.patch(`/api/bookings/${ref}/cancel`).send({ token: conf.body.accessToken });
    expect(cancel.status).toBe(200);
    expect(cancel.body.booking.status).toBe('CANCELLED');
    expect((await slotsFor(c, date, courtId))[0].status).toBe('available');
    const history = await prisma.bookingStatusHistory.findMany({ where: { bookingId: conf.body.booking.id } });
    expect(history.map((h) => h.toStatus)).toEqual(['HELD', 'PENDING', 'CANCELLED']);
  });

  it('applies promo codes server-side', async () => {
    await prisma.promotion.create({ data: { code: 'NIGHT20', nameEn: 'Night', nameAr: 'ليل', type: 'PERCENT', value: 20, scope: 'BOOKING' } });
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const quote = await c.post(`/api/bookings/holds/${hold.body.booking.id}/quote`).send({ holdToken: hold.body.holdToken, promoCode: 'night20' });
    expect(quote.body).toMatchObject({ subtotalBaisa: 10_000, discountBaisa: 2_000, totalBaisa: 8_000 });
    const bad = await c.post(`/api/bookings/holds/${hold.body.booking.id}/quote`).send({ holdToken: hold.body.holdToken, promoCode: 'NOPE' });
    expect(bad.body.error.code).toBe('INVALID_PROMO');
  });

  it('shows the booking to staff and lets admin confirm it', async () => {
    await createUser('admin@test.local', 'ADMIN');
    const c = await client();
    const date = futureDate();
    const [s] = await slotsFor(c, date, courtId);
    const hold = await c.post('/api/bookings/holds').send({ courtId, date, startTimes: [s.startAt] });
    const conf = await c.post('/api/bookings').send({ holdId: hold.body.booking.id, holdToken: hold.body.holdToken, ...guest });

    const admin = await login('admin@test.local');
    const list = await admin.get(`/api/admin/bookings?q=${conf.body.booking.reference}`);
    expect(list.body.bookings).toHaveLength(1);
    const upd = await admin.patch(`/api/admin/bookings/${conf.body.booking.id}`).send({ status: 'CONFIRMED' });
    expect(upd.body.booking.status).toBe('CONFIRMED');
    expect(await prisma.auditLog.count({ where: { entity: 'Booking', entityId: conf.body.booking.id } })).toBe(1);

    // Admin cannot create an overlapping booking even with override.
    const clash = await admin.post('/api/admin/bookings').send({ courtId, date, startTimes: [s.startAt], name: 'Walk in', phone: '+96890000002', players: 2, override: true });
    expect(clash.status).toBe(409);
  });
});
