import request from 'supertest';
import { DateTime } from 'luxon';
import { hash } from '@node-rs/argon2';
import { createApp } from '../src/app.js';
import { prisma } from '../src/common/prisma.js';
import { clearSettingsCache } from '../src/modules/settings/settings.service.js';

export const app = createApp();

/** A cookie-keeping client that sends the CSRF header like the real frontend does. */
export async function client() {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/me');
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sp_csrf='));
  const csrf = cookie ? decodeURIComponent(cookie.split(';')[0].split('=')[1]) : '';
  const wrap = (m: 'post' | 'patch' | 'put' | 'delete') => (url: string) => agent[m](url).set('x-csrf-token', csrf);
  return { agent, csrf, get: (url: string) => agent.get(url), post: wrap('post'), patch: wrap('patch'), put: wrap('put'), del: wrap('delete') };
}

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  clearSettingsCache();
}

export async function seedCourt(rateBaisa = 10_000) {
  return prisma.court.create({
    data: {
      slug: `court-${Math.random().toString(36).slice(2, 7)}`,
      nameEn: 'Court 1',
      nameAr: 'الملعب 1',
      hourlyRateBaisa: rateBaisa,
      availability: { create: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, openMinute: 960, closeMinute: 1560 })) },
    },
  });
}

export async function createUser(email: string, role: 'ADMIN' | 'STAFF' | 'CUSTOMER', password = 'correct-horse-battery') {
  return prisma.user.create({
    data: { email, name: role.toLowerCase(), role, passwordHash: await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 }) },
  });
}

export async function login(email: string, password = 'correct-horse-battery') {
  const c = await client();
  const res = await c.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed ${res.status} ${JSON.stringify(res.body)}`);
  return c;
}

/** A business date a few days ahead, in club time. */
export const futureDate = (days = 3) => DateTime.now().setZone('Asia/Muscat').plus({ days }).toISODate()!;

export async function slotsFor(c: Awaited<ReturnType<typeof client>>, date: string, courtId: string) {
  const res = await c.get(`/api/bookings/availability?date=${date}&courtId=${courtId}`);
  return res.body.courts[0].slots as Array<{ startAt: string; startLocal: string; status: string; priceBaisa: number }>;
}
