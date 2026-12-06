import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db' };

describe('loadConfig', () => {
  it('treats empty strings as unset so defaults apply', () => {
    const c = loadConfig({ ...base, MAIL_FROM: '', SMTP_URL: '', TRUST_PROXY: '' });
    expect(c.MAIL_FROM).toBe('SLOTTER <no-reply@localhost>');
    expect(c.SMTP_URL).toBeUndefined();
    expect(c.TRUST_PROXY).toBe(0);
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({ DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });

  it('splits CORS origins and enables secure cookies in production', () => {
    const c = loadConfig({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://a.example, https://b.example' });
    expect(c.corsOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(c.cookieSecure).toBe(true);
  });

  it('rejects an encryption key that is not 32 bytes in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', TOKEN_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') })).toThrow(/32 bytes/);
  });
});
