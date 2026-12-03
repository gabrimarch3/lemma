// Copia di Wikipedia per lo spettatore: skin Minerva in copia locale + contenuti dalle API REST ufficiali.
// Nessuna pagina HTML né CSS viene scaricata da Wikipedia a ogni visita (la skin si aggiorna con
// scripts/vendor-skin.js). Tutte le richieste a Wikimedia rispettano la sua policy: User-Agent con contatto,
// al massimo ~8 richieste al secondo, pausa automatica se risponde 429.
import fs from 'node:fs';
import path from 'node:path';
import { esc, PUBLIC_DIR, readText } from '../../lib/html.ts';

export const TEMPLATE_FILE = path.join(PUBLIC_DIR, 'vendor', 'template.html');
const COVER_TITLE = 'Statistiche di Wikipedia';

// Pagine che non vanno mai servite dalla copia: login, registrazione, modifica, preferenze.
// Lo spettatore viene mandato sulla vera Wikipedia, dove non raccogliamo nulla.
const BLOCK_TITLE = /^(Speciale|Special):(Entra|CreaUtenza|UserLogin|CreateAccount|UserLogout|Esci|Preferenze|Preferences|OpzioniMobile|MobileOptions|Notifiche|Notifications|OsservatiSpeciali|Watchlist|ConfermaEmail|CambiaCredenziali|ChangeCredentials|ResetPassword|ReimpostaPassword|BotPasswords)/i;
const BLOCK_ACTION = /^(edit|submit|watch|unwatch|purge|delete|protect|rollback)$/i;

export function mustGoToRealWikipedia(url: URL): boolean {
  const title = url.pathname.startsWith('/wiki/') ? safeDecode(url.pathname.slice(6)) : url.searchParams.get('title') ?? '';
  return BLOCK_TITLE.test(title) || BLOCK_ACTION.test(url.searchParams.get('action') ?? '') || url.searchParams.has('veaction');
}
export const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export interface Page {
  status: number;
  html: string;
}
export interface Summary {
  title?: string;
  description?: string;
  extract?: string;
  thumbnail?: { source?: string };
}

/** Cache in memoria con scadenza e numero massimo di voci. */
class TtlCache<V> {
  readonly #map = new Map<string, { t: number; v: V }>();
  readonly #ttl: number;
  readonly #max: number;
  constructor(ttlMs: number, max: number) {
    this.#ttl = ttlMs;
    this.#max = max;
  }
  get(key: string): V | undefined {
    const hit = this.#map.get(key);
    return hit && Date.now() - hit.t < this.#ttl ? hit.v : undefined;
  }
  set(key: string, v: V): V {
    this.#map.set(key, { t: Date.now(), v });
    if (this.#map.size > this.#max) this.#map.delete(this.#map.keys().next().value as string);
    return v;
  }
}

function fmtDate(iso: string | undefined): string {
  const d = new Date(iso ?? '');
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' });
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  return `Ultima modifica il ${day} alle ${time}`;
}

export class Wikipedia {
  readonly lang: string;
  readonly origin: string;
  readonly mainPage: string;
  readonly #ua: string;
  readonly #hostRe: RegExp;
  #nextSlot = 0;
  #pausedUntil = 0;
  readonly #summaries = new TtlCache<Summary | null>(30 * 60_000, 300);
  readonly #articles = new TtlCache<{ missing: true } | { missing?: false; titleText: string; modified?: string; content: string }>(30 * 60_000, 100);
  #articleCount: { t: number; n: number | null } = { t: 0, n: null };

  constructor(lang: string, contact: string) {
    this.lang = lang;
    this.origin = `https://${lang}.wikipedia.org`;
    this.mainPage = ({ it: 'Pagina_principale', en: 'Main_Page' } as Record<string, string>)[lang] ?? 'Main_Page';
    this.#ua = `Lemma/1.0 (${contact}) personal magic-show tool`;
    this.#hostRe = new RegExp(`(?:https?:)?//${lang}\\.(?:m\\.)?wikipedia\\.org(?=/)`, 'g');
  }

  get skinAvailable(): boolean {
    return fs.existsSync(TEMPLATE_FILE);
  }

