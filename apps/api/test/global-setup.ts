import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 54377;
let db: EmbeddedPostgres | undefined;
let dir = '';

export async function setup() {
  dir = mkdtempSync(join(tmpdir(), 'slotter-it-'));
  db = new EmbeddedPostgres({ databaseDir: dir, user: 'it', password: 'it', port: PORT, persistent: false, onLog: () => {} });
  await db.initialise();
  await db.start();
  await db.createDatabase('slotter_it');
  const url = `postgresql://it:it@localhost:${PORT}/slotter_it`;
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(`INSERT INTO "Category" (id, slug, name, "sortOrder") VALUES (gen_random_uuid(), 'barbershop', 'Barbershops', 0), (gen_random_uuid(), 'dental-clinic', 'Dental clinics', 1)`);
  await client.end();
  process.env.DATABASE_URL = url;
}

export async function teardown() {
  await db?.stop();
  rmSync(dir, { recursive: true, force: true });
}
