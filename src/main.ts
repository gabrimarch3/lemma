// Avvio del server: configurazione, database (migrazioni comprese), segreti persistenti, HTTP.
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from './app.ts';
import { ConfigError, loadConfig, type Config } from './config.ts';
import { migrate } from './db/migrate.ts';
import { createPool } from './db/pool.ts';
import { persistentSecret } from './db/secrets.ts';
import { generateVapidKeys, type VapidKeys } from './lib/webpush.ts';

let config: Config;
try {
  config = loadConfig();
} catch (e) {
  if (e instanceof ConfigError) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}

const db = createPool(config.databaseUrl);
const applied = await migrate(db);
if (applied.length) console.log(`[db] migrazioni applicate: ${applied.join(', ')}`);

// I segreti stanno nel database: un rebuild del container non invalida login e iscrizioni push.
const cookieSecret = config.appSecret || (await persistentSecret(db, 'cookie_secret', () => crypto.randomBytes(32).toString('base64url')));
const vapid: VapidKeys = config.vapid
  ?? (JSON.parse(await persistentSecret(db, 'vapid_keys', () => JSON.stringify(generateVapidKeys()))) as VapidKeys);

const app = createApp(config, db, { cookieSecret, vapid });
const server = http.createServer((req, res) => void app.handle(req, res));
server.listen(config.port, '0.0.0.0', () => {
  console.log(`Lemma in ascolto su :${config.port} (${config.env})`);
  if (config.appHost) console.log(`Dominio app (vendita, calcolatrice, area, admin): ${config.appHost}. Tutti gli altri domini servono la copertura.`);
  else {
    console.warn('Nota: APP_HOST non impostata, vendita e calcolatrice rispondono sullo stesso dominio della copertura.');
    console.log(`  Copertura: http://localhost:${config.port}/   Vendita: /vendita   Calcolatrice: /app/   Area: /area/   Admin: /admin/`);
  }
  if (!config.adminKey) console.warn('Nota: ADMIN_KEY non impostata, il pannello admin è disattivato.');
});

// Arresto ordinato (Dokploy/Docker inviano SIGTERM al redeploy).
let stopping = false;
const shutdown = (signal: string) => {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: chiusura in corso…`);
  app.close(); // chiude gli stream SSE aperti, altrimenti server.close() aspetterebbe per sempre
  server.close(() => {
    db.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
