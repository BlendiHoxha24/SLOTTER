import { describe, expect, it } from 'vitest';
import { BLOCKING_STATUSES, formatMoney, hhmmToMinutes, isValidTimeZone, minutesToHHMM, slugify, STATUS_TRANSITIONS } from './domain.js';
import { createBookingSchema, passwordSchema, registerSchema, scheduleSchema, serviceSchema } from './schemas.js';

describe('time helpers', () => {
  it('formats minutes of the day, wrapping past midnight', () => {
    expect(minutesToHHMM(0)).toBe('00:00');
    expect(minutesToHHMM(9 * 60 + 5)).toBe('09:05');
    expect(minutesToHHMM(1440 + 30)).toBe('00:30');
    expect(minutesToHHMM(-30)).toBe('23:30');
  });
  it('parses HH:MM and rejects nonsense', () => {
    expect(hhmmToMinutes('09:30')).toBe(570);
    expect(hhmmToMinutes('24:00')).toBe(1440);
    expect(hhmmToMinutes('24:30')).toBeNaN();
    expect(hhmmToMinutes('9:60')).toBeNaN();
    expect(hhmmToMinutes('noon')).toBeNaN();
  });
  it('round-trips every 5-minute step', () => {
    for (let m = 0; m < 1440; m += 5) expect(hhmmToMinutes(minutesToHHMM(m))).toBe(m);
  });
});

describe('timezones', () => {
  it('accepts the Kosovo default and rejects the non-IANA name', () => {
    expect(isValidTimeZone('Europe/Belgrade')).toBe(true);
    expect(isValidTimeZone('Europe/Pristina')).toBe(false);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
  });
});

describe('money and slugs', () => {
  it('formats cents as currency', () => {
    expect(formatMoney(1250, 'EUR', 'en')).toBe('€12.50');
    expect(formatMoney(0, 'EUR', 'en')).toBe('€0.00');
  });
  it('slugifies names with diacritics', () => {
    expect(slugify('Sallon Bukurie Ëndërr & Çaj')).toBe('sallon-bukurie-enderr-caj');
    expect(slugify('  --Atelier   Fade--  ')).toBe('atelier-fade');
    expect(slugify('x'.repeat(100))).toHaveLength(60);
  });
});

describe('appointment status rules', () => {
  it('only pending, confirmed and completed hold time', () => {
    expect([...BLOCKING_STATUSES].sort()).toEqual(['COMPLETED', 'CONFIRMED', 'PENDING']);
  });
  it('allows only the documented transitions', () => {
    expect(STATUS_TRANSITIONS.confirm.from).toEqual(['PENDING']);
    expect(STATUS_TRANSITIONS.cancel.from).toEqual(['PENDING', 'CONFIRMED']);
    expect(STATUS_TRANSITIONS.complete.requiresStarted).toBe(true);
    expect(STATUS_TRANSITIONS['no-show'].requiresStarted).toBe(true);
    for (const t of Object.values(STATUS_TRANSITIONS)) expect(t.from).not.toContain(t.to);
  });
});

describe('validation schemas', () => {
  it('requires passwords of 10+ characters mixing letters with other characters', () => {
    expect(passwordSchema.safeParse('short1').success).toBe(false);
    expect(passwordSchema.safeParse('onlyletterslong').success).toBe(false);
    expect(passwordSchema.safeParse('1234567890123').success).toBe(false);
    expect(passwordSchema.safeParse('correct-horse-42').success).toBe(true);
  });
  it('normalises registration e-mail and trims names', () => {
    const r = registerSchema.parse({ name: '  Arta  ', email: 'ARTA@Example.TEST', password: 'correct-horse-42' });
    expect(r.name).toBe('Arta');
    expect(r.email).toBe('arta@example.test');
  });
  it('requires a timezone offset on booking times', () => {
    const base = { businessSlug: 'a', serviceId: '0b6f5b52-6d2f-4a4c-9a39-2f8f3b0f6c11', staffId: 'any' };
    expect(createBookingSchema.safeParse({ ...base, startsAt: '2026-12-08T09:00:00' }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...base, startsAt: '2026-12-08T09:00:00+01:00' }).success).toBe(true);
  });
  it('rejects impossible service durations and prices', () => {
    const ok = { name: 'Cut', durationMin: 30, priceCents: 1500 };
    expect(serviceSchema.safeParse(ok).success).toBe(true);
    expect(serviceSchema.safeParse({ ...ok, durationMin: 2 }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...ok, durationMin: 30.5 }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...ok, priceCents: -1 }).success).toBe(false);
  });
  it('rejects zero-length opening hours and backwards breaks', () => {
    expect(scheduleSchema.safeParse({ staffId: null, hours: [{ weekday: 1, startMin: 540, endMin: 540 }], breaks: [] }).success).toBe(false);
    expect(scheduleSchema.safeParse({ staffId: null, hours: [{ weekday: 1, startMin: 1320, endMin: 120 }], breaks: [] }).success).toBe(true);
    expect(scheduleSchema.safeParse({ staffId: null, hours: [], breaks: [{ weekday: 1, startMin: 720, endMin: 700 }] }).success).toBe(false);
  });
});
