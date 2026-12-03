import type { Queryable } from './pool.ts';

/**
 * Segreto persistente: se la tabella app_secrets non ha ancora `key`, lo genera e lo salva.
 * Con più istanze in partenza insieme vince la prima scrittura e tutte leggono lo stesso valore.
 */
export async function persistentSecret(db: Queryable, key: string, generate: () => string): Promise<string> {
  await db.query('INSERT INTO app_secrets (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, generate()]);
  const r = await db.query<{ value: string }>('SELECT value FROM app_secrets WHERE key = $1', [key]);
  return r.rows[0]!.value;
}
