import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './common/prisma.js';
import { expireStaleHolds } from './modules/bookings/bookings.service.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.info(`SKY PADEL API listening on http://localhost:${env.PORT}`);
});

// Release lapsed reservation holds every 30 seconds (availability also expires them lazily).
const sweeper = setInterval(async () => {
  try {
    const n = await expireStaleHolds();
    if (n) console.info(`[holds] expired ${n} stale hold(s)`);
    await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  } catch (err) {
    console.error('[holds] sweep failed', err);
  }
}, 30_000);

async function shutdown() {
  clearInterval(sweeper);
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
