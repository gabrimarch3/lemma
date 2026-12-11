// Strumenti comuni alle scene: stato iniziale, tasti premuti nel tempo, tocchi.
import { evaluate, resultStr } from '../generated/calc-logic.js';
import { ease } from '../engine/clock.ts';
import type { CalcState, Scene, SpecState, Tap } from '../engine/types.ts';

export const calc0 = (): CalcState => ({ mode: 0, expr: '', dot: '', peek: '', hist: false });
export const spec0 = (): SpecState => ({ page: 'cover', scroll: 0 });
export const scene0 = (): Scene => ({ show: { spec: 1, calc: 1 }, calc: calc0(), spec: spec0() });

/** Il numero dell'Enciclometro: 6, codice di sessione, cifra di controllo (come encodeCode del server). */
export function coverNumber(code: string): string {
  const d = '6' + code;
  let sum = 0;
  for (let i = 0; i < d.length; i++) sum += Number(d[i]) * (i % 2 ? 3 : 1);
  return d + String((10 - (sum % 10)) % 10);
}

const lastNumber = (s: string) => (s.match(/(\d+\.?\d*)%?$/) || [])[1] || '';

/** Un tasto della calcolatrice, con le stesse regole di press() in performer.html (senza il cambio d'effetto). */
export function press(st: { expr: string; done: boolean }, k: string): { expr: string; done: boolean } {
  let { expr, done } = st;
  if (/^\d$/.test(k)) {
    if (done) { expr = ''; done = false; }
    if (/\)$|%$/.test(expr)) expr += '*';
    expr += k;
  } else if ('+-*/'.includes(k)) {
    done = false;
    if (!expr) return { expr: k === '-' ? '-' : '', done };
    if (/[+\-*/]$/.test(expr)) expr = expr.slice(0, -1);
    expr += k;
  } else if (k === '%') {
    if (/[\d)]$/.test(expr) && !done) expr += '%';
  } else if (k === '=') {
    const v = evaluate(expr);
    const r = v === null ? null : resultStr(v);
    if (r !== null && /[+\-*/%]/.test(expr.replace(/^-/, ''))) { expr = r.includes('E') ? expr : r; done = true; }
  } else if (k === 'C') {
    expr = ''; done = false;
  } else if (k === 'bs') {
    done = false;
    expr = expr.slice(0, -1);
  }
  return { expr, done };
}

export const keySel = (k: string) => (k === 'C' ? '#kc' : `.k[data-k="${k}"]`);

/** Tocco su un elemento tra t0 e t0+dur (null fuori). */
export function tap(sel: string | undefined, t: number, t0: number, dur = 0.34, extra: Partial<Tap> = {}): Tap | null {
  if (t < t0 || t >= t0 + dur) return null;
  return { sel, p: (t - t0) / dur, ...extra };
}

/**
 * Sequenza di tasti premuti a partire da t0, uno ogni dt secondi.
 * Restituisce lo stato del display, il tocco in corso e quanti tasti sono stati premuti.
 */
export function typing(keys: string[], t: number, t0: number, dt = 0.3, from = { expr: '', done: false }) {
  let st = from, n = 0, tp: Tap | null = null;
  for (let i = 0; i < keys.length; i++) {
    const ti = t0 + i * dt;
    if (t < ti) break;
    st = press(st, keys[i]!);
    n = i + 1;
    tp = tap(keySel(keys[i]!), t, ti, Math.min(0.28, dt * 0.95)) ?? tp;
  }
  return { ...st, tap: tp, n, end: t0 + keys.length * dt };
}

export const digits = (s: string) => s.split('');

/** Visibilità di un telefono che entra o esce con una transizione morbida. */
export function fade(t: number, inAt: number, outAt = Infinity, dur = 0.6): number {
  return Math.min(ease(t, inAt, inAt + dur), 1 - ease(t, outAt, outAt + dur));
}

/** Scorrimento morbido della pagina dello spettatore (come un dito che trascina e rilascia). */
export function scrollTo(t: number, t0: number, t1: number, from: number, to: number): number {
  return ease(t, t0, t1, from, to);
}

/** Posizione verticale di una parola nel documento (y assoluta), o fallback se la pagina non è pronta. */
export function wordY(doc: Document | null, word: string, fallback = 0): number {
  if (!doc) return fallback;
  const root = doc.getElementById('mw-content-text');
  if (!root) return fallback;
  const tw = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const re = new RegExp(`(^|[^\\p{L}])${word}(?![\\p{L}])`, 'u');
  for (let n; (n = tw.nextNode());) {
    const m = re.exec(n.textContent ?? '');
    if (!m) continue;
    const r = doc.createRange();
    r.setStart(n, m.index + m[1]!.length);
    r.setEnd(n, m.index + m[1]!.length + word.length);
    const rc = r.getBoundingClientRect();
    if (!rc.height) continue;
    return rc.top + (doc.defaultView?.scrollY ?? 0);
  }
  return fallback;
}

/** y assoluta dell'inizio dell'n-esimo paragrafo del testo. */
export function paraY(doc: Document | null, n: number, fallback = 0): number {
  if (!doc) return fallback;
  const ps = [...doc.querySelectorAll<HTMLElement>('#mw-content-text p')].filter((p) => (p.textContent ?? '').trim().length > 60 && !p.closest('table, figure'));
  const p = ps[n];
  return p ? p.getBoundingClientRect().top + (doc.defaultView?.scrollY ?? 0) : fallback;
}
