// Dominio di vendita: pagina di vendita, area personale e guida al metodo.
import fs from 'node:fs';
import path from 'node:path';
import { cookie, html, redirect, send, sendFileRange, type Ctx } from '../../http/context.ts';
import type { Router } from '../../http/router.ts';
import { esc, PUBLIC_DIR, readText, ROOT, template } from '../../lib/html.ts';
import { DEFAULT_LANG, render, t } from '../../lib/i18n.ts';
import { deviceLabel } from '../../lib/user-agent.ts';
import { sendLogin } from '../accounts/routes.ts';
import type { AccountService } from '../accounts/service.ts';
import type { Site } from '../site.ts';

interface Deps {
  accounts: AccountService;
  site: Site;
}

export function salesRoutes(router: Router, { accounts, site }: Deps): void {
  const { config } = site;

  const salesPage = (ctx: Ctx) => {
    const lang = site.lang(ctx);
    const headers: Record<string, string> = ctx.url.searchParams.get('lang') ? { 'set-cookie': cookie(ctx, 'lang', lang, 365 * 86400) } : {};
    html(ctx, render(template('sales.html'), lang, site.pageVars(ctx), site.params()), headers);
  };
  router.get('/vendita', salesPage);
  // Con il dominio separato la vendita è la home; in sviluppo la home resta al sito di copertura.
  if (config.appHost) {
    router.get('/', salesPage);
    router.get('/robots.txt', (ctx) =>
      send(ctx, 200, `User-agent: *\nAllow: /$\nDisallow: /app/\nDisallow: /admin/\nDisallow: /area/\nDisallow: /api/\n\nSitemap: ${site.baseUrl(ctx)}/sitemap.xml\n`, 'text/plain; charset=utf-8'));
    router.get('/sitemap.xml', (ctx) =>
      send(ctx, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(site.baseUrl(ctx))}/</loc></url></urlset>\n`, 'application/xml; charset=utf-8'));
  }

  // Stile e font delle pagine (ospitati qui: nessuna richiesta a servizi esterni).
  router.get('/assets/site.css', (ctx) => send(ctx, 200, readText(path.join(PUBLIC_DIR, 'assets', 'site.css')), 'text/css; charset=utf-8', { 'cache-control': 'public, max-age=3600' }));
  router.get(/^\/assets\/fonts\/[\w-]+\.woff2$/, (ctx) => {
    const f = path.join(PUBLIC_DIR, ctx.path);
    if (!fs.existsSync(f)) return send(ctx, 404);
    send(ctx, 200, fs.readFileSync(f), 'font/woff2', { 'cache-control': 'public, max-age=31536000, immutable' });
  });

  // ---- Area personale e guida: vale l'accesso dell'area (lma) o quello della calcolatrice su questo telefono ----
  router.get('/area', (ctx) => redirect(ctx, '/area/', 301));
  router.get('/area/guida', (ctx) => redirect(ctx, '/area/guida/', 301));

  const areaContext = async (ctx: Ctx) => {
    const device = await accounts.authenticateDevice(ctx.cookies.lms);
    const account = (await accounts.authenticateArea(ctx.cookies.lma)) ?? device?.account ?? null;
    if (!account) return null;
    const devices = await accounts.devicesOf(account.id);
    const current = device && device.account.id === account.id ? device.deviceId : null;
    const lang = site.lang(ctx);
    const name = account.name || account.username;
    const params = site.params({ name, used: devices.length, max: account.maxDevices });
    // "Apri la calcolatrice" chiede conferma se questo browser non è ancora attivato.
    const state = current ? 'active' : devices.length >= account.maxDevices ? 'full' : 'free';
    const activate = template('activate.html').replace('{{ACT_STATE}}', state);
    return { account, devices, current, lang, name, params, activate };
  };

  router.get('/area/', async (ctx) => {
    const a = await areaContext(ctx);
    if (!a) return sendLogin(ctx, site, '/area/');
    const tr = (k: string, x = {}) => esc(t(a.lang, k, { ...a.params, ...x }));
    const date = (d: Date) => d.toLocaleDateString(a.lang, { day: 'numeric', month: 'long', year: 'numeric' });
    const devices = a.devices.map((d) => `<div class="dev">
          <span class="ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3" stroke-linecap="round"/></svg></span>
          <div><b>${esc(deviceLabel(d.userAgent))}</b><span>${tr('area.device.added', { date: date(d.addedAt) })}${d.id === a.current ? ' · ' + tr('area.device.this') : ''}</span></div>
          <span class="on">${tr('area.device.active')}</span>
        </div>`).join('\n        ') || `<p class="mute">${tr('area.device.none')}</p>`;
    const vars = {
      ...site.pageVars(ctx),
      NAME: esc(a.name),
      AVATAR: esc((Array.from(a.name.trim())[0] ?? '?').toUpperCase()),
      BADGE: a.account.maxDevices === 1 ? tr('area.badge.one') : tr('area.badge.many'),
      DEVICES: devices,
    };
    const tpl = template('area.html')
      .replace('{{ACTIVATE}}', a.activate)
      .replace('{{t:area.lead}}', a.current ? '{{t:area.lead}}' : '{{t:area.leadNew}}');
    html(ctx, render(tpl, a.lang, vars, a.params));
  });

  router.get('/area/guida/', async (ctx) => {
    const a = await areaContext(ctx);
    if (!a) return sendLogin(ctx, site, '/area/guida/');
    html(ctx, render(template('guide.html').replace('{{ACTIVATE}}', a.activate), a.lang, { ...site.pageVars(ctx), GUIDE: guideHtml(ctx, site, a.lang) }, a.params));
  });

  // Video della guida (guide/video/<lingua>/<capitolo>.mp4 e .jpg): solo con accesso all'area, come la guida.
  router.get(/^\/area\/guida\/video\/[a-z]{2}\/[a-z]+\.(mp4|jpg)$/, async (ctx) => {
    if (!(await areaContext(ctx))) return send(ctx, 401, 'Unauthorized', 'text/plain; charset=utf-8');
    const file = path.join(VIDEO_DIR, ctx.path.slice('/area/guida/video/'.length));
    sendFileRange(ctx, file, file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg', { 'cache-control': 'private, max-age=86400' });
  });
}

const VIDEO_DIR = path.join(ROOT, 'guide', 'video');
/** Capitoli con un video, nell'ordine della guida (gli id sono quelli delle sezioni). */
const VIDEO_CHAPTERS = ['prima', 'arrivo', 'effetto', 'peek', 'bloccato', 'ritorno', 'forzatura', 'routine'];

/** Mette il video del capitolo in cima alla sezione, sotto il titolo; il testo resta sotto. */
function withVideos(src: string, lang: string): string {
  const vlang = fs.existsSync(path.join(VIDEO_DIR, lang)) ? lang : DEFAULT_LANG;
  for (const id of VIDEO_CHAPTERS) {
    if (!fs.existsSync(path.join(VIDEO_DIR, vlang, `${id}.mp4`))) continue;
    const url = `/area/guida/video/${vlang}/${id}`;
    src = src.replace(new RegExp(`(<section id="${id}">[\\s\\S]*?<div class="sh">[\\s\\S]*?</div>)`), (all) =>
      `${all}\n  <div class="vid"><video controls playsinline preload="none" poster="${url}.jpg" src="${url}.mp4"></video></div>`);
  }
  return src;
}

/** Contenuto della guida nella lingua scelta (guide/<lingua>.html, altrimenti italiano). */
function guideHtml(ctx: Ctx, site: Site, lang: string): string {
  const { cover, sales } = site.config;
  const base = site.baseUrl(ctx);
  const coverUrl = cover.url || (site.config.appHost ? '' : base);
  const vars: Record<string, string> = {
    APP_URL: esc(base + '/app/'),
    COVER_URL: esc(coverUrl || '#'),
    COVER_HOST: esc(coverUrl.replace(/^https?:\/\//, '') || '[imposta COVER_URL]'),
    COVER_QUERY: esc(cover.query),
    CONTACT_URL: esc(sales.contact),
  };
  const file = path.join(ROOT, 'guide', `${lang}.html`);
  const src = readText(fs.existsSync(file) ? file : path.join(ROOT, 'guide', `${DEFAULT_LANG}.html`));
  return withVideos(src.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? ''), lang);
}

