/**
 * SLOTTER scheduling engine — pure functions, no database access.
 *
 * All instants are UTC epoch milliseconds internally. Local wall-clock rules (weekly hours, breaks,
 * special days) are converted with Luxon in the business timezone, so DST is handled by the tz
 * database: times in a spring-forward gap move forward, ambiguous fall-back times take the earlier
 * offset, and interval lengths are real elapsed time. See ARCHITECTURE.md §6.
 */
import { DateTime } from 'luxon';

export interface WeeklyInterval {
  weekday: number; // ISO 1 = Monday … 7 = Sunday
  startMin: number;
  endMin: number; // <= startMin means the interval ends the next day (hours only)
}

export interface SpecialDay {
  date: string; // YYYY-MM-DD local
  staffId: string | null;
  isClosed: boolean;
  startMin: number | null;
  endMin: number | null;
}

export interface Block {
  staffId: string | null;
  resourceId: string | null;
  start: Date;
  end: Date;
}

export interface BusyAppointment {
  id: string;
  staffId: string;
  resourceId: string | null;
  status: string;
  expiresAt: Date | null;
  occupiedStart: Date;
  occupiedEnd: Date;
}

export interface EngineStaff {
  id: string;
  /** null = follows business hours */
  hours: WeeklyInterval[] | null;
  breaks: WeeklyInterval[];
}

export interface EngineInput {
  timezone: string;
  date: string; // local business date YYYY-MM-DD
  now: Date;
  slotIntervalMinutes: number;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
  service: { durationMin: number; prepMin: number; bufferMin: number };
  businessHours: WeeklyInterval[];
  businessBreaks: WeeklyInterval[];
  specialHours: SpecialDay[];
  /** Eligible, active staff for the service. */
  staff: EngineStaff[];
  /** null = service needs no resource. Otherwise the active resources that can serve it (may be empty). */
  resources: { id: string }[] | null;
  blocks: Block[];
  appointments: BusyAppointment[];
  /** Ignore this appointment's own occupation (rescheduling). */
  excludeAppointmentId?: string;
}

export interface EngineSlot {
  start: Date;
  end: Date;
  occupiedStart: Date;
  occupiedEnd: Date;
  staffIds: string[];
  /** Resource to use when the service needs one (same for every staff member at this time). */
  resourceId: string | null;
}

type Range = [number, number];
const MIN = 60_000;

export const BLOCKING = new Set(['PENDING', 'CONFIRMED', 'COMPLETED']);

/** A booking holds time if its status blocks and, when PENDING, it has not expired. */
export function isHoldingTime(a: Pick<BusyAppointment, 'status' | 'expiresAt'>, now: Date): boolean {
  if (!BLOCKING.has(a.status)) return false;
  if (a.status === 'PENDING' && a.expiresAt && a.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

function localStart(date: string, zone: string): DateTime {
  const d = DateTime.fromISO(date, { zone });
  if (!d.isValid) throw new Error(`Invalid date ${date} or zone ${zone}`);
  return d.startOf('day');
}

/** Local wall-clock minute (may exceed 1440 for the next day) on `date` → UTC ms. */
export function localMinuteToUtc(date: string, minute: number, zone: string): number {
  const day = localStart(date, zone).plus({ days: Math.floor(minute / 1440) });
  const m = minute % 1440;
  const dt = DateTime.fromObject(
    { year: day.year, month: day.month, day: day.day, hour: Math.floor(m / 60), minute: m % 60 },
    { zone },
  );
  return dt.toMillis();
}

export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: 'UTC' }).plus({ days }).toISODate()!;
}

function weekdayOf(date: string): number {
  return DateTime.fromISO(date, { zone: 'UTC' }).weekday;
}

function toRange(date: string, startMin: number, endMin: number, zone: string, allowOvernight: boolean): Range | null {
  let end = endMin;
  if (end <= startMin) {
    if (!allowOvernight) return null;
    end += 1440;
  }
  const s = localMinuteToUtc(date, startMin, zone);
  const e = localMinuteToUtc(date, end, zone);
  return e > s ? [s, e] : null;
}

