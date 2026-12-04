// Calcolatrice del mago (PWA su /app/) e sue API: servono login e dispositivo attivato.
// Ogni mago vede solo gli spettatori che ha collegato lui.
import fs from 'node:fs';
import path from 'node:path';
import { html, json, openSse, readJson, redirect, send, sseSend, text, type Ctx } from '../../http/context.ts';
import type { Router } from '../../http/router.ts';
import { PUBLIC_DIR, template } from '../../lib/html.ts';
import { sendLogin } from '../accounts/routes.ts';
import type { AccountService } from '../accounts/service.ts';
import { DEFAULT_WORDS, type Moabt, usableWords } from '../cover/moabt.ts';
import type { Site } from '../site.ts';
import { parseSubscription, type PushService } from './push.ts';
import { decodeNumber, type SessionStore } from './sessions.ts';

const PWA_FILES: Record<string, string> = {
  'manifest.webmanifest': 'application/manifest+json',
  'sw.js': 'text/javascript',
  'force.js': 'text/javascript',
  'icon-192.png': 'image/png',
  'icon-512.png': 'image/png',
  'icon-maskable.png': 'image/png',
  'apple-touch-icon.png': 'image/png',
};

interface Deps {
  accounts: AccountService;
  sessions: SessionStore;
  push: PushService;
  site: Site;
  moabt: Moabt;
}

export function performerRoutes(router: Router, { accounts, sessions, push, site, moabt }: Deps): void {
  router.get('/app', (ctx) => redirect(ctx, '/app/', 301));
  router.get('/app/', async (ctx) => {
    if (await accounts.authenticateDevice(ctx.cookies.lms)) html(ctx, template('performer.html'));
    else sendLogin(ctx, site, '/app/');
  });
  router.get((p) => p.startsWith('/app/') && p.slice(5) in PWA_FILES, (ctx) => {
    const f = ctx.path.slice(5);
    send(ctx, 200, fs.readFileSync(path.join(PUBLIC_DIR, 'pwa', f)), PWA_FILES[f], f === 'sw.js' ? { 'service-worker-allowed': '/app/' } : {});
  });

  /** Account della calcolatrice, oppure risponde 401 e ritorna null. */
  const performer = async (ctx: Ctx) => {
    const auth = await accounts.authenticateDevice(ctx.cookies.lms);
    if (!auth) text(ctx, 401, '');
    return auth?.account ?? null;
  };
  const mine = (ctx: Ctx, accountId: string) => {
    const s = sessions.get(ctx.url.searchParams.get('code'));
    return s && s.owner === accountId ? s : null;
  };

  // Il mago digita il numero letto dallo spettatore: la sessione diventa sua.
  router.get('/api/pair', async (ctx) => {
    const acct = await performer(ctx);
    if (!acct) return;
    const code = decodeNumber(ctx.url.searchParams.get('n') ?? '');
    const s = sessions.get(code);
    if (!s || (s.owner && s.owner !== acct.id)) return json(ctx, { ok: false });
    s.owner = acct.id;
    s.paired = true;
    json(ctx, { ok: true, code });
  });

  router.get('/api/peek-stream', async (ctx) => {
    const acct = await performer(ctx);
    if (!acct) return;
    const s = mine(ctx, acct.id);
    if (!s) return send(ctx, 404);
    openSse(ctx.res);
    for (const ev of s.events) sseSend(ctx.res, ev); // si vede anche ciò che è successo prima del collegamento
    s.performers.add(ctx.res);
    ctx.res.on('close', () => s.performers.delete(ctx.res));
  });

  router.get('/api/push-key', async (ctx) => {
    if (await performer(ctx)) json(ctx, { key: push.sender.publicKey });
  });
  router.post('/api/push-sub', async (ctx) => {
    const acct = await performer(ctx);
    if (!acct) return;
    const s = mine(ctx, acct.id);
    const sub = parseSubscription(await readJson(ctx));
    if (!s || !sub) return json(ctx, { ok: false });
    push.subscribe(s, sub);
    json(ctx, { ok: true });
  });
  router.post('/api/push-unsub', async (ctx) => {
    const acct = await performer(ctx);
    if (!acct) return;
    const s = mine(ctx, acct.id);
    const body = await readJson(ctx);
    if (!s) return json(ctx, { ok: false });
    s.pushSubs.delete(String(body.endpoint ?? ''));
    json(ctx, { ok: true });
  });

  // Force MOABT: acceso o spento, e con quali parole. Le parole restano in memoria solo per la sessione.
  router.post('/api/moabt-config', async (ctx) => {
    const acct = await performer(ctx);
    if (!acct) return;
    const s = mine(ctx, acct.id);
    const body = await readJson(ctx);
    const given = usableWords((Array.isArray(body.words) ? body.words : []).slice(0, 30).map((w) => String(w).slice(0, 40)));
    const words = given.length ? given : DEFAULT_WORDS;
    if (s) s.moabt = { ...s.moabt, on: body.on === true && moabt.available, words };
    json(ctx, { ok: !!s, ai: moabt.available, words, custom: given.length > 0 });
  });

  // Ritorno alla vera Wikipedia sul telefono dello spettatore.
  router.post('/api/redirect', async (ctx) => {
    const acct = await performer(ctx);
    if (!acct) return;
    const s = mine(ctx, acct.id);
    if (!s) return json(ctx, { ok: false });
    const target = ctx.url.searchParams.get('target') === 'home' ? 'home' : 'current';
    for (const r of s.spectators) sseSend(r, { type: 'redirect', target });
    sessions.emit(s, { type: 'redirect.sent', target });
    json(ctx, { ok: true, spectators: s.spectators.size });
  });
}
