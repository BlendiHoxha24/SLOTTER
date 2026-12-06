/**
 * Demo environment commands.
 *   node dist/database/demo-cli.js seed      create the demo businesses, people and bookings
 *   node dist/database/demo-cli.js reset     remove every demo row (and nothing else)
 *   node dist/database/demo-cli.js refresh   reset, then seed again (moves the bookings to today)
 *   node dist/database/demo-cli.js status    counts only
 * Flags: --remote  required for any database that is not on this machine
 *        --force   reset even when real accounts have booked at demo businesses (see DEMO_ACCOUNTS.md)
 *
 * Passwords: SEED_DEMO_PASSWORD / SEED_DEMO_ADMIN_PASSWORD when set (local tests); otherwise the
 * ones saved for this database in DEMO_CREDENTIALS.local.md (git-ignored); otherwise new random ones
 * written to that file. Passwords are never printed.
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from '../prisma/prisma.service.js';
import { DemoError, inspectDemo, resetDemo, seedDemo } from './demo/seed-demo.js';

const CREDENTIALS_FILE = process.env.DEMO_CREDENTIALS_FILE ?? fileURLToPath(new URL('../../../../DEMO_CREDENTIALS.local.md', import.meta.url));
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function databaseHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    return '';
  }
}

/** A label for console output that does not reveal the full host name. */
const hostLabel = (host: string) => (LOCAL_HOSTS.has(host) ? 'local database' : `remote database (*.${host.split('.').slice(-2).join('.')})`);

interface Saved {
  password: string;
  adminPassword: string;
}

function readSaved(host: string): Saved | null {
  if (!existsSync(CREDENTIALS_FILE)) return null;
  const text = readFileSync(CREDENTIALS_FILE, 'utf8');
  const section = text.split(/^## /m).find((s) => s.startsWith(`${host}\n`));
  const password = section?.match(/^- Demo accounts: `([^`]+)`/m)?.[1];
  const adminPassword = section?.match(/^- Administrator: `([^`]+)`/m)?.[1];
  return password && adminPassword ? { password, adminPassword } : null;
}

function save(host: string, s: Saved) {
  const header = '# SLOTTER demo credentials\n\nLocal file, git-ignored. Do not commit, paste or share it. See DEMO_ACCOUNTS.md for the account list.\n\n';
  const old = existsSync(CREDENTIALS_FILE) ? readFileSync(CREDENTIALS_FILE, 'utf8') : header;
  const kept = old
    .split(/^## /m)
    .filter((part, i) => i === 0 || !part.startsWith(`${host}\n`))
    .join('## ');
  const section = `## ${host}\n\n- Saved: ${new Date().toISOString()}\n- Demo accounts: \`${s.password}\`\n- Administrator: \`${s.adminPassword}\`\n\n`;
  writeFileSync(CREDENTIALS_FILE, (kept.startsWith('#') ? kept : header + kept).trimEnd() + '\n\n' + section, { mode: 0o600 });
  try {
    chmodSync(CREDENTIALS_FILE, 0o600);
  } catch {
    // Windows ignores POSIX modes; the file is still git-ignored.
  }
}

function passwords(host: string): Saved & { source: string } {
  if (process.env.SEED_DEMO_PASSWORD) {
    return { password: process.env.SEED_DEMO_PASSWORD, adminPassword: process.env.SEED_DEMO_ADMIN_PASSWORD || process.env.SEED_DEMO_PASSWORD, source: 'environment' };
  }
  const saved = readSaved(host);
  if (saved) return { ...saved, source: 'DEMO_CREDENTIALS.local.md' };
  const fresh = { password: `demo-${randomBytes(12).toString('base64url')}`, adminPassword: `admin-${randomBytes(18).toString('base64url')}` };
  save(host, fresh);
  return { ...fresh, source: 'new, saved to DEMO_CREDENTIALS.local.md' };
}

async function main() {
  const [command] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));
  if (!['seed', 'reset', 'refresh', 'status'].includes(command ?? '')) {
    console.error('Usage: demo-cli.js <seed|reset|refresh|status> [--remote] [--force]');
    process.exitCode = 2;
    return;
  }
  const host = databaseHost();
  if (!host) throw new DemoError('DATABASE_URL is not set');
  if (!LOCAL_HOSTS.has(host) && !flags.has('--remote')) throw new DemoError(`DATABASE_URL points to a ${hostLabel(host)}. Add --remote if that is intended.`);
  console.log(`Target: ${hostLabel(host)}`);

  const prisma = createPrismaClient();
  try {
    if (command === 'status') {
      const r = await inspectDemo(prisma);
      console.log(`Demo businesses: ${r.businesses}, demo accounts: ${r.users}, bookings at demo businesses: ${r.appointments} (by real accounts: ${r.visitorBookings})`);
      return;
    }
    if (command === 'reset' || command === 'refresh') {
      const r = await resetDemo(prisma, { force: flags.has('--force') });
      console.log(`Removed ${r.businesses} demo businesses, ${r.users} demo accounts and ${r.appointments} bookings`);
    }
    if (command === 'seed' || command === 'refresh') {
      const pw = passwords(host);
      console.log(`Passwords: ${pw.source}`);
      const started = Date.now();
      const s = await seedDemo(prisma, { password: pw.password, adminPassword: pw.adminPassword, log: (m) => console.log(`  ${m}`) });
      const statuses = Object.entries(s.byStatus).map(([k, v]) => `${k} ${v}`).join(', ');
      console.log(`Seeded ${s.businesses} businesses, ${s.users} accounts (${s.customers} customers), ${s.appointments} bookings: ${statuses} in ${Math.round((Date.now() - started) / 1000)} s`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DemoError ? `Stopped: ${e.message}` : e);
  process.exitCode = 1;
});
