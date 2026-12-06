/**
 * Demo environment: creates and removes the fictional businesses, people and bookings in catalog.ts.
 * Everything it creates is marked isDemo (users, businesses); everything else hangs off those rows,
 * so reset removes exactly the demo data. It never adopts or changes an existing non-demo account
 * and never sends e-mail (it writes rows directly; no notification delivery runs).
 */
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { DateTime } from 'luxon';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Block, SpecialDay } from '../../scheduling/engine.js';
import { ADMIN, BUSINESSES, CATEGORIES, CITY_SHARE, DEMO_DOMAIN, MAIN_CUSTOMER, NAME_PARTS, PRIVATE_NOTES, asciiSlug, type AccountDef } from './catalog.js';
import { coverPng } from './covers.js';
import { eventsFor, generateDrafts, pick, seeded, weighted, type BusinessRef, type Draft, type EventRow, type Rand, type StaffRef } from './generate.js';

export const DAYS_BACK = 90;
export const DAYS_AHEAD = 21;
const CUSTOMER_COUNT = 320;
const TZ = 'Europe/Belgrade';
const CHUNK = 1000;

export class DemoError extends Error {}

export interface DemoSummary {
  businesses: number;
  users: number;
  customers: number;
  appointments: number;
  byStatus: Record<string, number>;
}

interface Customer {
  email: string;
  name: string;
  phone: string;
  city: string;
}

/** Fictional customers, the same list every time. */
export function demoCustomers(): Customer[] {
  const r = seeded('slotter-demo-customers');
  const out: Customer[] = [];
  const seen = new Set<string>([MAIN_CUSTOMER.email]);
  while (out.length < CUSTOMER_COUNT) {
    const first = pick(r, NAME_PARTS.FIRST);
    const last = pick(r, NAME_PARTS.LAST);
    let local = `${asciiSlug(first)}.${asciiSlug(last)}`;
    for (let n = 2; seen.has(`${local}@${DEMO_DOMAIN}`); n++) local = `${asciiSlug(first)}.${asciiSlug(last)}${n}`;
    const email = `${local}@${DEMO_DOMAIN}`;
    seen.add(email);
    const city = weighted(r, CITY_SHARE, ([, w]) => w)[0];
    out.push({ email, name: `${first} ${last}`, phone: `+383 45 000 ${String(200 + out.length).padStart(3, '0')}`, city });
  }
  return out;
}

function accounts(): AccountDef[] {
  return BUSINESSES.flatMap((b) => b.staff.flatMap((s) => (s.account ? [s.account] : [])));
}

/** Every e-mail the demo would create. */
export function demoEmails(): string[] {
  return [ADMIN.email, MAIN_CUSTOMER.email, ...accounts().map((a) => a.email), ...demoCustomers().map((c) => c.email)];
}

async function chunked<T>(rows: T[], insert: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK));
}

/** Public holidays inside the demo window: closed, or short hours on the eves. */
function holidayRows(now: Date): { date: string; isClosed: boolean; startMin: number | null; endMin: number | null; note: string }[] {
  const today = DateTime.fromJSDate(now, { zone: TZ }).startOf('day');
  const from = today.minus({ days: DAYS_BACK }).toISODate()!;
  const to = today.plus({ days: 60 }).toISODate()!;
  const rows = [];
  for (const y of [today.year - 1, today.year, today.year + 1]) {
    rows.push(
      { date: `${y}-01-01`, isClosed: true, startMin: null, endMin: null, note: 'New Year' },
      { date: `${y}-01-02`, isClosed: true, startMin: null, endMin: null, note: 'New Year' },
      { date: `${y}-02-17`, isClosed: true, startMin: null, endMin: null, note: 'Independence Day' },
      { date: `${y}-12-24`, isClosed: false, startMin: 9 * 60, endMin: 14 * 60, note: 'Christmas Eve: short day' },
      { date: `${y}-12-25`, isClosed: true, startMin: null, endMin: null, note: 'Christmas' },
      { date: `${y}-12-31`, isClosed: false, startMin: 9 * 60, endMin: 14 * 60, note: "New Year's Eve: short day" },
    );
  }
  return rows.filter((h) => h.date >= from && h.date <= to);
}

