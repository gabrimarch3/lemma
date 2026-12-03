// Lemma — prototipo. Nessuna dipendenza: Node >= 18.
// Avvio: node server.js   (variabili: PORT, WIKI_LANG)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const webpush = require('./webpush');

const PORT = Number(process.env.PORT || 3000);
const LANG = process.env.WIKI_LANG || 'it';
const WIKI = `https://${LANG}.wikipedia.org`;
const MAIN_PAGE = { it: 'Pagina_principale', en: 'Main_Page' }[LANG] || 'Main_Page';
// Policy Wikimedia: User-Agent onesto con un contatto. Il server non parte senza.
const CONTACT = process.env.LEMMA_CONTACT;
if (!CONTACT) {
  console.error('Imposta LEMMA_CONTACT con il contatto da dichiarare a Wikimedia (email dedicata). Esempio:\n  LEMMA_CONTACT=lemma@esempio.it node prototype/server.js');
  process.exit(1);
}
const UA = `LemmaPrototype/0.2 (${CONTACT}) personal magic-show prototype`;
const SESSION_TTL = 30 * 60 * 1000;
// Dominio "app" (vendita, calcolatrice, admin), separato dal dominio di copertura che vede lo spettatore.
// Senza APP_HOST (sviluppo in locale) tutto risponde sullo stesso indirizzo e la vendita è su /vendita.
const APP_HOST = String(process.env.APP_HOST || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const PRODUCT = process.env.PRODUCT_NAME || 'Lemma';
const SALES = {
  contact: process.env.SALES_CONTACT_URL || '#contatto',
  price: process.env.SALES_PRICE || '49 €',
  devicePrice: process.env.SALES_DEVICE_PRICE || '19 €',
};
// Sito di copertura, citato nella guida riservata: indirizzo pubblico e ricerca Google da far fare allo spettatore.
const COVER_URL = (process.env.COVER_URL || '').replace(/\/+$/, '');
const COVER_QUERY = process.env.COVER_QUERY || 'quanti articoli ci sono su Wikipedia';
const accounts = require('./accounts');
const i18n = require('./i18n');
const COVER_TITLE = 'Statistiche di Wikipedia';
const COVER_STYLE = (process.env.COVER_STYLE || 'stats').toLowerCase();
const PUB = path.join(__dirname, 'public');

// Notifiche push per il peek a schermo bloccato. Senza VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY le chiavi vengono
// generate a ogni avvio: funziona lo stesso (la calcolatrice si re-iscrive al pairing), ma conviene fissarle.
let vapid = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
const VAPID_EPHEMERAL = !vapid.publicKey || !vapid.privateKey;
if (VAPID_EPHEMERAL) vapid = webpush.generateVapidKeys();
const pusher = webpush.createSender({ ...vapid, subject: /^https?:/.test(CONTACT) ? CONTACT : 'mailto:' + CONTACT });

// Manda al telefono del mago solo le righe che servono al calcolo dell'uscita (il payload push è limitato a ~4 KB):
// prima e ultima riga intere, e le prime due righe di inizio/fine paragrafo con la sola parola utile.
function viewPayload(ev) {
  const L = ev.lines.filter((l) => l.w.length);
  const n = L.length;
  let ps = 0, pe = 0;
  const lines = [];
  L.forEach((l, i) => {
    const edge = i === 0 || i === n - 1;
    const keepPs = l.ps && ++ps <= 2, keepPe = l.pe && ++pe <= 2;
    if (edge) lines.push(l);
    else if (keepPs || keepPe) lines.push({ w: l.w.length > 1 ? [l.w[0], l.w[l.w.length - 1]] : l.w, ps: l.ps, pe: l.pe });
  });
  return JSON.stringify({ type: 'view', t: ev.t, lines });
}
// Solo servizi push reali (Chrome/Android, Firefox, Safari, Edge): il server non contatta altri indirizzi.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/;
// Al massimo una notifica ogni PUSH_GAP ms per sessione. Le schermate arrivate nel frattempo non si accumulano:
// allo scadere parte solo l'ultima. Se le righe utili non sono cambiate, non parte niente.
const PUSH_GAP = 3000;
function notifyPerformer(s, ev) {
  if (!s.pushSubs || !s.pushSubs.size) return;
  const payload = viewPayload(ev);
  if (Buffer.byteLength(payload) > 3800) return;
  s.pushNext = payload;
  if (s.pushTimer) return;
  s.pushTimer = setTimeout(() => {
    s.pushTimer = null;
    const p = s.pushNext;
    s.pushNext = null;
    const sig = p && JSON.stringify(JSON.parse(p).lines);
    if (!p || sig === s.pushSig || !sessions.has(s.code)) return;
    s.pushSig = sig;
    s.pushAt = Date.now();
    sendPush(s, p);
  }, Math.max(0, (s.pushAt || 0) + PUSH_GAP - Date.now()));
}
function sendPush(s, payload) {
  for (const [endpoint, sub] of s.pushSubs) {
    pusher.send(sub, payload).then((st) => {
      if (st === 404 || st === 410) s.pushSubs.delete(endpoint);
      else if (st >= 400) console.warn('Push rifiutato dal servizio:', st);
    }).catch((e) => console.warn('Push non inviato:', e.message));
  }
}

// ---------- Sessioni ----------
// code (6 cifre) -> { code, created, lastSeen, events[], performers:Set<res>, spectators:Set<res>, connected }
const sessions = new Map();

function newCode() {
  let c;
  do c = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  while (sessions.has(c));
  return c;
}
// Cifra di controllo pesata (1,3,1,3...) per intercettare errori di battitura e scambi.
function checkDigit(s) {
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}
// Numero mostrato: "6" + codice (6 cifre) + controllo = 8 cifre, es. 61.234.567
function encode(code) { const d = '6' + code; return d + checkDigit(d); }
function decode(num) {
  const d = String(num).replace(/\D/g, '');
  if (d.length !== 8 || d[0] !== '6') return null;
  if (checkDigit(d.slice(0, 7)) !== d[7]) return null;
  return d.slice(1, 7);
}
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function getSession(code) {
  const s = code && sessions.get(code);
  if (!s) return null;
  if (Date.now() - s.lastSeen > SESSION_TTL) { closeSession(s); return null; }
  return s;
}
function closeSession(s) {
  clearTimeout(s.pushTimer);
  for (const r of [...s.performers, ...s.spectators]) try { r.end(); } catch {}
  sessions.delete(s.code);
}
setInterval(() => { for (const s of sessions.values()) getSession(s.code); }, 60_000).unref();

function sse(res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  res.on('close', () => clearInterval(ping));
}
const push = (res, obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

function emit(s, ev) {
  ev.t = Date.now();
  s.events.push(ev);
  if (s.events.length > 300) s.events.shift();
  for (const r of s.performers) push(r, ev);
}

// ---------- Utility HTTP ----------
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function send(res, status, body, type = 'text/html; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(body);
}
const json = (res, obj, status = 200) => send(res, status, JSON.stringify(obj), 'application/json');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tpl = (file) => fs.readFileSync(path.join(PUB, file), 'utf8');
function render(file, vars) {
  return tpl(file).replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : ''));
}
function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}
// Tutte le richieste a Wikimedia passano da qui: UA onesto, massimo ~8 richieste al secondo,
// pausa automatica se Wikimedia risponde 429.
let nextSlot = 0, pausedUntil = 0;
async function wiki(pathname) {
  const now = Date.now();
  if (now < pausedUntil) return new Response('', { status: 429 });
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 125;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const r = await fetch(WIKI + pathname, { headers: { 'user-agent': UA } });
  if (r.status === 429) {
    pausedUntil = Date.now() + 60_000;
    console.warn('Wikimedia ha risposto 429: pausa di 60 s');
  } else if (r.status === 403) {
    console.warn('Wikimedia ha risposto 403 su', pathname);
  }
  return r;
}
// Cache semplice in memoria.
function cached(map, key, ttl, max = 300) {
  const hit = map.get(key);
  return hit && Date.now() - hit.t < ttl ? hit.v : undefined;
}
function store(map, key, v, max = 300) {
  map.set(key, { t: Date.now(), v });
  if (map.size > max) map.delete(map.keys().next().value);
  return v;
}
// Numero reale di voci dell'edizione configurata, per il testo indicizzabile del sito di copertura.
// Cache di 6 ore; se Wikimedia non risponde si usa l'ultimo valore noto (o una frase senza numero).
let liveArticles = { t: 0, n: null };
async function articleCount() {
  if (Date.now() - liveArticles.t < 6 * 3600 * 1000) return liveArticles.n;
  liveArticles.t = Date.now();
  try {
    const r = await wiki('/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json');
    const n = r.ok && (await r.json()).query.statistics.articles;
    if (Number.isFinite(n)) liveArticles.n = n;
  } catch {}
  return liveArticles.n;
}
// Indirizzo pubblico del sito (per canonical, sitemap e link nei messaggi).
// Sul dominio di vendita vale sempre APP_HOST; PUBLIC_URL riguarda solo il sito di copertura.
function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https';
  if (APP_HOST && hostOf(req) === APP_HOST) return `${proto}://${APP_HOST}`;
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const scheme = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${scheme}://${String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').replace(/[^\w.:-]/g, '')}`;
}
const NOINDEX = { 'x-robots-tag': 'noindex, nofollow' };

