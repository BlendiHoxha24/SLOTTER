/**
 * Seed data.
 *   node dist/database/seed.js            → categories only (safe for production)
 *   node dist/database/seed.js --demo     → categories + demo businesses, staff, services, customer
 * Demo passwords are random and printed once, unless SEED_DEMO_PASSWORD is set (local tests only).
 * Never creates an administrator: use the create-admin script for that.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { createPrismaClient } from '../prisma/prisma.service.js';

const CATEGORIES = [
  ['barbershop', 'Barbershops'],
  ['beauty-salon', 'Beauty salons'],
  ['dental-clinic', 'Dental clinics'],
  ['medical-clinic', 'Medical clinics'],
  ['fitness-studio', 'Fitness studios'],
  ['massage-studio', 'Massage studios'],
  ['consulting', 'Consulting'],
  ['other', 'Other services'],
] as const;

const prisma = createPrismaClient();

async function seedCategories() {
  for (const [i, [slug, name]] of CATEGORIES.entries()) {
    await prisma.category.upsert({ where: { slug }, create: { slug, name, sortOrder: i }, update: {} });
  }
  console.log(`Categories: ${CATEGORIES.length} ensured`);
}

async function user(email: string, name: string, password: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({ data: { email, name, passwordHash: await bcrypt.hash(password, 12) } });
}

const weekday = (days: number[], start: number, end: number) => days.map((weekday) => ({ weekday, startMin: start * 60, endMin: end * 60 }));

async function seedDemo(password: string) {
  if (await prisma.business.findUnique({ where: { slug: 'atelier-fade' } })) {
    console.log('Demo data already present; skipping');
    return;
  }
  const cat = async (slug: string) => (await prisma.category.findUniqueOrThrow({ where: { slug } })).id;
  const owner = await user('owner@demo.slotter.test', 'Arta Krasniqi', password);
  const barberB = await user('barber@demo.slotter.test', 'Dren Berisha', password);
  const dentist = await user('clinic@demo.slotter.test', 'Dr. Liridona Gashi', password);
  await user('customer@demo.slotter.test', 'Blerta Hoti', password);

  // Barbershop with three barbers, overlapping services, different schedules.
  const shop = await prisma.business.create({
    data: {
      slug: 'atelier-fade', name: 'Atelier Fade', categoryId: await cat('barbershop'),
      description: 'Classic cuts, hot-towel shaves and beard work in the centre of Pristina. Book a specific barber or the first one free.',
      addressLine: 'Rr. Agim Ramadani 12', city: 'Pristina', phone: '+383 44 000 000', email: 'hello@atelier-fade.test',
      status: 'PUBLISHED', publishedAt: new Date(), minAdvanceMinutes: 30, cancellationNoticeMinutes: 120,
      cancellationPolicyText: 'Cancel or move your booking online up to 2 hours before it starts.',
      workingHours: { create: [...weekday([1, 2, 3, 4, 5], 9, 19), ...weekday([6], 9, 15)] },
      breaks: { create: [{ weekday: 6, startMin: 12 * 60, endMin: 12 * 60 + 30, label: 'Lunch' }] },
    },
  });
  const ownerMember = await prisma.businessMember.create({ data: { businessId: shop.id, userId: owner.id, role: 'OWNER', canManageAllAppointments: true } });
  const barberMember = await prisma.businessMember.create({ data: { businessId: shop.id, userId: barberB.id, role: 'STAFF', canViewCustomers: true } });
  const a = await prisma.staffProfile.create({ data: { businessId: shop.id, memberId: ownerMember.id, displayName: 'Arta', title: 'Master barber', sortOrder: 0 } });
  const b = await prisma.staffProfile.create({
    data: {
      businessId: shop.id, memberId: barberMember.id, displayName: 'Dren', title: 'Barber', sortOrder: 1, customHours: true,
      workingHours: { create: weekday([2, 3, 4, 5, 6], 12, 19).map((h) => ({ ...h, businessId: shop.id })) },
    },
  });
  const c = await prisma.staffProfile.create({
    data: {
      businessId: shop.id, displayName: 'Ilir', title: 'Junior barber', sortOrder: 2, customHours: true,
      workingHours: { create: weekday([1, 2, 3, 4, 5], 9, 15).map((h) => ({ ...h, businessId: shop.id })) },
      breaks: { create: weekday([1, 2, 3, 4, 5], 12, 13).map((h) => ({ ...h, businessId: shop.id, label: 'Lunch' })) },
    },
  });
  const shopServices = [
    { name: 'Haircut', description: 'Consultation, cut and style.', durationMin: 30, priceCents: 1200, bufferMin: 5, staff: [a, b, c] },
    { name: 'Haircut & beard', description: 'Full cut plus beard shaping.', durationMin: 50, priceCents: 1800, bufferMin: 10, staff: [a, b] },
    { name: 'Hot-towel shave', description: 'Traditional straight-razor shave.', durationMin: 40, priceCents: 1500, prepMin: 5, staff: [a] },
    { name: 'Kids cut', description: 'For children under 12.', durationMin: 20, priceCents: 800, staff: [b, c] },
  ];
  for (const [i, s] of shopServices.entries()) {
    const { staff, ...data } = s;
    await prisma.service.create({ data: { ...data, businessId: shop.id, sortOrder: i, staff: { create: staff.map((st) => ({ staffId: st.id })) } } });
  }

  // Dental clinic: manual confirmation and treatment rooms (resources).
  const clinic = await prisma.business.create({
    data: {
      slug: 'dental-studio-gashi', name: 'Dental Studio Gashi', categoryId: await cat('dental-clinic'),
      description: 'General and cosmetic dentistry. Requests are confirmed by our front desk.',
      addressLine: 'Bulevardi Bill Clinton 5', city: 'Pristina', phone: '+383 49 000 000',
      status: 'PUBLISHED', publishedAt: new Date(Date.now() - 60_000), confirmationMode: 'MANUAL', pendingExpiryMinutes: 240,
      minAdvanceMinutes: 120, cancellationNoticeMinutes: 1440, slotIntervalMinutes: 30, allowAnyStaff: true,
      cancellationPolicyText: 'Please cancel at least 24 hours in advance.',
      workingHours: { create: weekday([1, 2, 3, 4, 5], 8, 16) },
      breaks: { create: weekday([1, 2, 3, 4, 5], 12, 12.5) },
    },
  });
  const dm = await prisma.businessMember.create({ data: { businessId: clinic.id, userId: dentist.id, role: 'OWNER', canManageAllAppointments: true } });
  const d1 = await prisma.staffProfile.create({ data: { businessId: clinic.id, memberId: dm.id, displayName: 'Dr. Gashi', title: 'Dentist' } });
  const d2 = await prisma.staffProfile.create({ data: { businessId: clinic.id, displayName: 'Dr. Morina', title: 'Dental hygienist', sortOrder: 1 } });
  const room1 = await prisma.resource.create({ data: { businessId: clinic.id, name: 'Treatment room 1' } });
  const clinicServices = [
    { name: 'Check-up', durationMin: 30, priceCents: 2500, bufferMin: 10, staff: [d1, d2], rooms: [room1] },
    { name: 'Hygiene cleaning', durationMin: 45, priceCents: 4000, bufferMin: 15, staff: [d2], rooms: [room1] },
    { name: 'Consultation (no room)', durationMin: 20, priceCents: 1500, staff: [d1], rooms: [] },
  ];
  for (const [i, s] of clinicServices.entries()) {
    const { staff, rooms, ...data } = s;
    await prisma.service.create({ data: { ...data, businessId: clinic.id, sortOrder: i, staff: { create: staff.map((st) => ({ staffId: st.id })) }, resources: { create: rooms.map((r) => ({ resourceId: r.id })) } } });
  }

  console.log('\nDemo accounts (sign in at /login):');
  for (const e of ['owner@demo.slotter.test  (owner, Atelier Fade)', 'barber@demo.slotter.test (staff, Atelier Fade)', 'clinic@demo.slotter.test (owner, Dental Studio Gashi)', 'customer@demo.slotter.test (customer)']) console.log(`  ${e}`);
  console.log(process.env.SEED_DEMO_PASSWORD ? '  Password: value of SEED_DEMO_PASSWORD' : `  Password for all demo accounts: ${password}\n  (shown once; store it now)`);
}

async function main() {
  await seedCategories();
  if (process.argv.includes('--demo')) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
      throw new Error('Refusing to seed demo accounts in production without ALLOW_DEMO_SEED=true');
    }
    await seedDemo(process.env.SEED_DEMO_PASSWORD || `demo-${randomBytes(9).toString('base64url')}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
