// Service worker della PWA "Calcolatrice".
// Tiene in cache solo l'interfaccia (così l'app si apre anche senza rete come una calcolatrice normale).
// Le chiamate /api/ non passano mai dalla cache.
importScripts('force.js');

const CACHE = 'calc-v4';
const DATA = 'lm-data'; // parole force ed effetto attivo salvati dalla calcolatrice: non va mai cancellata
const SHELL = ['./', 'force.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Rete prima (per avere sempre l'ultima versione), cache se offline.
  e.respondWith(
    fetch(e.request)
      .then((r) => { if (r.ok && !r.headers.get('x-lm-login')) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// ---------- Peek a schermo bloccato ----------
// Il server manda le righe visibili sullo schermo dello spettatore; qui si calcola parola force + istruzione
// con le parole salvate sul telefono, e si mostra una notifica (visibile su schermata di blocco e AOD).
async function forceWords() {
  try {
    const r = await (await caches.open(DATA)).match('force');
    return r ? self.lemmaForce.parseWords(await r.text()) : [];
  } catch { return []; }
}

async function savedMode() {
  try {
    const r = await (await caches.open(DATA)).match('mode');
    return r ? (await r.text()).trim() : '0';
  } catch { return '0'; }
}

async function moabtState() {
  try {
    const c = await caches.open(DATA);
    const on = await c.match('moabt');
    if (!on || (await on.text()) !== '1') return null;
    const w = await c.match('moabtWords');
    return w ? JSON.parse(await w.text()) : self.lemmaForce.DEFAULT_MOABT;
  } catch { return null; }
}

async function onPush(e) {
  let d = null;
  try { d = e.data && e.data.json(); } catch {}
  if (!d || d.type !== 'view') return;
  // Calcolatrice aperta e visibile: il peek è già sullo schermo, niente notifica.
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (wins.some((c) => c.visibilityState === 'visible')) return;

  // Notifica solo con l'effetto di forzatura attivo (tasto % a display vuoto, due puntini).
  if ((await savedMode()) !== '2') return;
  const words = await forceWords();
  const mo = await moabtState();
  const pick = mo && self.lemmaForce.moabtPick(d.lines, mo);
  const outs = mo ? (pick && !pick.ambiguous ? [pick] : []) : words.length ? self.lemmaForce.computeOuts(d.lines, words) : [];
  let title, body;
  if (mo) {
    title = outs.length ? pick.word + (pick.sure ? '' : ' ?') : '✕';
    body = outs.length ? (pick.sure ? 'Prima parola lunga del primo paragrafo' : 'Paragrafo non preparato: parola vera') : 'Fai scorrere ancora';
  } else if (!words.length) { title = '✕'; body = 'Nessuna parola force impostata'; }
  else if (!outs.length) { title = '✕'; body = 'Fai scorrere ancora'; }
  else {
    title = outs[0].word;
    body = [outs[0].text, ...outs.slice(1).map((o) => `${o.word} — ${o.text}`)].join('\n');
  }
  // Stesso contenuto della notifica già presente: aggiornala in silenzio, senza vibrare di nuovo.
  const prev = (await self.registration.getNotifications({ tag: 'lm-peek' }))[0];
  const same = !!prev && prev.title === title && prev.body === body;
  await self.registration.showNotification(title, {
    body,
    tag: 'lm-peek',        // ogni nuova schermata sostituisce la precedente
    renotify: !same,       // ...e vibra solo se dice qualcosa di nuovo
    silent: same,
    icon: 'icon-192.png',
    timestamp: d.t || Date.now(),
    vibrate: outs.length ? [30, 70, 30] : [250],
    data: { url: './#cronologia' },
  });
}
self.addEventListener('push', (e) => e.waitUntil(onPush(e)));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) return wins[0].focus();
    return self.clients.openWindow(e.notification.data && e.notification.data.url || './');
  })());
});
