// Server di prova su un database PostgreSQL dedicato (TEST_DATABASE_URL), azzerato a ogni file di test.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, type App } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool, type Db } from '../src/db/pool.ts';
import { randomId } from '../src/lib/crypto.ts';
import { generateVapidKeys } from '../src/lib/webpush.ts';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? '';
export const APP_HOST = 'lemma.test';
export const COVER_HOST = 'cover.test';
export const ADMIN_KEY = randomId();
/** Password scelta dai clienti di prova al primo accesso. */
export const NEW_PASS = randomId();

export interface TestServer {
  app: App;
  db: Db;
  config: Config;
  url: string;
  close: () => Promise<void>;
}

export async function resetDatabase(db: Db): Promise<void> {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
}

export async function startServer(env: Record<string, string> = {}): Promise<TestServer> {
  const config = loadConfig({ DATABASE_URL: TEST_DB, LEMMA_CONTACT: 'test@example.com', ADMIN_KEY, APP_HOST, NODE_ENV: 'test', ...env });
  const db = createPool(TEST_DB);
  await migrate(db);
  const app = createApp(config, db, { cookieSecret: randomId(32), vapid: generateVapidKeys() });
  const server = http.createServer((req, res) => void app.handle(req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    app, db, config, url,
    close: async () => {
      app.close();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await db.end();
    },
  };
}

/** Client con cookie propri, come un browser. */
export class Browser {
  readonly cookies = new Map<string, string>();
  readonly #base: string;
  readonly #host: string;
  readonly #ua: string;
  constructor(base: string, host = APP_HOST, ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1') {
    this.#base = base;
    this.#host = host;
    this.#ua = ua;
  }
  async req(path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = { 'x-forwarded-host': this.#host, 'user-agent': this.#ua };
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(this.#base + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const name = pair!.slice(0, i);
      if (/Max-Age=0\b/.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, pair!.slice(i + 1));
    }
    return res;
  }
  async json<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
    return (await (await this.req(path, body)).json()) as T;
  }
  async text(path: string): Promise<string> {
    return (await this.req(path)).text();
  }
}
