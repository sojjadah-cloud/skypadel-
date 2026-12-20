import { Router } from 'express';
import { prisma } from '../../common/prisma.js';
import { getSetting } from './settings.service.js';
import { activeProvider } from '../payments/provider.js';

export const publicSettingsRouter = Router();

/** Everything the public site needs to render: content, contact, booking & store rules, hours. */
publicSettingsRouter.get('/', async (_req, res) => {
  const [site, contact, booking, store, general, courts] = await Promise.all([
    getSetting('site'),
    getSetting('contact'),
    getSetting('booking'),
    getSetting('store'),
    getSetting('general'),
    prisma.court.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, slug: true, nameEn: true, nameAr: true, descriptionEn: true, descriptionAr: true, hourlyRateBaisa: true, availability: true },
    }),
  ]);
  const online = !!activeProvider();
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json({
    site: { ...site, banners: site.banners.filter((b) => b.active), experience: site.experience.filter((e) => e.enabled) },
    contact,
    booking: {
      enabled: booking.enabled,
      holdMinutes: booking.holdMinutes,
      maxAdvanceDays: booking.maxAdvanceDays,
      maxSlotsPerBooking: booking.maxSlotsPerBooking,
      minPlayers: booking.minPlayers,
      maxPlayers: booking.maxPlayers,
      cancellationCutoffHours: booking.cancellationCutoffHours,
      paymentMode: booking.paymentMode === 'ONLINE' && !online ? 'PENDING_CONFIRMATION' : booking.paymentMode,
      requireEmail: booking.requireEmail,
      policy: booking.policy,
    },
    store: { ...store, onlinePayment: store.onlinePayment && online },
    general,
    courts: courts.map(({ availability, ...c }) => ({
      ...c,
      hours: availability.sort((a, b) => a.dayOfWeek - b.dayOfWeek).map((a) => ({
        dayOfWeek: a.dayOfWeek,
        openMinute: a.openMinute,
        closeMinute: a.closeMinute,
        isClosed: a.isClosed,
      })),
    })),
    payments: { onlineConfigured: online },
  });
});
