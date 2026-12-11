// Istantanee delle pagine vere per la video-guida, generate con il codice del server:
//   public/snap/<lingua>/calc.html     la calcolatrice (performer.html senza script)
//   public/snap/<lingua>/cover.html    l'Enciclometro (stessa funzione del server)
//   public/snap/<lingua>/article.html  la copia di Wikipedia della voce d'esempio, con spectator.js vero
//   public/snap/<lingua>/search.json   i suggerimenti reali di ricerca, lettera per lettera
// Le immagini vengono scaricate in public/snap/img, così il rendering non dipende dalla rete.
// Uso: npm run prepare-assets   (dalla cartella video/, con accesso a <lingua>.wikipedia.org e upload.wikimedia.org)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { coverHtml } from '../../src/modules/cover/page.ts';
import { Wikipedia } from '../../src/modules/cover/wikipedia.ts';
import { encodeCode } from '../../src/modules/performer/sessions.ts';
import { LANGS, EXAMPLE } from '../src/data/example.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const OUT = path.resolve(import.meta.dirname, '..', 'public', 'snap');
const IMG = path.join(OUT, 'img');
fs.mkdirSync(IMG, { recursive: true });
const CONTACT = process.env.LEMMA_CONTACT || 'video-guide@localhost';

/** Scarica un'immagine (una volta) e ne restituisce il percorso relativo a snap/<lingua>/. */
async function localImage(url: string, fallbackExt = '.jpg'): Promise<string | null> {
  const abs = url.startsWith('//') ? 'https:' + url : url;
  const ext = (path.extname(new URL(abs).pathname).toLowerCase().match(/^\.(png|jpe?g|gif|svg|webp)$/) ?? [fallbackExt])[0];
  const name = crypto.createHash('sha1').update(abs).digest('hex').slice(0, 16) + ext;
  const file = path.join(IMG, name);
  if (!fs.existsSync(file)) {
    const r = await fetch(abs, { headers: { 'user-agent': `Lemma-video-guide/1.0 (${CONTACT})` } }).catch((e: Error) => ({ ok: false, status: e.message }) as const);
    if (!r.ok) {
      console.warn('  immagine non scaricata', r.status, abs);
      return null;
    }
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  return '../img/' + name;
}

async function localizeImages(html: string): Promise<string> {
  const urls = new Set<string>();
  for (const m of html.matchAll(/\s(?:src|srcset)="([^"]+)"/g)) {
    for (const part of m[1]!.split(',')) {
      const u = part.trim().split(/\s+/)[0]!;
      if (/^(https?:)?\/\/(upload|thumb)\.wikimedia\.org\//.test(u)) urls.add(u);
    }
  }
  const map = new Map<string, string>();
  for (const u of urls) {
    const local = await localImage(u);
    if (local) map.set(u, local);
  }
  // srcset: tieni solo la prima immagine (quella scaricata), così il browser non cerca le altre.
  return html
    .replace(/\ssrcset="[^"]*"/g, '')
    // Tutte le immagini caricate subito: il fotogramma si scatta solo a pagina completa.
    .replace(/\sloading="lazy"/g, '')
    .replace(/\ssrc="([^"]+)"/g, (all, u: string) => (map.has(u) ? ` src="${map.get(u)}"` : all));
}

/** La calcolatrice vera, senza i suoi script (nel video lo stato lo decide la timeline). */
function calcSnapshot(): string {
  return fs.readFileSync(path.join(ROOT, 'public', 'performer.html'), 'utf8')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<link rel="(manifest|apple-touch-icon|icon)"[^>]*>/g, '')
    // Il video è sempre in tema chiaro, come nelle prove della guida.
    .replace(/@media \(prefers-color-scheme: dark\) \{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '');
}

// Prima di spectator.js: niente rete (gli eventi finiscono in una lista), suggerimenti dai dati salvati,
// e snapshot() esposta per calcolare le uscite della forzatura come fa il server.
function stubScript(search: Record<string, unknown>): string {
  return `<script>
window.__lmEvents = [];
window.__lmSearch = ${JSON.stringify(search)};
window.fetch = (url, opt) => {
  const u = String(url);
  if (u.startsWith('/api/search')) {
    const q = new URL(u, location.href).searchParams.get('q') || '';
    return Promise.resolve(new Response(JSON.stringify({ pages: window.__lmSearch[q] || [] })));
  }
  try { window.__lmEvents.push(JSON.parse((opt && opt.body) || '{}')); } catch {}
  return Promise.resolve(new Response('{}'));
};
window.EventSource = class { close() {} };
</script>`;
}

