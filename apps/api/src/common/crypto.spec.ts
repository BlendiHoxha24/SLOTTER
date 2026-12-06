import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decrypt, encrypt, safeEqual, signState, verifyState } from './crypto.js';

const key = randomBytes(32).toString('base64');

describe('token encryption (AES-256-GCM)', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encrypt('refresh-token-value', key);
    const b = encrypt('refresh-token-value', key);
    expect(a).not.toBe(b);
    expect(a).not.toContain('refresh-token-value');
    expect(decrypt(a, key)).toBe('refresh-token-value');
  });

  it('rejects tampered ciphertext and the wrong key', () => {
    const [iv, tag, ct] = encrypt('secret', key).split('.');
    const flipped = Buffer.from(ct, 'base64');
    flipped[0] ^= 1;
    expect(() => decrypt([iv, tag, flipped.toString('base64')].join('.'), key)).toThrow();
    expect(() => decrypt([iv, tag, ct].join('.'), randomBytes(32).toString('base64'))).toThrow();
  });
});

describe('signed OAuth state', () => {
  it('verifies its own signature and rejects changes', () => {
    const state = signState({ b: 'biz-1', u: 'user-1', exp: 123 }, key);
    expect(verifyState(state, key)).toEqual({ b: 'biz-1', u: 'user-1', exp: 123 });
    const [body, mac] = state.split('.');
    const forged = Buffer.from(JSON.stringify({ b: 'biz-2', u: 'user-1', exp: 123 })).toString('base64url');
    expect(verifyState(`${forged}.${mac}`, key)).toBeNull();
    expect(verifyState(`${body}.${mac}`, randomBytes(32).toString('base64'))).toBeNull();
    expect(verifyState('garbage', key)).toBeNull();
  });

  it('safeEqual compares without throwing on different lengths', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
