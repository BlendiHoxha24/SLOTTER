import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { randomToken, safeEqual, sha256 } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const SESSION_COOKIE = 'slotter_sid';
export const CSRF_COOKIE = 'slotter_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  platformRole: 'USER' | 'ADMIN';
  sessionId: string;
}

declare module 'express' {
  interface Request {
    user?: AuthUser;
    membership?: import('./guards.js').ResolvedMembership;
  }
}

const cookieBase = () => ({ sameSite: 'lax' as const, secure: config().cookieSecure, path: '/' });

export function setSessionCookie(res: Response, token: string, expires: Date) {
  res.cookie(SESSION_COOKIE, token, { ...cookieBase(), httpOnly: true, expires });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { ...cookieBase(), httpOnly: true });
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, userAgent: string | undefined) {
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + config().SESSION_DAYS * 86_400_000);
    await this.prisma.session.create({ data: { tokenHash: sha256(token), userId, userAgent: userAgent?.slice(0, 200), expiresAt } });
    return { token, expiresAt };
  }

  async revoke(sessionId: string) {
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string) {
    await this.prisma.session.deleteMany({ where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) } });
  }
}

/** Resolves the session cookie into req.user. Never rejects: guards decide what needs a user. */
@Injectable()
export class SessionMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    try {
      const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
      if (token && token.length < 200) {
        const session = await this.prisma.session.findUnique({
          where: { tokenHash: sha256(token) },
          include: { user: { select: { id: true, email: true, name: true, platformRole: true, isActive: true, deletedAt: true } } },
        });
        if (session && session.expiresAt > new Date() && session.user.isActive && !session.user.deletedAt) {
          req.user = { id: session.user.id, email: session.user.email, name: session.user.name, platformRole: session.user.platformRole, sessionId: session.id };
          // Sliding expiry, written at most once an hour.
          if (Date.now() - session.lastSeenAt.getTime() > 3_600_000) {
            const expiresAt = new Date(Date.now() + config().SESSION_DAYS * 86_400_000);
            await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(), expiresAt } });
            setSessionCookie(res, token, expiresAt);
          }
        } else if (session) {
          clearSessionCookie(res);
        }
      }
      next();
    } catch (e) {
      next(e);
    }
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF: double-submit cookie + Origin check. The SPA reads the readable `slotter_csrf` cookie and
 * echoes it in the `x-csrf-token` header on every mutating request.
 */
export function csrfMiddleware(req: Request, res: Response, next: NextFunction) {
  let token = req.cookies?.[CSRF_COOKIE] as string | undefined;
  if (!token || token.length !== 43) {
    token = randomToken(32);
    res.cookie(CSRF_COOKIE, token, { ...cookieBase(), httpOnly: false, maxAge: 365 * 86_400_000 });
  }
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.headers.origin;
  if (origin && !config().corsOrigins.includes(origin)) {
    return next(new AppError('CSRF_REJECTED', 'Request origin not allowed', 403));
  }
  const header = req.headers[CSRF_HEADER];
  if (typeof header !== 'string' || !req.cookies?.[CSRF_COOKIE] || !safeEqual(header, req.cookies[CSRF_COOKIE] as string)) {
    return next(new AppError('CSRF_REJECTED', 'Security token missing or invalid. Reload the page and try again.', 403));
  }
  next();
}
