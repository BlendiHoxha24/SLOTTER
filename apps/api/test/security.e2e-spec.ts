import request from 'supertest';
import { createPrismaClient } from '../src/prisma/prisma.service.js';
import { Client, PASSWORD, book, closeApp, getApp, localIso, newUser, nextWeekday, setupBusiness } from './helpers.js';

const prisma = createPrismaClient(process.env.DATABASE_URL);

afterAll(async () => {
  await closeApp();
  await prisma.$disconnect();
});

async function makeAdmin() {
  const u = await newUser('Admin');
  await prisma.user.update({ where: { id: u.id }, data: { platformRole: 'ADMIN' } });
  return u;
}

describe('authentication', () => {
  it('registers, signs in, reads the session, signs out', async () => {
    const u = await newUser('Ana');
    expect((await u.client.get('/api/v1/auth/me')).body.email).toBe(u.email);
    expect((await u.client.post('/api/v1/auth/logout')).status).toBe(204);
    expect((await u.client.get('/api/v1/auth/me')).status).toBe(401);
    const login = await u.client.post('/api/v1/auth/login', { email: u.email.toUpperCase(), password: PASSWORD });
    expect(login.status).toBe(200);
    expect((await u.client.get('/api/v1/auth/me')).body.id).toBe(u.id);
  });

  it('reports the session without failing when signed out', async () => {
    const u = await newUser('Sessa');
    const signedIn = await u.client.get('/api/v1/auth/session');
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.user).toMatchObject({ id: u.id, email: u.email });
    expect(signedIn.body.user.passwordHash).toBeUndefined();
    await u.client.post('/api/v1/auth/logout');
    const signedOut = await u.client.get('/api/v1/auth/session');
    expect(signedOut.status).toBe(200);
    expect(signedOut.body).toEqual({ user: null });
    const anonymous = await request((await getApp()).getHttpServer()).get('/api/v1/auth/session');
    expect(anonymous.status).toBe(200);
    expect(anonymous.body).toEqual({ user: null });
  });

  it('rejects duplicate e-mails, wrong passwords and weak passwords', async () => {
    const u = await newUser();
    const c = new Client((await getApp()).getHttpServer());
    expect((await c.post('/api/v1/auth/register', { name: 'Dup', email: u.email, password: PASSWORD })).status).toBe(409);
    const wrong = await c.post('/api/v1/auth/login', { email: u.email, password: 'not-the-password-1' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    const weak = await c.post('/api/v1/auth/register', { name: 'Weak', email: 'weak@example.test', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.details.some((d: { path: string }) => d.path === 'password')).toBe(true);
  });

  it('does not store or return the password', async () => {
    const u = await newUser();
    const me = await u.client.get('/api/v1/auth/me');
    expect(JSON.stringify(me.body)).not.toContain(PASSWORD);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.passwordHash).not.toContain(PASSWORD);
    expect(row.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rate-limits repeated sign-in attempts', async () => {
    process.env.THROTTLE_IN_TESTS = 'true';
    try {
      const c = new Client((await getApp()).getHttpServer());
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) codes.push((await c.post('/api/v1/auth/login', { email: 'brute@example.test', password: 'guess-guess-1' })).status);
      expect(codes.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(codes.slice(10)).toEqual([429, 429]);
    } finally {
      delete process.env.THROTTLE_IN_TESTS;
    }
  });

  it('requires the CSRF token for state-changing requests', async () => {
    const app = await getApp();
    const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: 'a@b.test', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_REJECTED');
  });

  it('password reset: same answer for unknown e-mails, token is single-use, old sessions end', async () => {
    const u = await newUser();
    const anon = new Client((await getApp()).getHttpServer());
    const unknown = await anon.post('/api/v1/auth/forgot-password', { email: 'nobody@example.test' });
    const known = await anon.post('/api/v1/auth/forgot-password', { email: u.email });
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);

    const admin = await makeAdmin();
    const link = await admin.client.post(`/api/v1/admin/users/${u.id}/reset-link`);
    // The token travels in the URL fragment, so it never reaches server logs or Referer headers.
    const resetUrl = new URL(link.body.url);
    expect(resetUrl.searchParams.get('token')).toBeNull();
    const token = new URLSearchParams(resetUrl.hash.slice(1)).get('token')!;
    expect(token).toBeTruthy();
    expect((await anon.post('/api/v1/auth/reset-password', { token, password: 'brand-new-pass-7' })).status).toBe(204);
    expect((await anon.post('/api/v1/auth/reset-password', { token, password: 'another-pass-8' })).status).toBe(400);
    expect((await u.client.get('/api/v1/auth/me')).status).toBe(401);
    expect((await anon.post('/api/v1/auth/login', { email: u.email, password: 'brand-new-pass-7' })).status).toBe(200);
  });

  it('exports and deletes an account, anonymising appointments', async () => {
    const biz = await setupBusiness();
    const u = await newUser('Leaving Person');
    const a = await book(u.client, biz.slug, biz.serviceId, biz.staffA, localIso(nextWeekday(2), '15:00'));
    const exp = await u.client.get('/api/v1/account/export');
    expect(exp.body.account.appointments).toHaveLength(1);
    expect((await u.client.delete('/api/v1/account', { password: PASSWORD, confirm: 'DELETE' })).status).toBe(204);
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(row.customerName).toBe('Deleted customer');
    expect(row.status).toBe('CANCELLED');
    const user = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(user.email).not.toBe(u.email);
    expect(user.deletedAt).not.toBeNull();
  });
});

describe('20. tenant isolation and authorisation', () => {
  it('an owner cannot read or change another business', async () => {
    const [x, y] = await Promise.all([setupBusiness(), setupBusiness()]);
    const probes = [
      x.owner.client.get(`/api/v1/manage/${y.businessId}`),
      x.owner.client.get(`/api/v1/manage/${y.businessId}/appointments`),
      x.owner.client.get(`/api/v1/manage/${y.businessId}/customers`),
      x.owner.client.get(`/api/v1/manage/${y.businessId}/staff`),
      x.owner.client.patch(`/api/v1/manage/${y.businessId}`, { name: 'Hijacked' }),
      x.owner.client.post(`/api/v1/manage/${y.businessId}/services`, { name: 'Evil', durationMin: 30, priceCents: 0 }),
    ];
    for (const r of await Promise.all(probes)) expect(r.status).toBe(404);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: y.businessId } })).name).not.toBe('Hijacked');
  });

  it('IDs from another business are rejected inside an owned business', async () => {
    const [x, y] = await Promise.all([setupBusiness(), setupBusiness()]);
    // Y's service and staff, addressed through X's routes
    expect((await x.owner.client.patch(`${x.base}/services/${y.serviceId}`, { priceCents: 1 })).status).toBe(404);
    expect((await x.owner.client.patch(`${x.base}/staff/${y.staffA}`, { displayName: 'x' })).status).toBe(404);
    expect((await x.owner.client.put(`${x.base}/staff/${x.staffA}/services`, { serviceIds: [y.serviceId] })).status).toBe(404);
    expect((await x.owner.client.post(`${x.base}/services`, { name: 'Mix', durationMin: 30, priceCents: 0, staffIds: [y.staffA] })).status).toBe(404);
    expect((await x.owner.client.put(`${x.base}/schedule`, { staffId: y.staffA, hours: [], breaks: [] })).status).toBe(404);
    const c = await newUser();
    const appt = await book(c.client, y.slug, y.serviceId, y.staffA, localIso(nextWeekday(3), '15:00'));
    expect((await x.owner.client.post(`${x.base}/appointments/${appt.body.id}/cancel`)).status).toBe(404);
    expect((await x.owner.client.get(`${x.base}/appointments/${appt.body.id}`)).status).toBe(404);
    expect((await x.owner.client.get(`${x.base}/customers/${c.id}`)).status).toBe(404);
    // and cannot book Y's service through X's slug
    expect((await book(c.client, x.slug, y.serviceId, 'any', localIso(nextWeekday(3), '16:00'))).status).toBe(404);
  });

  it('customers only see their own appointments', async () => {
    const biz = await setupBusiness();
    const [a, b] = await Promise.all([newUser(), newUser()]);
    const appt = await book(a.client, biz.slug, biz.serviceId, biz.staffA, localIso(nextWeekday(4), '15:00'));
    expect((await b.client.get(`/api/v1/me/appointments/${appt.body.id}`)).status).toBe(404);
    expect((await b.client.post(`/api/v1/me/appointments/${appt.body.id}/cancel`)).status).toBe(404);
    expect((await b.client.get(`/api/v1/me/appointments/${appt.body.id}/ics`)).status).toBe(404);
    expect((await b.client.get(`/api/v1/manage/${biz.businessId}/appointments`)).status).toBe(404);
  });

  it('reschedule slots use the booking itself: own time is free, others cannot ask', async () => {
    const biz = await setupBusiness();
    const [a, b] = await Promise.all([newUser(), newUser()]);
    const date = nextWeekday(2);
    const appt = await book(a.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:00'));
    expect(appt.status).toBe(201);
    const own = await a.client.get(`/api/v1/me/appointments/${appt.body.id}/slots?date=${date}`);
    expect(own.status).toBe(200);
    const starts = own.body.slots.map((s: { startsAt: string }) => s.startsAt);
    // 10:15 overlaps the booking being moved, so only this endpoint (not public availability) offers it
    expect(starts).toContain(localIso(date, '10:15'));
    const pub = await a.client.get(`/api/v1/businesses/${biz.slug}/availability?serviceId=${biz.serviceId}&staffId=${biz.staffA}&date=${date}`);
    expect(pub.body.slots.map((s: { startsAt: string }) => s.startsAt)).not.toContain(localIso(date, '10:15'));
    expect((await b.client.get(`/api/v1/me/appointments/${appt.body.id}/slots?date=${date}`)).status).toBe(404);
  });

  it('staff see only their own appointments and cannot do owner actions', async () => {
    const biz = await setupBusiness();
    const inv = await biz.owner.client.post(`${biz.base}/staff/${biz.staffB}/invite`);
    const inviteUrl = new URL(inv.body.url);
    expect(inviteUrl.pathname).toBe('/invite');
    const token = new URLSearchParams(inviteUrl.hash.slice(1)).get('token');
    const staffUser = await newUser('Staff B person');
    expect((await staffUser.client.post('/api/v1/invites/accept', { token })).status).toBe(200);
    expect((await newUser()).client).toBeTruthy();
    // invite cannot be reused
    const other = await newUser();
    expect((await other.client.post('/api/v1/invites/accept', { token })).status).toBe(404);
    // colleagues see names, not login e-mails or permission flags
    const team = await staffUser.client.get(`${biz.base}/staff`);
    expect(team.status).toBe(200);
    expect(team.body.every((s: { account: unknown }) => s.account === null)).toBe(true);
    expect((await biz.owner.client.get(`${biz.base}/staff`)).body.some((s: { account: unknown }) => s.account !== null)).toBe(true);

    const c = await newUser();
    const date = nextWeekday(5);
    const mine = await book(c.client, biz.slug, biz.serviceId, biz.staffB, localIso(date, '10:00'));
    const notMine = await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:00'));
    const list = await staffUser.client.get(`${biz.base}/appointments`);
    expect(list.status).toBe(200);
    expect(list.body.items.map((a: { id: string }) => a.id)).toEqual([mine.body.id]);
    expect((await staffUser.client.post(`${biz.base}/appointments/${notMine.body.id}/cancel`)).status).toBe(404);
    expect((await staffUser.client.post(`${biz.base}/appointments/${mine.body.id}/cancel`, { reason: 'Sick' })).status).toBe(201);
    expect((await staffUser.client.post(`${biz.base}/services`, { name: 'X', durationMin: 30, priceCents: 0 })).status).toBe(403);
    expect((await staffUser.client.patch(biz.base, { name: 'X' })).status).toBe(403);
    expect((await staffUser.client.get(`${biz.base}/stats`)).status).toBe(403);
    // customer list allowed by default (canViewCustomers), then revoked
    expect((await staffUser.client.get(`${biz.base}/customers`)).status).toBe(200);
    await biz.owner.client.patch(`${biz.base}/staff/${biz.staffB}`, { canViewCustomers: false });
    expect((await staffUser.client.get(`${biz.base}/customers`)).status).toBe(403);
  });

  it('admin endpoints require the ADMIN role', async () => {
    const u = await newUser();
    for (const path of ['/api/v1/admin/stats', '/api/v1/admin/users', '/api/v1/admin/businesses', '/api/v1/admin/audit']) {
      expect((await u.client.get(path)).status).toBe(403);
    }
    const anon = new Client((await getApp()).getHttpServer());
    expect((await anon.get('/api/v1/admin/stats')).status).toBe(401);
    const admin = await makeAdmin();
    expect((await admin.client.get('/api/v1/admin/stats')).status).toBe(200);
  });

  it('a deactivated business disappears and cannot be booked', async () => {
    const biz = await setupBusiness();
    const admin = await makeAdmin();
    expect((await admin.client.patch(`/api/v1/admin/businesses/${biz.businessId}`, { isActive: false, reason: 'Spam' })).status).toBe(200);
    const c = await newUser();
    expect((await c.client.get(`/api/v1/businesses/${biz.slug}`)).status).toBe(404);
    expect((await book(c.client, biz.slug, biz.serviceId, 'any', localIso(nextWeekday(2), '10:00'))).status).toBe(404);
    expect((await biz.owner.client.post(`${biz.base}/publish`)).status).toBe(403);
    const audit = await admin.client.get('/api/v1/admin/audit');
    expect(audit.body.some((e: { action: string }) => e.action === 'admin.business_deactivated')).toBe(true);
  });

  it('drafts are not public and cannot publish until ready', async () => {
    const owner = await newUser();
    const created = await owner.client.post('/api/v1/businesses', { name: 'Draft Place', ownerIsStaff: false });
    const pub = await owner.client.post(`/api/v1/manage/${created.body.id}/publish`);
    expect(pub.status).toBe(422);
    expect(pub.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['category', 'services']));
    expect((await owner.client.get(`/api/v1/businesses/${created.body.slug}`)).status).toBe(404);
  });

  it('rejects files that are not real images', async () => {
    const biz = await setupBusiness();
    await biz.owner.client.ensureCsrf();
    const app = await getApp();
    const fake = await request(app.getHttpServer())
      .post(`${biz.base}/media/logo`)
      .set('Cookie', biz.owner.client.cookieHeader())
      .set('x-csrf-token', biz.owner.client.cookies.get('slotter_csrf') ?? '')
      .attach('file', Buffer.from('<svg onload=alert(1)>'), { filename: 'logo.png', contentType: 'image/png' });
    expect(fake.status).toBe(422);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const ok = await request(app.getHttpServer())
      .post(`${biz.base}/media/logo`)
      .set('Cookie', biz.owner.client.cookieHeader())
      .set('x-csrf-token', biz.owner.client.cookies.get('slotter_csrf') ?? '')
      .attach('file', png, { filename: 'logo.png', contentType: 'image/png' });
    expect(ok.status).toBe(201);
    const img = await request(app.getHttpServer()).get(ok.body.url);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
  });
});