  /** Unico punto di uscita verso Wikimedia. */
  async fetch(pathname: string): Promise<Response> {
    const now = Date.now();
    if (now < this.#pausedUntil) return new Response('', { status: 429 });
    const wait = Math.max(0, this.#nextSlot - now);
    this.#nextSlot = Math.max(now, this.#nextSlot) + 125;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const r = await fetch(this.origin + pathname, { headers: { 'user-agent': this.#ua } });
    if (r.status === 429) {
      this.#pausedUntil = Date.now() + 60_000;
      console.warn('[wiki] Wikimedia ha risposto 429: pausa di 60 s');
    } else if (r.status === 403) {
      console.warn('[wiki] Wikimedia ha risposto 403 su', pathname);
    }
    return r;
  }

  /** Numero reale di voci (cache 6 ore; se Wikimedia non risponde resta l'ultimo valore noto). */
  async articleCount(): Promise<number | null> {
    if (Date.now() - this.#articleCount.t < 6 * 3600_000) return this.#articleCount.n;
    this.#articleCount.t = Date.now();
    try {
      const r = await this.fetch('/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json');
      const n = r.ok ? ((await r.json()) as { query?: { statistics?: { articles?: number } } }).query?.statistics?.articles : undefined;
      if (Number.isFinite(n)) this.#articleCount.n = n as number;
    } catch {
      // resta il valore precedente
    }
    return this.#articleCount.n;
  }

  async summary(title: string): Promise<Summary | null> {
    const key = title.replace(/ /g, '_');
    const hit = this.#summaries.get(key);
    if (hit !== undefined) return hit;
    try {
      const r = await this.fetch('/api/rest_v1/page/summary/' + encodeURIComponent(key));
      return this.#summaries.set(key, r.ok ? ((await r.json()) as Summary) : null);
    } catch {
      return null;
    }
  }

  async searchTitles(q: string) {
    const r = await this.fetch('/w/rest.php/v1/search/title?limit=10&q=' + encodeURIComponent(q));
    const d = (r.ok ? await r.json() : { pages: [] }) as { pages?: { title: string; key: string; description?: string; thumbnail?: { url?: string } }[] };
    return (d.pages ?? []).map((x) => ({
      title: x.title,
      key: x.key,
      description: x.description ?? '',
      thumb: x.thumbnail?.url ? 'https:' + x.thumbnail.url.replace(/^https?:/, '') : null,
    }));
  }

  async randomTitle(): Promise<string | null> {
    const r = await this.fetch('/api/rest_v1/page/random/title');
    const d = (r.ok ? await r.json() : null) as { items?: { title?: string }[] } | null;
    return d?.items?.[0]?.title ?? null;
  }

  // ---------- Pagine nella skin Minerva ----------

  /** Riempie il template Minerva. Tutti i valori sono già sicuri per l'HTML. */
  page({ key, titleText, titleHtml, description, content, lastmod, status = 200 }: {
    key: string; titleText: string; titleHtml: string; description?: string; content: string; lastmod?: string; status?: number;
  }): Page {
    const cfg = `<script>window.__lm=${JSON.stringify({ wiki: this.origin, main: this.mainPage, key })};</script>`;
    const vars: Record<string, string> = {
      KEY: esc(key),
      TITLE_TEXT: esc(titleText),
      TITLE_HTML: titleHtml,
      TAGLINE: description ? `<div class="tagline">${esc(description)}</div>` : '',
      CONTENT: content,
      LASTMOD: esc(lastmod ?? ''),
      HEAD_EXTRA: `<style>${readText(path.join(PUBLIC_DIR, 'spectator.css'))}</style>`,
      BODY_EXTRA: `${cfg}<script>${readText(path.join(PUBLIC_DIR, 'spectator.js'))}</script>`,
    };
    // Un solo passaggio: il contenuto dell'articolo non viene mai reinterpretato.
    const html = readText(TEMPLATE_FILE).replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');
    return { status, html };
  }

  /** HTML Parsoid dell'API REST -> contenuto pronto per il template. */
  #cleanParsoid(raw: string): string {
    const body = ((raw.match(/<body[^>]*>([\s\S]*)<\/body>/) ?? [])[1] ?? '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<link[^>]*>/gi, '')
      .replace(/\s(?:data-mw|data-parsoid|about)='[^']*'/g, '')
      .replace(/\s(?:data-mw|data-parsoid|about)="[^"]*"/g, '')
      .replace(/href="\.\/([^"]*)"/g, 'href="/wiki/$1"')
      .replace(this.#hostRe, '')
      .replace(/(["'\s,])\/\/(thumb|upload|maps)\.wikimedia\.org/g, '$1https://$2.wikimedia.org');
    return `<div class="mw-content-ltr mw-parser-output" lang="${this.lang}" dir="ltr">${body}</div>`;
  }

  /** null se Wikimedia non risponde come previsto: in quel caso lo spettatore va sulla Wikipedia vera. */
  async articlePage(title: string): Promise<Page | null> {
    const key = title.replace(/ /g, '_');
    let a = this.#articles.get(key);
    if (a === undefined) {
      const r = await this.fetch('/api/rest_v1/page/html/' + encodeURIComponent(key) + '?redirect=true');
      if (r.status === 404) a = { missing: true };
      else if (!r.ok) return null;
      else {
        const raw = await r.text();
        const titleText = ((raw.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? key.replace(/_/g, ' ')).replace(/<[^>]+>/g, '');
        const modified = (raw.match(/<meta property="dc:modified" content="([^"]+)"/) ?? [])[1];
        a = { titleText, modified, content: this.#cleanParsoid(raw) };
      }
      this.#articles.set(key, a);
    }
    if (a.missing) {
      const t = key.replace(/_/g, ' ');
      return this.page({
        key, titleText: t, titleHtml: esc(t), status: 404,
        content: `<div class="mw-content-ltr mw-parser-output"><p>Questa pagina non esiste. Puoi <a href="/w/index.php?search=${encodeURIComponent(t)}&amp;title=Speciale:Ricerca&amp;fulltext=1">cercare il titolo di questa pagina</a> in altre pagine.</p></div>`,
      });
    }
    const s = key === this.mainPage ? null : await this.summary(a.titleText);
    return this.page({
      key: a.titleText.replace(/ /g, '_'),
      titleText: a.titleText,
      titleHtml: esc(a.titleText),
      description: s?.description,
      content: a.content,
      lastmod: fmtDate(a.modified),
    });
  }

  /** Risultati di ricerca (Speciale:Ricerca) costruiti dall'API REST. */
  async searchPage(q: string): Promise<Page | null> {
    const r = await this.fetch('/w/rest.php/v1/search/page?limit=20&q=' + encodeURIComponent(q));
    if (!r.ok) return null;
    const d = (await r.json()) as { pages?: { key: string; title: string; excerpt?: string }[] };
    const items = (d.pages ?? []).map((p) => {
      // Solo <span class="searchmatch"> sopravvive, senza altri attributi.
      const ex = String(p.excerpt ?? '').replace(/<(?!\/?span\b)[^>]*>/g, '').replace(/<span\b[^>]*>/g, '<span class="searchmatch">');
      return `<li class="mw-search-result"><div class="mw-search-result-heading"><a href="/wiki/${encodeURIComponent(p.key)}">${esc(p.title)}</a></div><div class="searchresult">${ex}…</div></li>`;
    }).join('');
    return this.page({
      key: 'Speciale:Ricerca',
      titleText: 'Risultati della ricerca',
      titleHtml: 'Risultati della ricerca',
      content: `<div class="mw-content-ltr mw-parser-output"><div class="searchresults">${items ? `<ul class="mw-search-results">${items}</ul>` : '<p class="mw-search-nonefound">Non ci sono risultati corrispondenti alla ricerca.</p>'}</div></div>`,
    });
  }

  /** Copertura nella grafica di Wikipedia (COVER_STYLE=wiki): il primo numero contiene il codice. */
  coverPage(total: string): Page {
    const today = fmtDate(new Date(Date.now() - 3 * 3600_000).toISOString());
    const content = `<div class="mw-content-ltr mw-parser-output" lang="${this.lang}" dir="ltr">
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
    return this.page({
      key: COVER_TITLE.replace(/ /g, '_'),
      titleText: COVER_TITLE,
      titleHtml: esc(COVER_TITLE),
      description: "dati sulle dimensioni dell'enciclopedia",
      content,
      lastmod: today,
    });
  }
}