export async function seedDemo(prisma: PrismaClient, opts: { password: string; adminPassword: string; now?: Date; log?: (m: string) => void }): Promise<DemoSummary> {
  const now = opts.now ?? new Date();
  const log = opts.log ?? (() => {});

  // ---- Preflight: never adopt or overwrite anything that is not demo data.
  if (await prisma.business.count({ where: { isDemo: true } })) throw new DemoError('Demo data is already present. Run demo:refresh to rebuild it, or demo:reset to remove it.');
  const emails = demoEmails();
  const clash = await prisma.user.findMany({ where: { email: { in: emails } }, select: { email: true, isDemo: true } });
  if (clash.some((u) => !u.isDemo)) throw new DemoError(`${clash.filter((u) => !u.isDemo).length} account(s) with a demo address exist and are not demo accounts; refusing to touch them.`);
  if (clash.length) throw new DemoError('Leftover demo accounts exist without demo businesses. Run demo:reset first.');
  const slugClash = await prisma.business.count({ where: { slug: { in: BUSINESSES.map((b) => b.slug) } } });
  if (slugClash) throw new DemoError(`${slugClash} business slug(s) used by the demo already exist; refusing to touch them.`);

  for (const c of CATEGORIES) await prisma.category.upsert({ where: { slug: c.slug }, create: c, update: {} });
  const categoryIds = new Map((await prisma.category.findMany({ select: { id: true, slug: true } })).map((c) => [c.slug, c.id]));

  // ---- People. One hash per password: the same password for every demo account of that kind.
  const [hash, adminHash] = await Promise.all([bcrypt.hash(opts.password, 12), bcrypt.hash(opts.adminPassword, 12)]);
  const since = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const customers = demoCustomers();
  const userRows = [
    { email: ADMIN.email, name: ADMIN.name, passwordHash: adminHash, platformRole: 'ADMIN' as const, createdAt: since(400) },
    { email: MAIN_CUSTOMER.email, name: MAIN_CUSTOMER.name, phone: MAIN_CUSTOMER.phone, passwordHash: hash, createdAt: since(150) },
    ...accounts().map((a, i) => ({ email: a.email, name: a.name, phone: `+383 44 000 ${String(500 + i).padStart(3, '0')}`, passwordHash: hash, createdAt: since(300 - i * 7) })),
    ...customers.map((c, i) => ({ email: c.email, name: c.name, phone: c.phone, passwordHash: hash, createdAt: since(200 - ((i * 37) % 190)) })),
  ];
  await chunked(userRows, (part) => prisma.user.createMany({ data: part.map((u) => ({ ...u, isDemo: true })) }));
  const users = new Map((await prisma.user.findMany({ where: { isDemo: true }, select: { id: true, email: true } })).map((u) => [u.email, u.id]));
  log(`Users: ${userRows.length}`);

  // ---- Businesses
  const holidays = holidayRows(now);
  const today = DateTime.fromJSDate(now, { zone: TZ }).startOf('day');
  const refs: BusinessRef[] = [];
  for (const [i, def] of BUSINESSES.entries()) {
    // Newest first on the discovery page, so the catalogue order is the order people see.
    const createdAt = since(140 + i * 9);
    const business = await prisma.business.create({
      data: {
        slug: def.slug, name: def.name, description: def.description, categoryId: categoryIds.get(def.category) ?? null,
        addressLine: def.addressLine, city: def.city, country: 'XK', phone: def.phone, email: def.email, timezone: TZ, currency: 'EUR',
        status: 'PUBLISHED', publishedAt: new Date(createdAt.getTime() + 2 * 86_400_000), isDemo: true, createdAt,
        confirmationMode: def.confirmationMode ?? 'AUTO', pendingExpiryMinutes: def.pendingExpiryMinutes ?? 720,
        minAdvanceMinutes: def.minAdvanceMinutes ?? 60, maxAdvanceDays: def.maxAdvanceDays ?? 60,
        cancellationNoticeMinutes: def.cancellationNoticeMinutes ?? 120, slotIntervalMinutes: def.slotIntervalMinutes ?? 15,
        allowAnyStaff: def.allowAnyStaff ?? true, cancellationPolicyText: def.policy, notifyOwnerOnBooking: true, emailCustomers: false,
        workingHours: { create: def.hours },
        breaks: { create: (def.breaks ?? []).map((b) => ({ ...b, label: 'Lunch' })) },
        specialHours: { create: def.holidays ? holidays : [] },
      },
    });
    const png = coverPng(def.motif, i);
    const cover = await prisma.mediaAsset.create({ data: { businessId: business.id, kind: 'COVER', mime: 'image/png', bytes: new Uint8Array(png), size: png.length, sha256: createHash('sha256').update(png).digest('hex') } });
    await prisma.business.update({ where: { id: business.id }, data: { coverId: cover.id } });

    const resourceIds = new Map<string, string>();
    for (const res of def.resources ?? []) {
      resourceIds.set(res.key, (await prisma.resource.create({ data: { businessId: business.id, name: res.name, kind: res.kind } })).id);
    }

    const staff: StaffRef[] = [];
    const blocks: Block[] = [];
    let ownerUserId = '';
    for (const [j, s] of def.staff.entries()) {
      const userId = s.account ? users.get(s.account.email)! : null;
      let memberId: string | null = null;
      if (s.account && userId) {
        const member = await prisma.businessMember.create({
          data: {
            businessId: business.id, userId, role: s.account.role,
            canManageAllAppointments: s.account.canManageAllAppointments ?? false, canViewCustomers: s.account.canViewCustomers ?? true, createdAt,
          },
        });
        memberId = member.id;
        if (s.account.role === 'OWNER' && !ownerUserId) ownerUserId = userId;
      }
      const profile = await prisma.staffProfile.create({
        data: {
          businessId: business.id, memberId, displayName: s.name, title: s.title, bio: s.bio ?? '', sortOrder: j, customHours: !!s.hours, isActive: !s.inactive, createdAt,
          workingHours: { create: (s.hours ?? []).map((h) => ({ ...h, businessId: business.id })) },
          breaks: { create: (s.breaks ?? []).map((h) => ({ ...h, businessId: business.id, label: 'Lunch' })) },
        },
      });
      for (const off of s.timeOff ?? []) {
        const start = today.plus({ days: off.from }).toJSDate();
        const end = today.plus({ days: off.from + off.days }).toJSDate();
        await prisma.blockedTime.create({ data: { businessId: business.id, staffId: profile.id, startsAt: start, endsAt: end, kind: 'TIME_OFF', reason: off.reason } });
        blocks.push({ staffId: profile.id, resourceId: null, start, end });
      }
      staff.push({ id: profile.id, key: s.key, name: s.name, userId, load: s.load, hours: s.hours ?? null, breaks: s.breaks ?? [] });
    }
    if (!ownerUserId) throw new DemoError(`${def.slug} has no owner account in the catalogue`);

    const services = [];
    for (const [j, s] of def.services.entries()) {
      const created = await prisma.service.create({
        data: {
          businessId: business.id, name: s.name, description: s.description, durationMin: s.durationMin, priceCents: s.priceCents,
          prepMin: s.prepMin ?? 0, bufferMin: s.bufferMin ?? 0, sortOrder: j, createdAt,
          staff: { create: s.staff.map((k) => ({ staffId: staff.find((st) => st.key === k)!.id })) },
          resources: { create: (s.resources ?? []).map((k) => ({ resourceId: resourceIds.get(k)! })) },
        },
      });
      services.push({ ...s, id: created.id });
    }
    const specialHours: SpecialDay[] = (def.holidays ? holidays : []).map((h) => ({ date: h.date, staffId: null, isClosed: h.isClosed, startMin: h.startMin, endMin: h.endMin }));
    refs.push({ def, id: business.id, ownerUserId, staff, services, resourceIds, specialHours, blocks });
  }
  log(`Businesses: ${refs.length}`);

  // ---- Bookings
  const drafts: Draft[] = [];
  for (const biz of refs) {
    const pool = customerPool(biz, customers, users);
    drafts.push(...generateDrafts(biz, now, DAYS_BACK, DAYS_AHEAD, pool));
  }
  assignMainCustomer(drafts, users.get(MAIN_CUSTOMER.email)!, now);

  const people = new Map<string, { name: string; email: string; phone: string }>([
    [users.get(MAIN_CUSTOMER.email)!, { name: MAIN_CUSTOMER.name, email: MAIN_CUSTOMER.email, phone: MAIN_CUSTOMER.phone }],
    ...customers.map((c) => [users.get(c.email)!, { name: c.name, email: c.email, phone: c.phone }] as const),
  ]);
  const r = seeded(`events:${today.toISODate()}`);
  const appointmentRows = [];
  const eventRows: EventRow[] = [];
  for (const d of drafts) {
    const who = people.get(d.customerId)!;
    const { events, updatedAt } = eventsFor(d, now, r);
    eventRows.push(...events);
    appointmentRows.push({
      id: d.id, businessId: d.biz.id, customerId: d.customerId, staffId: d.staff.id, resourceId: d.resourceId, serviceId: d.service.id,
      serviceName: d.service.name, durationMin: d.service.durationMin, prepMin: d.service.prepMin ?? 0, bufferMin: d.service.bufferMin ?? 0,
      priceCents: d.service.priceCents, currency: 'EUR', staffName: d.staff.name, customerName: who.name, customerEmail: who.email, customerPhone: who.phone,
      startsAt: d.startsAt, endsAt: d.endsAt, occupiedStart: d.occupiedStart, occupiedEnd: d.occupiedEnd, status: d.status, expiresAt: d.expiresAt,
      customerNote: d.customerNote, cancelReason: d.cancelReason, version: events.length, createdAt: d.createdAt, updatedAt,
    });
  }
  await chunked(appointmentRows, (part) => prisma.appointment.createMany({ data: part }));
  await chunked(eventRows, (part) => prisma.appointmentEvent.createMany({ data: part }));
  log(`Appointments: ${appointmentRows.length}, history events: ${eventRows.length}`);

  // ---- Customer records per business (what the booking service maintains on every booking).
  const records = new Map<string, { businessId: string; userId: string; firstBookedAt: Date; lastBookedAt: Date; bookingsCount: number }>();
  for (const d of drafts) {
    const key = `${d.biz.id}:${d.customerId}`;
    const rec = records.get(key);
    if (!rec) records.set(key, { businessId: d.biz.id, userId: d.customerId, firstBookedAt: d.createdAt, lastBookedAt: d.createdAt, bookingsCount: 1 });
    else {
      rec.bookingsCount++;
      if (d.createdAt < rec.firstBookedAt) rec.firstBookedAt = d.createdAt;
      if (d.createdAt > rec.lastBookedAt) rec.lastBookedAt = d.createdAt;
    }
  }
  const nr = seeded('private-notes');
  await chunked([...records.values()], (part) =>
    prisma.businessCustomer.createMany({ data: part.map((p) => ({ ...p, privateNote: p.bookingsCount >= 4 && nr() < 0.25 ? pick(nr, PRIVATE_NOTES) : '' })) }),
  );

  await prisma.notification.createMany({ data: notifications(drafts, refs, users.get(MAIN_CUSTOMER.email)!, people, now) });
  await prisma.auditLog.create({ data: { action: 'demo.seeded', entityType: 'Demo', metadata: { businesses: refs.length, appointments: drafts.length } } });

  const byStatus: Record<string, number> = {};
  for (const d of drafts) byStatus[d.status] = (byStatus[d.status] ?? 0) + 1;
  return { businesses: refs.length, users: userRows.length, customers: customers.length + 1, appointments: drafts.length, byStatus };
}

