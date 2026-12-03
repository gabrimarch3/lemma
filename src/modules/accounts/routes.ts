// Login di maghi e amministratore, pannello clienti.
import { cookie, html, isJsonPost, json, notFound, readJson, redirect, send, str, type Ctx } from '../../http/context.ts';
import type { Router } from '../../http/router.ts';
import { esc, fill, jsonForScript, template } from '../../lib/html.ts';
import { render } from '../../lib/i18n.ts';
import type { Site } from '../site.ts';
import { TTL, type AccountService } from './service.ts';

/**
 * Pagina di login. Per l'area personale (next che inizia con /area) controlla solo le credenziali;
 * per la calcolatrice attiva anche il dispositivo.
 */
export function sendLogin(ctx: Ctx, site: Site, next: string): void {
  const mode = next.startsWith('/area') ? 'area' : 'app';
  const tpl = mode === 'area' ? template('login.html').replace('{{t:login.device}}', '{{t:login.areaNote}}') : template('login.html');
  const vars = { ...site.pageVars(ctx), NEXT: jsonForScript(next), MODE: jsonForScript(mode) };
  // x-lm-login: il service worker della calcolatrice non mette in cache questa risposta.
  html(ctx, render(tpl, site.lang(ctx), vars, site.params()), { 'x-lm-login': '1' });
}

export function accountRoutes(router: Router, { accounts, site }: { accounts: AccountService; site: Site }): void {
  router.post('/api/auth/login', async (ctx) => {
    if (!isJsonPost(ctx)) return send(ctx, 405);
    const body = await readJson(ctx);
    const bind = body.mode !== 'area';
    const r = await accounts.login({
      user: str(body.user, 200),
      pass: str(body.pass, 200),
      newPass: body.newPass ? str(body.newPass, 200) : undefined,
      deviceCookie: ctx.cookies.lmd,
      userAgent: String(ctx.req.headers['user-agent'] ?? ''),
      ip: ctx.ip,
      bind,
    });
    if (!r.ok) return json(ctx, { ok: false, error: r.error });
    const set = [cookie(ctx, 'lma', accounts.areaToken(r.account), TTL.area)];
    if (r.device) set.push(cookie(ctx, 'lms', accounts.loginToken(r.account.id, r.device.id), TTL.login));
    if (r.newDeviceCookie) set.push(cookie(ctx, 'lmd', r.newDeviceCookie, TTL.device));
    json(ctx, { ok: true }, 200, { 'set-cookie': set });
  });

  // Esce solo da questo browser: il dispositivo resta registrato e può rientrare senza occupare un posto.
  router.post('/api/auth/logout', (ctx) => redirect(ctx, '/area/', 303, { 'set-cookie': [cookie(ctx, 'lma', '', 0), cookie(ctx, 'lms', '', 0)] }));

  // ---- Pannello admin (spento senza ADMIN_KEY) ----
  router.get('/admin', (ctx) => redirect(ctx, '/admin/', 301));
  router.get('/admin/', (ctx) => {
    if (!accounts.adminEnabled) return notFound(ctx);
    const { product } = site.config;
    html(ctx, fill(template('admin.html'), {
      PRODUCT: esc(product),
      PRODUCT_JSON: jsonForScript(product),
      APP_URL: jsonForScript(site.baseUrl(ctx) + '/app/'),
    }), { 'content-security-policy': "frame-ancestors 'none'" });
  });

  router.post('/api/admin/login', async (ctx) => {
    if (!accounts.adminEnabled) return notFound(ctx);
    if (!isJsonPost(ctx)) return send(ctx, 405);
    const body = await readJson(ctx);
    const key = 'admin:' + ctx.ip;
    if (accounts.limiter.blocked(key)) return json(ctx, { ok: false, error: 'Troppi tentativi, riprova tra 15 minuti.' });
    if (!accounts.checkAdminKey(body.key)) {
      accounts.limiter.fail(key);
      return json(ctx, { ok: false });
    }
    json(ctx, { ok: true }, 200, { 'set-cookie': cookie(ctx, 'lmadm', accounts.adminToken(), TTL.admin, 'Strict') });
  });
  router.post('/api/admin/logout', (ctx) => json(ctx, { ok: true }, 200, { 'set-cookie': cookie(ctx, 'lmadm', '', 0, 'Strict') }));

  const adminApi: Record<string, (b: Record<string, unknown>) => Promise<unknown>> = {
    list: async () => ({ accounts: await accounts.list() }),
    create: (b) => accounts.create(b),
    update: (b) => accounts.update(str(b.id), b),
    password: (b) => accounts.resetPassword(str(b.id)),
    unbind: (b) => accounts.removeDevice(str(b.id), b.device ? str(b.device) : null),
    delete: (b) => accounts.remove(str(b.id)),
  };
  router.post((p) => p.startsWith('/api/admin/'), async (ctx) => {
    if (!accounts.adminEnabled) return notFound(ctx);
    if (!isJsonPost(ctx)) return send(ctx, 405);
    if (!accounts.adminOk(ctx.cookies.lmadm)) return json(ctx, { error: 'auth' }, 401);
    const op = adminApi[ctx.path.slice('/api/admin/'.length)];
    if (!op) return notFound(ctx);
    json(ctx, await op(await readJson(ctx)));
  });
}