const summaryCache = new Map();
async function summary(title) {
  const key = title.replace(/ /g, '_');
  const hit = cached(summaryCache, key, 30 * 60 * 1000);
  if (hit !== undefined) return hit;
  try {
    const r = await wiki('/api/rest_v1/page/summary/' + encodeURIComponent(key));
    return store(summaryCache, key, r.ok ? await r.json() : null);
  } catch { return null; }
}

// ---------- Pagine spettatore: skin Minerva locale + contenuti dalle API REST ----------
// Nessuna pagina HTML né CSS viene scaricata da Wikipedia a ogni visita: la skin è una copia locale
// (scripts/vendor-skin.js, eseguito una volta), i contenuti arrivano dall'API REST ufficiale.
const TEMPLATE_FILE = path.join(PUB, 'vendor', 'template.html');
const HOST_RE = new RegExp(`(?:https?:)?//${LANG}\\.(?:m\\.)?wikipedia\\.org(?=/)`, 'g');

// Pagine che non vanno mai servite dalla copia: login, registrazione, modifica, preferenze.
// Lo spettatore viene mandato sulla vera Wikipedia, dove non raccogliamo nulla.
const BLOCK_TITLE = /^(Speciale|Special):(Entra|CreaUtenza|UserLogin|CreateAccount|UserLogout|Esci|Preferenze|Preferences|OpzioniMobile|MobileOptions|Notifiche|Notifications|OsservatiSpeciali|Watchlist|ConfermaEmail|CambiaCredenziali|ChangeCredentials|ResetPassword|ReimpostaPassword|BotPasswords)/i;
const BLOCK_ACTION = /^(edit|submit|watch|unwatch|purge|delete|protect|rollback)$/i;

