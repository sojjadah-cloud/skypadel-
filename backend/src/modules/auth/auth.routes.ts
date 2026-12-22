import { Router, type Response } from 'express';
import { z } from 'zod';
import { hash, verify } from '@node-rs/argon2';
import { prisma } from '../../common/prisma.js';
import { randomToken, sha256 } from '../../common/crypto.js';
import { SESSION_COOKIE, cookieBase, noStore } from '../../common/http.js';
import { badRequest, conflict, unauthorized } from '../../common/errors.js';
import { authLimiter } from '../../common/security.js';
import { env } from '../../config/env.js';
import { mailer } from '../../common/mailer.js';
import { requireAuth } from './auth.middleware.js';

export const authRouter = Router();
authRouter.use(noStore);

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (pw: string) => hash(pw, ARGON);
const DUMMY_HASH = hashPassword('timing-equaliser-not-a-real-password');

const Password = z.string().min(10, 'Use at least 10 characters').max(128);
const Phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{7,16}$/, 'Enter a valid phone number')
  .transform((p) => p.replace(/\s+/g, ''));

const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  phone: Phone.optional(),
  password: Password,
  locale: z.enum(['en', 'ar']).default('en'),
});

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

async function startSession(res: Response, userId: string, ua?: string, ip?: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000);
  await prisma.session.create({
    data: { tokenHash: sha256(token), userId, expiresAt, userAgent: ua?.slice(0, 250), ip },
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieBase(), expires: expiresAt });
}

const publicUser = (u: { id: string; email: string; name: string; phone: string | null; role: string; locale: string }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  phone: u.phone,
  role: u.role,
  locale: u.locale,
});

authRouter.post('/register', authLimiter, async (req, res) => {
  const body = RegisterSchema.parse(req.body);
  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        name: body.name,
        email: body.email,
        phone: body.phone,
        locale: body.locale,
        passwordHash: await hashPassword(body.password),
      },
    });
    // The account gets its own customer record. Guest records with the same phone are never
    // linked: the phone number is unverified and would expose someone else's history.
    if (body.phone) {
      await tx.customer.create({ data: { userId: u.id, name: body.name, phone: body.phone, email: body.email } });
    }
    return u;
  });
  await startSession(res, user.id, req.get('user-agent'), req.ip);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const body = LoginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  // Verify against a dummy hash when the user does not exist to keep timing uniform.
  const ok = user
    ? await verify(user.passwordHash, body.password)
    : await verify(await DUMMY_HASH, body.password).catch(() => false);
  if (!user || !ok || !user.isActive) throw unauthorized('Email or password is incorrect');
  await startSession(res, user.id, req.get('user-agent'), req.ip);
  res.json({ user: publicUser(user) });
});

authRouter.post('/logout', async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  res.clearCookie(SESSION_COOKIE, cookieBase());
  res.status(204).end();
});

authRouter.get('/me', async (req, res) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id } });
  res.json({ user: publicUser(user) });
});

authRouter.patch('/me', requireAuth, async (req, res) => {
  const body = z
    .object({ name: z.string().trim().min(2).max(80).optional(), phone: Phone.optional(), locale: z.enum(['en', 'ar']).optional() })
    .parse(req.body);
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: body });
  res.json({ user: publicUser(user) });
});

authRouter.post('/change-password', requireAuth, authLimiter, async (req, res) => {
  const body = z.object({ currentPassword: z.string(), newPassword: Password }).parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await verify(user.passwordHash, body.currentPassword))) throw badRequest('WRONG_PASSWORD', 'Current password is incorrect');
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.newPassword) } }),
    // Sign out every other device.
    prisma.session.deleteMany({ where: { userId: user.id, id: { not: req.user!.sessionId } } }),
  ]);
  res.status(204).end();
});

// Password reset: always respond 202 so the endpoint cannot be used to discover accounts.
authRouter.post('/forgot-password', authLimiter, async (req, res) => {
  const { email } = z.object({ email: z.string().trim().toLowerCase().email() }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const token = randomToken();
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000) },
    });
    await mailer.send({
      to: user.email,
      subject: 'Reset your SKY PADEL password',
      text: `Reset your password within 30 minutes: ${env.PUBLIC_SITE_URL}/reset-password?token=${token}`,
    });
  }
  res.status(202).json({ ok: true });
});

authRouter.post('/reset-password', authLimiter, async (req, res) => {
  const body = z.object({ token: z.string().min(20), password: Password }).parse(req.body);
  const rec = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(body.token) } });
  if (!rec || rec.usedAt || rec.expiresAt < new Date()) throw badRequest('INVALID_TOKEN', 'This reset link is invalid or has expired');
  const passwordHash = await hashPassword(body.password);
  await prisma.$transaction(async (tx) => {
    // Claim the token atomically so two concurrent requests cannot both use it.
    const claimed = await tx.passwordResetToken.updateMany({ where: { id: rec.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw badRequest('INVALID_TOKEN', 'This reset link is invalid or has expired');
    await tx.user.update({ where: { id: rec.userId }, data: { passwordHash } });
    // Invalidate every other outstanding reset link and all sessions for this account.
    await tx.passwordResetToken.updateMany({ where: { userId: rec.userId, usedAt: null }, data: { usedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId: rec.userId } });
  });
  res.status(204).end();
});
