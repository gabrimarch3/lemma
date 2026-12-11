// Sito di copertura (Enciclometro / Encyclometer) e copia di Wikipedia, sul dominio che vede lo spettatore.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cookie, html, json, notFound, openSse, readJson, redirect, send, str, type Ctx } from '../../http/context.ts';
import type { Router } from '../../http/router.ts';
import { esc, fill, jsonForScript, PUBLIC_DIR, template } from '../../lib/html.ts';
import type { PushService } from '../performer/push.ts';
import { encodeCode, formatThousands, SESSION_TTL_MS, type SessionStore, type SpectatorEvent } from '../performer/sessions.ts';
import type { Site } from '../site.ts';
import { type Moabt, type Para } from './moabt.ts';
import { BOOK_SVG, COVER_LANGS, FAVICON, LANG_NAMES, logoSvg, pickCoverLang, TEXT, WATERMARK, type CoverLang, type CoverText } from './brand.ts';
import { mustGoToRealWikipedia, safeDecode, Wikipedia, type Page } from './wikipedia.ts';

const NOINDEX = { 'x-robots-tag': 'noindex, nofollow' };
const STATIC_TYPES: Record<string, string> = {
  '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
};

interface Deps {
  sessions: SessionStore;
  wiki: Wikipedia;
  push: PushService;
  site: Site;
  moabt: Moabt;
}

