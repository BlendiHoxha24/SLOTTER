import { createHmac, randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { FailureCounter } from '../auth/auth.service.js';
import { buildIcs } from '../scheduling/ics.js';
import { proxySignatureMiddleware, verifyNetlifySignature, type ClientRequest } from './proxy-signature.js';

const secret = randomBytes(32).toString('base64url');
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jws(claims: Record<string, unknown>, key = secret, alg = 'HS256') {
  const head = b64({ alg, typ: 'JWT' });
  const body = b64(claims);
  return `${head}.${body}.${createHmac('sha256', key).update(`${head}.${body}`).digest('base64url')}`;
}
const exp = () => Math.floor(Date.now() / 1000) + 60;

describe('verifyNetlifySignature', () => {
  it('accepts a valid token from Netlify', () => {
    expect(verifyNetlifySignature(jws({ iss: 'netlify', exp: exp() }), secret)).toBe(true);
  });
  it('rejects a wrong key, wrong issuer, expired token, other algorithm or garbage', () => {
    expect(verifyNetlifySignature(jws({ iss: 'netlify', exp: exp() }, randomBytes(32).toString('base64url')), secret)).toBe(false);
    expect(verifyNetlifySignature(jws({ iss: 'someone', exp: exp() }), secret)).toBe(false);
    expect(verifyNetlifySignature(jws({ iss: 'netlify', exp: 1 }), secret)).toBe(false);
    expect(verifyNetlifySignature(jws({ iss: 'netlify', exp: exp() }, secret, 'none'), secret)).toBe(false);
    expect(verifyNetlifySignature('x.y.z', secret)).toBe(false);
    expect(verifyNetlifySignature(undefined, secret)).toBe(false);
  });
});

describe('proxySignatureMiddleware', () => {
  const run = (secretValue: string | undefined, req: Partial<ClientRequest> & { headers?: Record<string, string> }) => {
    const headers = req.headers ?? {};
    const r = { method: 'GET', path: '/api/v1/businesses', ip: '10.0.0.1', ...req, header: (n: string) => headers[n.toLowerCase()] } as unknown as ClientRequest;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    proxySignatureMiddleware(secretValue)(r, res as never, next);
    return { r, res, next };
  };

  it('does nothing without a secret (local development)', () => {
    const { r, next } = run(undefined, {});
    expect(next).toHaveBeenCalled();
    expect(r.clientIp).toBe('10.0.0.1');
  });
  it('refuses unsigned requests and uses Netlify’s client IP for signed ones', () => {
    expect(run(secret, {}).res.status).toHaveBeenCalledWith(403);
    const ok = run(secret, { headers: { 'x-nf-sign': jws({ iss: 'netlify', exp: exp() }), 'x-nf-client-connection-ip': '203.0.113.9' } });
    expect(ok.next).toHaveBeenCalled();
    expect(ok.r.clientIp).toBe('203.0.113.9');
  });
  it('keeps the health check open for the host’s probe', () => {
    expect(run(secret, { path: '/api/v1/health' }).next).toHaveBeenCalled();
  });
});

describe('FailureCounter', () => {
  it('blocks after the limit and forgets after the window', () => {
    const c = new FailureCounter(3, 1000);
    for (let i = 0; i < 3; i++) c.record('a@x', 0);
    expect(c.blocked('a@x', 10)).toBe(true);
    expect(c.blocked('b@x', 10)).toBe(false);
    expect(c.blocked('a@x', 2000)).toBe(false);
    c.record('a@x', 3000);
    c.clear('a@x');
    expect(c.blocked('a@x', 3001)).toBe(false);
  });
});

describe('ics escaping of a lone carriage return', () => {
  it('cannot be used to inject a property', () => {
    const ics = buildIcs({ uid: 'u', start: new Date(0), end: new Date(60_000), summary: 'Cut\rURL:https://evil.example\u0007', description: '', location: '' });
    expect(ics).toContain('SUMMARY:Cut\\nURL:https://evil.example\r\n');
    expect(ics.split('\r\n').some((l) => l.startsWith('URL:'))).toBe(false);
    // eslint-disable-next-line no-control-regex
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\u0007]/);
  });
});
