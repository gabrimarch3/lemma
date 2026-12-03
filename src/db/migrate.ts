import fs from 'node:fs/promises';
import path from 'node:path';
import { transaction, type Db } from './pool.ts';

const DIR = path.join(import.meta.dirname, 'migrations');
// Lock condiviso: se due istanze partono insieme, una aspetta che l'altra finisca le migrazioni.
const LOCK_ID = 5_312_001;

/** Applica in ordine i file migrations/NNN_nome.sql non ancora eseguiti. Ritorna i nomi applicati. */
export async function migrate(db: Db): Promise<string[]> {
  const files = (await fs.readdir(DIR)).filter((f) => /^\d+_[\w-]+\.sql$/.test(f)).sort();
  return transaction(db, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query<{ version: string }>('SELECT version FROM schema_migrations')).rows.map((r) => r.version));
    const applied: string[] = [];
    for (const f of files) {
      if (done.has(f)) continue;
      await c.query(await fs.readFile(path.join(DIR, f), 'utf8'));
      await c.query('INSERT INTO schema_migrations (version) VALUES ($1)', [f]);
      applied.push(f);
    }
    return applied;
  });
}
