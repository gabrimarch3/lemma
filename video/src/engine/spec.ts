// Applica uno stato alla pagina dello spettatore: l'Enciclometro e la copia di Wikipedia generate dal server,
// con spectator.js vero in esecuzione (sovrapposizione di ricerca, sezioni richiudibili, snapshot delle righe).
// Le uscite della forzatura si calcolano con public/pwa/force.js, lo stesso file della calcolatrice.
import '../../../public/pwa/force.js';
import type { Outs } from './calc.ts';
import { decorate } from './touch.ts';
import type { SpecState } from './types.ts';

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface SearchPage { title: string; key: string; description?: string; thumb?: string | null }
// force.js si registra su self.lemmaForce (come nella calcolatrice e nel service worker).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lf = () => (globalThis as any).lemmaForce;

type Win = Window & { __lmSearch?: Record<string, SearchPage[]>; __lmSnapshot?: () => Line[] | null };
export interface Line { w: string[]; ps: boolean; pe: boolean; m?: 1 }

/** Risultati come li disegna spectator.js (stesso markup). */
function resultsHtml(q: string, pages: SearchPage[]): string {
  const lq = q.trim().toLowerCase();
  return pages.map((p) => {
    const hl = p.title.toLowerCase().startsWith(lq)
      ? '<b>' + esc(p.title.slice(0, lq.length)) + '</b>' + esc(p.title.slice(lq.length))
      : esc(p.title);
    const th = p.thumb ? ` style="background-image:url('${esc(p.thumb)}')"` : '';
    return `<li><a href="#" data-t="${esc(p.title)}"><span class="lm-th"${th}></span><span><div class="lm-t">${hl}</div>${p.description ? `<div class="lm-d">${esc(p.description)}</div>` : ''}</span></a></li>`;
  }).join('') + (q.trim() ? `<li><a class="lm-full" href="#" data-t="">Cerca pagine contenenti <b>${esc(q)}</b></a></li>` : '');
}

/** Paragrafi del testo della voce (come li considera spectator.js). */
export function paragraphs(doc: Document): HTMLElement[] {
  return [...doc.querySelectorAll<HTMLElement>('#mw-content-text p')]
    .filter((p) => (p.dataset.videoOrig ?? p.textContent ?? '').trim().length > 60 && !p.closest('table, figure') && p.offsetHeight > 0);
}

function setMoabt(doc: Document, m: SpecState['moabt']): void {
  for (const p of doc.querySelectorAll<HTMLElement>('[data-video-orig]')) {
    p.innerHTML = p.dataset.videoOrig!;
    delete p.dataset.videoOrig;
    delete p.dataset.lmf;
  }
  if (!m) return;
  const p = paragraphs(doc)[m.para];
  if (!p) return;
  p.dataset.videoOrig = p.innerHTML;
  p.dataset.lmf = '1';
  // Come la riscrittura vera: cambia solo l'inizio della prima frase.
  const first = p.firstChild;
  if (first && first.nodeType === 3) {
    const t = first.textContent ?? '';
    first.textContent = t.charAt(0).toLowerCase() + t.slice(1);
  }
  // Nel video la parte riscritta si può evidenziare per spiegarla; per lo spettatore non c'è nessun segno.
  const span = doc.createElement('span');
  span.textContent = m.text;
  if (m.mark) span.style.cssText = `background:rgba(255,204,0,${0.45 * m.mark});border-radius:2px`;
  p.insertBefore(span, p.firstChild);
}

/** Rettangolo della prima occorrenza di una parola nel testo della voce. */
export function wordRect(doc: Document, word: string): DOMRect | null {
  const root = doc.getElementById('mw-content-text');
  if (!root) return null;
  const tw = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const re = new RegExp(`(^|[^\\p{L}])(${word})(?![\\p{L}])`, 'u');
  for (let n; (n = tw.nextNode());) {
    const m = re.exec(n.textContent ?? '');
    if (!m) continue;
    const i = m.index + m[1]!.length;
    const r = doc.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + word.length);
    return r.getBoundingClientRect();
  }
  return null;
}

/** Posizione (scroll) alla quale una parola sta a una certa altezza dello schermo. */
export function scrollFor(doc: Document, word: string, y: number): number {
  const win = doc.defaultView!;
  const r = wordRect(doc, word);
  return r ? Math.max(0, win.scrollY + r.top - y) : 0;
}

