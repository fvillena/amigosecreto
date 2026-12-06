// Aplica las migraciones SQL pendientes de ./migrations en orden.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

async function connectWithRetry(retries = 30) {
  for (let i = 1; ; i++) {
    try {
      await client.connect();
      return;
    } catch (err) {
      if (i >= retries) throw err;
      console.log(`[migrate] esperando la base de datos (${i}/${retries})...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

await connectWithRetry();
try {
  await client.query('SELECT pg_advisory_lock(727274)');
  await client.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const { rows } = await client.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`[migrate] aplicada ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  }
  console.log('[migrate] base de datos al día');
} finally {
  await client.end();
}
