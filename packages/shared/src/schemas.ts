// Request schemas. The API validates every body and query with these; the web forms reuse them.
import { z } from 'zod';
import { APPOINTMENT_STATUSES, SLOT_INTERVALS, SUPPORTED_CURRENCIES, isValidTimeZone } from './domain.js';

const trimmed = (max: number) => z.string().trim().max(max);
const uuid = z.uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
const minuteOfDay = z.int().min(0).max(1440);

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid e-mail address').max(254));
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .refine((v) => /[a-zA-Z]/.test(v) && /[^a-zA-Z]/.test(v), 'Mix letters with numbers or symbols');

export const registerSchema = z.object({
  name: trimmed(80).min(2, 'Enter your name'),
  email: emailSchema,
  password: passwordSchema,
  phone: trimmed(32).optional().default(''),
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password').max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });

export const updateProfileSchema = z.object({
  name: trimmed(80).min(2).optional(),
  phone: trimmed(32).optional(),
  locale: z.enum(['en', 'sq']).optional(),
});
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(128), confirm: z.literal('DELETE') });

const timezone = z.string().refine(isValidTimeZone, 'Unknown timezone');
const currency = z.enum(SUPPORTED_CURRENCIES);

export const businessProfileSchema = z.object({
  name: trimmed(80).min(2, 'Enter the business name'),
  description: trimmed(2000).default(''),
  categoryId: uuid.nullable().optional(),
  addressLine: trimmed(160).default(''),
  city: trimmed(80).default(''),
  country: trimmed(2).default('XK'),
  phone: trimmed(32).default(''),
  email: z.union([emailSchema, z.literal('')]).default(''),
  website: z.union([z.url({ protocol: /^https?$/ }).max(200), z.literal('')]).default(''),
  timezone: timezone.default('Europe/Belgrade'),
  currency: currency.default('EUR'),
});
export const createBusinessSchema = businessProfileSchema.extend({
  /** Create a staff profile for the owner (single-person business). */
  ownerIsStaff: z.boolean().default(true),
  ownerStaffName: trimmed(80).optional(),
});
export type CreateBusinessInput = z.input<typeof createBusinessSchema>;
export const updateBusinessSchema = businessProfileSchema.partial();

export const bookingPolicySchema = z.object({
  confirmationMode: z.enum(['AUTO', 'MANUAL']),
  pendingExpiryMinutes: z.int().min(5).max(10080),
  minAdvanceMinutes: z.int().min(0).max(43200),
  maxAdvanceDays: z.int().min(1).max(730),
  cancellationNoticeMinutes: z.int().min(0).max(43200),
  slotIntervalMinutes: z.int().refine((v) => (SLOT_INTERVALS as readonly number[]).includes(v), 'Choose 5, 10, 15, 20, 30, 45 or 60 minutes'),
  allowAnyStaff: z.boolean(),
  cancellationPolicyText: trimmed(1000),
  notifyOwnerOnBooking: z.boolean(),
  emailCustomers: z.boolean(),
}).partial();

export const staffSchema = z.object({
  displayName: trimmed(80).min(1, 'Enter a name'),
  title: trimmed(80).default(''),
  bio: trimmed(600).default(''),
  isActive: z.boolean().default(true),
  sortOrder: z.int().min(0).max(1000).default(0),
});
export const updateStaffSchema = staffSchema.partial().extend({
  canManageAllAppointments: z.boolean().optional(),
  canViewCustomers: z.boolean().optional(),
});
export const staffServicesSchema = z.object({ serviceIds: z.array(uuid).max(200) });

export const serviceSchema = z.object({
  name: trimmed(100).min(2, 'Enter a service name'),
  description: trimmed(1000).default(''),
  durationMin: z.int('Duration must be whole minutes').min(5, 'At least 5 minutes').max(720, 'At most 12 hours'),
  priceCents: z.int().min(0, 'Price cannot be negative').max(100_000_00),
  prepMin: z.int().min(0).max(240).default(0),
  bufferMin: z.int().min(0).max(240).default(0),
  isActive: z.boolean().default(true),
  sortOrder: z.int().min(0).max(1000).default(0),
  staffIds: z.array(uuid).max(200).optional(),
  resourceIds: z.array(uuid).max(50).optional(),
});
export type ServiceInput = z.input<typeof serviceSchema>;
export const updateServiceSchema = serviceSchema.partial();

