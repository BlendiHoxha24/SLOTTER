/**
 * Builds the demo appointment history with the real scheduling engine, so every generated booking
 * respects opening hours, breaks, staff hours, time off, resources and the no-overlap rules.
 * Pure: takes ids and definitions, returns rows. Randomness is seeded, so the same day gives the
 * same data.
 */
import { randomUUID } from 'node:crypto';
import { DateTime } from 'luxon';
import { computeSlots, type Block, type BusyAppointment, type EngineStaff, type SpecialDay, type WeeklyInterval } from '../../scheduling/engine.js';
import type { BusinessDef, ServiceDef } from './catalog.js';
import { BUSINESS_CANCEL_REASONS, CUSTOMER_CANCEL_REASONS, CUSTOMER_NOTES, REJECT_REASONS } from './catalog.js';

export type Rand = () => number;

/** Small seeded PRNG (cyrb53-style hash into mulberry32). */
export function seeded(seed: string): Rand {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(r: Rand, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
export const between = (r: Rand, lo: number, hi: number) => lo + (hi - lo) * r();

export function weighted<T>(r: Rand, items: readonly T[], weight: (t: T) => number): T {
  const total = items.reduce((n, t) => n + weight(t), 0);
  let x = r() * total;
  for (const t of items) {
    x -= weight(t);
    if (x <= 0) return t;
  }
  return items[items.length - 1];
}

export type Status = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';

export interface StaffRef {
  id: string;
  key: string;
  name: string;
  userId: string | null;
  load: number;
  hours: WeeklyInterval[] | null;
  breaks: WeeklyInterval[];
}

export interface BusinessRef {
  def: BusinessDef;
  id: string;
  ownerUserId: string;
  staff: StaffRef[];
  services: (ServiceDef & { id: string })[];
  resourceIds: Map<string, string>;
  specialHours: SpecialDay[];
  blocks: Block[];
}

export interface Draft {
  id: string;
  biz: BusinessRef;
  service: ServiceDef & { id: string };
  staff: StaffRef;
  resourceId: string | null;
  startsAt: Date;
  endsAt: Date;
  occupiedStart: Date;
  occupiedEnd: Date;
  status: Status;
  /** Status the booking had when it was created. */
  initial: 'PENDING' | 'CONFIRMED';
  createdAt: Date;
  expiresAt: Date | null;
  /** Who cancelled, when cancelled. */
  cancelledBy: 'customer' | 'business' | 'expired' | null;
  cancelReason: string;
  customerNote: string;
  customerId: string;
}

const DAY = 86_400_000;
const MIN = 60_000;
const WEEKDAY_FACTOR: Record<number, number> = { 1: 0.85, 2: 0.9, 3: 0.95, 4: 1, 5: 1.12, 6: 1.2, 7: 0.8 };

/** Share of a full day that is booked, by days from today (negative = past). */
function occupancy(d: number): number {
  if (d < 0) return 0.68 + 0.27 * ((d + 90) / 90); // the businesses grew over the quarter
  if (d === 0) return 0.9;
  if (d <= 7) return 0.78 - d * 0.05;
  return Math.max(0.1, 0.4 - (d - 7) * 0.022);
}

export function generateDrafts(biz: BusinessRef, now: Date, daysBack: number, daysAhead: number, customerPick: (r: Rand) => string): Draft[] {
  const r = seeded(`${biz.def.slug}:${DateTime.fromJSDate(now).toISODate()}`);
  const tz = 'Europe/Belgrade';
  const today = DateTime.fromJSDate(now, { zone: tz }).startOf('day');
  const manual = biz.def.confirmationMode === 'MANUAL';
  const expiry = (biz.def.pendingExpiryMinutes ?? 720) * MIN;
  const drafts: Draft[] = [];
  const engineStaff = new Map<string, EngineStaff>(biz.staff.map((s) => [s.id, { id: s.id, hours: s.hours, breaks: s.breaks }]));

  for (let d = -daysBack; d <= daysAhead; d++) {
    const day = today.plus({ days: d });
    const date = day.toISODate()!;
    const virtualNow = new Date(day.toMillis() - DAY);
    const busy: BusyAppointment[] = [];
    const order = [...biz.staff].sort(() => r() - 0.5);
    for (const staff of order) {
      const services = biz.services.filter((s) => s.staff.includes(staff.key));
      if (!services.length) continue;
      const target = Math.round(staff.load * occupancy(d) * WEEKDAY_FACTOR[day.weekday] * between(r, 0.7, 1.25));
      let cursor = day.toMillis();
      let placed = 0;
      let misses = 0;
      while (placed < target && misses < 6) {
        const service = weighted(r, services, (s) => s.weight);
        const slots = computeSlots({
          timezone: tz,
          date,
          now: virtualNow,
          slotIntervalMinutes: biz.def.slotIntervalMinutes ?? 15,
          minAdvanceMinutes: 0,
          maxAdvanceDays: 3650,
          service: { durationMin: service.durationMin, prepMin: service.prepMin ?? 0, bufferMin: service.bufferMin ?? 0 },
          businessHours: biz.def.hours,
          businessBreaks: biz.def.breaks ?? [],
          specialHours: biz.specialHours,
          staff: [engineStaff.get(staff.id)!],
          resources: service.resources?.length ? service.resources.map((k) => ({ id: biz.resourceIds.get(k)! })) : null,
          blocks: biz.blocks,
          appointments: busy,
        }).filter((s) => s.start.getTime() >= cursor);
        if (!slots.length) {
          misses++;
          continue;
        }
        // Spread the remaining bookings over the rest of the day instead of packing the morning.
        const spread = Math.max(1, Math.floor(slots.length / (target - placed)));
        const slot = slots[Math.floor(r() * spread)];
        const draft = decide(r, {
          biz, service, staff, manual, expiry, now,
          resourceId: slot.resourceId,
          startsAt: slot.start, endsAt: slot.end, occupiedStart: slot.occupiedStart, occupiedEnd: slot.occupiedEnd,
          customerId: customerPick(r),
        });
        drafts.push(draft);
        // The database constraint ignores expiry, so a pending request always holds its time here.
        if (draft.status === 'PENDING' || draft.status === 'CONFIRMED' || draft.status === 'COMPLETED') {
          busy.push({ id: draft.id, staffId: staff.id, resourceId: draft.resourceId, status: draft.status, expiresAt: null, occupiedStart: draft.occupiedStart, occupiedEnd: draft.occupiedEnd });
        }
        cursor = slot.occupiedEnd.getTime();
        placed++;
      }
    }
  }
  return drafts;
}

interface DecideInput {
  biz: BusinessRef;
  service: ServiceDef & { id: string };
  staff: StaffRef;
  manual: boolean;
  expiry: number;
  now: Date;
  resourceId: string | null;
  startsAt: Date;
  endsAt: Date;
  occupiedStart: Date;
  occupiedEnd: Date;
  customerId: string;
}

function decide(r: Rand, x: DecideInput): Draft {
  const now = x.now.getTime();
  const start = x.startsAt.getTime();
  const end = x.endsAt.getTime();
  const lead = (() => {
    const v = r();
    if (v < 0.3) return between(r, 1, 8) * 3_600_000;
    if (v < 0.8) return between(r, 1, 7) * DAY;
    return between(r, 7, 21) * DAY;
  })();
  let createdAt = start - lead;
  let status: Status;
  let cancelledBy: Draft['cancelledBy'] = null;
  let expiresAt: Date | null = null;
  const v = r();

  if (end <= now) {
    if (v < 0.045) (status = 'CANCELLED'), (cancelledBy = 'customer');
    else if (v < 0.06) (status = 'CANCELLED'), (cancelledBy = 'business');
    else if (x.manual && v < 0.08) status = 'REJECTED';
    else if (x.manual && v < 0.09) (status = 'CANCELLED'), (cancelledBy = 'expired');
    else if (v < 0.125) status = 'NO_SHOW';
    else if (v < 0.15 && now - end < 4 * DAY) status = 'CONFIRMED'; // not yet marked by the business
    else status = 'COMPLETED';
  } else if (start <= now) {
    status = 'CONFIRMED';
  } else {
    createdAt = Math.min(createdAt, now - between(r, 0.2, 48) * 3_600_000);
    if (v < 0.06) (status = 'CANCELLED'), (cancelledBy = r() < 0.75 ? 'customer' : 'business');
    else if (x.manual && v < 0.4) {
      status = 'PENDING';
      createdAt = now - between(r, 0.05, 0.45) * x.expiry;
      expiresAt = new Date(Math.min(createdAt + x.expiry, start));
    } else status = 'CONFIRMED';
  }
  createdAt = Math.min(createdAt, start - 30 * MIN, now - MIN);

  const cancelReason =
    status === 'REJECTED' ? pick(r, REJECT_REASONS)
    : cancelledBy === 'customer' ? pick(r, CUSTOMER_CANCEL_REASONS)
    : cancelledBy === 'business' ? pick(r, BUSINESS_CANCEL_REASONS)
    : cancelledBy === 'expired' ? 'Pending booking expired'
    : '';

  return {
    id: randomUUID(),
    biz: x.biz,
    service: x.service,
    staff: x.staff,
    resourceId: x.resourceId,
    startsAt: x.startsAt,
    endsAt: x.endsAt,
    occupiedStart: x.occupiedStart,
    occupiedEnd: x.occupiedEnd,
    status,
    initial: x.manual ? 'PENDING' : 'CONFIRMED',
    createdAt: new Date(createdAt),
    expiresAt,
    cancelledBy,
    cancelReason,
    customerNote: r() < 0.08 ? pick(r, CUSTOMER_NOTES) : '',
    customerId: x.customerId,
  };
}

export interface EventRow {
  appointmentId: string;
  actorId: string | null;
  type: string;
  fromStatus: Status | null;
  toStatus: Status | null;
  toStartsAt?: Date;
  note: string;
  createdAt: Date;
}

/** The status history a booking with this outcome would have, with plausible timestamps. */
export function eventsFor(d: Draft, now: Date, r: Rand): { events: EventRow[]; updatedAt: Date } {
  const events: EventRow[] = [{ appointmentId: d.id, actorId: d.customerId, type: 'created', fromStatus: null, toStatus: d.initial, toStartsAt: d.startsAt, note: '', createdAt: d.createdAt }];
  const start = d.startsAt.getTime();
  const end = d.endsAt.getTime();
  const cap = (t: number) => new Date(Math.min(t, now.getTime() - MIN));
  const reviewAt = cap(Math.min(d.createdAt.getTime() + between(r, 0.3, 5) * 3_600_000, start - 5 * MIN));
  const staffActor = d.staff.userId ?? d.biz.ownerUserId;
  let state: Status = d.initial;
  const add = (type: string, to: Status, at: Date, actorId: string | null, note = '') => {
    events.push({ appointmentId: d.id, actorId, type, fromStatus: state, toStatus: to, note, createdAt: at });
    state = to;
  };

  const confirmedFirst = d.initial === 'PENDING' && d.status !== 'PENDING' && d.status !== 'REJECTED' && d.cancelledBy !== 'expired' && !(d.status === 'CANCELLED' && r() < 0.3);
  if (confirmedFirst) add('confirm', 'CONFIRMED', reviewAt, d.biz.ownerUserId);

  switch (d.status) {
    case 'REJECTED':
      add('reject', 'REJECTED', reviewAt, d.biz.ownerUserId, d.cancelReason);
      break;
    case 'COMPLETED':
      add('complete', 'COMPLETED', cap(end + between(r, 2, 90) * MIN), staffActor);
      break;
    case 'NO_SHOW':
      add('no-show', 'NO_SHOW', cap(start + between(r, 15, 40) * MIN), staffActor);
      break;
    case 'CANCELLED': {
      const lo = Math.max(d.createdAt.getTime(), events[events.length - 1].createdAt.getTime()) + 10 * MIN;
      const hi = Math.max(lo + MIN, Math.min(start - 2 * 3_600_000, now.getTime() - MIN));
      if (d.cancelledBy === 'expired') {
        events.push({ appointmentId: d.id, actorId: null, type: 'expired', fromStatus: 'PENDING', toStatus: 'CANCELLED', note: 'Pending booking expired', createdAt: cap(Math.min(d.createdAt.getTime() + (d.biz.def.pendingExpiryMinutes ?? 720) * MIN, start)) });
      } else {
        add('cancel', 'CANCELLED', cap(between(r, lo, hi)), d.cancelledBy === 'customer' ? d.customerId : d.biz.ownerUserId, d.cancelReason);
      }
      break;
    }
  }
  const updatedAt = events[events.length - 1].createdAt;
  return { events, updatedAt };
}