export function coverRoutes(router: Router, { sessions, wiki, push, site, moabt }: Deps): void {
  const { cover } = site.config;

  // Enciclometro in italiano o in inglese. La lingua del sito non cambia quella della copia di Wikipedia (WIKI_LANG).
  const counters = new Map<string, Wikipedia>([[wiki.lang, wiki]]);
  const counter = (lang: string) => {
    if (!counters.has(lang)) counters.set(lang, new Wikipedia(lang, site.config.contact));
    return counters.get(lang)!;
  };
  const coverLang = (ctx: Ctx) =>
    pickCoverLang(ctx.url.searchParams.get('lang'), ctx.cookies.lang, String(ctx.req.headers['accept-language'] ?? ''), wiki.lang);
  const defaultLang = pickCoverLang(null, undefined, '', wiki.lang);
  const langUrl = (base: string, lang: CoverLang, p = '/') => base + p + (lang === defaultLang ? '' : `?lang=${lang}`);
  const langCookie = (ctx: Ctx, lang: CoverLang) => (ctx.url.searchParams.get('lang') ? [cookie(ctx, 'lang', lang, 365 * 86400)] : []);
  const brandVars = (tx: CoverText) => ({
    NAME_A: esc(tx.nameA),
    NAME_B: esc(tx.nameB),
    LOGO_SMALL: logoSvg(26),
    FAVICON: esc(FAVICON),
    HOME: '/',
    SMALL2: esc(tx.small2.replace('{year}', String(new Date().getFullYear()))),
  });

  // Dominio dedicato alla copia di Wikipedia (WIKI_URL). Il codice di sessione passa da un dominio all'altro
  // nell'indirizzo, firmato con una chiave del processo: non si può indovinare il codice di un altro spettatore.
  const wikiHost = site.config.wikiUrl ? new URL(site.config.wikiUrl).hostname.toLowerCase() : '';
  const HANDOFF = 'lmh';
  const handoffKey = crypto.randomBytes(32);
  const sign = (code: string) => crypto.createHmac('sha256', handoffKey).update(code).digest('base64url').slice(0, 22);
  const verifyHandoff = (token: string): string | null => {
    const [code = '', mac = ''] = token.split('.');
    const got = Buffer.from(mac);
    const want = Buffer.from(sign(code));
    return got.length === want.length && crypto.timingSafeEqual(got, want) ? code : null;
  };
  const handoffUrl = (ctx: Ctx, code: string) => {
    const u = new URL(site.config.wikiUrl + ctx.path + ctx.url.search);
    u.searchParams.set(HANDOFF, `${code}.${sign(code)}`);
    return u.toString();
  };
  const onWikiHost = (ctx: Ctx) => !!wikiHost && ctx.host === wikiHost;

  // Home: crea (o riusa) la sessione dello spettatore e mostra il numero che contiene il codice.
  router.get('/', async (ctx) => {
    // Sul dominio della copia non c'è l'Enciclometro: la home porta alla pagina principale.
    if (onWikiHost(ctx)) return redirect(ctx, '/wiki/' + wiki.mainPage);
    const s = sessions.get(ctx.cookies.lm) ?? sessions.create();
    s.lastSeen = Date.now();
    const lang = coverLang(ctx);
    const tx = TEXT[lang];
    const code = encodeCode(s.code);
    // COVER_STYLE=wiki: pagina nella grafica di Wikipedia. Mai indicizzata: Google la segnalerebbe come ingannevole.
    const wikiStyle = cover.style === 'wiki' && wiki.skinAvailable;
    let body: string;
    if (wikiStyle) body = wiki.coverPage(formatThousands(code)).html;
    else {
      const sep = (n: number | string) => formatThousands(n).replace(/\./g, tx.sep);
      const n = await counter(lang).articleCount();
      const answer = n ? tx.answerKnown.replace('{n}', sep(n)) : tx.answerUnknown;
      const base = site.baseUrl(ctx);
      const canonical = langUrl(base, lang);
      const date = new Date().toLocaleDateString(tx.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });
      const ld = {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebSite', name: tx.name, url: canonical, inLanguage: lang },
          { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: tx.h1, acceptedAnswer: { '@type': 'Answer', text: answer } }] },
        ],
      };
      body = fill(template('cover.html'), {
        ...brandVars(tx),
        LANG: lang,
        TITLE: esc(tx.title),
        DESCRIPTION: esc(tx.description),
        OG_DESCRIPTION: esc(tx.ogDescription),
        OG_LOCALE: tx.ogLocale,
        CANONICAL: esc(canonical),
        ALTERNATES: [...COVER_LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(langUrl(base, l))}">`),
          `<link rel="alternate" hreflang="x-default" href="${esc(base)}/">`].join('\n'),
        NAME: esc(tx.name),
        WATERMARK: esc(WATERMARK),
        H1: esc(tx.h1),
        H2: esc(tx.h2),
        BEFORE: esc(tx.before),
        TOTAL: sep(code),
        AFTER: esc(tx.after.replace('{date}', date)),
        REFRESH: esc(tx.refresh),
        WORDS: tx.words,
        EDITION: n ? `<p class="edition">${tx.editionLine.replace('{n}', sep(n))}</p>` : '',
        WIKI_LINK: '/wiki/' + wiki.mainPage,
        LOGO_BIG: BOOK_SVG,
        VISIT: esc(tx.visit),
        MORE: esc(tx.more),
        FAQ: tx.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n    '),
        SMALL1: esc(tx.small1),
        METHOD: esc(tx.method),
        PRIVACY: esc(tx.privacy),
        PRIVACY_URL: '/privacy',
        NOTE: esc(tx.note),
        LANGS_LABEL: esc(tx.langsLabel),
        LANGS: COVER_LANGS.map((l) => (l === lang
          ? `<a class="current" aria-current="page" href="/?lang=${l}">${LANG_NAMES[l]}</a>`
          : `<a href="/?lang=${l}" hreflang="${l}" lang="${l}">${LANG_NAMES[l]}</a>`)).join(''),
        JSONLD: jsonForScript(ld),
      });
    }
    html(ctx, body, { 'set-cookie': [cookie(ctx, 'lm', s.code, SESSION_TTL_MS / 1000), ...langCookie(ctx, lang)], ...(wikiStyle ? NOINDEX : {}) });
  });

  router.get('/privacy', (ctx) => {
    const lang = coverLang(ctx);
    const tx = TEXT[lang];
    html(ctx, fill(template('cover-privacy.html'), {
      ...brandVars(tx),
      LANG: lang,
      TITLE: esc(`${tx.privacyTitle} | ${tx.name}`),
      CANONICAL: esc(langUrl(site.baseUrl(ctx), lang, '/privacy')),
      H1: esc(tx.privacyTitle),
      BODY: tx.privacyBody.map((p) => `<p>${esc(p)}</p>`).join('\n  '),
      BACK: esc(tx.back),
    }), { 'set-cookie': langCookie(ctx, lang) });
  });

  router.get('/robots.txt', (ctx) => onWikiHost(ctx)
    ? send(ctx, 200, 'User-agent: *\nDisallow: /\n', 'text/plain; charset=utf-8')
    : send(ctx, 200, `User-agent: *\nAllow: /$\nDisallow: /wiki/\nDisallow: /w/\nDisallow: /api/\n\nSitemap: ${site.baseUrl(ctx)}/sitemap.xml\n`, 'text/plain; charset=utf-8'));
  router.get('/sitemap.xml', (ctx) => {
    const day = new Date().toISOString().slice(0, 10);
    const base = site.baseUrl(ctx);
    const urls = [...COVER_LANGS.map((l) => langUrl(base, l)), ...COVER_LANGS.map((l) => langUrl(base, l, '/privacy'))];
    send(ctx, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(u)}</loc><lastmod>${day}</lastmod></url>`).join('')}</urlset>\n`, 'application/xml; charset=utf-8');
  });

  // Copia di Wikipedia. Senza sessione collegata, per richieste non GET o pagine sensibili: Wikipedia vera.
  router.get((p) => p === '/wiki' || p === '/wiki/', (ctx) => redirect(ctx, '/wiki/' + wiki.mainPage));
  router.all((p) => p.startsWith('/wiki/') || p === '/w/index.php', async (ctx) => {
    // Copia su un dominio dedicato (WIKI_URL): lo spettatore collegato ci arriva dall'Enciclometro.
    if (wikiHost && ctx.host !== wikiHost) {
      const s = sessions.get(ctx.cookies.lm);
      if (s && s.paired && ctx.method === 'GET' && !mustGoToRealWikipedia(ctx.url)) return redirect(ctx, handoffUrl(ctx, s.code));
    }
    // Arrivo sul dominio della copia: il codice firmato diventa il cookie di sessione, poi l'indirizzo torna pulito.
    const token = ctx.url.searchParams.get(HANDOFF);
    if (token !== null) {
      const clean = new URL(ctx.url.toString());
      clean.searchParams.delete(HANDOFF);
      const code = verifyHandoff(token);
      const s = code ? sessions.get(code) : null;
      return redirect(ctx, clean.pathname + clean.search, 302, s ? { 'set-cookie': cookie(ctx, 'lm', s.code, SESSION_TTL_MS / 1000) } : {});
    }
    const real = wiki.origin + ctx.path + ctx.url.search;
    const s = sessions.get(ctx.cookies.lm);
    if (!s || !s.paired || ctx.method !== 'GET' || mustGoToRealWikipedia(ctx.url) || !wiki.skinAvailable) {
      return redirect(ctx, real, ctx.method === 'GET' ? 302 : 303);
    }
    s.lastSeen = Date.now();
    let out: Page | null = null;
    if (ctx.path === '/w/index.php') {
      const q = ctx.url.searchParams.get('search') ?? '';
      out = q.trim() ? await wiki.searchPage(q) : null;
    } else {
      const title = safeDecode(ctx.path.slice(6));
      if (/^(Speciale|Special):(PaginaCasuale|Random)/i.test(title)) {
        const t = await wiki.randomTitle();
        if (t) return redirect(ctx, '/wiki/' + encodeURIComponent(t));
      } else if (!/^(Speciale|Special):/i.test(title)) {
        out = await wiki.articlePage(title);
      }
    }
    // Paracadute: se Wikimedia non risponde come previsto, lo spettatore finisce sulla pagina vera.
    if (!out) return redirect(ctx, real);
    send(ctx, out.status, out.html);
  });

  // Suggerimenti di ricerca reali.
  router.get('/api/search', async (ctx) => {
    const q = ctx.url.searchParams.get('q') ?? '';
    json(ctx, { pages: q.trim() ? await wiki.searchTitles(q) : [] });
  });

  // Eventi dal telefono dello spettatore.
  router.post('/api/event', async (ctx) => {
    const s = sessions.get(ctx.cookies.lm);
    const body = await readJson(ctx);
    if (!s) return json(ctx, { ok: false });
    s.lastSeen = Date.now();
    if (!s.connected) {
      s.connected = true;
      sessions.emit(s, { type: 'connect', ua: String(ctx.req.headers['user-agent'] ?? '').slice(0, 200) });
    }
    const type = str(body.type, 40);
    const ev: SpectatorEvent = { type };
    for (const k of ['q', 'title', 'section', 'word', 'context', 'chosen']) if (body[k] != null) ev[k] = str(body[k]);
    // Righe visibili sullo schermo dello spettatore, per la forzatura.
    if (type === 'view.stop' && Array.isArray(body.lines)) {
      ev.lines = (body.lines as unknown[]).slice(0, 40).map((raw) => {
        const l = (raw ?? {}) as { w?: unknown; ps?: unknown; pe?: unknown; m?: unknown };
        return { w: (Array.isArray(l.w) ? l.w : []).slice(0, 40).map((x) => str(x, 40)), ps: !!l.ps, pe: !!l.pe, ...(l.m ? { m: true } : {}) };
      });
    }
    if (type === 'article.open' && typeof ev.title === 'string') {
      const d = await wiki.summary(ev.title);
      if (d) {
        ev.extract = d.extract;
        ev.description = d.description;
        ev.image = d.thumbnail?.source;
      }
    }
    sessions.emit(s, ev);
    if (type === 'view.stop' && ev.lines) push.notify(s, ev);
    json(ctx, { ok: true });
  });

  // Force MOABT: la pagina dello spettatore manda le prime frasi dei paragrafi non ancora visti e riceve le riscritture.
  // Solo con la sessione collegata e il MOABT acceso dal mago; al massimo 400 paragrafi per sessione.
  router.post('/api/moabt', async (ctx) => {
    const s = sessions.get(ctx.cookies.lm);
    const body = await readJson(ctx);
    if (!s || !s.paired || !s.moabt.on) return json(ctx, { on: false });
    const paras: Para[] = (Array.isArray(body.paras) ? body.paras : []).slice(0, 8).map((raw) => {
      const p = (raw ?? {}) as { id?: unknown; text?: unknown; after?: unknown };
      return { id: Number(p.id) | 0, text: str(p.text, 500), after: str(p.after, 300) };
    }).filter((p) => p.text.trim());
    if (s.moabt.used + paras.length > 400) return json(ctx, { on: true, items: [] });
    s.moabt.used += paras.length;
    const items = await moabt.rewrite(str(body.title, 200), paras, s.moabt.words);
    json(ctx, { on: true, items });
  });

  // Canale dei comandi verso lo spettatore (ritorno alla Wikipedia vera).
  router.get('/api/spectator-stream', (ctx) => {
    const s = sessions.get(ctx.cookies.lm);
    if (!s) return send(ctx, 204);
    openSse(ctx.res);
    s.spectators.add(ctx.res);
    ctx.res.on('close', () => s.spectators.delete(ctx.res));
  });

  // Risorse della skin di Wikipedia (mai i file HTML/JS di vendor, che sono template).
  router.get(/^\/(static|w|vendor)\//, (ctx) => {
    const file = path.join(PUBLIC_DIR, path.normalize(ctx.path).replace(/^(\.\.[/\\])+/, ''));
    const blocked = /\.html?$/i.test(file) || (/\.js$/.test(file) && file.includes(`${path.sep}vendor${path.sep}`));
    if (blocked || !file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return notFound(ctx);
    send(ctx, 200, fs.readFileSync(file), STATIC_TYPES[path.extname(file)] ?? 'application/octet-stream', { 'cache-control': 'public, max-age=86400' });
  });

}
