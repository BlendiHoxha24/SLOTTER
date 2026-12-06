import { DateTime } from 'luxon';
import { checkSlot, computeSlots, isHoldingTime, localMinuteToUtc, type EngineInput } from './engine.js';

const TZ = 'Europe/Belgrade'; // IANA zone used for Kosovo ("Europe/Pristina" does not exist)
const MON = '2027-03-01'; // a Monday, UTC+1 (CET)
const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMin: 9 * 60, endMin: 17 * 60 }));

function base(over: Partial<EngineInput> = {}): EngineInput {
  return {
    timezone: TZ,
    date: MON,
    now: new Date('2027-02-01T00:00:00Z'),
    slotIntervalMinutes: 30,
    minAdvanceMinutes: 0,
    maxAdvanceDays: 365,
    service: { durationMin: 30, prepMin: 0, bufferMin: 0 },
    businessHours: weekdays,
    businessBreaks: [],
    specialHours: [],
    staff: [{ id: 'A', hours: null, breaks: [] }],
    resources: null,
    blocks: [],
    appointments: [],
    ...over,
  };
}

const local = (s: { start: Date }, tz = TZ) => DateTime.fromJSDate(s.start, { zone: tz }).toFormat('HH:mm');
const at = (date: string, hhmm: string, tz = TZ) => DateTime.fromISO(`${date}T${hhmm}`, { zone: tz }).toJSDate();
const appt = (id: string, staffId: string, from: string, to: string, over: Partial<EngineInput['appointments'][0]> = {}) => ({
  id, staffId, resourceId: null, status: 'CONFIRMED', expiresAt: null,
  occupiedStart: at(MON, from), occupiedEnd: at(MON, to), ...over,
});