/** Le funzioni di calcolo e formattazione della calcolatrice, estratte da performer.html così come sono. */
function calcLogic(): string {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'performer.html'), 'utf8');
  const a = src.indexOf('  const OPS = ');
  const b = src.indexOf('  function render()');
  if (a < 0 || b < a) throw new Error('performer.html è cambiato: aggiorna calcLogic() in prepare.ts');
  return '// Generato da scripts/prepare.ts: codice della calcolatrice (public/performer.html).\n// @ts-nocheck\n'
    + src.slice(a, b) + '\nexport { fmtNum, pretty, resultStr, evaluate };\n';
}

/** Risorse della skin (CSS, icone) copiate accanto alle istantanee, con percorsi relativi. */
async function copySkin(): Promise<void> {
  for (const d of ['static', 'w', 'vendor']) {
    fs.cpSync(path.join(ROOT, 'public', d), path.join(OUT, d), {
      recursive: true,
      filter: (f) => !/\.(html?|js)$/i.test(f),
    });
  }
  for (const f of fs.readdirSync(path.join(OUT, 'vendor'))) {
    if (!f.endsWith('.css')) continue;
    const file = path.join(OUT, 'vendor', f);
    let css = fs.readFileSync(file, 'utf8').replace(/url\((['"]?)\/(w|static)\//g, 'url($1../$2/');
    // Icone che il CSS prende da Wikipedia (load.php): scaricate una volta, così il video non dipende dalla rete.
    const urls = new Set([...css.matchAll(/url\((['"]?)(https:\/\/[^'")]+)\1\)/g)].map((m) => m[2]!));
    for (const u of urls) {
      const local = await localImage(u.replace(/&amp;/g, '&'), '.svg');
      if (local) css = css.split(u).join(local);
    }
    fs.writeFileSync(file, css);
  }
}
const relative = (html: string) => html.replace(/(src|href)="\/(static|w|vendor)\//g, '$1="../$2/');

async function main(): Promise<void> {
  await copySkin();
  if (process.argv.includes('--skin')) return;
  fs.mkdirSync(path.resolve(import.meta.dirname, '..', 'src', 'generated'), { recursive: true });
  fs.writeFileSync(path.resolve(import.meta.dirname, '..', 'src', 'generated', 'calc-logic.js'), calcLogic());
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  for (const lang of LANGS.filter((l) => !only.length || only.includes(l))) {
    const ex = EXAMPLE[lang];
    const dir = path.join(OUT, lang);
    fs.mkdirSync(dir, { recursive: true });
    const wiki = new Wikipedia(lang, CONTACT);
    console.log(`[${lang}] voce d'esempio: ${ex.article}`);

    // Suggerimenti reali per ogni prefisso della ricerca.
    const search: Record<string, unknown[]> = {};
    for (let i = 1; i <= ex.query.length; i++) {
      const q = ex.query.slice(0, i);
      const pages = await wiki.searchTitles(q);
      for (const p of pages) if (p.thumb) p.thumb = (await localImage(p.thumb)) ?? null;
      search[q] = pages;
    }
    if (!search[ex.query]?.length) throw new Error(`nessun suggerimento per «${ex.query}»: Wikipedia ha limitato le richieste? Riprova più tardi`);
    fs.writeFileSync(path.join(dir, 'search.json'), JSON.stringify(search, null, 1));

    const dataOnly = process.argv.includes('--data');
    const page = dataOnly ? null : await wiki.articlePage(ex.article);
    if (!page && !dataOnly) throw new Error(`Wikipedia non ha risposto per ${ex.article}`);
    if (page) {
    let html = await localizeImages(page.html);
    // Espone snapshot() di spectator.js (righe visibili sullo schermo) per la forzatura.
    html = html.replace(/\}\)\(\);\s*<\/script>\s*<\/body>/, '  window.__lmSnapshot = snapshot;\n})();</script></body>');
    if (!html.includes('window.__lmSnapshot')) throw new Error('spectator.js è cambiato: aggiorna prepare.ts');
    html = html.replace('<script>window.__lm=', stubScript(search) + '<script>window.__lm=');
    fs.writeFileSync(path.join(dir, 'article.html'), relative(html));
    }

    const summary = await wiki.summary(ex.article);
    fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
      title: summary?.title ?? ex.article,
      description: summary?.description ?? '',
      extract: summary?.extract ?? '',
      image: summary?.thumbnail?.source ? await localImage(summary.thumbnail.source) : null,
    }, null, 1));

    if (dataOnly) continue;
    fs.writeFileSync(path.join(dir, 'cover.html'), coverHtml({
      lang,
      code: encodeCode(ex.sessionCode),
      articles: await wiki.articleCount(),
      base: 'https://example.invalid',
      langUrl: () => 'https://example.invalid/',
      wikiLink: '#',
      date: new Date('2026-12-11T12:00:00Z'),
    }));
    fs.writeFileSync(path.join(dir, 'calc.html'), calcSnapshot());
    console.log(`[${lang}] fatto`);
  }
}

await main();
