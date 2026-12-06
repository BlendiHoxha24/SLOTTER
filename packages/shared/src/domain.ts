// Domain constants and pure helpers shared by API and web.

export const APPOINTMENT_STATUSES = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that hold time on the calendar. Must match the exclusion constraints in the SQL migration. */
export const BLOCKING_STATUSES: readonly AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'COMPLETED'];

export type AppointmentAction = 'confirm' | 'reject' | 'cancel' | 'complete' | 'no-show';

/** Allowed status changes for business-side actions. */
export const STATUS_TRANSITIONS: Record<AppointmentAction, { from: AppointmentStatus[]; to: AppointmentStatus; requiresStarted?: boolean }> = {
  confirm: { from: ['PENDING'], to: 'CONFIRMED' },
  reject: { from: ['PENDING'], to: 'REJECTED' },
  cancel: { from: ['PENDING', 'CONFIRMED'], to: 'CANCELLED' },
  complete: { from: ['CONFIRMED'], to: 'COMPLETED', requiresStarted: true },
  'no-show': { from: ['CONFIRMED'], to: 'NO_SHOW', requiresStarted: true },
};

export const PLATFORM_ROLES = ['USER', 'ADMIN'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
export const MEMBER_ROLES = ['OWNER', 'STAFF'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const SLOT_INTERVALS = [5, 10, 15, 20, 30, 45, 60] as const;
export const SUPPORTED_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'ALL', 'MKD', 'RSD'] as const;
export const DEFAULT_TIMEZONE = 'Europe/Belgrade';
export const DEFAULT_CURRENCY = 'EUR';

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const; // ISO: 1 = Monday

export const MAX_IMAGE_BYTES = 400 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export function minutesToHHMM(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function hhmmToMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return Number.NaN;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m !== 0)) return Number.NaN;
  return h * 60 + m;
}

export function formatMoney(cents: number, currency: string, locale = 'en'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Valid IANA zone names, checked with the runtime's Intl data. */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