/** Local customers book most; a few regulars book far more than the rest. */
function customerPool(biz: BusinessRef, customers: Customer[], users: Map<string, string>): (r: Rand) => string {
  const r = seeded(`pool:${biz.def.slug}`);
  const ranked = customers
    .map((c) => ({ id: users.get(c.email)!, local: c.city === biz.def.city, k: r() }))
    .sort((a, b) => a.k - b.k);
  const weights = ranked.map((c, i) => (c.local ? 1 : 0.06) / Math.pow(i + 3, 0.75));
  const total = weights.reduce((a, b) => a + b, 0);
  return (rand) => {
    let x = rand() * total;
    for (let i = 0; i < ranked.length; i++) {
      x -= weights[i];
      if (x <= 0) return ranked[i].id;
    }
    return ranked[ranked.length - 1].id;
  };
}

/**
 * Gives the main demo customer a believable history across several businesses: past visits,
 * a cancellation, a no-show and upcoming bookings far enough ahead to cancel or move online.
 */
function assignMainCustomer(drafts: Draft[], userId: string, now: Date) {
  const r = seeded('main-customer');
  const t = now.getTime();
  const DAY = 86_400_000;
  const takenDays = new Set<string>();
  const plan: [string, (d: Draft) => boolean, number][] = [
    ['salon-lumi', (d) => d.status === 'COMPLETED', 3],
    ['salon-lumi', (d) => d.status === 'CONFIRMED' && d.startsAt.getTime() > t + 3 * DAY, 1],
    ['dental-studio-gashi', (d) => d.status === 'COMPLETED', 1],
    ['dental-studio-gashi', (d) => d.status === 'PENDING' && d.startsAt.getTime() > t + 2 * DAY, 1],
    ['pulse-training-studio', (d) => d.status === 'COMPLETED', 3],
    ['pulse-training-studio', (d) => d.status === 'CANCELLED' && d.cancelledBy === 'customer' && d.startsAt.getTime() < t, 1],
    ['pulse-training-studio', (d) => d.status === 'CONFIRMED' && d.startsAt.getTime() > t + 1 * DAY, 1],
    ['arberia-family-clinic', (d) => d.status === 'NO_SHOW', 1],
    ['arberia-family-clinic', (d) => d.status === 'COMPLETED', 1],
    ['studio-drita', (d) => d.status === 'CONFIRMED' && d.startsAt.getTime() > t + 5 * DAY, 1],
    ['rugova-spa-massage', (d) => d.status === 'COMPLETED', 1],
  ];
  for (const [slug, match, count] of plan) {
    const candidates = drafts.filter((d) => d.biz.def.slug === slug && match(d) && !takenDays.has(d.startsAt.toISOString().slice(0, 10)) && d.customerId !== userId);
    for (let n = 0; n < count && candidates.length; n++) {
      const d = candidates.splice(Math.floor(r() * candidates.length), 1)[0];
      d.customerId = userId;
      takenDays.add(d.startsAt.toISOString().slice(0, 10));
    }
  }
}

