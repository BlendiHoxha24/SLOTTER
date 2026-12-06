import { randomUUID } from 'node:crypto';
import { BUSINESSES, DEMO_DOMAIN } from './catalog.js';
import { coverPng, type Motif } from './covers.js';
import { eventsFor, generateDrafts, seeded, type BusinessRef } from './generate.js';
import { demoCustomers, demoEmails } from './seed-demo.js';

const NOW = new Date('2026-12-06T10:30:00Z');
const HOLDS = new Set(['PENDING', 'CONFIRMED', 'COMPLETED']);

function ref(def: (typeof BUSINESSES)[number]): BusinessRef {
  const staff = def.staff.map((s) => ({ id: randomUUID(), key: s.key, name: s.name, userId: s.account ? randomUUID() : null, load: s.load, hours: s.hours ?? null, breaks: s.breaks ?? [] }));
  return {
    def,
    id: randomUUID(),
    ownerUserId: randomUUID(),
    staff,
    services: def.services.map((s) => ({ ...s, id: randomUUID() })),
    resourceIds: new Map((def.resources ?? []).map((r) => [r.key, randomUUID()])),
    specialHours: [],
    blocks: [],
  };
}

const overlaps = (a: { occupiedStart: Date; occupiedEnd: Date }, b: { occupiedStart: Date; occupiedEnd: Date }) => a.occupiedStart < b.occupiedEnd && b.occupiedStart < a.occupiedEnd;

describe('demo catalogue', () => {
  it('has an owner account per business, valid staff references and only fictional contact details', () => {
    for (const b of BUSINESSES) {
      expect(b.staff.some((s) => s.account?.role === 'OWNER')).toBe(true);
      const keys = new Set(b.staff.map((s) => s.key));
      const resources = new Set((b.resources ?? []).map((r) => r.key));
      for (const s of b.services) {
        expect(s.staff.every((k) => keys.has(k))).toBe(true);
        expect((s.resources ?? []).every((k) => resources.has(k))).toBe(true);
      }
      expect(b.phone).toMatch(/^\+383 \d{2} 000 \d{3}$/);
      expect(b.email.endsWith('.test')).toBe(true);
    }
    expect(new Set(BUSINESSES.map((b) => b.slug)).size).toBe(BUSINESSES.length);
  });

  it('creates the same unique, reserved-domain customers every time', () => {
    const a = demoCustomers();
    expect(a).toEqual(demoCustomers());
    const emails = demoEmails();
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((e) => e.endsWith(`@${DEMO_DOMAIN}`))).toBe(true);
  });
});

describe('demo bookings', () => {
  const all = BUSINESSES.map((def) => {
    const biz = ref(def);
    return { biz, drafts: generateDrafts(biz, NOW, 90, 21, () => 'customer') };
  });

  it('never double-books a staff member or a resource (same rule as the database constraints)', () => {
    for (const { drafts } of all) {
      const holding = drafts.filter((d) => HOLDS.has(d.status));
      for (let i = 0; i < holding.length; i++) {
        for (let j = i + 1; j < holding.length; j++) {
          const a = holding[i];
          const b = holding[j];
          if (!overlaps(a, b)) continue;
          expect(a.staff.id).not.toBe(b.staff.id);
          if (a.resourceId) expect(a.resourceId).not.toBe(b.resourceId);
        }
      }
    }
  });

  it('gives each booking a status that fits its time', () => {
    for (const { biz, drafts } of all) {
      expect(drafts.length).toBeGreaterThan(100);
      for (const d of drafts) {
        expect(d.createdAt.getTime()).toBeLessThan(Math.min(NOW.getTime(), d.startsAt.getTime()));
        if (d.startsAt > NOW) expect(['CONFIRMED', 'PENDING', 'CANCELLED']).toContain(d.status);
        if (d.endsAt <= NOW) expect(d.status).not.toBe('PENDING');
        if (d.status === 'PENDING') {
          expect(biz.def.confirmationMode).toBe('MANUAL');
          expect(d.expiresAt!.getTime()).toBeGreaterThan(NOW.getTime());
          expect(d.expiresAt!.getTime()).toBeLessThanOrEqual(d.startsAt.getTime());
        }
        if (d.status === 'REJECTED') expect(biz.def.confirmationMode).toBe('MANUAL');
      }
    }
  });

  it('records a history that starts with "created" and ends in the final status', () => {
    const r = seeded('t');
    for (const { drafts } of all) {
      for (const d of drafts.slice(0, 300)) {
        const { events, updatedAt } = eventsFor(d, NOW, r);
        expect(events[0].type).toBe('created');
        expect(events[events.length - 1].toStatus).toBe(d.status);
        for (let i = 1; i < events.length; i++) expect(events[i].createdAt.getTime()).toBeGreaterThanOrEqual(events[i - 1].createdAt.getTime() - 1);
        expect(updatedAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      }
    }
  });

  it('is reproducible for the same day', () => {
    const biz = ref(BUSINESSES[0]);
    const a = generateDrafts(biz, NOW, 10, 5, () => 'c').map((d) => [d.startsAt.toISOString(), d.status, d.service.name]);
    const b = generateDrafts(biz, NOW, 10, 5, () => 'c').map((d) => [d.startsAt.toISOString(), d.status, d.service.name]);
    expect(a).toEqual(b);
  });
});

describe('demo covers', () => {
  it('are small valid PNG files for every motif in use', () => {
    for (const motif of new Set(BUSINESSES.map((b) => b.motif)) as Set<Motif>) {
      const png = coverPng(motif, 1);
      expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      expect(png.length).toBeLessThan(400 * 1024);
    }
  });
});
