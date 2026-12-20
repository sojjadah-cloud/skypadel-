import type { RequestHandler } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { sha256 } from '../../common/crypto.js';
import { SESSION_COOKIE } from '../../common/http.js';
import { forbidden, unauthorized } from '../../common/errors.js';

/** Resolve the session cookie (if any) to req.user. Never throws for anonymous requests. */
export const loadUser: RequestHandler = async (req, _res, next) => {
  const token: string | undefined = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (session && session.expiresAt > new Date() && session.user.isActive) {
    req.user = {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role: session.user.role,
      sessionId: session.id,
    };
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => (req.user ? next() : next(unauthorized()));

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

/** Staff can run day-to-day operations; only admins manage users, prices and settings. */
export const requireStaff = requireRole('ADMIN', 'STAFF');
export const requireAdmin = requireRole('ADMIN');
