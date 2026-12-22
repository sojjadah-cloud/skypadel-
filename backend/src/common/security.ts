import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { CSRF_COOKIE } from './http.js';
import { safeEqual, randomToken } from './crypto.js';
import { env } from '../config/env.js';
import { HttpError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF protection. A random token lives in a readable cookie; state-changing
 * requests must echo it in the X-CSRF-Token header. Cross-site pages cannot read our cookie,
 * so they cannot forge the header. Payment webhooks are exempt (they are signature-verified).
 */
export const csrfProtection: RequestHandler = (req, res, next) => {
  let token: string | undefined = req.cookies?.[CSRF_COOKIE];
  if (!token) {
    token = randomToken(24);
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      path: '/',
    });
  }
  if (SAFE_METHODS.has(req.method) || req.path.startsWith('/payments/webhooks/')) return next();

  const origin = req.get('origin');
  if (origin && !env.origins.includes(origin) && !env.isTest) {
    return next(new HttpError(403, 'BAD_ORIGIN', 'Request origin not allowed'));
  }
  const header = req.get('x-csrf-token');
  if (!header || !req.cookies?.[CSRF_COOKIE] || !safeEqual(header, req.cookies[CSRF_COOKIE])) {
    return next(new HttpError(403, 'CSRF_FAILED', 'Security token missing or invalid. Refresh the page and try again.'));
  }
  next();
};

const limiter = (windowMs: number, limit: number) =>
  rateLimit({
    windowMs,
    limit: env.isTest ? 10_000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } }),
  });

export const apiLimiter = limiter(60_000, 300);
export const authLimiter = limiter(15 * 60_000, 20);
export const writeLimiter = limiter(60_000, 30);
/** Creating holds blocks courts for others, so it is limited more tightly. */
export const holdLimiter = limiter(10 * 60_000, 15);