export const resourceSchema = z.object({
  name: trimmed(80).min(1, 'Enter a name'),
  kind: trimmed(40).default('room'),
  isActive: z.boolean().default(true),
});
export const updateResourceSchema = resourceSchema.partial();

const weeklyInterval = z.object({ weekday: z.int().min(1).max(7), startMin: z.int().min(0).max(1439), endMin: minuteOfDay });
const weeklyHours = weeklyInterval.refine((v) => v.startMin !== v.endMin, 'Start and end must differ');
const weeklyBreak = weeklyInterval.extend({ label: trimmed(40).default('Break') }).refine((v) => v.endMin > v.startMin, 'A break must end after it starts');

export const scheduleSchema = z.object({
  /** null = business hours */
  staffId: uuid.nullable(),
  /** When false and staffId is set, the staff member follows business hours. */
  customHours: z.boolean().default(true),
  hours: z.array(weeklyHours).max(50),
  breaks: z.array(weeklyBreak).max(50),
});
export type ScheduleInput = z.input<typeof scheduleSchema>;

export const specialHoursSchema = z
  .object({
    staffId: uuid.nullable().default(null),
    date: dateOnly,
    isClosed: z.boolean(),
    startMin: z.int().min(0).max(1439).nullable().default(null),
    endMin: minuteOfDay.nullable().default(null),
    note: trimmed(120).default(''),
  })
  .refine((v) => v.isClosed || (v.startMin !== null && v.endMin !== null && v.startMin !== v.endMin), 'Give opening and closing times, or mark the day closed');

export const blockedTimeSchema = z
  .object({
    staffId: uuid.nullable().default(null),
    resourceId: uuid.nullable().default(null),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    kind: z.enum(['BLOCK', 'TIME_OFF', 'HOLIDAY']).default('BLOCK'),
    reason: trimmed(160).default(''),
  })
  .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), 'The end must be after the start');

export const availabilityQuerySchema = z.object({
  serviceId: uuid,
  staffId: z.union([uuid, z.literal('any')]).default('any'),
  date: dateOnly,
});

export const createBookingSchema = z.object({
  businessSlug: trimmed(80).min(1),
  serviceId: uuid,
  staffId: z.union([uuid, z.literal('any')]),
  startsAt: z.iso.datetime({ offset: true }),
  customerNote: trimmed(500).default(''),
  phone: trimmed(32).optional(),
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;

export const rescheduleSchema = z.object({
  startsAt: z.iso.datetime({ offset: true }),
  staffId: z.union([uuid, z.literal('any')]).optional(),
  expectedVersion: z.int().min(1).optional(),
});
export const cancelSchema = z.object({ reason: trimmed(300).default(''), expectedVersion: z.int().min(1).optional() });
export const actionSchema = z.object({ reason: trimmed(300).default(''), expectedVersion: z.int().min(1).optional() });
export const noteSchema = z.object({ internalNote: trimmed(2000) });

export const appointmentListQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  staffId: uuid.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  q: trimmed(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});

export const discoverQuerySchema = z.object({
  q: trimmed(80).optional(),
  category: trimmed(60).optional(),
  city: trimmed(80).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export const customerNoteSchema = z.object({ privateNote: trimmed(2000) });

export const statsQuerySchema = z.object({ days: z.coerce.number().int().min(7).max(365).default(30) });

export const adminUserUpdateSchema = z.object({ isActive: z.boolean().optional(), platformRole: z.enum(['USER', 'ADMIN']).optional() });
export const adminBusinessUpdateSchema = z.object({ isActive: z.boolean(), reason: trimmed(300).default('') });
export const categorySchema = z.object({
  name: trimmed(60).min(2),
  slug: z.string().trim().regex(/^[a-z0-9-]{2,60}$/, 'Lowercase letters, numbers and dashes'),
  isActive: z.boolean().default(true),
  sortOrder: z.int().min(0).max(1000).default(0),
});
export const adminListQuerySchema = z.object({ q: trimmed(80).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) });

export const googleSettingsSchema = z.object({ calendarSyncEnabled: z.boolean().optional(), gmailEnabled: z.boolean().optional() });
