// Sito di copertura (Enciclometro) e copia di Wikipedia, sul dominio che vede lo spettatore.
import fs from 'node:fs';
import path from 'node:path';
import { cookie, html, json, notFound, openSse, readJson, redirect, send, str } from '../../http/context.ts';
import type { Router } from '../../http/router.ts';
import { esc, fill, jsonForScript, PUBLIC_DIR, template } from '../../lib/html.ts';
import type { PushService } from '../performer/push.ts';
import { encodeCode, formatThousands, SESSION_TTL_MS, type SessionStore, type SpectatorEvent } from '../performer/sessions.ts';
import type { Site } from '../site.ts';
import { type Moabt, type Para } from './moabt.ts';
import { mustGoToRealWikipedia, safeDecode, type Page, type Wikipedia } from './wikipedia.ts';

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

  // Home: crea (o riusa) la sessione dello spettatore e mostra il numero che contiene il codice.
  router.get('/', async (ctx) => {
    const s = sessions.get(ctx.cookies.lm) ?? sessions.create();
    s.lastSeen = Date.now();
    const total = formatThousands(encodeCode(s.code));
    // COVER_STYLE=wiki: pagina nella grafica di Wikipedia. Mai indicizzata: Google la segnalerebbe come ingannevole.
    const wikiStyle = cover.style === 'wiki' && wiki.skinAvailable;
    let body: string;
    if (wikiStyle) body = wiki.coverPage(total).html;
    else {
      const n = await wiki.articleCount();
      const answer = n
        ? `Secondo le statistiche ufficiali di Wikimedia, oggi Wikipedia in ${wiki.lang === 'it' ? 'italiano' : 'lingua ' + wiki.lang} conta ${formatThousands(n)} articoli. Il numero cresce ogni giorno con le nuove voci create dagli utenti.`
        : 'Il numero di articoli di Wikipedia cresce ogni giorno con le nuove voci create dagli utenti; le statistiche ufficiali sono pubblicate da Wikimedia.';
      const base = site.baseUrl(ctx);
      const ld = {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebSite', name: 'Enciclometro', url: base + '/', inLanguage: 'it' },
          { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Quanti articoli ci sono su Wikipedia?', acceptedAnswer: { '@type': 'Answer', text: answer } }] },
        ],
      };
      body = fill(template('cover.html'), {
        TOTAL: total,
        WIKI_LINK: '/wiki/' + wiki.mainPage,
        BASE: esc(base),
        ARTICLES_LINE: esc(answer),
        JSONLD: jsonForScript(ld),
      });
    }
    html(ctx, body, { 'set-cookie': cookie(ctx, 'lm', s.code, SESSION_TTL_MS / 1000), ...(wikiStyle ? NOINDEX : {}) });
  });

  router.get('/robots.txt', (ctx) =>
    send(ctx, 200, `User-agent: *\nAllow: /$\nDisallow: /wiki/\nDisallow: /w/\nDisallow: /api/\n\nSitemap: ${site.baseUrl(ctx)}/sitemap.xml\n`, 'text/plain; charset=utf-8'));
  router.get('/sitemap.xml', (ctx) => {
    const day = new Date().toISOString().slice(0, 10);
    send(ctx, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(site.baseUrl(ctx))}/</loc><lastmod>${day}</lastmod><changefreq>daily</changefreq></url></urlset>\n`, 'application/xml; charset=utf-8');
  });

  // Copia di Wikipedia. Senza sessione collegata, per richieste non GET o pagine sensibili: Wikipedia vera.
  router.get((p) => p === '/wiki' || p === '/wiki/', (ctx) => redirect(ctx, '/wiki/' + wiki.mainPage));
  router.all((p) => p.startsWith('/wiki/') || p === '/w/index.php', async (ctx) => {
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
