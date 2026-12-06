import type { INestApplication } from '@nestjs/common';
import { DateTime } from 'luxon';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JOBS_ENABLED = 'false';
process.env.CORS_ORIGINS = 'http://localhost:5173';

let app: INestApplication | null = null;
let counter = 0;

export async function getApp() {
  if (!app) {
    const { createApp } = await import('../src/bootstrap.js');
    app = await createApp();
    await app.init();
  }
  return app;
}

export async function closeApp() {
  await app?.close();
  app = null;
}

export const unique = (p: string) => `${p}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** A browser-like client: keeps cookies and echoes the CSRF cookie in the header. */
export class Client {
  readonly cookies = new Map<string, string>();
  constructor(private readonly server: Parameters<typeof request>[0]) {}

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  private store(res: request.Response) {
    const set = res.headers['set-cookie'] as unknown as string[] | undefined;
    for (const c of set ?? []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }

  async ensureCsrf() {
    if (!this.cookies.has('slotter_csrf')) await this.get('/api/v1/categories');
  }

  async get(path: string) {
    return this.store(await request(this.server).get(path).set('Cookie', this.cookieHeader()));
  }

  async send(method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: unknown) {
    await this.ensureCsrf();
    const req = request(this.server)[method](path).set('Cookie', this.cookieHeader()).set('x-csrf-token', this.cookies.get('slotter_csrf') ?? '');
    return this.store(await (body === undefined ? req : req.send(body as object)));
  }

  post(path: string, body?: unknown) {
    return this.send('post', path, body ?? {});
  }
  patch(path: string, body?: unknown) {
    return this.send('patch', path, body ?? {});
  }
  put(path: string, body?: unknown) {
    return this.send('put', path, body ?? {});
  }
  delete(path: string, body?: unknown) {
    return this.send('delete', path, body);
  }
}

export const PASSWORD = 'correct-horse-42';

export async function newUser(name = 'Test User') {
  const a = await getApp();
  const c = new Client(a.getHttpServer());
  const email = `${unique('u')}@example.test`;
  const res = await c.post('/api/v1/auth/register', { name, email, password: PASSWORD });
  if (res.status !== 201) throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  return { client: c, id: res.body.id as string, email, name };
}

/** Next local date (Europe/Belgrade) with the given ISO weekday, at least `minDays` ahead. */
export function nextWeekday(weekday: number, minDays = 2, zone = 'Europe/Belgrade') {
  let d = DateTime.now().setZone(zone).startOf('day').plus({ days: minDays });
  while (d.weekday !== weekday) d = d.plus({ days: 1 });
  return d.toISODate()!;
}

export const localIso = (date: string, hhmm: string, zone = 'Europe/Belgrade') => DateTime.fromISO(`${date}T${hhmm}`, { zone }).toUTC().toISO()!;

/**
 * A published business with two staff members (A and B), one 30-minute service both can do,
 * opening hours Mon–Sat 09:00–17:00, instant confirmation, 15-minute slots, no advance limits.
 */
export async function setupBusiness(opts: { confirmationMode?: 'AUTO' | 'MANUAL'; pendingExpiryMinutes?: number } = {}) {
  const owner = await newUser('Owner');
  const cats = await owner.client.get('/api/v1/categories');
  const res = await owner.client.post('/api/v1/businesses', { name: unique('Shop'), categoryId: cats.body[0]?.id ?? null, ownerIsStaff: true, ownerStaffName: 'Staff A' });
  if (res.status !== 201) throw new Error(`create business ${res.status} ${JSON.stringify(res.body)}`);
  const businessId = res.body.id as string;
  const slug = res.body.slug as string;
  const base = `/api/v1/manage/${businessId}`;
  const hours = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 540, endMin: 1020 }));
  await owner.client.put(`${base}/schedule`, { staffId: null, hours, breaks: [] });
  await owner.client.patch(`${base}/policy`, { minAdvanceMinutes: 0, slotIntervalMinutes: 15, confirmationMode: opts.confirmationMode ?? 'AUTO', pendingExpiryMinutes: opts.pendingExpiryMinutes ?? 60, cancellationNoticeMinutes: 60 });
  const staff = await owner.client.get(`${base}/staff`);
  const staffA = staff.body[0].id as string;
  const b = await owner.client.post(`${base}/staff`, { displayName: 'Staff B' });
  const staffB = b.body.id as string;
  const svc = await owner.client.post(`${base}/services`, { name: 'Cut', durationMin: 30, priceCents: 1500, staffIds: [staffA, staffB] });
  if (svc.status !== 201) throw new Error(`service ${svc.status} ${JSON.stringify(svc.body)}`);
  const pub = await owner.client.post(`${base}/publish`);
  if (pub.status !== 200) throw new Error(`publish ${pub.status} ${JSON.stringify(pub.body)}`);
  return { owner, businessId, slug, base, staffA, staffB, serviceId: svc.body.id as string };
}

export async function book(c: Client, slug: string, serviceId: string, staffId: string, startsAt: string) {
  return c.post('/api/v1/bookings', { businessSlug: slug, serviceId, staffId, startsAt });
}
