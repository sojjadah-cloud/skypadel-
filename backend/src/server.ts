import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './common/prisma.js';
import { expireStaleHolds } from './modules/bookings/bookings.service.js';
import { expireUnpaidOrders } from './modules/orders/orders.service.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.info(`SKY PADEL API listening on http://localhost:${env.PORT}`);
});

/**
 * Every 30 s: release lapsed booking holds, cancel online orders left unpaid (returning stock),
 * and purge expired sessions. Each step is race-safe (row locks with SKIP LOCKED), so running
 * several API instances is safe; a tick is skipped if the previous one is still running.
 */
let sweeping: Promise<void> | null = null;
async function sweep() {
  if (sweeping) return;
  sweeping = (async () => {
    try {
      const holds = await expireStaleHolds();
      if (holds) console.info(`[sweeper] expired ${holds} stale hold(s)`);
      const orders = await expireUnpaidOrders();
      if (orders) console.info(`[sweeper] cancelled ${orders} unpaid online order(s)`);
      await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    } catch (err) {
      console.error('[sweeper] run failed', err);
    } finally {
      sweeping = null;
    }
  })();
  await sweeping;
}
const timer = setInterval(() => void sweep(), 30_000);

/** Stop taking new work, let in-flight requests and the current sweep finish, then exit. */
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.info(`[server] ${signal} received, shutting down`);
  clearInterval(timer);
  const force = setTimeout(() => {
    console.error('[server] forced exit after 10 s');
    process.exit(1);
  }, 10_000);
  force.unref();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (sweeping) await sweeping;
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
