/**
 * Release step run before the API starts on Render (`start:render`).
 *
 * Render's free instance sleeps after 15 idle minutes, and this step runs on every wake-up. The old
 * chain, `prisma migrate deploy && node dist/database/seed.js`, took about 20 s of the cold start even
 * when there was nothing to do: loading the Prisma CLI alone took 7 s on the 0.1-CPU instance.
 *
 * This step does the same work with one small connection:
 *   1. Compare `_prisma_migrations` with the folders in prisma/migrations. Run `prisma migrate deploy`
 *      only when a migration is missing or one is unfinished (deploy then applies it or reports the
 *      failure, exactly as before).
 *   2. Insert the missing categories in one statement; existing rows are never changed (same as the
 *      old `upsert` with an empty update).
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { CATEGORIES } from './demo/catalog.js';

const migrationsDir = fileURLToPath(new URL('../../prisma/migrations/', import.meta.url));

export function pendingMigrations(folders: string[], applied: { migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]) {
  const done = new Set(applied.filter((m) => m.finished_at && !m.rolled_back_at).map((m) => m.migration_name));
  const unfinished = applied.some((m) => !m.finished_at && !m.rolled_back_at);
  return { missing: folders.filter((f) => !done.has(f)), unfinished };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const folders = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  let open = true;
  try {
    const exists = await client.query<{ t: string | null }>(`SELECT to_regclass('public._prisma_migrations')::text AS t`);
    const applied = exists.rows[0]?.t
      ? (await client.query<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>('SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"')).rows
      : [];
    const { missing, unfinished } = pendingMigrations(folders, applied);
    if (missing.length || unfinished || !exists.rows[0]?.t) {
      console.log(`Migrations: ${missing.length} pending${unfinished ? ', one unfinished' : ''}; running prisma migrate deploy`);
      await client.end();
      open = false;
      const r = process.platform === 'win32' ? spawnSync('npx prisma migrate deploy', { stdio: 'inherit', shell: true }) : spawnSync('npx', ['prisma', 'migrate', 'deploy'], { stdio: 'inherit' });
      if (r.status !== 0) throw new Error(`prisma migrate deploy failed (exit ${r.status ?? r.signal})`);
      return seedCategories(url);
    }
    console.log(`Migrations: all ${folders.length} applied`);
    await insertCategories(client);
  } finally {
    if (open) await client.end();
  }
}

async function seedCategories(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await insertCategories(client);
  } finally {
    await client.end();
  }
}

async function insertCategories(client: pg.Client) {
  const values = CATEGORIES.map((_, i) => `(gen_random_uuid(), $${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(', ');
  const params = CATEGORIES.flatMap((c) => [c.slug, c.name, c.sortOrder]);
  const r = await client.query(`INSERT INTO "Category" (id, slug, name, "sortOrder") VALUES ${values} ON CONFLICT (slug) DO NOTHING`, params);
  console.log(`Categories: ${CATEGORIES.length} ensured (${r.rowCount ?? 0} added)`);
}

// Run only as a script, so the helper above can be unit-tested.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
