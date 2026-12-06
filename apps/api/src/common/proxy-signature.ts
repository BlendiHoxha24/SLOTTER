import { createHmac } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { safeEqual } from './crypto.js';

export type ClientRequest = Request & { clientIp?: string };

/**
 * Verifies Netlify's signed proxy header (`x-nf-sign`, a JWS signed with HMAC SHA-256 using the
 * secret named in netlify.toml's `signed` setting). Returns true for a valid, unexpired token
 * issued by Netlify.
 */
export function verifyNetlifySignature(token: string | undefined, secret: string, now = Date.now()): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [header, payload, signature] = parts;
  try {
    const h = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as { alg?: string };
    if (h.alg !== 'HS256') return false;
    const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
    if (!safeEqual(signature, expected)) return false;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { iss?: string; exp?: number };
    return claims.iss === 'netlify' && typeof claims.exp === 'number' && claims.exp * 1000 > now;
  } catch {
    return false;
  }
}

/**
 * When PROXY_SIGNING_SECRET is set, the API only answers requests that came through the Netlify
 * proxy, so nobody can call the Render origin directly with a forged X-Forwarded-For to get
 * around the rate limits. The health check stays open for Render's own probe.
 */
export function proxySignatureMiddleware(secret: string | undefined) {
  return (req: ClientRequest, res: Response, next: NextFunction) => {
    if (!secret) {
      req.clientIp = req.ip;
      return next();
    }
    if (req.method === 'GET' && /^\/api\/v1\/health\/?$/.test(req.path)) return next();
    if (!verifyNetlifySignature(req.header('x-nf-sign'), secret)) {
      res.status(403).json({ error: { code: 'PROXY_REQUIRED', message: 'Use the SLOTTER web address.' } });
      return;
    }
    // Netlify sets this header on proxied requests; the request is known to come from Netlify.
    req.clientIp = req.header('x-nf-client-connection-ip') || req.ip;
    next();
  };
}