describe('scheduling engine', () => {
  it('lists slots inside business hours in the business timezone', () => {
    const slots = computeSlots(base());
    expect(slots.map((s) => local(s))).toEqual(
      ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'],
    );
    expect(slots[0].start.toISOString()).toBe('2027-03-01T08:00:00.000Z');
  });

  it('respects different service durations (last start leaves room to finish)', () => {
    const slots = computeSlots(base({ service: { durationMin: 90, prepMin: 0, bufferMin: 0 } }));
    expect(local(slots[slots.length - 1])).toBe('15:30');
  });

  it('applies preparation and buffer time to the occupied range', () => {
    const input = base({ service: { durationMin: 30, prepMin: 15, bufferMin: 15 }, slotIntervalMinutes: 15 });
    const slots = computeSlots(input);
    expect(local(slots[0])).toBe('09:15');
    expect(local(slots[slots.length - 1])).toBe('16:15');
    // An existing booking occupying 11:00–12:00 also blocks starts whose prep/buffer would overlap it.
    const withBusy = computeSlots({ ...input, appointments: [appt('x', 'A', '11:00', '12:00')] }).map((s) => local(s));
    expect(withBusy).not.toContain('10:30'); // 10:15–11:15 overlaps
    expect(withBusy).toContain('10:15'); // occupies 10:00–11:00, touches but does not overlap
    expect(withBusy).toContain('12:15');
    expect(withBusy).not.toContain('12:00');
  });

  it('rejects overlapping services for the same staff member but not others', () => {
    const input = base({ staff: [{ id: 'A', hours: null, breaks: [] }, { id: 'B', hours: null, breaks: [] }], appointments: [appt('x', 'A', '10:00', '11:00')] });
    const s10 = computeSlots(input).find((s) => local(s) === '10:00')!;
    expect(s10.staffIds).toEqual(['B']);
    const s11 = computeSlots(input).find((s) => local(s) === '11:00')!;
    expect(s11.staffIds).toEqual(['A', 'B']);
  });

  it('excludes staff breaks and business breaks', () => {
    const staffBreak = computeSlots(base({ staff: [{ id: 'A', hours: null, breaks: [{ weekday: 1, startMin: 12 * 60, endMin: 13 * 60 }] }] })).map((s) => local(s));
    expect(staffBreak).not.toContain('12:00');
    expect(staffBreak).not.toContain('12:30');
    expect(staffBreak).toContain('13:00');
    const bizBreak = computeSlots(base({ businessBreaks: [{ weekday: 1, startMin: 10 * 60, endMin: 10 * 60 + 30 }] })).map((s) => local(s));
    expect(bizBreak).not.toContain('10:00');
    expect(bizBreak).toContain('10:30');
  });

  it('uses staff hours intersected with business hours', () => {
    const slots = computeSlots(base({ staff: [{ id: 'A', hours: [{ weekday: 1, startMin: 7 * 60, endMin: 12 * 60 }], breaks: [] }] })).map((s) => local(s));
    expect(slots[0]).toBe('09:00');
    expect(slots[slots.length - 1]).toBe('11:30');
  });

  it('has no slots on days off (no hours that weekday) and on staff time off', () => {
    expect(computeSlots(base({ date: '2027-03-06' }))).toEqual([]); // Saturday
    const off = base({ blocks: [{ staffId: 'A', resourceId: null, start: at(MON, '00:00'), end: at('2027-03-02', '00:00') }] });
    expect(computeSlots(off)).toEqual([]);
  });

  it('applies special working hours and special closures', () => {
    const special = computeSlots(base({ specialHours: [{ date: MON, staffId: null, isClosed: false, startMin: 12 * 60, endMin: 14 * 60 }] })).map((s) => local(s));
    expect(special).toEqual(['12:00', '12:30', '13:00', '13:30']);
    expect(computeSlots(base({ specialHours: [{ date: MON, staffId: null, isClosed: true, startMin: null, endMin: null }] }))).toEqual([]);
    const staffSpecial = computeSlots(base({ specialHours: [{ date: MON, staffId: 'A', isClosed: false, startMin: 15 * 60, endMin: 20 * 60 }] })).map((s) => local(s));
    expect(staffSpecial).toEqual(['15:00', '15:30', '16:00', '16:30']); // still bounded by business hours
  });

  it('excludes blocked dates (business-wide) and blocked intervals', () => {
    const holiday = base({ blocks: [{ staffId: null, resourceId: null, start: at(MON, '00:00'), end: at('2027-03-02', '00:00') }] });
    expect(computeSlots(holiday)).toEqual([]);
    const interval = computeSlots(base({ blocks: [{ staffId: 'A', resourceId: null, start: at(MON, '14:00'), end: at(MON, '15:00') }] })).map((s) => local(s));
    expect(interval).not.toContain('14:00');
    expect(interval).not.toContain('14:30');
    expect(interval).toContain('13:30');
    expect(interval).toContain('15:00');
  });

  it('only offers eligible staff (caller passes eligible staff; none → no slots)', () => {
    expect(computeSlots(base({ staff: [] }))).toEqual([]);
  });

  it('requires a free resource when the service needs one', () => {
    const input = base({
      staff: [{ id: 'A', hours: null, breaks: [] }, { id: 'B', hours: null, breaks: [] }],
      resources: [{ id: 'room1' }],
      appointments: [appt('x', 'A', '10:00', '11:00', { resourceId: 'room1' })],
    });
    const slots = computeSlots(input).map((s) => local(s));
    expect(slots).not.toContain('10:00'); // B is free, but the only room is taken
    expect(slots).toContain('11:00');
    expect(computeSlots(base({ resources: [] }))).toEqual([]);
    const blockedRoom = computeSlots(base({ resources: [{ id: 'r' }], blocks: [{ staffId: null, resourceId: 'r', start: at(MON, '09:00'), end: at(MON, '12:00') }] })).map((s) => local(s));
    expect(blockedRoom[0]).toBe('12:00');
    const twoRooms = computeSlots({ ...input, resources: [{ id: 'room1' }, { id: 'room2' }] }).find((s) => local(s) === '10:00')!;
    expect(twoRooms.resourceId).toBe('room2');
  });

  it('ignores expired pending bookings and non-blocking statuses', () => {
    const now = at(MON, '08:00');
    const expired = appt('p', 'A', '10:00', '10:30', { status: 'PENDING', expiresAt: at(MON, '07:00') });
    const live = appt('q', 'A', '11:00', '11:30', { status: 'PENDING', expiresAt: at(MON, '09:00') });
    const cancelled = appt('c', 'A', '12:00', '12:30', { status: 'CANCELLED' });
    const noShow = appt('n', 'A', '13:00', '13:30', { status: 'NO_SHOW' });
    const slots = computeSlots(base({ now, appointments: [expired, live, cancelled, noShow] })).map((s) => local(s));
    expect(slots).toContain('10:00');
    expect(slots).not.toContain('11:00');
    expect(slots).toContain('12:00');
    expect(slots).toContain('13:00');
    expect(isHoldingTime({ status: 'COMPLETED', expiresAt: null }, now)).toBe(true);
  });

  it('reopens a slot once its booking is cancelled', () => {
    const booked = base({ appointments: [appt('x', 'A', '10:00', '10:30')] });
    expect(computeSlots(booked).map((s) => local(s))).not.toContain('10:00');
    const cancelled = base({ appointments: [appt('x', 'A', '10:00', '10:30', { status: 'CANCELLED' })] });
    expect(computeSlots(cancelled).map((s) => local(s))).toContain('10:00');
  });

  it('ignores the appointment being rescheduled', () => {
    const input = base({ appointments: [appt('self', 'A', '10:00', '10:30')], excludeAppointmentId: 'self' });
    expect(computeSlots(input).map((s) => local(s))).toContain('10:00');
  });

  it('applies minimum and maximum advance booking', () => {
    const now = at(MON, '10:10');
    const slots = computeSlots(base({ now, minAdvanceMinutes: 60 })).map((s) => local(s));
    expect(slots[0]).toBe('11:30');
    expect(computeSlots(base({ now: new Date('2027-01-01T00:00:00Z'), maxAdvanceDays: 30 }))).toEqual([]);
  });

  it('never offers times in the past', () => {
    const slots = computeSlots(base({ now: at(MON, '16:45') }));
    expect(slots).toEqual([]);
  });

  it('computes in the business timezone, not the server timezone', () => {
    const ny = computeSlots(base({ timezone: 'America/New_York' }));
    expect(ny[0].start.toISOString()).toBe('2027-03-01T14:00:00.000Z'); // 09:00 EST
    const tokyo = computeSlots(base({ timezone: 'Asia/Tokyo' }));
    expect(tokyo[0].start.toISOString()).toBe('2027-03-01T00:00:00.000Z'); // 09:00 JST
  });

  it('handles the spring-forward DST transition', () => {
    // Europe/Belgrade jumps 02:00 → 03:00 on 2027-03-28 (Sunday). Open 01:00–05:00 that day.
    const input = base({ date: '2027-03-28', businessHours: [{ weekday: 7, startMin: 60, endMin: 300 }], slotIntervalMinutes: 60 });
    const slots = computeSlots(input);
    expect(slots.map((s) => local(s))).toEqual(['01:00', '03:00', '04:00']); // 3 real hours
    expect(slots[0].start.toISOString()).toBe('2027-03-28T00:00:00.000Z');
    expect(slots[1].start.toISOString()).toBe('2027-03-28T01:00:00.000Z');
  });

  it('handles the fall-back DST transition (repeated hour exists twice)', () => {
    // 2027-10-31 03:00 CEST → 02:00 CET. Open 01:00–04:00 local = 4 real hours.
    const input = base({ date: '2027-10-31', businessHours: [{ weekday: 7, startMin: 60, endMin: 240 }], slotIntervalMinutes: 60 });
    const slots = computeSlots(input);
    expect(slots).toHaveLength(4);
    expect(slots.map((s) => local(s))).toEqual(['01:00', '02:00', '02:00', '03:00']);
    const durations = slots.map((s) => (s.end.getTime() - s.start.getTime()) / 60000);
    expect(new Set(durations)).toEqual(new Set([30]));
  });

  it('supports shifts that cross midnight', () => {
    // Fri 20:00 → Sat 02:00
    const input = base({ date: '2027-03-05', businessHours: [{ weekday: 5, startMin: 20 * 60, endMin: 2 * 60 }], slotIntervalMinutes: 60 });
    expect(computeSlots(input).map((s) => local(s))).toEqual(['20:00', '21:00', '22:00', '23:00']);
    const nextDay = computeSlots({ ...input, date: '2027-03-06' }).map((s) => local(s));
    expect(nextDay).toEqual(['00:00', '01:00']); // spill-over of Friday's shift
    // A 90-minute service starting 23:00 runs past midnight inside the shift.
    const longService = computeSlots({ ...input, service: { durationMin: 90, prepMin: 0, bufferMin: 0 } }).map((s) => local(s));
    expect(longService).toContain('23:00');
  });

  it('checkSlot validates an exact start time and rejects off-grid or busy times', () => {
    const input = base({ appointments: [appt('x', 'A', '10:00', '10:30')] });
    expect(checkSlot(input, at(MON, '09:30'))?.staffIds).toEqual(['A']);
    expect(checkSlot(input, at(MON, '10:00'))).toBeNull();
    expect(checkSlot(input, at(MON, '09:10'))).toBeNull();
  });

  it('converts local minutes to UTC across a DST gap by moving forward', () => {
    const t = localMinuteToUtc('2027-03-28', 150, TZ); // 02:30 does not exist
    expect(new Date(t).toISOString()).toBe('2027-03-28T01:30:00.000Z'); // 03:30 CEST
  });
});
