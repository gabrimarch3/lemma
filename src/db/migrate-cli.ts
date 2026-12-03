// npm run migrate: applica le migrazioni senza avviare il server.
import { createPool } from './pool.ts';
import { migrate } from './migrate.ts';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Imposta DATABASE_URL.');
  process.exit(1);
}
const db = createPool(url);
try {
  const applied = await migrate(db);
  console.log(applied.length ? `Migrazioni applicate: ${applied.join(', ')}` : 'Database già aggiornato.');
} finally {
  await db.end();
}