const fmtWhen = (d: Date) => DateTime.fromJSDate(d, { zone: TZ }).toFormat('ccc d LLL, HH:mm');
const euro = (cents: number) => `€${(cents / 100).toFixed(2)}`;

/** In-app notifications for the accounts people sign in with; nothing is delivered by e-mail. */
function notifications(drafts: Draft[], refs: BusinessRef[], mainCustomerId: string, names: Map<string, { name: string }>, now: Date) {
  const t = now.getTime();
  const DAY = 86_400_000;
  const rows: { userId: string; businessId: string; appointmentId: string; type: string; title: string; body: string; readAt: Date | null; createdAt: Date }[] = [];
  const readIf = (at: Date, olderThanDays: number) => (t - at.getTime() > olderThanDays * DAY ? new Date(at.getTime() + 3_600_000) : null);

  for (const d of drafts.filter((x) => x.customerId === mainCustomerId)) {
    const b = d.biz.def;
    if (t - d.createdAt.getTime() > 60 * DAY) continue;
    rows.push(
      d.initial === 'PENDING'
        ? { userId: mainCustomerId, businessId: d.biz.id, appointmentId: d.id, type: 'BOOKING_PENDING', title: 'Booking request sent', body: `${b.name} will confirm ${d.service.name} with ${d.staff.name} on ${fmtWhen(d.startsAt)}.`, readAt: readIf(d.createdAt, 2), createdAt: d.createdAt }
        : { userId: mainCustomerId, businessId: d.biz.id, appointmentId: d.id, type: 'BOOKING_CREATED', title: 'Booking confirmed', body: `${d.service.name} with ${d.staff.name} at ${b.name} on ${fmtWhen(d.startsAt)} (${euro(d.service.priceCents)}).`, readAt: readIf(d.createdAt, 2), createdAt: d.createdAt },
    );
    if (d.status === 'NO_SHOW') {
      const at = new Date(Math.min(d.startsAt.getTime() + 30 * 60_000, t));
      rows.push({ userId: mainCustomerId, businessId: d.biz.id, appointmentId: d.id, type: 'BOOKING_NO_SHOW', title: 'Marked as no-show', body: `${b.name}: ${d.service.name} on ${fmtWhen(d.startsAt)}.`, readAt: readIf(at, 2), createdAt: at });
    }
  }

  for (const ref of refs) {
    const recent = drafts
      .filter((d) => d.biz === ref && t - d.createdAt.getTime() < 4 * DAY)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 25);
    for (const d of recent) {
      const manual = ref.def.confirmationMode === 'MANUAL';
      const recipients = new Set([ref.ownerUserId, ...(d.staff.userId ? [d.staff.userId] : [])]);
      for (const uid of recipients) {
        rows.push({ userId: uid, businessId: ref.id, appointmentId: d.id, type: 'NEW_BOOKING', title: manual ? 'New booking request' : 'New booking', body: `${names.get(d.customerId)?.name ?? 'A customer'} booked ${d.service.name} with ${d.staff.name} on ${fmtWhen(d.startsAt)}.`, readAt: readIf(d.createdAt, 1), createdAt: d.createdAt });
      }
    }
  }
  return rows;
}