function shouldGoReal(url) {
  const title = url.pathname.startsWith('/wiki/') ? decodeURIComponent(url.pathname.slice(6)) : url.searchParams.get('title') || '';
  return BLOCK_TITLE.test(title) || BLOCK_ACTION.test(url.searchParams.get('action') || '') || url.searchParams.has('veaction');
}

const SPECTATOR_JS = () => fs.readFileSync(path.join(PUB, 'spectator.js'), 'utf8');
const SPECTATOR_CSS = () => fs.readFileSync(path.join(PUB, 'spectator.css'), 'utf8');

function fmtDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const day = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' });
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  return `Ultima modifica il ${day} alle ${time}`;
}

// Riempie il template Minerva. Tutti i valori sono già sicuri per l'HTML.
function page({ key, titleText, titleHtml, description, content, lastmod, status = 200 }) {
  const cfg = `<script>window.__lm=${JSON.stringify({ wiki: WIKI, main: MAIN_PAGE, key })};</script>`;
  const vars = {
    KEY: esc(key),
    TITLE_TEXT: esc(titleText),
    TITLE_HTML: titleHtml,
    TAGLINE: description ? `<div class="tagline">${esc(description)}</div>` : '',
    CONTENT: content,
    LASTMOD: esc(lastmod || ''),
    HEAD_EXTRA: `<style>${SPECTATOR_CSS()}</style>`,
    BODY_EXTRA: `${cfg}<script>${SPECTATOR_JS()}</script>`,
  };
  // Sostituzione in un solo passaggio: il contenuto dell'articolo non viene mai reinterpretato.
  const html = fs.readFileSync(TEMPLATE_FILE, 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : ''));
  return { status, html };
}