export function applySpec(cover: Document, article: Document, s: SpecState, outWord?: string | null): void {
  const doc = s.page === 'cover' ? cover : article;
  const win = doc.defaultView as Win;

  setMoabt(article, s.moabt ?? null);
  if (s.page === 'article') {
    const ov = article.getElementById('lm-search');
    if (ov) {
      ov.hidden = !s.search;
      const input = ov.querySelector('input')!;
      const q = s.search?.q ?? '';
      input.value = q;
      ov.querySelector('.lm-clear')!.classList.toggle('on', !!q);
      article.getElementById('lm-results')!.innerHTML = q ? resultsHtml(q, win.__lmSearch?.[q] ?? []) : '';
    }
  }
  win.scrollTo(0, s.scroll);

  // Parola toccata: evidenziata come una selezione.
  let hl = article.getElementById('__word');
  if (!hl) {
    hl = article.createElement('div');
    hl.id = '__word';
    hl.style.cssText = 'position:fixed;z-index:2147483640;background:rgba(51,102,204,.28);border-radius:3px;pointer-events:none;display:none';
    article.body.appendChild(hl);
  }
  const word = s.word === '@outs' ? outWord ?? null : s.word;
  const wr = s.page === 'article' && word ? wordRect(article, word) : null;
  if (wr) Object.assign(hl.style, { display: 'block', left: wr.left - 2 + 'px', top: wr.top - 1 + 'px', width: wr.width + 4 + 'px', height: wr.height + 2 + 'px' });
  else hl.style.display = 'none';

  // Tocco su una parola: coordinate della parola.
  let tap = s.tap ?? null;
  if (tap && !tap.sel && tap.x === undefined && word && wr) tap = { ...tap, x: wr.left + wr.width / 2, y: wr.top + wr.height / 2 };
  decorate(doc, tap, s.ring ?? null);
  decorate(doc === cover ? article : cover, null, null);
}

/** Righe visibili sullo schermo dello spettatore, calcolate da spectator.js (snapshot()). */
export function visibleLines(article: Document): Line[] {
  const win = article.defaultView as Win;
  return win.__lmSnapshot?.() ?? [];
}

/** Uscite della forzatura come le mostra la calcolatrice (showOuts / showMoabt). */
export function forceOuts(lines: Line[], fw: string, moabt: boolean): Outs | null {
  if (moabt) {
    // Come il server: le parole force utilizzabili (almeno MIN_LEN lettere) o, se non ce ne sono, quelle predefinite.
    const custom = lf().parseWords(fw).filter((w: string) => /^\p{L}+$/u.test(w) && w.length >= lf().MIN_LEN);
    const p = lf().moabtPick(lines, custom.length ? custom : lf().DEFAULT_MOABT);
    if (!p || p.ambiguous) return null;
    return {
      html: `<div class="o"><b>${esc(p.word)}</b> — prima parola lunga del primo paragrafo che inizia sullo schermo` +
        `<span>${p.sure ? 'Paragrafo preparato: è una parola force' : 'Paragrafo non preparato (già visto o non riscritto): è la parola vera, non una force'}</span></div>`,
      line: p.word + (p.sure ? '' : ' ?'),
      word: p.word,
      title: p.word + (p.sure ? '' : ' ?'),
      body: p.sure ? 'Prima parola lunga del primo paragrafo' : 'Paragrafo non preparato: parola vera',
    };
  }
  const words = lf().parseWords(fw);
  const outs = lf().computeOuts(lines, words) as { word: string; text: string }[];
  if (!outs.length) return null;
  const b = outs[0]!;
  return {
    html: outs.map((o) => `<div class="o"><b>${esc(o.word)}</b> — ${esc(o.text)}</div>`).join(''),
    line: `${b.word} · ${b.text}`,
    word: b.word,
    title: b.word,
    body: [b.text, ...outs.slice(1).map((o) => `${o.word} — ${o.text}`)].join('\n'),
  };
}

const scrollCache = new WeakMap<Document, Map<string, number>>();
/**
 * Scorrimento vicino a `around` in cui le righe visibili soddisfano una condizione (cercato sulla pagina vera,
 * a passi di 8 px, allontanandosi da `around`). Serve a fermare lo spettatore dove force.js dà davvero un'uscita.
 */
export function findScroll(article: Document | null, key: string, around: number, ok: (lines: Line[]) => boolean, range = 600): number {
  if (!article) return around;
  let m = scrollCache.get(article);
  if (!m) scrollCache.set(article, (m = new Map()));
  const k = key + '@' + around;
  if (m.has(k)) return m.get(k)!;
  const win = article.defaultView!;
  const before = win.scrollY;
  let found = around;
  for (let d = 0; d <= range; d += 8) {
    const hit = [around + d, around - d].find((y) => {
      if (y < 0) return false;
      win.scrollTo(0, y);
      return ok(visibleLines(article));
    });
    if (hit !== undefined) { found = hit; break; }
  }
  win.scrollTo(0, before);
  m.set(k, found);
  return found;
}

/** Fermata con un'uscita per la parola indicata (o per una parola force qualsiasi). */
export function forceStopFor(article: Document | null, fw: string, around: number, word?: string): number {
  return findScroll(article, 'out:' + fw + ':' + (word ?? ''), around, (lines) => {
    const outs = lf().computeOuts(lines, lf().parseWords(fw)) as { word: string }[];
    return word ? outs[0]?.word === word : outs.length > 0;
  });
}
/** Fermata senza nessuna uscita (vibrazione lunga). */
export function forceMissFor(article: Document | null, fw: string, around: number): number {
  return findScroll(article, 'miss:' + fw, around, (lines) => lines.length > 3 && lf().computeOuts(lines, lf().parseWords(fw)).length === 0);
}
