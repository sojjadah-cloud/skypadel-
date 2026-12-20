import express, { Router } from 'express';
import { prisma } from '../../common/prisma.js';
import { providers } from './provider.js';
import { setStatus } from '../bookings/bookings.service.js';

export const paymentsRouter = Router();

/** Public status of online payments, so the UI can show a setup notice instead of a dead button. */
paymentsRouter.get('/status', (_req, res) => {
  res.json({ providers: Object.values(providers).map((p) => ({ id: p.id, configured: p.isConfigured() })) });
});

/**
 * Provider webhook. The raw body is needed for signature verification, so this route is
 * mounted before the JSON parser. The payment state is re-fetched from the provider.
 */
paymentsRouter.post('/webhooks/:provider', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
  const provider = providers[String(req.params.provider)];
  if (!provider || !provider.isConfigured()) {
    res.status(404).end();
    return;
  }
  let event;
  try {
    event = await provider.verifyWebhook(req.body as Buffer, req.headers);
  } catch (err) {
    console.warn(`[webhook:${String(req.params.provider)}] rejected: ${(err as Error).message}`);
    res.status(400).json({ error: { code: 'INVALID_WEBHOOK' } });
    return;
  }

  const payment = await prisma.payment.findUnique({ where: { providerRef: event.providerRef } });
  if (!payment) {
    res.status(202).json({ ok: true });
    return;
  }
  if (payment.status === 'PAID' || event.status === 'PENDING') {
    res.json({ ok: true }); // already processed, or nothing final yet — idempotent
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({ where: { id: payment.id }, data: { status: event.status, raw: event.raw as object } });
    if (payment.bookingId) {
      await tx.booking.update({ where: { id: payment.bookingId }, data: { paymentStatus: event.status } });
      if (event.status === 'PAID') {
        const b = await tx.booking.findUniqueOrThrow({ where: { id: payment.bookingId } });
        if (b.status === 'PENDING') await setStatus(b.id, 'CONFIRMED', { note: 'Paid online', tx });
        await tx.booking.update({ where: { id: b.id }, data: { holdExpiresAt: null } });
      }
    }
    if (payment.orderId) {
      await tx.order.update({
        where: { id: payment.orderId },
        data: { paymentStatus: event.status, ...(event.status === 'PAID' ? { status: 'CONFIRMED' } : {}) },
      });
    }
  });
  res.json({ ok: true });
});