function normalize(ranges: Range[]): Range[] {
  const sorted = ranges.filter((r) => r[1] > r[0]).sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

export function intersect(a: Range[], b: Range[]): Range[] {
  const out: Range[] = [];
  for (const x of a) for (const y of b) {
    const s = Math.max(x[0], y[0]);
    const e = Math.min(x[1], y[1]);
    if (e > s) out.push([s, e]);
  }
  return normalize(out);
}

export function subtract(base: Range[], cut: Range[]): Range[] {
  let result = normalize(base);
  for (const c of normalize(cut)) {
    const next: Range[] = [];
    for (const r of result) {
      if (c[1] <= r[0] || c[0] >= r[1]) next.push(r);
      else {
        if (c[0] > r[0]) next.push([r[0], c[0]]);
        if (c[1] < r[1]) next.push([c[1], r[1]]);
      }
    }
    result = next;
  }
  return result;
}

const contains = (free: Range[], s: number, e: number) => free.some((f) => f[0] <= s && e <= f[1]);

/** Opening windows for one local date (intervals may extend past midnight). */
function windowsForDate(input: EngineInput, date: string, staff: EngineStaff): Range[] {
  const zone = input.timezone;
  const wd = weekdayOf(date);
  const bizSpecial = input.specialHours.filter((s) => s.staffId === null && s.date === date);
  const staffSpecial = input.specialHours.filter((s) => s.staffId === staff.id && s.date === date);
  if (bizSpecial.some((s) => s.isClosed) || staffSpecial.some((s) => s.isClosed)) return [];

  const fromSpecial = (rows: SpecialDay[]) =>
    rows.map((s) => toRange(date, s.startMin!, s.endMin!, zone, true)).filter((r): r is Range => r !== null);
  const fromWeekly = (rows: WeeklyInterval[]) =>
    rows.filter((h) => h.weekday === wd).map((h) => toRange(date, h.startMin, h.endMin, zone, true)).filter((r): r is Range => r !== null);

  const business = normalize(bizSpecial.length ? fromSpecial(bizSpecial) : fromWeekly(input.businessHours));
  const own = staffSpecial.length ? normalize(fromSpecial(staffSpecial)) : staff.hours ? normalize(fromWeekly(staff.hours)) : business;
  return intersect(business, own);
}

function breaksForDate(rows: WeeklyInterval[], date: string, zone: string): Range[] {
  const wd = weekdayOf(date);
  return rows.filter((b) => b.weekday === wd).map((b) => toRange(date, b.startMin, b.endMin, zone, false)).filter((r): r is Range => r !== null);
}

/** Free time for a staff member covering local `date` (including overnight spill from the day before). */
export function staffFreeTime(input: EngineInput, staff: EngineStaff): Range[] {
  const zone = input.timezone;
  const days = [addDays(input.date, -1), input.date, addDays(input.date, 1)];
  const windows = normalize(days.flatMap((d) => windowsForDate(input, d, staff)));
  const breaks = days.flatMap((d) => [...breaksForDate(input.businessBreaks, d, zone), ...breaksForDate(staff.breaks, d, zone)]);
  const blocks = input.blocks
    .filter((b) => b.resourceId === null && (b.staffId === null || b.staffId === staff.id))
    .map((b): Range => [b.start.getTime(), b.end.getTime()]);
  const busy = input.appointments
    .filter((a) => a.staffId === staff.id && a.id !== input.excludeAppointmentId && isHoldingTime(a, input.now))
    .map((a): Range => [a.occupiedStart.getTime(), a.occupiedEnd.getTime()]);
  return subtract(windows, [...breaks, ...blocks, ...busy]);
}

function resourceFree(input: EngineInput, resourceId: string, s: number, e: number): boolean {
  for (const b of input.blocks) {
    if (b.resourceId === resourceId && b.start.getTime() < e && s < b.end.getTime()) return false;
  }
  for (const a of input.appointments) {
    if (a.resourceId !== resourceId || a.id === input.excludeAppointmentId || !isHoldingTime(a, input.now)) continue;
    if (a.occupiedStart.getTime() < e && s < a.occupiedEnd.getTime()) return false;
  }
  return true;
}

/** All bookable slots on local `input.date`. */
export function computeSlots(input: EngineInput): EngineSlot[] {
  const { durationMin, prepMin, bufferMin } = input.service;
  if (input.staff.length === 0 || (input.resources !== null && input.resources.length === 0)) return [];

  const dayStart = localStart(input.date, input.timezone).toMillis();
  const dayEnd = localStart(addDays(input.date, 1), input.timezone).toMillis();
  const earliest = input.now.getTime() + input.minAdvanceMinutes * MIN;
  const latest = input.now.getTime() + input.maxAdvanceDays * 1440 * MIN;
  const step = input.slotIntervalMinutes * MIN;
  const free = new Map(input.staff.map((s) => [s.id, staffFreeTime(input, s)]));

  const slots: EngineSlot[] = [];
  for (let start = dayStart; start < dayEnd; start += step) {
    if (start < earliest || start > latest || start <= input.now.getTime()) continue;
    const end = start + durationMin * MIN;
    const occS = start - prepMin * MIN;
    const occE = end + bufferMin * MIN;

    let resourceId: string | null = null;
    if (input.resources !== null) {
      const r = input.resources.find((res) => resourceFree(input, res.id, occS, occE));
      if (!r) continue;
      resourceId = r.id;
    }
    const staffIds = input.staff.filter((s) => contains(free.get(s.id)!, occS, occE)).map((s) => s.id);
    if (staffIds.length === 0) continue;
    slots.push({ start: new Date(start), end: new Date(end), occupiedStart: new Date(occS), occupiedEnd: new Date(occE), staffIds, resourceId });
  }
  return slots;
}

/** Local business date of an instant. */
export function localDateOf(instant: Date, zone: string): string {
  return DateTime.fromJSDate(instant, { zone }).toISODate()!;
}

/**
 * Checks one exact start time. Returns the staff members free then (in input order) and the resource,
 * or null when the slot is not bookable.
 */
export function checkSlot(input: Omit<EngineInput, 'date'>, start: Date): EngineSlot | null {
  const date = localDateOf(start, input.timezone);
  const slots = computeSlots({ ...input, date });
  return slots.find((s) => s.start.getTime() === start.getTime()) ?? null;
}
