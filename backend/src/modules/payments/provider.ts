import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';
import { safeEqual } from '../../common/crypto.js';

export interface CheckoutRequest {
  kind: 'booking' | 'order';
  reference: string;
  amountBaisa: number;
  description: string;
  customerName: string;
  customerPhone: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  providerRef: string;
  redirectUrl: string;
}

export interface VerifiedPaymentEvent {
  providerRef: string;
  status: 'PAID' | 'FAILED' | 'PENDING';
  raw: unknown;
}

export interface PaymentProvider {
  id: string;
  isConfigured(): boolean;
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;
  /** Verify the webhook signature and confirm the payment state with the provider. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<VerifiedPaymentEvent>;
}

/**
 * Thawani Pay (Oman) checkout-session integration.
 *
 * Requires THAWANI_SECRET_KEY, THAWANI_PUBLISHABLE_KEY and THAWANI_WEBHOOK_SECRET. Until these
 * are set the provider reports itself as not configured and the platform keeps online payment
 * switched off (bookings and orders use pay-at-venue / pending-confirmation instead).
 * Verify field names against the current Thawani developer documentation before going live.
 */
export const thawani: PaymentProvider = {
  id: 'thawani',
  isConfigured: () => Boolean(env.THAWANI_SECRET_KEY && env.THAWANI_PUBLISHABLE_KEY && env.THAWANI_WEBHOOK_SECRET),

  async createCheckout(req) {
    const res = await fetch(`${env.THAWANI_BASE_URL}/api/v1/checkout/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'thawani-api-key': env.THAWANI_SECRET_KEY },
      body: JSON.stringify({
        client_reference_id: req.reference,
        mode: 'payment',
        products: [{ name: req.description.slice(0, 40), quantity: 1, unit_amount: req.amountBaisa }],
        success_url: req.successUrl,
        cancel_url: req.cancelUrl,
        metadata: { kind: req.kind, reference: req.reference, customer: req.customerName, phone: req.customerPhone },
      }),
    });
    const json = (await res.json().catch(() => null)) as { success?: boolean; data?: { session_id?: string } } | null;
    const sessionId = json?.data?.session_id;
    if (!res.ok || !json?.success || !sessionId) throw new Error(`Thawani checkout failed (${res.status})`);
    return {
      providerRef: sessionId,
      redirectUrl: `${env.THAWANI_BASE_URL}/pay/${sessionId}?key=${encodeURIComponent(env.THAWANI_PUBLISHABLE_KEY)}`,
    };
  },

  async verifyWebhook(rawBody, headers) {
    const signature = String(headers['thawani-signature'] ?? '');
    const timestamp = String(headers['thawani-timestamp'] ?? '');
    if (!signature || !timestamp) throw new Error('Missing webhook signature');
    const ageSec = Math.abs(Date.now() / 1000 - Number(timestamp) / (Number(timestamp) > 1e12 ? 1000 : 1));
    if (!Number.isFinite(ageSec) || ageSec > 600) throw new Error('Stale webhook');
    const expected = createHmac('sha256', env.THAWANI_WEBHOOK_SECRET).update(`${rawBody.toString('utf8')}-${timestamp}`).digest('hex');
    if (!safeEqual(expected, signature)) throw new Error('Invalid webhook signature');

    const payload = JSON.parse(rawBody.toString('utf8')) as { data?: { session_id?: string } };
    const sessionId = payload?.data?.session_id;
    if (!sessionId) throw new Error('Webhook without session id');

    // Never trust the payload alone: ask Thawani for the authoritative session state.
    const res = await fetch(`${env.THAWANI_BASE_URL}/api/v1/checkout/session/${encodeURIComponent(sessionId)}`, {
      headers: { 'thawani-api-key': env.THAWANI_SECRET_KEY },
    });
    const json = (await res.json().catch(() => null)) as { data?: { payment_status?: string } } | null;
    const ps = json?.data?.payment_status;
    const status = ps === 'paid' ? 'PAID' : ps === 'unpaid' || ps === 'cancelled' ? 'FAILED' : 'PENDING';
    return { providerRef: sessionId, status, raw: payload };
  },
};

export const providers: Record<string, PaymentProvider> = { thawani };

/** The provider used for online payments, or null when none is configured (setup state). */
export function activeProvider(): PaymentProvider | null {
  return thawani.isConfigured() ? thawani : null;
}
