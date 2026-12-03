import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createPool } from '../src/db/pool.ts';
import { migrate } from '../src/db/migrate.ts';
import { ADMIN_KEY, Browser, COVER_HOST, resetDatabase, startServer, TEST_DB, type TestServer } from './helpers.ts';

const skip = TEST_DB ? false : 'TEST_DATABASE_URL non impostata';

interface Created { account: { id: string }; password: string }

describe('server con PostgreSQL', { skip }, () => {
  let s: TestServer;
  let admin: Browser;

  before(async () => {
    const db = createPool(TEST_DB);
    await resetDatabase(db);
    await db.end();
    s = await startServer();
    admin = new Browser(s.url);
    assert.deepEqual(await admin.json('/api/admin/login', { key: ADMIN_KEY }), { ok: true });
  });
  after(() => s?.close());

  const createUser = async (user: string, maxDevices = 1) => {
    const c = await admin.json<Created>('/api/admin/create', { user, name: 'Mago' });
    if (maxDevices !== 1) await admin.json('/api/admin/update', { id: c.account.id, maxDevices });
    return c;
  };
  const firstLogin = async (b: Browser, user: string, pass: string, mode?: 'area') =>
    b.json('/api/auth/login', { user, pass, newPass: 'password-nuova-1', mode });

  test('le migrazioni sono idempotenti', async () => {
    assert.deepEqual(await migrate(s.db), []);
  });

  test('admin: chiave sbagliata rifiutata, API protette', async () => {
    const b = new Browser(s.url);
    assert.equal((await b.json('/api/admin/login', { key: 'no' })).ok, false);
    assert.equal((await b.req('/api/admin/list', {})).status, 401);
  });

  test('accesso all\'area: nessun dispositivo attivato', async () => {
    const { account, password } = await createUser('area@x.it');
    const pc = new Browser(s.url, undefined, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120');
    assert.deepEqual(await firstLogin(pc, 'area@x.it', password, 'area'), { ok: true });
    assert.ok(pc.cookies.has('lma'));
    assert.ok(!pc.cookies.has('lms'));
    const page = await pc.text('/area/');
    assert.match(page, /data-state="free"/);
    const devices = await s.app.accounts.devicesOf(account.id);
    assert.equal(devices.length, 0);
    // La calcolatrice chiede comunque il login.
    assert.match(await pc.text('/app/'), /api\/auth\/login/);
  });

  test('calcolatrice: il login attiva il dispositivo e rispetta il limite', async () => {
    const { account, password } = await createUser('app@x.it', 1);
    const phone = new Browser(s.url);
    assert.deepEqual(await firstLogin(phone, 'app@x.it', password), { ok: true });
    assert.ok(phone.cookies.has('lms') && phone.cookies.has('lmd'));
    assert.doesNotMatch(await phone.text('/app/'), /api\/auth\/login/);
    assert.match(await phone.text('/area/'), /data-state="active"/);
    assert.equal((await s.app.accounts.devicesOf(account.id)).length, 1);

    // Stesso telefono, nuovo login: non occupa un secondo posto.
    await phone.req('/api/auth/logout', {});
    assert.deepEqual(await phone.json('/api/auth/login', { user: 'app@x.it', pass: 'password-nuova-1' }), { ok: true });
    assert.equal((await s.app.accounts.devicesOf(account.id)).length, 1);

    // Secondo telefono: limite raggiunto.
    const other = new Browser(s.url);
    assert.deepEqual(await other.json('/api/auth/login', { user: 'app@x.it', pass: 'password-nuova-1' }), { ok: false, error: 'devices' });
    assert.match(await (async () => { await other.json('/api/auth/login', { user: 'app@x.it', pass: 'password-nuova-1', mode: 'area' }); return other.text('/area/'); })(), /data-state="full"/);
  });

  test('login simultanei non superano il limite di dispositivi', async () => {
    const { account, password } = await createUser('race@x.it', 2);
    await firstLogin(new Browser(s.url), 'race@x.it', password, 'area');
    const results = await Promise.all(Array.from({ length: 6 }, () => new Browser(s.url).json('/api/auth/login', { user: 'race@x.it', pass: 'password-nuova-1' })));
    assert.equal(results.filter((r) => r.ok).length, 2);
    assert.equal((await s.app.accounts.devicesOf(account.id)).length, 2);
  });

  test('reset della password: decade l\'accesso all\'area, il telefono attivato resta', async () => {
    const { account, password } = await createUser('reset@x.it');
    const pc = new Browser(s.url);
    await firstLogin(pc, 'reset@x.it', password, 'area');
    const phone = new Browser(s.url);
    await phone.json('/api/auth/login', { user: 'reset@x.it', pass: 'password-nuova-1' });
    assert.doesNotMatch(await pc.text('/area/'), /api\/auth\/login/);
    assert.equal(typeof (await admin.json('/api/admin/password', { id: account.id })).password, 'string');
    assert.match(await pc.text('/area/'), /api\/auth\/login/);
    assert.doesNotMatch(await phone.text('/app/'), /api\/auth\/login/);
    // Sbloccare il dispositivo dall'admin invece chiude anche la calcolatrice.
    const [dev] = await s.app.accounts.devicesOf(account.id);
    await admin.json('/api/admin/unbind', { id: account.id, device: dev!.id });
    assert.match(await phone.text('/app/'), /api\/auth\/login/);
  });

  test('gli account sopravvivono al riavvio del server', async () => {
    await createUser('persist@x.it');
    await s.close();
    s = await startServer();
    admin = new Browser(s.url);
    await admin.json('/api/admin/login', { key: ADMIN_KEY });
    const list = await admin.json<{ accounts: { user: string }[] }>('/api/admin/list', {});
    assert.ok(list.accounts.some((a) => a.user === 'persist@x.it'));
  });

  test('domini separati: la copertura non espone vendita, calcolatrice e admin', async () => {
    const cover = new Browser(s.url, COVER_HOST);
    for (const p of ['/area/', '/app/', '/admin/', '/vendita']) assert.equal((await cover.req(p)).status, 404, p);
    assert.match(await cover.text('/'), /Enciclometro/);
    const sales = new Browser(s.url);
    assert.equal((await sales.req('/wiki/Roma')).status, 404);
    assert.equal((await sales.req('/')).status, 200);
    assert.equal((await sales.req('/healthz')).status, 200);
    assert.equal((await sales.req('/app/')).headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal((await sales.req('/')).headers.get('x-robots-tag'), null);
  });

  test('pairing: solo il mago che collega la sessione la vede', async () => {
    const cover = new Browser(s.url, COVER_HOST);
    const home = await cover.text('/');
    const code = cover.cookies.get('lm')!;
    assert.ok(home.length > 0 && /^\d{6}$/.test(code));
    const { encodeCode } = await import('../src/modules/performer/sessions.ts');
    const { password } = await createUser('pair@x.it');
    const phone = new Browser(s.url);
    await firstLogin(phone, 'pair@x.it', password);
    assert.deepEqual(await phone.json(`/api/pair?n=${encodeCode(code)}`), { ok: true, code });
    assert.equal((await new Browser(s.url).req(`/api/pair?n=${encodeCode(code)}`)).status, 401);
  });
});
