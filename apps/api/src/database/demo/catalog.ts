/**
 * Fictional demo catalogue: businesses, staff, services and customer names.
 * Every business, person, address detail and phone number here is invented. Phone numbers use the
 * unassigned "000" block and e-mail addresses use the reserved .test domain, so nothing can reach
 * a real person.
 */
import type { Motif } from './covers.js';

export const DEMO_DOMAIN = 'demo.slotter.test';

export interface Interval {
  weekday: number; // 1 = Monday … 7 = Sunday
  startMin: number;
  endMin: number;
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const wk = (days: number[], from: string, to: string): Interval[] => days.map((weekday) => ({ weekday, startMin: toMin(from), endMin: toMin(to) }));
const MON_FRI = [1, 2, 3, 4, 5];
const MON_SAT = [1, 2, 3, 4, 5, 6];
const TUE_SAT = [2, 3, 4, 5, 6];

export interface AccountDef {
  email: string;
  name: string;
  role: 'OWNER' | 'STAFF';
  canManageAllAppointments?: boolean;
  canViewCustomers?: boolean;
}

export interface StaffDef {
  key: string;
  name: string;
  title: string;
  bio?: string;
  account?: AccountDef;
  /** Own weekly hours (inside the business hours). Omit to follow the business. */
  hours?: Interval[];
  breaks?: Interval[];
  /** Typical bookings on a full working day. */
  load: number;
  /** Days off relative to today (negative = in the past). */
  timeOff?: { from: number; days: number; reason: string }[];
  inactive?: boolean;
}

export interface ServiceDef {
  name: string;
  description: string;
  durationMin: number;
  priceCents: number;
  prepMin?: number;
  bufferMin?: number;
  staff: string[];
  resources?: string[];
  /** Relative popularity. */
  weight: number;
}

export interface BusinessDef {
  slug: string;
  name: string;
  category: string;
  motif: Motif;
  description: string;
  addressLine: string;
  city: string;
  phone: string;
  email: string;
  confirmationMode?: 'AUTO' | 'MANUAL';
  pendingExpiryMinutes?: number;
  slotIntervalMinutes?: number;
  minAdvanceMinutes?: number;
  maxAdvanceDays?: number;
  cancellationNoticeMinutes?: number;
  allowAnyStaff?: boolean;
  policy: string;
  hours: Interval[];
  breaks?: Interval[];
  /** Closed on public holidays that fall inside the demo window. */
  holidays: boolean;
  resources?: { key: string; name: string; kind: string }[];
  staff: StaffDef[];
  services: ServiceDef[];
}

export const CATEGORIES: { slug: string; name: string; sortOrder: number }[] = [
  { slug: 'barbershop', name: 'Barbershops', sortOrder: 0 },
  { slug: 'beauty-salon', name: 'Beauty salons', sortOrder: 1 },
  { slug: 'dental-clinic', name: 'Dental clinics', sortOrder: 2 },
  { slug: 'medical-clinic', name: 'Medical clinics', sortOrder: 3 },
  { slug: 'fitness-studio', name: 'Fitness studios', sortOrder: 4 },
  { slug: 'massage-studio', name: 'Massage studios', sortOrder: 5 },
  { slug: 'car-service', name: 'Car services', sortOrder: 6 },
  { slug: 'photography-studio', name: 'Photography studios', sortOrder: 7 },
  { slug: 'consulting', name: 'Consulting', sortOrder: 8 },
  { slug: 'other', name: 'Other services', sortOrder: 9 },
];

const acc = (local: string, name: string, role: 'OWNER' | 'STAFF', extra: Partial<AccountDef> = {}): AccountDef => ({
  email: `${local}@${DEMO_DOMAIN}`,
  name,
  role,
  ...(role === 'OWNER' ? { canManageAllAppointments: true } : {}),
  ...extra,
});

export const BUSINESSES: BusinessDef[] = [
  {
    // Kept compatible with the end-to-end tests: slug, staff names, services and accounts.
    slug: 'atelier-fade',
    name: 'Atelier Fade',
    category: 'barbershop',
    motif: 'barber',
    description:
      'Classic cuts, skin fades, hot-towel shaves and beard work in the centre of Pristina. Three barbers, walk-in friendly chairs and online booking for a specific barber or the first one free. Espresso is on the house.',
    addressLine: 'Rr. Agim Ramadani 12',
    city: 'Pristina',
    phone: '+383 44 000 000',
    email: 'hello@atelier-fade.test',
    minAdvanceMinutes: 30,
    cancellationNoticeMinutes: 120,
    policy: 'Cancel or move your booking online up to 2 hours before it starts.',
    hours: [...wk(MON_FRI, '09:00', '19:00'), ...wk([6], '09:00', '15:00')],
    breaks: wk([6], '12:00', '12:30').map((b) => ({ ...b })),
    holidays: true,
    staff: [
      { key: 'arta', name: 'Arta', title: 'Master barber', bio: 'Fifteen years behind the chair; specialises in scissor work and classic shapes.', account: acc('owner', 'Arta Krasniqi', 'OWNER'), load: 7 },
      { key: 'dren', name: 'Dren', title: 'Barber', bio: 'Fades, textured crops and beard sculpting.', account: acc('barber', 'Dren Berisha', 'STAFF', { canViewCustomers: true }), hours: wk(TUE_SAT, '12:00', '19:00').filter((h) => h.weekday !== 6).concat(wk([6], '12:00', '15:00')), load: 6, timeOff: [{ from: 9, days: 2, reason: 'Training course' }] },
      { key: 'ilir', name: 'Ilir', title: 'Junior barber', bio: 'Quick, tidy cuts and kids’ haircuts.', hours: wk(MON_FRI, '09:00', '15:00'), breaks: wk(MON_FRI, '12:00', '13:00'), load: 6, timeOff: [{ from: -24, days: 3, reason: 'Holiday' }] },
    ],
    services: [
      { name: 'Haircut', description: 'Consultation, cut and style.', durationMin: 30, priceCents: 1200, bufferMin: 5, staff: ['arta', 'dren', 'ilir'], weight: 10 },
      { name: 'Haircut & beard', description: 'Full cut plus beard shaping and hot towel.', durationMin: 50, priceCents: 1800, bufferMin: 10, staff: ['arta', 'dren'], weight: 6 },
      { name: 'Hot-towel shave', description: 'Traditional straight-razor shave with hot towels and balm.', durationMin: 40, priceCents: 1500, prepMin: 5, staff: ['arta'], weight: 2 },
      { name: 'Kids cut', description: 'For children under 12.', durationMin: 20, priceCents: 800, staff: ['dren', 'ilir'], weight: 3 },
      { name: 'Beard trim', description: 'Shape, line-up and oil.', durationMin: 20, priceCents: 800, staff: ['arta', 'dren'], weight: 3 },
    ],
  },
  {
    // Kept compatible with the end-to-end tests: manual confirmation, Check-up first, clinic@ owner.
    slug: 'dental-studio-gashi',
    name: 'Dental Studio Gashi',
    category: 'dental-clinic',
    motif: 'dental',
    description:
      'General and cosmetic dentistry for adults and children: check-ups, hygiene, fillings and whitening. Booking requests are confirmed by our front desk within a few hours.',
    addressLine: 'Bulevardi Bill Clinton 5',
    city: 'Pristina',
    phone: '+383 49 000 000',
    email: 'reception@dental-studio-gashi.test',
    confirmationMode: 'MANUAL',
    pendingExpiryMinutes: 2880,
    minAdvanceMinutes: 120,
    cancellationNoticeMinutes: 1440,
    slotIntervalMinutes: 30,
    policy: 'Please cancel at least 24 hours in advance so we can offer the time to another patient.',
    hours: wk(MON_FRI, '08:00', '16:00'),
    breaks: wk(MON_FRI, '12:00', '12:30'),
    holidays: true,
    resources: [
      { key: 'room1', name: 'Treatment room 1', kind: 'room' },
      { key: 'room2', name: 'Treatment room 2', kind: 'room' },
    ],
    staff: [
      { key: 'gashi', name: 'Dr. Gashi', title: 'Dentist', bio: 'General and restorative dentistry.', account: acc('clinic', 'Dr. Liridona Gashi', 'OWNER'), load: 6 },
      { key: 'morina', name: 'Dr. Morina', title: 'Dental hygienist', bio: 'Cleaning, prevention and gentle care for nervous patients.', load: 6, timeOff: [{ from: 13, days: 1, reason: 'Conference' }] },
    ],
    services: [
      { name: 'Check-up', description: 'Examination and treatment plan.', durationMin: 30, priceCents: 2500, bufferMin: 10, staff: ['gashi', 'morina'], resources: ['room1', 'room2'], weight: 8 },
      { name: 'Hygiene cleaning', description: 'Scale, polish and advice.', durationMin: 45, priceCents: 4000, bufferMin: 15, staff: ['morina'], resources: ['room1', 'room2'], weight: 6 },
      { name: 'Consultation (no room)', description: 'Talk through a treatment or second opinion.', durationMin: 20, priceCents: 1500, staff: ['gashi'], weight: 2 },
      { name: 'Composite filling', description: 'Tooth-coloured filling, one surface.', durationMin: 45, priceCents: 4500, bufferMin: 15, staff: ['gashi'], resources: ['room1', 'room2'], weight: 4 },
      { name: 'Teeth whitening', description: 'In-chair whitening session.', durationMin: 60, priceCents: 12000, bufferMin: 15, staff: ['gashi'], resources: ['room2'], weight: 1 },
    ],
  },
  {
    slug: 'shadervan-barbers',
    name: 'Shadervan Barbers',
    category: 'barbershop',
    motif: 'barber',
    description: 'Neighbourhood barbershop near the old stone bridge in Prizren. Clean fades, classic cuts and father-and-son appointments on Saturdays.',
    addressLine: 'Rr. Remzi Ademaj 21',
    city: 'Prizren',
    phone: '+383 44 000 101',
    email: 'hello@shadervan-barbers.test',
    minAdvanceMinutes: 15,
    cancellationNoticeMinutes: 60,
    policy: 'Running late? Call us; after 10 minutes we may need to move you to the next free chair.',
    hours: [...wk(MON_SAT, '08:00', '20:00')],
    holidays: true,
    staff: [
      { key: 'besnik', name: 'Besnik', title: 'Owner & barber', account: acc('owner.shadervan', 'Besnik Morina', 'OWNER'), load: 8, hours: wk(MON_SAT, '08:00', '16:00') },
      { key: 'arber', name: 'Arbër', title: 'Barber', load: 7, hours: wk(MON_SAT, '12:00', '20:00') },
      { key: 'leutrim', name: 'Leutrim', title: 'Barber', load: 6, hours: wk([3, 4, 5, 6], '10:00', '18:00') },
    ],
    services: [
      { name: 'Classic cut', description: 'Scissors and clipper, washed and styled.', durationMin: 30, priceCents: 800, staff: ['besnik', 'arber', 'leutrim'], weight: 8 },
      { name: 'Skin fade', description: 'Zero fade with a sharp line-up.', durationMin: 40, priceCents: 1000, staff: ['arber', 'leutrim'], weight: 7 },
      { name: 'Beard trim', description: 'Shape and line-up.', durationMin: 15, priceCents: 500, staff: ['besnik', 'arber', 'leutrim'], weight: 4 },
      { name: 'Cut & beard', description: 'Haircut with full beard work.', durationMin: 45, priceCents: 1300, staff: ['besnik', 'arber'], weight: 4 },
      { name: 'Father & son', description: 'Two haircuts back to back.', durationMin: 50, priceCents: 1400, staff: ['besnik'], weight: 1 },
    ],
  },
  {
    slug: 'salon-lumi',
    name: 'Salon Lumi',
    category: 'beauty-salon',
    motif: 'beauty',
    description: 'Hair, colour, nails and make-up in a bright studio off Mother Teresa Boulevard. Our colourists specialise in balayage and soft, low-maintenance blondes.',
    addressLine: 'Rr. Garibaldi 7',
    city: 'Pristina',
    phone: '+383 45 000 202',
    email: 'studio@salon-lumi.test',
    minAdvanceMinutes: 60,
    cancellationNoticeMinutes: 720,
    policy: 'Colour appointments need 12 hours notice to cancel. Please arrive with dry, unstyled hair for colour services.',
    hours: [...wk([2, 3, 4, 5], '09:00', '19:00'), ...wk([6], '09:00', '17:00')],
    breaks: wk([2, 3, 4, 5], '13:00', '13:30'),
    holidays: true,
    staff: [
      { key: 'lumnije', name: 'Lumnije', title: 'Owner & senior stylist', account: acc('owner.lumi', 'Lumnije Hoxha', 'OWNER'), load: 5 },
      { key: 'vjosa', name: 'Vjosa', title: 'Colourist', account: acc('stylist', 'Vjosa Rama', 'STAFF', { canViewCustomers: false }), load: 3 },
      { key: 'teuta', name: 'Teuta', title: 'Nail technician', load: 5, hours: wk([3, 4, 5, 6], '10:00', '17:00') },
      { key: 'albana', name: 'Albana', title: 'Make-up artist', load: 2, hours: wk([5, 6], '09:00', '17:00') },
    ],
    services: [
      { name: "Women's cut & blow-dry", description: 'Consultation, wash, cut and finish.', durationMin: 45, priceCents: 2000, bufferMin: 10, staff: ['lumnije', 'vjosa'], weight: 6 },
      { name: 'Blow-dry', description: 'Wash and blow-dry, straight or waves.', durationMin: 30, priceCents: 1200, staff: ['lumnije', 'vjosa'], weight: 5 },
      { name: 'Root colour', description: 'Single-colour regrowth, up to 4 cm.', durationMin: 90, priceCents: 4000, bufferMin: 10, staff: ['vjosa'], weight: 4 },
      { name: 'Balayage', description: 'Hand-painted highlights with toner and blow-dry.', durationMin: 180, priceCents: 9500, bufferMin: 15, staff: ['vjosa'], weight: 2 },
      { name: 'Manicure', description: 'Shape, cuticles and polish.', durationMin: 45, priceCents: 1500, staff: ['teuta'], weight: 5 },
      { name: 'Gel manicure', description: 'Long-wear gel colour.', durationMin: 60, priceCents: 2200, staff: ['teuta'], weight: 5 },
      { name: 'Pedicure', description: 'Soak, file, cuticles and polish.', durationMin: 60, priceCents: 2000, staff: ['teuta'], weight: 3 },
      { name: 'Event make-up', description: 'Full face for an evening or event.', durationMin: 60, priceCents: 3500, staff: ['albana'], weight: 3 },
      { name: 'Bridal make-up trial', description: 'Trial look with notes for the day.', durationMin: 90, priceCents: 6000, staff: ['albana'], weight: 1 },
    ],
  },
  {
    slug: 'rugova-beauty-studio',
    name: 'Rugova Beauty Studio',
    category: 'beauty-salon',
    motif: 'beauty',
    description: 'Brows, lashes, facials and waxing in central Peja. Small studio, two therapists, unhurried appointments.',
    addressLine: 'Rr. Mbretëresha Teutë 14',
    city: 'Peja',
    phone: '+383 49 000 303',
    email: 'hello@rugova-beauty.test',
    minAdvanceMinutes: 120,
    cancellationNoticeMinutes: 240,
    policy: 'Please cancel at least 4 hours ahead.',
    hours: [...wk(MON_FRI, '10:00', '18:00'), ...wk([6], '10:00', '15:00')],
    holidays: true,
    staff: [
      { key: 'drita', name: 'Drita', title: 'Owner & therapist', account: acc('owner.rugova', 'Drita Shala', 'OWNER'), load: 5 },
      { key: 'shqipe', name: 'Shqipe', title: 'Lash & brow artist', load: 5, hours: wk([1, 2, 3, 4, 5], '12:00', '18:00') },
    ],
    services: [
      { name: 'Brow shape & tint', description: 'Wax, tweeze and tint.', durationMin: 30, priceCents: 1200, staff: ['drita', 'shqipe'], weight: 6 },
      { name: 'Lash lift', description: 'Lift and tint, lasts around six weeks.', durationMin: 60, priceCents: 3000, staff: ['shqipe'], weight: 4 },
      { name: 'Classic facial', description: 'Cleanse, exfoliate, mask and massage.', durationMin: 60, priceCents: 3500, staff: ['drita'], weight: 3 },
      { name: 'Leg waxing', description: 'Full leg, warm wax.', durationMin: 45, priceCents: 1800, staff: ['drita'], weight: 3 },
    ],
  },
  {
    slug: 'lumbardhi-dental-care',
    name: 'Lumbardhi Dental Care',
    category: 'dental-clinic',
    motif: 'dental',
    description: 'Family dental practice in Prizren with digital X-ray, two treatment chairs and an evening session on Thursdays.',
    addressLine: 'Rr. Adem Jashari 40',
    city: 'Prizren',
    phone: '+383 44 000 404',
    email: 'info@lumbardhi-dental.test',
    minAdvanceMinutes: 240,
    cancellationNoticeMinutes: 1440,
    slotIntervalMinutes: 15,
    policy: 'Cancel at least 24 hours ahead. Missed appointments may be charged.',
    hours: [...wk([1, 2, 3, 5], '08:30', '16:30'), ...wk([4], '12:00', '20:00')],
    breaks: wk([1, 2, 3, 5], '12:30', '13:00'),
    holidays: true,
    resources: [
      { key: 'chair1', name: 'Chair 1', kind: 'chair' },
      { key: 'chair2', name: 'Chair 2', kind: 'chair' },
    ],
    staff: [
      { key: 'agon', name: 'Dr. Agon Kryeziu', title: 'Dentist', account: acc('owner.lumbardhi', 'Dr. Agon Kryeziu', 'OWNER'), load: 6 },
      { key: 'elira', name: 'Dr. Elira Bytyqi', title: 'Orthodontist', load: 4, hours: wk([2, 4], '08:30', '20:00') },
      { key: 'fatbardha', name: 'Fatbardha', title: 'Dental hygienist', load: 6 },
    ],
    services: [
      { name: 'Check-up & X-ray', description: 'Examination with digital bitewing X-rays.', durationMin: 40, priceCents: 3000, bufferMin: 10, staff: ['agon', 'elira'], resources: ['chair1', 'chair2'], weight: 7 },
      { name: 'Professional cleaning', description: 'Scaling, polishing and fluoride.', durationMin: 45, priceCents: 3500, bufferMin: 10, staff: ['fatbardha'], resources: ['chair1', 'chair2'], weight: 6 },
      { name: 'Filling', description: 'Composite filling.', durationMin: 60, priceCents: 5000, bufferMin: 15, staff: ['agon'], resources: ['chair1', 'chair2'], weight: 4 },
      { name: 'Braces consultation', description: 'Assessment and options for aligners or braces.', durationMin: 30, priceCents: 2000, staff: ['elira'], weight: 3 },
      { name: 'Whitening', description: 'In-chair whitening with take-home trays.', durationMin: 75, priceCents: 15000, bufferMin: 15, staff: ['agon'], resources: ['chair2'], weight: 1 },
    ],
  },
  {
    slug: 'arberia-family-clinic',
    name: 'Arbëria Family Clinic',
    category: 'medical-clinic',
    motif: 'medical',
    description: 'Private family medicine and cardiology in the Arbëria neighbourhood. GP consultations, ECG, blood tests and annual health checks. Requests are reviewed by our nurses.',
    addressLine: 'Rr. Ilaz Agushi 3',
    city: 'Pristina',
    phone: '+383 38 000 505',
    email: 'info@arberia-clinic.test',
    confirmationMode: 'MANUAL',
    pendingExpiryMinutes: 1440,
    minAdvanceMinutes: 60,
    cancellationNoticeMinutes: 240,
    slotIntervalMinutes: 15,
    policy: 'Please cancel 4 hours ahead. For urgent symptoms call 112 instead of booking online.',
    hours: [...wk(MON_FRI, '08:00', '18:00'), ...wk([6], '09:00', '13:00')],
    breaks: wk(MON_FRI, '12:30', '13:00'),
    holidays: true,
    resources: [{ key: 'ecg', name: 'ECG room', kind: 'room' }],
    staff: [
      { key: 'mimoza', name: 'Dr. Mimoza Rexhepi', title: 'Family physician', account: acc('owner.arberia', 'Dr. Mimoza Rexhepi', 'OWNER'), load: 9 },
      { key: 'kushtrim', name: 'Dr. Kushtrim Hasani', title: 'Cardiologist', load: 6, hours: wk([1, 3, 5], '10:00', '18:00') },
      { key: 'valbona', name: 'Valbona', title: 'Nurse', load: 8, hours: wk(MON_FRI, '08:00', '14:00') },
    ],
    services: [
      { name: 'GP consultation', description: 'Consultation with a family physician.', durationMin: 20, priceCents: 2500, bufferMin: 5, staff: ['mimoza'], weight: 9 },
      { name: 'Cardiology consultation with ECG', description: 'Specialist consultation including a resting ECG.', durationMin: 40, priceCents: 4500, bufferMin: 5, staff: ['kushtrim'], resources: ['ecg'], weight: 5 },
      { name: 'Blood test (sample)', description: 'Blood draw; results by e-mail within two working days.', durationMin: 10, priceCents: 1200, staff: ['valbona'], weight: 7 },
      { name: 'Blood pressure check', description: 'Measurement and short advice.', durationMin: 15, priceCents: 800, staff: ['valbona'], weight: 4 },
      { name: 'Annual health check', description: 'Consultation, blood tests, ECG and summary letter.', durationMin: 60, priceCents: 8000, bufferMin: 10, staff: ['mimoza'], resources: ['ecg'], weight: 2 },
    ],
  },
  {
    slug: 'nova-physio-ferizaj',
    name: 'Nova Physio',
    category: 'medical-clinic',
    motif: 'physio',
    description: 'Physiotherapy and sports rehabilitation in Ferizaj. Assessment-led treatment plans for back pain, injuries and recovery after surgery.',
    addressLine: 'Rr. Dëshmorët e Kombit 18',
    city: 'Ferizaj',
    phone: '+383 44 000 606',
    email: 'hello@nova-physio.test',
    minAdvanceMinutes: 120,
    cancellationNoticeMinutes: 720,
    policy: 'Cancel 12 hours ahead. Bring shorts and a T-shirt to your first session.',
    hours: [...wk(MON_FRI, '08:00', '20:00')],
    holidays: true,
    staff: [
      { key: 'ardit', name: 'Ardit', title: 'Physiotherapist', account: acc('owner.nova', 'Ardit Kastrati', 'OWNER'), load: 7, hours: wk(MON_FRI, '08:00', '16:00') },
      { key: 'rina', name: 'Rina', title: 'Sports physiotherapist', load: 6, hours: wk(MON_FRI, '12:00', '20:00'), breaks: wk(MON_FRI, '16:00', '16:30') },
    ],
    services: [
      { name: 'Initial assessment', description: 'History, movement tests and a treatment plan.', durationMin: 45, priceCents: 3000, bufferMin: 15, staff: ['ardit', 'rina'], weight: 3 },
      { name: 'Physiotherapy session', description: 'Manual therapy and guided exercise.', durationMin: 40, priceCents: 2500, bufferMin: 5, staff: ['ardit', 'rina'], weight: 9 },
      { name: 'Sports massage', description: 'Deep work on legs, back or shoulders.', durationMin: 45, priceCents: 2800, bufferMin: 5, staff: ['rina'], weight: 4 },
      { name: 'Shockwave therapy', description: 'For tendon problems; assessment required first.', durationMin: 20, priceCents: 2000, staff: ['ardit'], weight: 2 },
    ],
  },
  {
    slug: 'pulse-training-studio',
    name: 'Pulse Training Studio',
    category: 'fitness-studio',
    motif: 'fitness',
    description: 'Private training studio in Pristina: one-to-one strength coaching, boxing pads and body-composition scans. No memberships, pay per session.',
    addressLine: 'Rr. Fehmi Agani 33',
    city: 'Pristina',
    phone: '+383 44 000 707',
    email: 'coach@pulse-training.test',
    minAdvanceMinutes: 60,
    cancellationNoticeMinutes: 360,
    slotIntervalMinutes: 30,
    policy: 'Sessions cancelled less than 6 hours ahead count as used.',
    hours: [...wk(MON_FRI, '07:00', '21:00'), ...wk([6], '09:00', '14:00')],
    holidays: false,
    staff: [
      { key: 'gent', name: 'Gent', title: 'Head coach', account: acc('owner.pulse', 'Gent Bajrami', 'OWNER'), load: 6, hours: [...wk(MON_FRI, '07:00', '15:00'), ...wk([6], '09:00', '14:00')] },
      { key: 'erza', name: 'Erza', title: 'Personal trainer', account: acc('trainer', 'Erza Limani', 'STAFF', { canViewCustomers: true, canManageAllAppointments: true }), load: 5, hours: wk(MON_FRI, '13:00', '21:00') },
      { key: 'liridon', name: 'Liridon', title: 'Boxing coach', load: 4, hours: wk([2, 4], '15:00', '21:00').concat(wk([6], '09:00', '14:00')) },
    ],
    services: [
      { name: 'Personal training', description: 'One-to-one session with a programme.', durationMin: 60, priceCents: 2000, staff: ['gent', 'erza'], weight: 9 },
      { name: 'Free intro session', description: 'Meet a coach, movement check and goals.', durationMin: 30, priceCents: 0, staff: ['gent', 'erza'], weight: 2 },
      { name: 'Boxing pads 1:1', description: 'Technique and conditioning on the pads.', durationMin: 60, priceCents: 1800, staff: ['liridon'], weight: 5 },
      { name: 'Partner training', description: 'Train with a friend, one coach.', durationMin: 60, priceCents: 3000, staff: ['gent', 'erza'], weight: 2 },
      { name: 'Body composition scan', description: 'Scan with a written summary.', durationMin: 20, priceCents: 1000, staff: ['erza'], weight: 2 },
    ],
  },
  {
    slug: 'core-pilates-gjakova',
    name: 'Core Pilates Gjakova',
    category: 'fitness-studio',
    motif: 'pilates',
    description: 'Reformer and mat Pilates by appointment in the old bazaar area of Gjakova. Two reformers, small and quiet.',
    addressLine: 'Rr. Ismail Qemali 9',
    city: 'Gjakova',
    phone: '+383 49 000 808',
    email: 'hello@core-pilates.test',
    minAdvanceMinutes: 120,
    cancellationNoticeMinutes: 720,
    policy: 'Cancel 12 hours ahead. Grip socks required on the reformer.',
    hours: [...wk(MON_FRI, '08:00', '20:00'), ...wk([6], '09:00', '13:00')],
    breaks: wk(MON_FRI, '13:00', '14:00'),
    holidays: true,
    resources: [
      { key: 'ref1', name: 'Reformer 1', kind: 'equipment' },
      { key: 'ref2', name: 'Reformer 2', kind: 'equipment' },
    ],
    staff: [
      { key: 'fjolla', name: 'Fjolla', title: 'Owner & Pilates instructor', account: acc('owner.core', 'Fjolla Gjocaj', 'OWNER'), load: 5 },
      { key: 'diellza', name: 'Diellza', title: 'Pilates instructor', load: 4, hours: wk([1, 3, 5], '14:00', '20:00') },
    ],
    services: [
      { name: 'Private reformer session', description: 'One-to-one on the reformer.', durationMin: 55, priceCents: 2500, bufferMin: 5, staff: ['fjolla', 'diellza'], resources: ['ref1', 'ref2'], weight: 8 },
      { name: 'Private mat session', description: 'Mat Pilates with small equipment.', durationMin: 50, priceCents: 1800, bufferMin: 10, staff: ['fjolla', 'diellza'], weight: 4 },
      { name: 'Posture assessment', description: 'Assessment with a home routine.', durationMin: 30, priceCents: 1200, staff: ['fjolla'], weight: 2 },
    ],
  },
  {
    slug: 'autopro-service-ferizaj',
    name: 'AutoPro Service',
    category: 'car-service',
    motif: 'car',
    description: 'Independent garage for servicing, tyres, brakes and diagnostics on most makes. Two lifts and a tyre bay; book the job and the bay is reserved for you.',
    addressLine: 'Magjistralja Prishtinë–Shkup, km 2',
    city: 'Ferizaj',
    phone: '+383 44 000 909',
    email: 'workshop@autopro.test',
    minAdvanceMinutes: 180,
    cancellationNoticeMinutes: 720,
    slotIntervalMinutes: 30,
    policy: 'Cancel 12 hours ahead. Leave the car with the keys at reception; we call you when it is ready.',
    hours: [...wk(MON_FRI, '08:00', '17:00'), ...wk([6], '08:00', '14:00')],
    breaks: wk(MON_FRI, '12:00', '12:30'),
    holidays: true,
    resources: [
      { key: 'lift1', name: 'Lift 1', kind: 'bay' },
      { key: 'lift2', name: 'Lift 2', kind: 'bay' },
      { key: 'tyre', name: 'Tyre bay', kind: 'bay' },
    ],
    staff: [
      { key: 'bujar', name: 'Bujar', title: 'Owner & master mechanic', account: acc('owner.autopro', 'Bujar Gashi', 'OWNER'), load: 4 },
      { key: 'faton', name: 'Faton', title: 'Mechanic', account: acc('mechanic', 'Faton Krasniqi', 'STAFF', { canViewCustomers: true }), load: 5 },
      { key: 'driton', name: 'Driton', title: 'Tyre & A/C technician', load: 5, hours: wk(MON_SAT, '08:00', '14:00') },
    ],
    services: [
      { name: 'Oil & filter change', description: 'Engine oil, oil filter and a 20-point check.', durationMin: 45, priceCents: 4500, bufferMin: 15, staff: ['bujar', 'faton'], resources: ['lift1', 'lift2'], weight: 8 },
      { name: 'Seasonal tyre change', description: 'Swap four wheels, balance and pressure check.', durationMin: 40, priceCents: 2500, bufferMin: 5, staff: ['driton', 'faton'], resources: ['tyre'], weight: 9 },
      { name: 'Front brake pads', description: 'Pads replaced, discs measured. Parts included for most cars.', durationMin: 90, priceCents: 7000, bufferMin: 15, staff: ['bujar', 'faton'], resources: ['lift1', 'lift2'], weight: 3 },
      { name: 'Computer diagnostics', description: 'Fault-code read-out and a written report.', durationMin: 30, priceCents: 2000, staff: ['bujar'], weight: 4 },
      { name: 'A/C service', description: 'Refrigerant recovery, leak test and refill.', durationMin: 60, priceCents: 4000, staff: ['driton'], weight: 2 },
      { name: 'Pre-trip inspection', description: 'Brakes, lights, fluids and tyres before a long drive.', durationMin: 45, priceCents: 3000, staff: ['faton'], resources: ['lift1', 'lift2'], weight: 2 },
    ],
  },
  {
    slug: 'shkelqim-car-care',
    name: 'Shkëlqim Car Care',
    category: 'car-service',
    motif: 'detailing',
    description: 'Hand wash, valeting and paint protection in Mitrovica. One covered wash bay, so every booking gets the bay to itself.',
    addressLine: 'Rr. Mbretëresha Teutë 55',
    city: 'Mitrovica',
    phone: '+383 45 000 111',
    email: 'book@shkelqim-carcare.test',
    minAdvanceMinutes: 60,
    cancellationNoticeMinutes: 180,
    slotIntervalMinutes: 30,
    policy: 'Cancel 3 hours ahead. Please remove valuables before drop-off.',
    hours: [...wk(MON_SAT, '08:00', '18:00')],
    holidays: true,
    resources: [{ key: 'bay', name: 'Wash bay', kind: 'bay' }],
    staff: [
      { key: 'valon', name: 'Valon', title: 'Owner & detailer', account: acc('owner.shkelqim', 'Valon Hyseni', 'OWNER'), load: 3 },
      { key: 'egzon', name: 'Egzon', title: 'Detailer', load: 3, hours: wk([2, 3, 4, 5, 6], '10:00', '18:00') },
    ],
    services: [
      { name: 'Exterior hand wash', description: 'Snow foam, hand wash and dry.', durationMin: 30, priceCents: 800, staff: ['valon', 'egzon'], resources: ['bay'], weight: 8 },
      { name: 'Full valet', description: 'Inside and out, including seats and glass.', durationMin: 120, priceCents: 4500, bufferMin: 15, staff: ['valon', 'egzon'], resources: ['bay'], weight: 3 },
      { name: 'Interior deep clean', description: 'Vacuum, shampoo and leather care.', durationMin: 90, priceCents: 3500, staff: ['egzon'], resources: ['bay'], weight: 3 },
      { name: 'Headlight restoration', description: 'Sand, polish and UV seal.', durationMin: 45, priceCents: 2500, staff: ['valon'], resources: ['bay'], weight: 1 },
      { name: 'Ceramic coating', description: 'Paint correction and a two-year ceramic coat.', durationMin: 300, priceCents: 22000, bufferMin: 30, staff: ['valon'], resources: ['bay'], weight: 1 },
    ],
  },
  {
    slug: 'studio-drita',
    name: 'Studio Drita',
    category: 'photography-studio',
    motif: 'photo',
    description: 'Portrait and product photography studio in Pristina with natural-light and flash sets. Passport and ID photos while you wait.',
    addressLine: 'Rr. Luan Haradinaj 22',
    city: 'Pristina',
    phone: '+383 44 000 222',
    email: 'studio@studio-drita.test',
    minAdvanceMinutes: 60,
    cancellationNoticeMinutes: 1440,
    slotIntervalMinutes: 15,
    policy: 'Sessions can be moved free of charge up to 24 hours ahead.',
    hours: [...wk(TUE_SAT, '10:00', '19:00')],
    holidays: true,
    resources: [{ key: 'studioA', name: 'Studio A', kind: 'room' }],
    staff: [
      { key: 'ermal', name: 'Ermal', title: 'Owner & photographer', account: acc('owner.drita', 'Ermal Zeqiri', 'OWNER'), load: 3 },
      { key: 'lirije', name: 'Lirije', title: 'Photographer', load: 4, hours: wk([3, 4, 5, 6], '12:00', '19:00') },
    ],
    services: [
      { name: 'Passport & ID photos', description: 'Four prints and a digital file, ready in 10 minutes.', durationMin: 15, priceCents: 600, staff: ['ermal', 'lirije'], weight: 8 },
      { name: 'Portrait session', description: 'Studio portraits, 10 edited images.', durationMin: 60, priceCents: 6000, bufferMin: 15, staff: ['ermal', 'lirije'], resources: ['studioA'], weight: 3 },
      { name: 'Business headshots', description: 'Clean headshots for profiles, 3 edited images.', durationMin: 45, priceCents: 5000, bufferMin: 15, staff: ['lirije'], resources: ['studioA'], weight: 3 },
      { name: 'Family session', description: 'Up to six people, 15 edited images.', durationMin: 90, priceCents: 9000, bufferMin: 15, staff: ['ermal'], resources: ['studioA'], weight: 2 },
      { name: 'Product photography (10 items)', description: 'White-background shots for online shops.', durationMin: 120, priceCents: 11000, bufferMin: 15, staff: ['ermal'], resources: ['studioA'], weight: 1 },
    ],
  },
  {
    slug: 'lens-light-gjilan',
    name: 'Lens & Light',
    category: 'photography-studio',
    motif: 'photo',
    description: 'Small photography studio in Gjilan for graduation portraits, couples and documents.',
    addressLine: 'Rr. Bulevardi i Pavarësisë 4',
    city: 'Gjilan',
    phone: '+383 49 000 333',
    email: 'hello@lens-light.test',
    minAdvanceMinutes: 120,
    cancellationNoticeMinutes: 1440,
    policy: 'Cancel 24 hours ahead.',
    hours: [...wk(MON_SAT, '10:00', '18:00')],
    breaks: wk(MON_SAT, '13:00', '14:00'),
    holidays: true,
    staff: [{ key: 'arianit', name: 'Arianit', title: 'Photographer', account: acc('owner.lens', 'Arianit Sadiku', 'OWNER'), load: 3 }],
    services: [
      { name: 'Graduation portraits', description: 'Gown or suit, 8 edited images.', durationMin: 45, priceCents: 4000, bufferMin: 15, staff: ['arianit'], weight: 4 },
      { name: 'Couple shoot', description: 'Studio or outdoors nearby, 20 edited images.', durationMin: 90, priceCents: 8000, staff: ['arianit'], weight: 1 },
      { name: 'Passport photos', description: 'Prints and digital file.', durationMin: 15, priceCents: 500, staff: ['arianit'], weight: 6 },
    ],
  },
  {
    slug: 'rugova-spa-massage',
    name: 'Rugova Spa & Massage',
    category: 'massage-studio',
    motif: 'massage',
    description: 'Massage and relaxation in Peja after a day in the mountains. Two quiet treatment rooms and therapists trained in Swedish, deep-tissue and hot-stone massage.',
    addressLine: 'Rr. Eliot Engel 6',
    city: 'Peja',
    phone: '+383 44 000 444',
    email: 'relax@rugova-spa.test',
    minAdvanceMinutes: 60,
    cancellationNoticeMinutes: 360,
    slotIntervalMinutes: 15,
    policy: 'Cancel 6 hours ahead. Arrive 10 minutes early to fill in a short health form.',
    hours: [...wk([1, 2, 3, 4, 5, 6, 7], '10:00', '21:00')],
    holidays: false,
    resources: [
      { key: 'r1', name: 'Room Bjeshka', kind: 'room' },
      { key: 'r2', name: 'Room Lumi', kind: 'room' },
    ],
    staff: [
      { key: 'mirlinda', name: 'Mirlinda', title: 'Owner & massage therapist', account: acc('owner.spa', 'Mirlinda Berisha', 'OWNER'), load: 4, hours: wk([1, 2, 3, 4, 5], '10:00', '18:00') },
      { key: 'kujtim', name: 'Kujtim', title: 'Massage therapist', load: 4, hours: wk([3, 4, 5, 6, 7], '13:00', '21:00') },
    ],
    services: [
      { name: 'Swedish massage', description: 'Full body, medium pressure.', durationMin: 60, priceCents: 3500, bufferMin: 15, staff: ['mirlinda', 'kujtim'], resources: ['r1', 'r2'], weight: 7 },
      { name: 'Deep-tissue massage', description: 'Firm pressure for tight muscles.', durationMin: 60, priceCents: 4000, bufferMin: 15, staff: ['kujtim'], resources: ['r1', 'r2'], weight: 4 },
      { name: 'Back & neck', description: 'Focused 30-minute treatment.', durationMin: 30, priceCents: 2000, bufferMin: 10, staff: ['mirlinda', 'kujtim'], resources: ['r1', 'r2'], weight: 5 },
      { name: 'Hot-stone massage', description: 'Warm basalt stones, full body.', durationMin: 75, priceCents: 5000, prepMin: 10, bufferMin: 15, staff: ['mirlinda'], resources: ['r1'], weight: 2 },
    ],
  },
];

/** Demo customer accounts with fixed roles in the walkthrough. */
export const MAIN_CUSTOMER = { email: `customer@${DEMO_DOMAIN}`, name: 'Blerta Hoti', phone: '+383 45 000 100', city: 'Pristina' };
export const ADMIN = { email: `admin@${DEMO_DOMAIN}`, name: 'Demo Administrator' };

const FIRST = [
  'Adea', 'Albin', 'Alma', 'Alketa', 'Altin', 'Amra', 'Anisa', 'Ardian', 'Arlind', 'Arta', 'Arton', 'Besa', 'Besart', 'Blend', 'Bleona', 'Dafina', 'Dardan', 'Diellza',
  'Donika', 'Dorentina', 'Edona', 'Egzona', 'Elda', 'Elon', 'Endrit', 'Era', 'Erion', 'Fatlinda', 'Festim', 'Flaka', 'Florent', 'Genta', 'Granit', 'Hana', 'Ilirjana',
  'Jeta', 'Kaltrina', 'Kreshnik', 'Labinot', 'Leonora', 'Lirim', 'Lorik', 'Lura', 'Majlinda', 'Mentor', 'Merita', 'Njomza', 'Orges', 'Pranvera', 'Qendrim', 'Rinor',
  'Rita', 'Saranda', 'Shkumbin', 'Sihana', 'Taulant', 'Trim', 'Uranik', 'Valmira', 'Vesa', 'Visar', 'Yllka', 'Zana', 'Zgjim',
];
const LAST = [
  'Ahmeti', 'Aliu', 'Avdiu', 'Bajrami', 'Begolli', 'Berisha', 'Bytyqi', 'Dema', 'Dobruna', 'Elezi', 'Fazliu', 'Gashi', 'Gjinolli', 'Halimi', 'Haxhiu', 'Hoxha',
  'Hyseni', 'Ibrahimi', 'Jashari', 'Kastrati', 'Kelmendi', 'Krasniqi', 'Kryeziu', 'Lajçi', 'Leka', 'Mehmeti', 'Morina', 'Musliu', 'Osmani', 'Pllana', 'Qerimi',
  'Rexhepi', 'Rugova', 'Sadiku', 'Salihu', 'Selimi', 'Shala', 'Shehu', 'Sylejmani', 'Tahiri', 'Thaçi', 'Veseli', 'Zeqiri', 'Zogaj',
];
export const CITY_SHARE: [string, number][] = [
  ['Pristina', 40], ['Prizren', 14], ['Peja', 11], ['Ferizaj', 11], ['Gjakova', 8], ['Gjilan', 7], ['Mitrovica', 9],
];
export const NAME_PARTS = { FIRST, LAST };

/** ASCII local part for an e-mail address. */
export const asciiSlug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ç/gi, 'c')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

export const CUSTOMER_NOTES = [
  'First visit, recommended by a friend.',
  'Please call when you are running behind.',
  'Prefers the window seat.',
  'Allergic to latex.',
  'Same as last time, please.',
  'Can I pay by card?',
  'Coming straight from work, may be 5 minutes late.',
  'Booking for my son.',
];
export const PRIVATE_NOTES = ['Regular; likes to chat.', 'Prefers early mornings.', 'Sensitive skin; patch test before colour.', 'Pays by card.', 'Ask about the follow-up.', 'Usually books for two.'];
export const CUSTOMER_CANCEL_REASONS = ['Change of plans', 'Feeling unwell', 'Work came up', 'Cancelled by customer', 'Found an earlier time elsewhere'];
export const BUSINESS_CANCEL_REASONS = ['Staff member ill', 'Equipment out of service', 'Cancelled by business', 'Double-checked: duplicate booking'];
export const REJECT_REASONS = ['No longer available at that time', 'Please book a consultation first', 'Fully booked that day'];