// HTML Parsoid dell'API REST -> contenuto pronto per il template.
function cleanParsoid(raw) {
  let body = (raw.match(/<body[^>]*>([\s\S]*)<\/body>/) || [])[1] || '';
  body = body
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<link[^>]*>/gi, '')
    .replace(/\s(?:data-mw|data-parsoid|about)='[^']*'/g, '')
    .replace(/\s(?:data-mw|data-parsoid|about)="[^"]*"/g, '')
    .replace(/href="\.\/([^"]*)"/g, 'href="/wiki/$1"')
    .replace(HOST_RE, '')
    .replace(/(["'\s,])\/\/(thumb|upload|maps)\.wikimedia\.org/g, '$1https://$2.wikimedia.org');
  return `<div class="mw-content-ltr mw-parser-output" lang="${LANG}" dir="ltr">${body}</div>`;
}

const articleCache = new Map();
// Restituisce null se Wikimedia non risponde come previsto: in quel caso lo spettatore va sulla Wikipedia vera.
async function articlePage(title) {
  const key = title.replace(/ /g, '_');
  let a = cached(articleCache, key, 30 * 60 * 1000);
  if (a === undefined) {
    const r = await wiki('/api/rest_v1/page/html/' + encodeURIComponent(key) + '?redirect=true');
    if (r.status === 404) a = { missing: true };
    else if (!r.ok) return null;
    else {
      const raw = await r.text();
      const titleText = ((raw.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || key.replace(/_/g, ' ')).replace(/<[^>]+>/g, '');
      const modified = (raw.match(/<meta property="dc:modified" content="([^"]+)"/) || [])[1];
      a = { titleText, modified, content: cleanParsoid(raw) };
    }
    store(articleCache, key, a, 100);
  }
  if (a.missing) {
    const t = key.replace(/_/g, ' ');
    return page({
      key, titleText: t, titleHtml: esc(t), status: 404,
      content: `<div class="mw-content-ltr mw-parser-output"><p>Questa pagina non esiste. Puoi <a href="/w/index.php?search=${encodeURIComponent(t)}&amp;title=Speciale:Ricerca&amp;fulltext=1">cercare il titolo di questa pagina</a> in altre pagine.</p></div>`,
    });
  }
  const s = key === MAIN_PAGE ? null : await summary(a.titleText);
  return page({
    key: a.titleText.replace(/ /g, '_'),
    titleText: a.titleText,
    titleHtml: esc(a.titleText),
    description: s && s.description,
    content: a.content,
    lastmod: fmtDate(a.modified),
  });
}

// Pagina di copertura nello stile di Wikipedia: il primo numero contiene il codice di sessione.
// Testi originali. Il secondo numero (612) serve solo come copertura per la moltiplicazione.
function coverPage(total) {
  const today = fmtDate(new Date(Date.now() - 3 * 3600 * 1000).toISOString());
  const content = `<div class="mw-content-ltr mw-parser-output" lang="${LANG}" dir="ltr">
<section data-mw-section-id="0">
<p>Le <b>statistiche di Wikipedia</b> riassumono le dimensioni dell'enciclopedia libera. I dati comprendono tutte le edizioni linguistiche e vengono aggiornati ogni giorno.</p>
<table class="wikitable" style="width:100%">
<tbody>
<tr><th style="text-align:left">Pagine totali (tutte le lingue)</th><td style="text-align:right"><b>${total}</b></td></tr>
<tr><th style="text-align:left">Parole in media per voce</th><td style="text-align:right"><b>612</b></td></tr>
<tr><th style="text-align:left">Edizioni linguistiche attive</th><td style="text-align:right">340</td></tr>
<tr><th style="text-align:left">On line dal</th><td style="text-align:right">15 gennaio 2001</td></tr>
</tbody>
</table>
<p>Moltiplicando le pagine totali per le parole medie di una voce si ottiene una stima, molto approssimata, di quante parole contiene l'intera Wikipedia.</p>
</section>
<section data-mw-section-id="1"><div class="mw-heading mw-heading2"><h2 id="Come_vengono_contate">Come vengono contate</h2></div>
<p>Il totale comprende le voci enciclopediche e le pagine di servizio di ogni edizione. Il valore cambia di continuo, perché ogni minuto vengono create e modificate centinaia di pagine.</p>
</section>
<section data-mw-section-id="2"><div class="mw-heading mw-heading2"><h2 id="Parole_per_voce">Parole per voce</h2></div>
<p>La media delle parole è calcolata sulle sole voci enciclopediche. Le voci più lunghe superano le diecimila parole, mentre gli abbozzi ne contano poche decine.</p>
</section>
</div>`;
  return page({
    key: COVER_TITLE.replace(/ /g, '_'),
    titleText: COVER_TITLE,
    titleHtml: esc(COVER_TITLE),
    description: "dati sulle dimensioni dell'enciclopedia",
    content,
    lastmod: today,
  });
}

// Pagina dei risultati di ricerca (Speciale:Ricerca) costruita dall'API REST.
async function searchPage(q) {
  const r = await wiki('/w/rest.php/v1/search/page?limit=20&q=' + encodeURIComponent(q));
  if (!r.ok) return null;
  const d = await r.json();
  const items = (d.pages || []).map((p) => {
    // Solo <span class="searchmatch"> sopravvive, senza altri attributi.
    const ex = String(p.excerpt || '').replace(/<(?!\/?span\b)[^>]*>/g, '').replace(/<span\b[^>]*>/g, '<span class="searchmatch">');
    return `<li class="mw-search-result"><div class="mw-search-result-heading"><a href="/wiki/${encodeURIComponent(p.key)}">${esc(p.title)}</a></div><div class="searchresult">${ex}…</div></li>`;
  }).join('');
  return page({
    key: 'Speciale:Ricerca',
    titleText: 'Risultati della ricerca',
    titleHtml: 'Risultati della ricerca',
    content: `<div class="mw-content-ltr mw-parser-output"><div class="searchresults">${items ? `<ul class="mw-search-results">${items}</ul>` : `<p class="mw-search-nonefound">Non ci sono risultati corrispondenti alla ricerca.</p>`}</div></div>`,
  });
}

// ---------- Router ----------
// ---------- Dominio app: vendita, calcolatrice, admin ----------
function hostOf(req) {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
}
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https';
function cookie(req, name, value, maxAgeSec, sameSite = 'Lax') {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSec}; SameSite=${sameSite}; HttpOnly${isHttps(req) ? '; Secure' : ''}`;
}
// Le POST JSON accettano solo content-type JSON dallo stesso sito (con i cookie SameSite basta contro il CSRF).
const jsonPost = (req) => req.method === 'POST' && /^application\/json/.test(req.headers['content-type'] || '');
const PWA_FILES = { 'manifest.webmanifest': 'application/manifest+json', 'sw.js': 'text/javascript', 'icon-192.png': 'image/png', 'icon-512.png': 'image/png', 'icon-maskable.png': 'image/png', 'apple-touch-icon.png': 'image/png', 'force.js': 'text/javascript' };
const PERFORMER_API = ['/api/pair', '/api/peek-stream', '/api/redirect', '/api/push-key', '/api/push-sub', '/api/push-unsub'];

function pageVars(req) {
  return { PRODUCT: esc(PRODUCT), INITIAL: esc(PRODUCT.slice(0, 1).toUpperCase()), BASE: esc(baseUrl(req)), CONTACT_URL: esc(SALES.contact), YEAR: String(new Date().getFullYear()) };
}
// Valori grezzi: i18n.render fa l'escape dopo averli inseriti nel testo.
const salesParams = { product: PRODUCT, price: SALES.price, devicePrice: SALES.devicePrice };

// "Android · Chrome" a partire dallo user agent, per l'area personale.
function deviceLabel(ua) {
  ua = String(ua || '');
  const os = /Android/.test(ua) ? 'Android' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, br].filter(Boolean).join(' · ') || '—';
}

// Login: per l'area personale controlla solo le credenziali; per la calcolatrice attiva anche il dispositivo.
function sendLogin(req, res, url, ck, next) {
  const mode = next.startsWith('/area') ? 'area' : 'app';
  const vars = { ...pageVars(req), NEXT: JSON.stringify(next), MODE: JSON.stringify(mode) };
  const html = mode === 'area' ? tpl('login.html').replace('{{t:login.device}}', '{{t:login.areaNote}}') : tpl('login.html');
  send(res, 200, i18n.render(html, i18n.pick(url, ck, req), vars, salesParams), undefined, { 'x-lm-login': '1' });
}

// Ritorna true se la richiesta è stata gestita.
async function handleApp(req, res, url, p, ck) {
  // Pagina di vendita.
  if ((APP_HOST && p === '/') || p === '/vendita') {
    const lang = i18n.pick(url, ck, req);
    const extra = url.searchParams.get('lang') ? { 'set-cookie': cookie(req, 'lang', lang, 365 * 86400) } : {};
    send(res, 200, i18n.render(tpl('sales.html'), lang, pageVars(req), salesParams), undefined, extra);
    return true;
  }
  if (APP_HOST && p === '/robots.txt') {
    send(res, 200, `User-agent: *\nAllow: /$\nDisallow: /app/\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${baseUrl(req)}/sitemap.xml\n`, 'text/plain; charset=utf-8');
    return true;
  }
  if (APP_HOST && p === '/sitemap.xml') {
    send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(baseUrl(req))}/</loc></url></urlset>\n`, 'application/xml; charset=utf-8');
    return true;
  }

  if (p === '/assets/site.css') {
    send(res, 200, tpl('assets/site.css'), 'text/css; charset=utf-8', { 'cache-control': 'public, max-age=3600' });
    return true;
  }
  // Font della pagina di vendita (ospitati qui: nessuna richiesta a servizi esterni).
  if (/^\/assets\/fonts\/[\w-]+\.woff2$/.test(p)) {
    const f = path.join(PUB, p);
    if (!fs.existsSync(f)) return false;
    send(res, 200, fs.readFileSync(f), 'font/woff2', { 'cache-control': 'public, max-age=31536000, immutable' });
    return true;
  }

  // ---- Calcolatrice (PWA) ----
  if (p === '/app') { send(res, 301, '', undefined, { location: '/app/' }); return true; }
  if (p === '/app/') {
    if (accounts.authenticate(ck.lms)) send(res, 200, tpl('performer.html'));
    else sendLogin(req, res, url, ck, '/app/');
    return true;
  }
  // Area personale e guida al metodo: solo per chi ha fatto l'accesso.
  if (p === '/area' || p === '/area/guida') { send(res, 301, '', undefined, { location: p + '/' }); return true; }
  if (p === '/area/' || p === '/area/guida/') {
    // Vale l'accesso dell'area (cookie lma) oppure quello della calcolatrice su questo telefono.
    const acct = accounts.authArea(ck.lma) || accounts.authenticate(ck.lms);
    if (!acct) { sendLogin(req, res, url, ck, p); return true; }
    const lang = i18n.pick(url, ck, req);
    const name = acct.name || acct.user;
    const current = accounts.activeDevice(acct, ck.lms);
    const used = acct.devices.length;
    const params = { ...salesParams, name, used, max: acct.maxDevices };
    // Pulsanti "Apri la calcolatrice": se questo browser non è ancora attivato chiedono conferma.
    const activate = tpl('activate.html').replace('{{ACT_STATE}}', current ? 'active' : used >= acct.maxDevices ? 'full' : 'free');
    if (p === '/area/guida/') {
      const base = baseUrl(req);
      const cover = COVER_URL || (APP_HOST ? '' : base);
      const guideVars = {
        APP_URL: esc(base + '/app/'),
        COVER_URL: esc(cover || '#'),
        COVER_HOST: esc(cover.replace(/^https?:\/\//, '') || '[imposta COVER_URL]'),
        COVER_QUERY: esc(COVER_QUERY),
        CONTACT_URL: esc(SALES.contact),
      };
      const gf = path.join(__dirname, 'guide', lang + '.html');
      const guide = fs.readFileSync(fs.existsSync(gf) ? gf : path.join(__dirname, 'guide', i18n.DEFAULT + '.html'), 'utf8')
        .replace(/\{\{(\w+)\}\}/g, (_, k) => (k in guideVars ? guideVars[k] : ''));
      send(res, 200, i18n.render(tpl('guide.html').replace('{{ACTIVATE}}', activate), lang, { ...pageVars(req), GUIDE: guide }, params));
      return true;
    }
    const t = (k, x) => esc(i18n.t(lang, k, { ...params, ...x }));
    const date = (ms) => new Date(ms).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
    const devices = acct.devices.map((d) => `<div class="dev">
          <span class="ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3" stroke-linecap="round"/></svg></span>
          <div><b>${esc(deviceLabel(d.ua))}</b><span>${t('area.device.added', { date: date(d.added) })}${d.id === current ? ' · ' + t('area.device.this') : ''}</span></div>
          <span class="on">${t('area.device.active')}</span>
        </div>`).join('\n        ') || `<p class="mute">${t('area.device.none')}</p>`;
    const vars = {
      ...pageVars(req),
      NAME: esc(name),
      AVATAR: esc((Array.from(name.trim())[0] || '?').toUpperCase()),
      BADGE: acct.maxDevices === 1 ? t('area.badge.one') : t('area.badge.many', { max: acct.maxDevices }),
      DEVICES: devices,
    };
    const html = tpl('area.html').replace('{{ACTIVATE}}', activate).replace('{{t:area.lead}}', current ? '{{t:area.lead}}' : '{{t:area.leadNew}}');
    send(res, 200, i18n.render(html, lang, vars, params));
    return true;
  }
  if (p === '/api/auth/logout' && req.method === 'POST') {
    // Esce solo da questo browser: il dispositivo resta registrato e può rientrare senza occupare un posto.
    send(res, 303, '', undefined, { location: '/area/', 'set-cookie': [cookie(req, 'lma', '', 0), cookie(req, 'lms', '', 0)] });
    return true;
  }
  if (p.startsWith('/app/') && PWA_FILES[p.slice(5)]) {
    const f = p.slice(5);
    send(res, 200, fs.readFileSync(path.join(PUB, 'pwa', f)), PWA_FILES[f], f === 'sw.js' ? { 'service-worker-allowed': '/app/' } : {});
    return true;
  }
  if (p === '/api/auth/login') {
    if (!jsonPost(req)) { send(res, 405, ''); return true; }
    const body = await readBody(req);
    const bind = body.mode !== 'area';
    const r = accounts.login({ user: body.user, pass: body.pass, newPass: body.newPass, deviceCookie: ck.lmd, ua: req.headers['user-agent'], ip: clientIp(req), bind });
    if (!r.ok) { json(res, { ok: false, error: r.error }); return true; }
    const set = [cookie(req, 'lma', accounts.areaToken(r.account), 30 * 86400)];
    if (bind) set.push(cookie(req, 'lms', accounts.loginToken(r.account.id, r.device.id), 180 * 86400));
    if (r.newDeviceCookie) set.push(cookie(req, 'lmd', r.newDeviceCookie, 400 * 86400));
    send(res, 200, JSON.stringify({ ok: true }), 'application/json', { 'set-cookie': set });
    return true;
  }

  // ---- Pannello admin ----
  if (p === '/admin') { send(res, 301, '', undefined, { location: '/admin/' }); return true; }
  if (p === '/admin/' || p.startsWith('/api/admin/')) {
    if (!ADMIN_KEY) { send(res, 404, 'Not found', 'text/plain'); return true; }
    if (p === '/admin/') {
      send(res, 200, render('admin.html', {
        PRODUCT: esc(PRODUCT),
        PRODUCT_JSON: JSON.stringify(PRODUCT).replace(/</g, '\\u003c'),
        APP_URL: JSON.stringify(baseUrl(req) + '/app/').replace(/</g, '\\u003c'),
      }), undefined, { 'content-security-policy': "frame-ancestors 'none'" });
      return true;
    }
    if (!jsonPost(req)) { send(res, 405, ''); return true; }
    const body = await readBody(req);
    if (p === '/api/admin/login') {
      const ip = 'admin:' + clientIp(req);
      if (accounts.limited(ip)) { json(res, { ok: false, error: 'Troppi tentativi, riprova tra 15 minuti.' }); return true; }
      if (!accounts.same(body.key || '', ADMIN_KEY)) { accounts.fail(ip); json(res, { ok: false }); return true; }
      send(res, 200, JSON.stringify({ ok: true }), 'application/json', { 'set-cookie': cookie(req, 'lmadm', accounts.adminToken(), 12 * 3600, 'Strict') });
      return true;
    }
    if (p === '/api/admin/logout') { send(res, 200, '{"ok":true}', 'application/json', { 'set-cookie': cookie(req, 'lmadm', '', 0, 'Strict') }); return true; }
    if (!accounts.adminOk(ck.lmadm)) { json(res, { error: 'auth' }, 401); return true; }
    const A = accounts.admin;
    const out = {
      '/api/admin/list': () => ({ accounts: A.list() }),
      '/api/admin/create': () => A.create(body),
      '/api/admin/update': () => A.update(String(body.id), body),
      '/api/admin/password': () => A.resetPassword(String(body.id)),
      '/api/admin/unbind': () => A.removeDevice(String(body.id), body.device ? String(body.device) : null),
      '/api/admin/delete': () => A.remove(String(body.id)),
    }[p];
    if (!out) { send(res, 404, ''); return true; }
    json(res, out());
    return true;
  }

  // ---- API del mago: servono login e dispositivo autorizzato; ogni mago vede solo gli spettatori che ha collegato lui ----
  if (!PERFORMER_API.includes(p)) return false;
  const acct = accounts.authenticate(ck.lms);
  if (!acct) { send(res, 401, '', 'text/plain'); return true; }
  const mine = (code) => { const s = getSession(code); return s && s.owner === acct.id ? s : null; };

  if (p === '/api/pair') {
    const code = decode(url.searchParams.get('n') || '');
    const s = getSession(code);
    if (!s || (s.owner && s.owner !== acct.id)) { json(res, { ok: false }); return true; }
    s.owner = acct.id;
    s.paired = true;
    json(res, { ok: true, code });
    return true;
  }
  if (p === '/api/peek-stream') {
    const s = mine(url.searchParams.get('code'));
    if (!s) { send(res, 404, ''); return true; }
    sse(res);
    for (const ev of s.events) push(res, ev); // replay: si vede anche ciò che è successo prima del pairing
    s.performers.add(res);
    res.on('close', () => s.performers.delete(res));
    return true;
  }
  // Iscrizione push della calcolatrice, legata alla sessione corrente.
  if (p === '/api/push-key') { json(res, { key: pusher.publicKey }); return true; }
  if ((p === '/api/push-sub' || p === '/api/push-unsub') && req.method === 'POST') {
    const s = mine(url.searchParams.get('code'));
    const body = await readBody(req);
    if (!s) { json(res, { ok: false }); return true; }
    const endpoint = String(body.endpoint || '');
    let h = '';
    try { h = new URL(endpoint).protocol === 'https:' ? new URL(endpoint).hostname : ''; } catch {}
    if (!PUSH_HOSTS.test(h)) { json(res, { ok: false }); return true; }
    s.pushSubs = s.pushSubs || new Map();
    if (p === '/api/push-unsub') { s.pushSubs.delete(endpoint); json(res, { ok: true }); return true; }
    const keys = body.keys || {};
    if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') { json(res, { ok: false }); return true; }
    if (s.pushSubs.size >= 3 && !s.pushSubs.has(endpoint)) s.pushSubs.delete(s.pushSubs.keys().next().value);
    s.pushSubs.set(endpoint, { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
    json(res, { ok: true });
    return true;
  }
  if (p === '/api/redirect' && req.method === 'POST') {
    const s = mine(url.searchParams.get('code'));
    if (!s) { json(res, { ok: false }); return true; }
    const target = url.searchParams.get('target') === 'home' ? 'home' : 'current';
    for (const r of s.spectators) push(r, { type: 'redirect', target });
    emit(s, { type: 'redirect.sent', target });
    json(res, { ok: true, spectators: s.spectators.size });
    return true;
  }
  send(res, 405, '');
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    const ck = cookies(req);
    // Solo le home (copertura e vendita) sono indicizzabili: copia di Wikipedia, calcolatrice, admin e API mai.
    if (!['/', '/robots.txt', '/sitemap.xml'].includes(p)) res.setHeader('x-robots-tag', 'noindex, nofollow');
    if (p === '/healthz') return send(res, 200, 'ok', 'text/plain');
    const host = hostOf(req);
    const onApp = !APP_HOST || host === APP_HOST;
    const onCover = !APP_HOST || host !== APP_HOST;
    if (onApp && (await handleApp(req, res, url, p, ck))) return;
    if (!onCover) return send(res, 404, 'Not found', 'text/plain');

    // Sito di copertura: crea (o riusa) la sessione e mostra il numero-codice.
    if (p === '/' && req.method === 'GET') {
      let s = getSession(ck.lm);
      if (!s) {
        const code = newCode();
        s = { code, created: Date.now(), lastSeen: Date.now(), events: [], performers: new Set(), spectators: new Set(), connected: false };
        sessions.set(code, s);
      }
      s.lastSeen = Date.now();
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      // COVER_STYLE=stats (default): sito di statistiche indipendente con link "Visita Wikipedia".
      // COVER_STYLE=wiki: pagina "Statistiche di Wikipedia" nella grafica di Wikipedia.
      const wikiStyle = COVER_STYLE === 'wiki' && fs.existsSync(TEMPLATE_FILE);
      let html;
      if (wikiStyle) html = coverPage(fmt(encode(s.code))).html;
      else {
        const n = await articleCount();
        const answer = n
          ? `Secondo le statistiche ufficiali di Wikimedia, oggi Wikipedia in ${LANG === 'it' ? 'italiano' : 'lingua ' + LANG} conta ${fmt(n)} articoli. Il numero cresce ogni giorno con le nuove voci create dagli utenti.`
          : 'Il numero di articoli di Wikipedia cresce ogni giorno con le nuove voci create dagli utenti; le statistiche ufficiali sono pubblicate da Wikimedia.';
        const base = baseUrl(req);
        const ld = {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'WebSite', name: 'Enciclometro', url: base + '/', inLanguage: 'it' },
            { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Quanti articoli ci sono su Wikipedia?', acceptedAnswer: { '@type': 'Answer', text: answer } }] },
          ],
        };
        html = render('cover.html', {
          TOTAL: fmt(encode(s.code)),
          WIKI_LINK: '/wiki/' + MAIN_PAGE,
          BASE: esc(base),
          ARTICLES_LINE: esc(answer),
          JSONLD: JSON.stringify(ld).replace(/</g, '\\u003c'),
        });
      }
      return send(res, 200, html, undefined, {
        'set-cookie': `lm=${s.code}; Path=/; Max-Age=${SESSION_TTL / 1000}; SameSite=Lax; HttpOnly${secure}`,
        // La copertura in grafica Wikipedia non va mai indicizzata: Google la tratterebbe come sito ingannevole.
        ...(wikiStyle ? NOINDEX : {}),
      });
    }
    if (p === '/robots.txt') {
      return send(res, 200, `User-agent: *\nAllow: /$\nDisallow: /wiki/\nDisallow: /w/\nDisallow: /api/\n\nSitemap: ${baseUrl(req)}/sitemap.xml\n`, 'text/plain; charset=utf-8');
    }
    if (p === '/sitemap.xml') {
      const day = new Date().toISOString().slice(0, 10);
      return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(baseUrl(req))}/</loc><lastmod>${day}</lastmod><changefreq>daily</changefreq></url></urlset>\n`, 'application/xml; charset=utf-8');
    }

    // Pagina spettatore: copia fedele della Wikipedia vera.
    if (p === '/wiki' || p === '/wiki/') return send(res, 302, '', undefined, { location: '/wiki/' + MAIN_PAGE });
    if (p.startsWith('/wiki/') || p === '/w/index.php') {
      const s = getSession(ck.lm);
      // Nessuna sessione, mago non collegato, richieste non GET o pagine sensibili: si va sulla vera Wikipedia.
      if (!s || !s.paired || req.method !== 'GET' || shouldGoReal(url)) {
        return send(res, req.method === 'GET' ? 302 : 303, '', undefined, { location: WIKI + p + url.search });
      }
      s.lastSeen = Date.now();
      const realHere = WIKI + p + url.search;
      if (!fs.existsSync(TEMPLATE_FILE)) return send(res, 302, '', undefined, { location: realHere });

      let out = null;
      if (p === '/w/index.php') {
        const q = url.searchParams.get('search') || '';
        out = q.trim() ? await searchPage(q) : null;
      } else {
        const title = decodeURIComponent(p.slice(6));
        if (/^(Speciale|Special):(PaginaCasuale|Random)/i.test(title)) {
          const r = await wiki('/api/rest_v1/page/random/title');
          const d = r.ok ? await r.json() : null;
          const t = d && d.items && d.items[0] && d.items[0].title;
          if (t) return send(res, 302, '', undefined, { location: '/wiki/' + encodeURIComponent(t) });
        } else if (/^(Speciale|Special):/i.test(title)) {
          out = null; // altre pagine speciali: Wikipedia vera
        } else {
          out = await articlePage(title);
        }
      }
      // Paracadute: se Wikimedia non risponde come previsto, lo spettatore finisce sulla pagina vera.
      if (!out) return send(res, 302, '', undefined, { location: realHere });
      return send(res, out.status, out.html);
    }

    // Suggerimenti di ricerca reali (proxy).
    if (p === '/api/search') {
      const q = url.searchParams.get('q') || '';
      if (!q.trim()) return json(res, { pages: [] });
      const r = await wiki('/w/rest.php/v1/search/title?limit=10&q=' + encodeURIComponent(q));
      const d = r.ok ? await r.json() : { pages: [] };
      return json(res, {
        pages: (d.pages || []).map((x) => ({
          title: x.title,
          key: x.key,
          description: x.description || '',
          thumb: x.thumbnail && x.thumbnail.url ? 'https:' + x.thumbnail.url.replace(/^https?:/, '') : null,
        })),
      });
    }

    // Eventi dallo spettatore.
    if (p === '/api/event' && req.method === 'POST') {
      const s = getSession(ck.lm);
      const body = await readBody(req);
      if (!s) return json(res, { ok: false });
      s.lastSeen = Date.now();
      if (!s.connected) {
        s.connected = true;
        emit(s, { type: 'connect', ua: String(req.headers['user-agent'] || '').slice(0, 200) });
      }
      const type = String(body.type || '').slice(0, 40);
      const ev = { type };
      for (const k of ['q', 'title', 'section', 'word', 'context', 'chosen']) if (body[k] != null) ev[k] = String(body[k]).slice(0, 500);
      // Force F5: righe visibili sullo schermo dello spettatore.
      if (type === 'view.stop' && Array.isArray(body.lines)) {
        ev.lines = body.lines.slice(0, 40).map((l) => ({
          w: (Array.isArray(l && l.w) ? l.w : []).slice(0, 40).map((x) => String(x).slice(0, 40)),
          ps: !!(l && l.ps),
          pe: !!(l && l.pe),
        }));
      }
      if (type === 'article.open' && ev.title) {
        const d = await summary(ev.title);
        if (d) {
          ev.extract = d.extract;
          ev.description = d.description;
          ev.image = d.thumbnail && d.thumbnail.source;
        }
      }
      emit(s, ev);
      if (type === 'view.stop' && ev.lines) notifyPerformer(s, ev);
      return json(res, { ok: true });
    }

    // Canale comandi verso lo spettatore (redirect).
    if (p === '/api/spectator-stream') {
      const s = getSession(ck.lm);
      if (!s) return send(res, 204, '');
      sse(res);
      s.spectators.add(res);
      res.on('close', () => s.spectators.delete(res));
      return;
    }

    // File statici.
    const file = path.join(PUB, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    // Solo le risorse della skin di Wikipedia, e solo sul dominio di copertura.
    if (onCover && /^\/(static|w|vendor)\//.test(p) && !/\.html?$/i.test(p) && file.startsWith(PUB) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      if (/\.(html|js)$/.test(file) && file.includes(`${path.sep}vendor${path.sep}`)) return send(res, 404, 'Not found', 'text/plain');
      const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff' };
      return send(res, 200, fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream');
    }
    send(res, 404, 'Not found', 'text/plain');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, 'Errore', 'text/plain');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`Lemma prototipo in ascolto su :${PORT}`);
  for (const ip of ips) {
    console.log(`  Spettatore (sito copertura): http://${ip}:${PORT}/`);
    console.log(`  Calcolatrice del mago:       http://${ip}:${PORT}/app/`);
    console.log(`  Pagina di vendita:           http://${ip}:${PORT}/vendita`);
    console.log(`  Pannello admin:              http://${ip}:${PORT}/admin/`);
  }
  if (APP_HOST) console.log(`Dominio app (vendita, calcolatrice, admin): ${APP_HOST}. Tutti gli altri domini servono la copertura.`);
  else console.warn('Nota: APP_HOST non impostata, vendita e calcolatrice rispondono sullo stesso dominio della copertura. In produzione usa un dominio separato.');
  if (VAPID_EPHEMERAL) console.warn('Nota: VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY non impostate, chiavi push generate per questo avvio (genera chiavi fisse con: node webpush.js).');
  if (!ADMIN_KEY) console.warn('Nota: ADMIN_KEY non impostata, il pannello admin è disattivato.');
  console.log(`Account salvati in ${accounts.DATA_DIR}`);
});
