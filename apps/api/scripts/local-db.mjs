// Runs a real PostgreSQL 17 server for local development (no Docker needed).
// Data lives in apps/api/.pg-data (git-ignored). Stop with Ctrl+C.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const dir = join(import.meta.dirname, '..', '.pg-data');
const fresh = !existsSync(dir);
const db = new EmbeddedPostgres({ databaseDir: dir, user: 'slotter', password: 'slotter-local', port, persistent: true, onLog: () => {} });
if (fresh) await db.initialise();
await db.start();
const client = new pg.Client({ connectionString: `postgresql://slotter:slotter-local@localhost:${port}/postgres` });
await client.connect();
for (const name of ['slotter_dev']) {
  const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [name]);
  if (!rowCount) await client.query(`create database ${name}`);
}
await client.end();
console.log(`PostgreSQL 17 ready on port ${port} (database: slotter_dev). Ctrl+C to stop.`);
const stop = async () => { await db.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