export interface ResetReport {
  businesses: number;
  users: number;
  appointments: number;
  /** Bookings that tie demo rows to real accounts or businesses. */
  visitorBookings: number;
  outsideBookings: number;
  outsideMemberships: number;
}

/** What a reset would touch beyond pure demo rows. */
export async function inspectDemo(prisma: PrismaClient): Promise<ResetReport> {
  const [bizIds, userIds] = await Promise.all([
    prisma.business.findMany({ where: { isDemo: true }, select: { id: true } }).then((r) => r.map((x) => x.id)),
    prisma.user.findMany({ where: { isDemo: true }, select: { id: true } }).then((r) => r.map((x) => x.id)),
  ]);
  const [appointments, visitorBookings, outsideBookings, outsideMemberships] = await Promise.all([
    prisma.appointment.count({ where: { businessId: { in: bizIds } } }),
    prisma.appointment.count({ where: { businessId: { in: bizIds }, customer: { isDemo: false } } }),
    prisma.appointment.count({ where: { businessId: { notIn: bizIds }, customerId: { in: userIds } } }),
    prisma.businessMember.count({ where: { userId: { in: userIds }, businessId: { notIn: bizIds } } }),
  ]);
  return { businesses: bizIds.length, users: userIds.length, appointments, visitorBookings, outsideBookings, outsideMemberships };
}

