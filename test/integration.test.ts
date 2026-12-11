import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { createPool } from '../src/db/pool.ts';
import { migrate } from '../src/db/migrate.ts';
import { ADMIN_KEY, Browser, NEW_PASS, COVER_HOST, resetDatabase, startServer, TEST_DB, type TestServer } from './helpers.ts';

const skip = TEST_DB ? false : 'TEST_DATABASE_URL non impostata';

interface Created { account: { id: string }; password: string }

describe('server con PostgreSQL', { skip }, () => {
  let s: TestServer;
  let admin: Browser;
  // Finto OpenAI: risponde con una riscrittura buona, una che viola la regola e un null.
  const aiCalls: { model: string; messages: { content: string }[] }[] = [];
  const ai = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      const body = JSON.parse(b);
      aiCalls.push(body);
      const items = [
        { id: 0, text: 'Successivamente, nel ⟦1⟧1990⟦/1⟧, la città crebbe molto⟪3⟫ e divenne capoluogo.' },
        { id: 1, text: 'La costruzione iniziò successivamente con fatica e lavoro.' },
        { id: 2, text: null },
      ];
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items }) } }] }));
    });
  });

  const aiEnv = () => ({ WIKI_URL: 'https://wiki.test', OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: `http://127.0.0.1:${(ai.address() as AddressInfo).port}` });

  before(async () => {
    const db = createPool(TEST_DB);
    await resetDatabase(db);
    await db.end();
    await new Promise<void>((r) => ai.listen(0, '127.0.0.1', r));
    s = await startServer(aiEnv());
    admin = new Browser(s.url);
    assert.deepEqual(await admin.json('/api/admin/login', { key: ADMIN_KEY }), { ok: true });
  });
  after(async () => { await s?.close(); ai.close(); });

  const createUser = async (user: string, maxDevices = 1) => {
    const c = await admin.json<Created>('/api/admin/create', { user, name: 'Mago' });
    if (maxDevices !== 1) await admin.json('/api/admin/update', { id: c.account.id, maxDevices });
    return c;
  };
  const firstLogin = async (b: Browser, user: string, pass: string, mode?: 'area') =>
    b.json('/api/auth/login', { user, pass, newPass: NEW_PASS, mode });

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
    assert.deepEqual(await phone.json('/api/auth/login', { user: 'app@x.it', pass: NEW_PASS }), { ok: true });
    assert.equal((await s.app.accounts.devicesOf(account.id)).length, 1);

    // Secondo telefono: limite raggiunto.
    const other = new Browser(s.url);
    assert.deepEqual(await other.json('/api/auth/login', { user: 'app@x.it', pass: NEW_PASS }), { ok: false, error: 'devices' });
    assert.match(await (async () => { await other.json('/api/auth/login', { user: 'app@x.it', pass: NEW_PASS, mode: 'area' }); return other.text('/area/'); })(), /data-state="full"/);
  });

  test('login simultanei non superano il limite di dispositivi', async () => {
    const { account, password } = await createUser('race@x.it', 2);
    await firstLogin(new Browser(s.url), 'race@x.it', password, 'area');
    const results = await Promise.all(Array.from({ length: 6 }, () => new Browser(s.url).json('/api/auth/login', { user: 'race@x.it', pass: NEW_PASS })));
    assert.equal(results.filter((r) => r.ok).length, 2);
    assert.equal((await s.app.accounts.devicesOf(account.id)).length, 2);
  });

  test('reset della password: decade l\'accesso all\'area, il telefono attivato resta', async () => {
    const { account, password } = await createUser('reset@x.it');
    const pc = new Browser(s.url);
    await firstLogin(pc, 'reset@x.it', password, 'area');
    const phone = new Browser(s.url);
    await phone.json('/api/auth/login', { user: 'reset@x.it', pass: NEW_PASS });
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
    s = await startServer(aiEnv());
    admin = new Browser(s.url);
    await admin.json('/api/admin/login', { key: ADMIN_KEY });
    const list = await admin.json<{ accounts: { user: string }[] }>('/api/admin/list', {});
    assert.ok(list.accounts.some((a) => a.user === 'persist@x.it'));
  });

  test('domini separati: la copertura non espone vendita, calcolatrice e admin', async () => {
    const cover = new Browser(s.url, COVER_HOST);
    for (const p of ['/area/', '/app/', '/admin/', '/vendita']) assert.equal((await cover.req(p)).status, 404, p);
    assert.match(await cover.text('/'), /Enciclometro/);
    const en = await cover.text('/?lang=en');
    assert.match(en, /Encyclometer/);
    assert.match(en, /6\d,\d{3},\d{3}/);
    assert.equal(cover.cookies.get('lang'), 'en');
    assert.match(await cover.text('/privacy'), /analytics/);
    assert.doesNotMatch(en + (await cover.text('/?lang=it')), /Lemma/);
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

  test('WIKI_URL: la sessione collegata passa alla copia sul suo dominio', async () => {
    const cover = new Browser(s.url, COVER_HOST);
    await cover.text('/');
    const code = cover.cookies.get('lm')!;
    // Non collegata: Wikipedia vera, come prima.
    assert.match((await cover.req('/wiki/Roma')).headers.get('location')!, /^https:\/\/\w+\.wikipedia\.org\/wiki\/Roma$/);
    const { encodeCode } = await import('../src/modules/performer/sessions.ts');
    const { password } = await createUser('wikihost@x.it');
    const phone = new Browser(s.url);
    await firstLogin(phone, 'wikihost@x.it', password);
    await phone.json(`/api/pair?n=${encodeCode(code)}`);
    // Collegata: al dominio della copia, con il codice firmato.
    const loc = new URL((await cover.req('/wiki/Roma?x=1')).headers.get('location')!);
    assert.equal(loc.origin + loc.pathname, 'https://wiki.test/wiki/Roma');
    assert.equal(loc.searchParams.get('x'), '1');
    const token = loc.searchParams.get('lmh')!;
    assert.ok(token.startsWith(code + '.'));
    // Sul dominio della copia il codice diventa il cookie e l'indirizzo torna pulito.
    const wiki = new Browser(s.url, 'wiki.test');
    const hop = await wiki.req(loc.pathname + loc.search);
    assert.equal(hop.status, 302);
    assert.equal(hop.headers.get('location'), '/wiki/Roma?x=1');
    assert.equal(wiki.cookies.get('lm'), code);
    // Un codice senza firma valida non crea la sessione.
    const intruder = new Browser(s.url, 'wiki.test');
    await intruder.req(`/wiki/Roma?lmh=${code}.${'A'.repeat(22)}`);
    await intruder.req(`/wiki/Roma?lmh=${code}`);
    assert.equal(intruder.cookies.get('lm'), undefined);
    // La home del dominio della copia porta alla pagina principale, non all'Enciclometro.
    assert.match((await wiki.req('/')).headers.get('location')!, /^\/wiki\//);
  });

  test('force MOABT: solo con sessione collegata e attivo, riscritture controllate e in cache', async () => {
    const cover = new Browser(s.url, COVER_HOST);
    await cover.text('/');
    const code = cover.cookies.get('lm')!;
    const paras = {
      title: 'Prova',
      paras: [
        { id: 0, text: 'Nel ⟦1⟧1990⟦/1⟧ la città crebbe molto⟪3⟫ e divenne capoluogo.', after: ' Il resto.' },
        { id: 1, text: 'La costruzione iniziò con fatica e lavoro.', after: '' },
        { id: 2, text: 'Il museo ospita opere antiche di grande valore.', after: '' },
        { id: 3, text: 'Inizialmente il museo era piccolo e poco visitato.', after: '' },
      ],
    };
    assert.deepEqual(await cover.json('/api/moabt', paras), { on: false }, 'non collegato');
    const { encodeCode } = await import('../src/modules/performer/sessions.ts');
    const { password } = await createUser('moabt@x.it');
    const phone = new Browser(s.url);
    await firstLogin(phone, 'moabt@x.it', password);
    await phone.json(`/api/pair?n=${encodeCode(code)}`);
    assert.deepEqual(await cover.json('/api/moabt', paras), { on: false }, 'collegato ma MOABT spento');

    const cfg = await phone.json<{ ai: boolean; words: string[]; custom: boolean }>(`/api/moabt-config?code=${code}`, { on: true, words: ['casa', 'Imperatore'] });
    assert.equal(cfg.ai, true);
    assert.deepEqual(cfg.words, ['Imperatore']);
    // Parole predefinite se nessuna è utilizzabile.
    const cfg2 = await phone.json<{ words: string[]; custom: boolean }>(`/api/moabt-config?code=${code}`, { on: true, words: ['casa'] });
    assert.equal(cfg2.custom, false);
    assert.ok(cfg2.words.includes('Successivamente'));

    const r = await cover.json<{ on: boolean; items: { id: number; text: string; word: string }[] }>('/api/moabt', paras);
    assert.equal(r.on, true);
    assert.deepEqual(r.items.map((x) => [x.id, x.word]).sort(), [[0, 'Successivamente'], [3, 'Inizialmente']]);
    assert.equal(r.items.find((x) => x.id === 3)!.text, paras.paras[3]!.text, 'già valido: non si tocca');
    assert.equal(aiCalls.length, 1);
    assert.equal(aiCalls[0]!.messages[1]!.content.includes('Inizialmente il museo'), false, 'il paragrafo già valido non va al modello');
    // Seconda richiesta identica: tutto dalla cache, nessuna chiamata.
    await cover.json('/api/moabt', paras);
    assert.equal(aiCalls.length, 1);
    // Il mago lo spegne: la pagina non riscrive più.
    await phone.json(`/api/moabt-config?code=${code}`, { on: false, words: [] });
    assert.deepEqual(await cover.json('/api/moabt', paras), { on: false });
  });
});
