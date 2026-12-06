import { DateTime } from 'luxon';
import { DemoError, inspectDemo, resetDemo, seedDemo } from '../src/database/demo/seed-demo.js';
import { createPrismaClient } from '../src/prisma/prisma.service.js';
import { Client, book, closeApp, getApp, newUser } from './helpers.js';

const prisma = createPrismaClient(process.env.DATABASE_URL);
const DEMO_PW = 'demo-integration-pass-1';

afterAll(async () => {
  await resetDemo(prisma, { force: true }).catch(() => undefined);
  await closeApp();
  await prisma.$disconnect();
});

describe('demo environment', () => {
  it('seeds published demo businesses with bookings, marked as demo', { timeout: 240_000 }, async () => {
    const s = await seedDemo(prisma, { password: DEMO_PW, adminPassword: `${DEMO_PW}-admin` });
    expect(s.businesses).toBeGreaterThanOrEqual(10);
    expect(s.appointments).toBeGreaterThan(1000);
    for (const status of ['COMPLETED', 'CONFIRMED', 'CANCELLED', 'NO_SHOW', 'PENDING']) expect(s.byStatus[status]).toBeGreaterThan(0);
    expect(await prisma.business.count({ where: { isDemo: true, status: 'PUBLISHED' } })).toBe(s.businesses);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@demo.slotter.test' } });
    expect(admin.platformRole).toBe('ADMIN');
    expect(admin.isDemo).toBe(true);
    // A second run refuses instead of duplicating.
    await expect(seedDemo(prisma, { password: DEMO_PW, adminPassword: DEMO_PW })).rejects.toBeInstanceOf(DemoError);
  });

  it('serves the owner dashboard figures from the demo bookings', async () => {
    const c = new Client((await getApp()).getHttpServer());
    expect((await c.post('/api/v1/auth/login', { email: 'owner@demo.slotter.test', password: DEMO_PW })).status).toBe(200);
    const biz = (await c.get('/api/v1/businesses/atelier-fade')).body as { id: string };
    const stats = await c.get(`/api/v1/manage/${biz.id}/stats?days=30`);
    expect(stats.status).toBe(200);
    expect(stats.body.revenueCents).toBeGreaterThan(0);
    expect(stats.body.topServices[0]).toMatchObject({ name: expect.any(String), count: expect.any(Number) });
    expect(stats.body.staff.map((x: { name: string }) => x.name).sort()).toEqual(['Arta', 'Dren', 'Ilir']);
    expect(stats.body.customers.total).toBeGreaterThan(0);
    expect(stats.body.customers.new).toBeLessThanOrEqual(stats.body.customers.total);
    expect(stats.body.trend.some((t: { revenueCents: number }) => t.revenueCents > 0)).toBe(true);
  });

  it('does not let anyone register an address in the demo domain', async () => {
    const c = new Client((await getApp()).getHttpServer());
    const res = await c.post('/api/v1/auth/register', { name: 'Not Demo', email: 'someone@demo.slotter.test', password: 'a-long-password-42' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EMAIL_RESERVED');
  });

  it('reset refuses when a real account booked at a demo business, then removes only demo rows', { timeout: 120_000 }, async () => {
    const visitor = await newUser('Real Visitor');
    const biz = (await visitor.client.get('/api/v1/businesses/atelier-fade')).body as { services: { id: string; name: string }[] };
    const serviceId = biz.services.find((x) => x.name === 'Haircut')!.id;
    let booked = false;
    for (let d = 2; d < 20 && !booked; d++) {
      const date = DateTime.now().setZone('Europe/Belgrade').plus({ days: d }).toISODate()!;
      const av = await visitor.client.get(`/api/v1/businesses/atelier-fade/availability?serviceId=${serviceId}&staffId=any&date=${date}`);
      if (!av.body.slots.length) continue;
      expect((await book(visitor.client, 'atelier-fade', serviceId, 'any', av.body.slots[0].startsAt)).status).toBe(201);
      booked = true;
    }
    expect(booked).toBe(true);

    expect((await inspectDemo(prisma)).visitorBookings).toBe(1);
    await expect(resetDemo(prisma)).rejects.toBeInstanceOf(DemoError);

    const realUsers = await prisma.user.count({ where: { isDemo: false } });
    const realBusinesses = await prisma.business.count({ where: { isDemo: false } });
    await resetDemo(prisma, { force: true });
    expect(await prisma.business.count({ where: { isDemo: true } })).toBe(0);
    expect(await prisma.user.count({ where: { isDemo: true } })).toBe(0);
    expect(await prisma.user.count({ where: { isDemo: false } })).toBe(realUsers);
    expect(await prisma.business.count({ where: { isDemo: false } })).toBe(realBusinesses);
    expect(await prisma.user.findUnique({ where: { id: visitor.id } })).not.toBeNull();
  });

  it('never adopts an existing non-demo account that uses a demo address', async () => {
    await prisma.user.create({ data: { email: 'customer@demo.slotter.test', name: 'Pre-existing', passwordHash: 'x' } });
    try {
      await expect(seedDemo(prisma, { password: DEMO_PW, adminPassword: DEMO_PW })).rejects.toThrow(/not demo accounts/);
      expect(await prisma.business.count({ where: { isDemo: true } })).toBe(0);
    } finally {
      await prisma.user.delete({ where: { email: 'customer@demo.slotter.test' } });
    }
  });
});