/**
 * Removes every demo business (with its staff, services, bookings, media and notifications) and every
 * demo account. Refuses when real accounts have booked at demo businesses, or demo accounts appear in
 * real businesses, unless `force` is set: those rows would be deleted or detached.
 */
export async function resetDemo(prisma: PrismaClient, opts: { force?: boolean } = {}): Promise<ResetReport> {
  const report = await inspectDemo(prisma);
  const crossing = report.visitorBookings + report.outsideBookings + report.outsideMemberships;
  if (crossing && !opts.force) {
    throw new DemoError(
      `Demo data is linked to real data: ${report.visitorBookings} booking(s) by real accounts at demo businesses, ` +
        `${report.outsideBookings} booking(s) by demo accounts at real businesses, ${report.outsideMemberships} demo membership(s) in real businesses. ` +
        'Re-run with --force to remove the demo bookings and detach the demo accounts anyway.',
    );
  }
  await prisma.$transaction(
    async (tx) => {
      const bizIds = (await tx.business.findMany({ where: { isDemo: true }, select: { id: true } })).map((b) => b.id);
      await tx.appointment.deleteMany({ where: { businessId: { in: bizIds } } });
      await tx.auditLog.deleteMany({ where: { OR: [{ businessId: { in: bizIds } }, { action: 'demo.seeded' }] } });
      await tx.business.updateMany({ where: { id: { in: bizIds } }, data: { logoId: null, coverId: null } });
      await tx.business.deleteMany({ where: { id: { in: bizIds } } });
      await tx.user.deleteMany({ where: { isDemo: true } });
    },
    { timeout: 180_000, maxWait: 20_000 },
  );
  return report;
}
