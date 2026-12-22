import express, { Router } from 'express';
import { providers } from './provider.js';
import { applyPaymentEvent } from './payments.service.js';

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

  const outcome = await applyPaymentEvent(event);
  if (outcome === 'ignored') {
    res.status(202).json({ ok: true });
    return;
  }
  res.json({ ok: true });
});
