// Scarica UNA VOLTA la skin mobile di Wikipedia (Minerva, licenza GPL) e ne ricava un template locale.
// Dopo questo passaggio il server non scarica più pagine HTML né CSS da Wikipedia: usa solo le API REST.
//
// Uso:
//   LEMMA_CONTACT=tua-email@esempio.it node prototype/scripts/vendor-skin.js
//   LEMMA_CONTACT=... node prototype/scripts/vendor-skin.js --template-from pagina.html   (template da file locale)
//
// Rispetta la policy Wikimedia: User-Agent onesto con contatto, poche richieste, una alla volta.
const fs = require('fs');
const path = require('path');

const LANG = process.env.WIKI_LANG || 'it';
const WIKI = `https://${LANG}.wikipedia.org`;
const SAMPLE = 'Colosseo'; // pagina di esempio da cui ricavare la struttura
const CONTACT = process.env.LEMMA_CONTACT;
if (!CONTACT && require.main === module) {
  console.error('Imposta LEMMA_CONTACT con il tuo contatto (email dedicata o URL). Esempio:\n  LEMMA_CONTACT=lemma@esempio.it node prototype/scripts/vendor-skin.js');
  process.exit(1);
}
const UA = `LemmaPrototype/0.2 (${CONTACT}) one-time skin download`;
const PUB = path.join(__dirname, '..', 'public');
const VENDOR = path.join(PUB, 'vendor');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, binary = false) {
  await sleep(300); // una richiesta alla volta, con pausa
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`${r.status} su ${url}`);
  return binary ? Buffer.from(await r.arrayBuffer()) : r.text();
}
function save(rel, data) {
  const file = path.join(PUB, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log('  salvato', path.relative(process.cwd(), file));
}

// ---------- Template ----------
const HOST_RE = new RegExp(`(?:https?:)?//${LANG}\\.(?:m\\.)?wikipedia\\.org(?=/)`, 'g');

function buildTemplate(html, cssFiles) {
  let h = html.replace(/<script\b[\s\S]*?<\/script>/gi, '');

  // Contenuto dell'articolo -> {{CONTENT}}
  const open = h.indexOf('<div id="mw-content-text"');
  const openEnd = h.indexOf('>', open) + 1;
  const secondary = h.indexOf('<div class="post-content" id="page-secondary-actions"');
  if (open < 0 || secondary < 0) throw new Error('Struttura della pagina non riconosciuta');
  const bodyContentClose = h.lastIndexOf('</div>', secondary);
  const contentClose = h.lastIndexOf('</div>', bodyContentClose - 1);
  h = h.slice(0, openEnd) + '{{CONTENT}}' + h.slice(contentClose);

  // Testata della pagina
  h = h.replace(/<h1 id="firstHeading"[\s\S]*?<\/h1>/, '<h1 id="firstHeading" class="firstHeading mw-first-heading"><span lang="' + LANG + '" dir="ltr"><span class="mw-page-title-main">{{TITLE_HTML}}</span></span></h1>');
  h = h.replace(/<div class="tagline">[\s\S]*?<\/div>/, '{{TAGLINE}}');

  // Footer: ultima modifica e lingue (dipendono dalla pagina)
  h = h.replace(/<span class="last-modified-bar__text[\s\S]*?<\/span>\s*<\/span>/, '<span class="last-modified-bar__text modified-enhancement"><span>{{LASTMOD}}</span></span>');
  h = h.replace(/<div id="p-lang">[\s\S]*?<\/section>\s*<\/div>/, '<div id="p-lang"><h4>Lingue</h4><section><ul class="minerva-languages"></ul></section></div>');

  // Head: niente meta specifici della pagina, CSS locale, titolo
  h = h
    .replace(/<link[^>]+rel="stylesheet"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="(?:canonical|alternate|EditURI|search|manifest|dns-prefetch|preconnect|mw-deduplicated-inline-style|mw:PageProp\/[^"]*)"[^>]*>/gi, '')
    .replace(/<meta[^>]+(?:property="og:|name="twitter:|name="description")[^>]*>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/, '<title>{{TITLE_TEXT}} - Wikipedia</title>')
    .replace('</head>', cssFiles.map((f) => `<link rel="stylesheet" href="/vendor/${f}">`).join('\n') + '\n{{HEAD_EXTRA}}</head>')
    .replace(/<\/body>/i, '{{BODY_EXTRA}}</body>')
    .replace(HOST_RE, '');

  // Ogni altro riferimento al titolo di esempio diventa il titolo corrente
  h = h.split(SAMPLE).join('{{KEY}}');
  // Attributi con dati personali dell'ultimo autore: via
  h = h.replace(/\sdata-user-(?:name|gender)="[^"]*"/g, '').replace(/\sdata-timestamp="[^"]*"/g, '');
  return h;
}

async function main() {
  const fromIdx = process.argv.indexOf('--template-from');
  let html;
  if (fromIdx > 0) {
    html = fs.readFileSync(process.argv[fromIdx + 1], 'utf8');
    console.log('Template da file locale');
  } else {
    console.log('Scarico la pagina di esempio (skin mobile)…');
    html = await get(`${WIKI}/wiki/${SAMPLE}?useskin=minerva`);
  }

  // CSS della skin
  const hrefs = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  const cssFiles = [];
  const assets = new Set();
  for (const [i, href] of hrefs.entries()) {
    console.log('Scarico CSS', i + 1, 'di', hrefs.length);
    let css = await get(new URL(href, WIKI).href);
    for (const m of css.matchAll(/url\(\s*['"]?(\/(?:w|static)\/[^'")\s]+)['"]?\s*\)/g)) assets.add(m[1].split('?')[0]);
    const name = `minerva-${i + 1}.css`;
    save(path.join('vendor', name), `/* Skin Minerva di MediaWiki — GPL-2.0-or-later. Copia locale da ${WIKI}. */\n` + css);
    cssFiles.push(name);
  }

  // Immagini dell'interfaccia (marchio, icone) referenziate dal template e dal CSS
  for (const m of html.matchAll(/(?:src|href)="(\/static\/[^"?]+)"/g)) assets.add(m[1]);
  for (const a of assets) {
    try { save(a.slice(1), await get(WIKI + a, true)); } catch (e) { console.warn('  saltato', a, e.message); }
  }

  save(path.join('vendor', 'template.html'), buildTemplate(html, cssFiles));
  console.log('\nFatto. Ora puoi avviare il server.');
}

module.exports = { buildTemplate };
if (require.main === module) main().catch((e) => { console.error('Errore:', e.message); process.exit(1); });
