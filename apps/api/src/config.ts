import 'dotenv/config';
import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Public URL of the web app, used in links (reset e-mails, invites, OAuth return). */
  APP_URL: z.url().default('http://localhost:5173'),
  /** Public URL the API is reached at by browsers (for the Google OAuth redirect URI). */
  API_PUBLIC_URL: z.url().default('http://localhost:5173/api'),
  /** Comma-separated origins allowed for CORS and Origin checks. */
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** Secret Netlify signs proxied requests with (netlify.toml `signed`). When set, other requests are refused. */
  PROXY_SIGNING_SECRET: z.string().min(32).optional(),
  COOKIE_SECURE: bool.optional(),
  /** 32-byte key, base64. Encrypts OAuth tokens at rest. Required to enable Google. */
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Optional SMTP connection string, e.g. smtps://user:pass@smtp.example.com:465 */
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('SLOTTER <no-reply@localhost>'),
  JOBS_ENABLED: bool.default(true),
  SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
});

export type AppConfig = z.infer<typeof schema> & { corsOrigins: string[]; isProd: boolean; cookieSecure: boolean };

let cached: AppConfig | null = null;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // Hosting dashboards often store an unset optional value as an empty string: treat it as unset.
  const present = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = schema.safeParse(present);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === 'production';
  if (isProd && c.TOKEN_ENCRYPTION_KEY && Buffer.from(c.TOKEN_ENCRYPTION_KEY, 'base64').length !== 32) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes encoded as base64');
  }
  return {
    ...c,
    isProd,
    cookieSecure: c.COOKIE_SECURE ?? isProd,
    corsOrigins: c.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  };
}

export function config(): AppConfig {
  cached ??= loadConfig();
  return cached;
}

/** Test helper: forget the cached config after changing process.env. */
export function resetConfigCache() {
  cached = null;
}
