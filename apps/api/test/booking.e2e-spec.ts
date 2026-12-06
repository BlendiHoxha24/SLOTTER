import { createPrismaClient } from '../src/prisma/prisma.service.js';
import { book, closeApp, localIso, newUser, nextWeekday, setupBusiness } from './helpers.js';

const prisma = createPrismaClient(process.env.DATABASE_URL);

afterAll(async () => {
  await closeApp();
  await prisma.$disconnect();
});

describe('booking (real PostgreSQL)', () => {
  it('1. two customers booking the same staff member and time: exactly one succeeds', async () => {
    const biz = await setupBusiness();
    const date = nextWeekday(2);
    const t = localIso(date, '10:00');
    const customers = await Promise.all(Array.from({ length: 6 }, (_, i) => newUser(`C${i}`)));
    const results = await Promise.all(customers.map((c) => book(c.client, biz.slug, biz.serviceId, biz.staffA, t)));
    const codes = results.map((r) => r.status).sort((a, b) => a - b);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(5);
    for (const r of results.filter((x) => x.status === 409)) expect(r.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect(await prisma.appointment.count({ where: { staffId: biz.staffA, status: { in: ['CONFIRMED', 'PENDING'] } } })).toBe(1);
  });

  it('2. two customers booking different staff members at the same time both succeed', async () => {
    const biz = await setupBusiness();
    const t = localIso(nextWeekday(3), '11:00');
    const [c1, c2] = await Promise.all([newUser(), newUser()]);
    const [r1, r2] = await Promise.all([book(c1.client, biz.slug, biz.serviceId, biz.staffA, t), book(c2.client, biz.slug, biz.serviceId, biz.staffB, t)]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
  });

  it('"any staff" fills each free staff member once, then reports conflict', async () => {
    const biz = await setupBusiness();
    const t = localIso(nextWeekday(4), '12:00');
    const users = await Promise.all([newUser(), newUser(), newUser()]);
    const res = await Promise.all(users.map((u) => book(u.client, biz.slug, biz.serviceId, 'any', t)));
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 201, 409]);
    const staffUsed = res.filter((r) => r.status === 201).map((r) => r.body.staffId as string).sort((a, b) => a.localeCompare(b));
    expect(staffUsed).toEqual([biz.staffA, biz.staffB].sort((a, b) => a.localeCompare(b)));
  });

  it('3/5. overlapping services and buffers are rejected by the API', async () => {
    const biz = await setupBusiness();
    await biz.owner.client.patch(`${biz.base}/services/${biz.serviceId}`, { bufferMin: 15 });
    const date = nextWeekday(5);
    const c = await newUser();
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:00'))).status).toBe(201);
    // 10:30 would overlap the 15-minute buffer (occupied until 10:45)
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:30'))).status).toBe(409);
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:45'))).status).toBe(201);
    // availability endpoint agrees
    const avail = await c.client.get(`/api/v1/businesses/${biz.slug}/availability?serviceId=${biz.serviceId}&staffId=${biz.staffA}&date=${date}`);
    const starts = avail.body.slots.map((s: { startsAt: string }) => s.startsAt);
    expect(starts).not.toContain(localIso(date, '10:30'));
    expect(starts).not.toContain(localIso(date, '10:00'));
  });

  it('6/9/11. staff breaks, special hours and blocked intervals are enforced at booking time', async () => {
    const biz = await setupBusiness();
    const date = nextWeekday(2, 9);
    await biz.owner.client.put(`${biz.base}/schedule`, { staffId: biz.staffA, customHours: false, hours: [], breaks: [{ weekday: 2, startMin: 720, endMin: 780, label: 'Lunch' }] });
    const c = await newUser();
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '12:00'))).status).toBe(409);
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffB, localIso(date, '12:00'))).status).toBe(201);

    const block = await biz.owner.client.post(`${biz.base}/blocked-times`, { staffId: biz.staffB, startsAt: localIso(date, '14:00'), endsAt: localIso(date, '15:00'), reason: 'Training' });
    expect(block.status).toBe(201);
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffB, localIso(date, '14:30'))).status).toBe(409);

    const special = await biz.owner.client.post(`${biz.base}/special-hours`, { date, isClosed: false, startMin: 9 * 60, endMin: 13 * 60 });
    expect(special.status).toBe(201);
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '15:30'))).status).toBe(409);
  });

  it('8/10. days off and blocked dates', async () => {
    const biz = await setupBusiness();
    const date = nextWeekday(4, 9);
    await biz.owner.client.post(`${biz.base}/blocked-times`, { staffId: null, startsAt: localIso(date, '00:00'), endsAt: localIso(date, '23:59'), kind: 'HOLIDAY', reason: 'Holiday' });
    const c = await newUser();
    expect((await book(c.client, biz.slug, biz.serviceId, 'any', localIso(date, '10:00'))).status).toBe(409);
    const sunday = nextWeekday(7);
    expect((await book(c.client, biz.slug, biz.serviceId, 'any', localIso(sunday, '10:00'))).status).toBe(409);
  });

  it('12. a staff member not assigned to the service cannot be booked for it', async () => {
    const biz = await setupBusiness();
    const other = await biz.owner.client.post(`${biz.base}/staff`, { displayName: 'Staff C' });
    const c = await newUser();
    const r = await book(c.client, biz.slug, biz.serviceId, other.body.id, localIso(nextWeekday(2), '10:00'));
    expect(r.status).toBe(404);
  });

  it('13. resource conflicts: one room shared by two staff', async () => {
    const biz = await setupBusiness();
    const room = await biz.owner.client.post(`${biz.base}/resources`, { name: 'Room 1' });
    await biz.owner.client.patch(`${biz.base}/services/${biz.serviceId}`, { resourceIds: [room.body.id] });
    const t = localIso(nextWeekday(3, 9), '10:00');
    const [c1, c2] = await Promise.all([newUser(), newUser()]);
    const res = await Promise.all([book(c1.client, biz.slug, biz.serviceId, biz.staffA, t), book(c2.client, biz.slug, biz.serviceId, biz.staffB, t)]);
    expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(res.find((r) => r.status === 201)!.body.resourceId).toBe(room.body.id);
  });

  it('14. an expired pending booking stops blocking the slot', async () => {
    const biz = await setupBusiness({ confirmationMode: 'MANUAL', pendingExpiryMinutes: 30 });
    const t = localIso(nextWeekday(5, 9), '10:00');
    const [c1, c2] = await Promise.all([newUser(), newUser()]);
    const first = await book(c1.client, biz.slug, biz.serviceId, biz.staffA, t);
    expect(first.status).toBe(201);
    expect(first.body.status).toBe('PENDING');
    expect((await book(c2.client, biz.slug, biz.serviceId, biz.staffA, t)).status).toBe(409);
    await prisma.appointment.update({ where: { id: first.body.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const second = await book(c2.client, biz.slug, biz.serviceId, biz.staffA, t);
    expect(second.status).toBe(201);
    const expired = await prisma.appointment.findUniqueOrThrow({ where: { id: first.body.id } });
    expect(expired.status).toBe('CANCELLED');
    expect(expired.cancelReason).toMatch(/Expired/);
    // the owner cannot confirm an expired request
    const confirm = await biz.owner.client.post(`${biz.base}/appointments/${first.body.id}/confirm`);
    expect(confirm.status).toBe(409);
  });

  it('pending → confirm by owner; reject frees the slot', async () => {
    const biz = await setupBusiness({ confirmationMode: 'MANUAL' });
    const t = localIso(nextWeekday(6, 9), '10:00');
    const c = await newUser();
    const a = await book(c.client, biz.slug, biz.serviceId, biz.staffA, t);
    const confirmed = await biz.owner.client.post(`${biz.base}/appointments/${a.body.id}/confirm`);
    expect(confirmed.status).toBe(201);
    expect(confirmed.body.status).toBe('CONFIRMED');
    const b = await book(c.client, biz.slug, biz.serviceId, biz.staffB, t);
    const rejected = await biz.owner.client.post(`${biz.base}/appointments/${b.body.id}/reject`, { reason: 'Fully booked' });
    expect(rejected.body.status).toBe('REJECTED');
    expect((await book(c.client, biz.slug, biz.serviceId, biz.staffB, t)).status).toBe(201);
    const notes = await c.client.get('/api/v1/notifications');
    expect(notes.body.items.map((n: { type: string }) => n.type)).toEqual(expect.arrayContaining(['BOOKING_CONFIRMED', 'BOOKING_REJECTED']));
  });

  it('15. cancellation reopens the slot', async () => {
    const biz = await setupBusiness();
    const t = localIso(nextWeekday(2, 16), '09:00');
    const [c1, c2] = await Promise.all([newUser(), newUser()]);
    const a = await book(c1.client, biz.slug, biz.serviceId, biz.staffA, t);
    expect((await book(c2.client, biz.slug, biz.serviceId, biz.staffA, t)).status).toBe(409);
    const cancel = await c1.client.post(`/api/v1/me/appointments/${a.body.id}/cancel`, { reason: 'Changed plans' });
    expect(cancel.body.status).toBe('CANCELLED');
    expect((await book(c2.client, biz.slug, biz.serviceId, biz.staffA, t)).status).toBe(201);
  });

  it('16. rescheduling into an unavailable slot keeps the original booking', async () => {
    const biz = await setupBusiness();
    const date = nextWeekday(3, 16);
    const [c1, c2] = await Promise.all([newUser(), newUser()]);
    const mine = await book(c1.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:00'));
    await book(c2.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '11:00'));
    const r = await c1.client.post(`/api/v1/me/appointments/${mine.body.id}/reschedule`, { startsAt: localIso(date, '11:00') });
    expect(r.status).toBe(409);
    const after = await prisma.appointment.findUniqueOrThrow({ where: { id: mine.body.id } });
    expect(after.startsAt.toISOString()).toBe(new Date(localIso(date, '10:00')).toISOString());
    expect(after.status).toBe('CONFIRMED');
    // a valid reschedule moves it and frees the old time
    const ok = await c1.client.post(`/api/v1/me/appointments/${mine.body.id}/reschedule`, { startsAt: localIso(date, '13:00') });
    expect(ok.status).toBe(201);
    expect((await book(c2.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, '10:00'))).status).toBe(201);
    const events = await prisma.appointmentEvent.findMany({ where: { appointmentId: mine.body.id } });
    expect(events.map((e) => e.type)).toContain('rescheduled');
  });

  it('19. simultaneous cancellation and rescheduling leave one consistent outcome', async () => {
    const biz = await setupBusiness();
    const date = nextWeekday(4, 16);
    const c = await newUser();
    for (let i = 0; i < 3; i++) {
      const a = await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(date, `1${i}:00`));
      const [cancel, move] = await Promise.all([
        c.client.post(`/api/v1/me/appointments/${a.body.id}/cancel`, { expectedVersion: 1 }),
        c.client.post(`/api/v1/me/appointments/${a.body.id}/reschedule`, { startsAt: localIso(date, `1${i}:30`), expectedVersion: 1 }),
      ]);
      // With the same expected version exactly one of them wins; the other gets 409.
      expect([cancel.status, move.status].sort((a, b) => a - b)).toEqual([201, 409]);
      const row = await prisma.appointment.findUniqueOrThrow({ where: { id: a.body.id } });
      expect(row.version).toBe(2);
      if (cancel.status === 201) expect(row.status).toBe('CANCELLED');
      else expect(row.startsAt.toISOString()).toBe(new Date(localIso(date, `1${i}:30`)).toISOString());
    }
  });

  it('17. availability is returned in the business timezone', async () => {
    const biz = await setupBusiness();
    await biz.owner.client.patch(biz.base, { timezone: 'America/New_York' });
    const date = nextWeekday(2, 3, 'America/New_York');
    const c = await newUser();
    const avail = await c.client.get(`/api/v1/businesses/${biz.slug}/availability?serviceId=${biz.serviceId}&staffId=any&date=${date}`);
    expect(avail.body.timezone).toBe('America/New_York');
    expect(avail.body.slots[0].startsAt).toBe(new Date(localIso(date, '09:00', 'America/New_York')).toISOString());
  });

  it('customer cannot cancel inside the notice period; business still can', async () => {
    const biz = await setupBusiness();
    await biz.owner.client.patch(`${biz.base}/policy`, { cancellationNoticeMinutes: 43200 });
    const c = await newUser();
    const a = await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(nextWeekday(5, 2), '10:00'));
    const late = await c.client.post(`/api/v1/me/appointments/${a.body.id}/cancel`);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('TOO_LATE');
    const byOwner = await biz.owner.client.post(`${biz.base}/appointments/${a.body.id}/cancel`, { reason: 'Barber sick' });
    expect(byOwner.body.status).toBe('CANCELLED');
  });

  it('history keeps the booked name, duration and price after the service changes', async () => {
    const biz = await setupBusiness();
    const c = await newUser();
    const a = await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(nextWeekday(6, 2), '10:00'));
    await biz.owner.client.patch(`${biz.base}/services/${biz.serviceId}`, { name: 'Premium cut', priceCents: 9900, durationMin: 60 });
    const del = await biz.owner.client.delete(`${biz.base}/services/${biz.serviceId}`);
    expect(del.body.result).toBe('retired');
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: a.body.id } });
    expect([row.serviceName, row.priceCents, row.durationMin]).toEqual(['Cut', 1500, 30]);
  });

  it('database exclusion constraint rejects overlapping rows even without the application', async () => {
    const biz = await setupBusiness();
    const c = await newUser();
    const a = await book(c.client, biz.slug, biz.serviceId, biz.staffA, localIso(nextWeekday(2, 23), '10:00'));
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: a.body.id } });
    const { id: _id, createdAt: _c, updatedAt: _u, ...copy } = row;
    await expect(prisma.appointment.create({ data: { ...copy, startsAt: new Date(row.startsAt.getTime() + 600_000), occupiedStart: new Date(row.startsAt.getTime() + 600_000) } })).rejects.toThrow();
    // A cancelled row does not take part in the constraint.
    await expect(prisma.appointment.create({ data: { ...copy, status: 'CANCELLED' } })).resolves.toBeTruthy();
  });

  it('database rejects an appointment whose staff belongs to another business', async () => {
    const [x, y] = await Promise.all([setupBusiness(), setupBusiness()]);
    const c = await newUser();
    const a = await book(c.client, x.slug, x.serviceId, x.staffA, localIso(nextWeekday(3, 23), '10:00'));
    await expect(prisma.appointment.update({ where: { id: a.body.id }, data: { staffId: y.staffA } })).rejects.toThrow();
  });
});
