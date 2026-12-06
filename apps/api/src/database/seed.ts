/**
 * Seed data.
 *   node dist/database/seed.js            → categories only (safe for production)
 *   node dist/database/seed.js --demo     → categories + the demo environment (local tests; needs SEED_DEMO_PASSWORD)
 * For anything else use demo-cli.js (demo:seed, demo:reset, demo:refresh); see DEMO_ACCOUNTS.md.
 */
import 'dotenv/config';
import { createPrismaClient } from '../prisma/prisma.service.js';
import { CATEGORIES } from './demo/catalog.js';
import { seedDemo } from './demo/seed-demo.js';

const prisma = createPrismaClient();

async function seedCategories() {
  for (const c of CATEGORIES) {
    await prisma.category.upsert({ where: { slug: c.slug }, create: c, update: {} });
  }
  console.log(`Categories: ${CATEGORIES.length} ensured`);
}

async function main() {
  await seedCategories();
  if (process.argv.includes('--demo')) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
      throw new Error('Refusing to seed demo accounts in production without ALLOW_DEMO_SEED=true');
    }
    if (!process.env.SEED_DEMO_PASSWORD) throw new Error('Set SEED_DEMO_PASSWORD, or use the demo:seed script, which saves generated passwords locally');
    if (await prisma.business.count({ where: { isDemo: true } })) {
      console.log('Demo data already present; skipping (demo:refresh rebuilds it)');
      return;
    }
    const s = await seedDemo(prisma, { password: process.env.SEED_DEMO_PASSWORD, adminPassword: process.env.SEED_DEMO_ADMIN_PASSWORD || process.env.SEED_DEMO_PASSWORD, log: (m) => console.log(`  ${m}`) });
    console.log(`Demo: ${s.businesses} businesses, ${s.appointments} bookings. Accounts are listed in DEMO_ACCOUNTS.md`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
