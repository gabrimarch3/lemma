// Capitoli 4-8: il peek, telefono in tasca, il ritorno, la forzatura, le routine.
import { ease, typed } from '../engine/clock.ts';
import type { Clock } from '../engine/clock.ts';
import type { Scene, SceneContext, SpecState } from '../engine/types.ts';
import { MISS, PRED, STOP } from './stops.ts';
import { calc0, coverNumber, digits, fade, scene0, tap, typing, wordY } from './kit.ts';
import { connected, histTitle } from './part1.ts';

const L = (ctx: SceneContext, it: string, en: string) => (ctx.lang === 'it' ? it : en);
const WORD_AT = 330; // altezza sullo schermo a cui lo spettatore porta la parola che tocca

/**
 * Lo spettatore cerca la voce: tocca la lente, digita lettera per lettera, tocca il primo suggerimento.
 * Restituisce lo stato della pagina e cosa vede il mago (peek), come gli eventi search.input / article.open.
 */
function searchFlow(t: number, t0: number, ctx: SceneContext, cps = 2.4) {
  const q = ctx.ex.query;
  const typeAt = t0 + 0.9;
  const typedQ = typed(q, t, typeAt, cps);
  const openAt = typeAt + q.length / cps + 1.2;
  let spec: SpecState = { page: 'article', scroll: 0, tap: tap('#searchIcon', t, t0, 0.4) };
  let peek = '', opened = false;
  if (t > t0 + 0.4) {
    spec = { page: 'article', scroll: 0, search: { q: typedQ } };
    peek = typedQ ? typedQ + '…' : '';
  }
  if (t > openAt - 0.4 && t <= openAt) spec.tap = tap('#lm-results li a', t, openAt - 0.4, 0.4);
  if (t > openAt) {
    spec = { page: 'article', scroll: 0 };
    peek = ctx.summary.title;
    opened = true;
  }
  return { spec, peek, q: typedQ, opened, openAt };
}

/** Scorrimento fino alla parola e tocco: evento word.select. */
function wordFlow(t: number, t0: number, ctx: SceneContext) {
  const y = Math.max(0, wordY(ctx.article(), ctx.ex.word, 2000) - WORD_AT);
  const scroll = ease(t, t0, t0 + 2.2, 0, y);
  const tapAt = t0 + 2.8;
  const spec: SpecState = { page: 'article', scroll, tap: t > tapAt ? tap(undefined, t, tapAt, 0.4) : null, word: t > tapAt + 0.15 ? ctx.ex.word : null };
  return { spec, selected: t > tapAt + 0.3, end: tapAt + 0.4 };
}

// ---------------------------------------------------------------- 04 Il peek
export function peek(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  s.calc = connected(1);
  s.spec = { page: 'article', scroll: 0 };
  const camOn = (from: number) => ease(t, from, from + 0.8);
  // Il display della calcolatrice resta inquadrato da vicino (la riga è grigio chiaro, piccola).
  s.lens = Math.min(camOn(b('line') + 1), 1 - ease(t, b('history') + 0.2, b('history') + 1));

  if (c.after('search')) {
    const f = searchFlow(t, b('search') - 1.2, ctx, 2.2);
    s.spec = f.spec;
    s.calc.peek = f.peek;
    s.calc.hQ = f.q;
    if (f.opened) { s.calc.hTitle = histTitle(ctx); s.buzz = t < f.openAt + 0.25 ? 1 : 0; }
  } else if (c.after('line', 1.5)) {
    s.spec = { page: 'article', scroll: 0, tap: tap('#searchIcon', t, b('line') + 1.5, 0.4) };
    if (t > b('line') + 1.9) s.spec = { page: 'article', scroll: 0, search: { q: '' } };
  }
  if (c.after('word')) {
    const w = wordFlow(t, b('word') - 0.6, ctx);
    s.spec = w.spec;
    if (w.selected) { s.calc.peek = '«' + ctx.ex.word + '»'; s.calc.hWord = ctx.ex.word; }
  }
  if (c.after('history')) {
    const t0 = b('history');
    s.calc.hist = t > t0 + 0.8 && t < c.timing.duration - 1.2;
    s.calc.tap = tap('#histBtn', t, t0 + 0.8) ?? tap('#histBtn', t, c.timing.duration - 1.2);
    s.calc.hSec = L(ctx, 'Introduzione', 'Introduction');
    s.zoom = { phone: 'calc', sel: '#hTitle', scale: 1.35, amount: Math.min(ease(t, t0 + 1.6, t0 + 2.6), 1 - ease(t, c.timing.duration - 2, c.timing.duration - 1.2)) };
  }
  return s;
}

// ---------------------------------------------------------------- 05 Telefono in tasca o schermo spento
export function bloccato(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  s.calc = connected(2, { fw: ctx.ex.forceWords, outs: 'live', peek: '@outs', notif: 'on' });
  const stop = b('notif') + 3.4;
  s.spec = { page: 'article', scroll: ease(t, b('notif') + 0.8, stop, STOP(ctx) - 900, STOP(ctx)) };
  // Schermata di blocco: la notifica arriva quando lo spettatore si ferma (con la vibrazione doppia).
  const notifAt = stop + 1.1;
  s.lock = { opacity: Math.min(ease(t, b('notif') + 0.3, b('notif') + 0.8), 1 - ease(t, b('ruler') - 0.5, b('ruler'))), notif: ease(t, notifAt, notifAt + 0.35) };
  s.buzz = (t > notifAt && t < notifAt + 0.12) || (t > notifAt + 0.3 && t < notifAt + 0.42) ? 1 : 0;


  // AOD: icona sull'Always On Display; toccandola si legge il testo.
  if (c.after('aod')) {
    const t0 = b('aod');
    s.lock = { ...s.lock, aod: t > t0 + 0.6, notif: 1, tapIcon: ease(t, t0 + 7.2, t0 + 7.6) };
    s.note = {
      title: 'Samsung · AOD',
      text: L(ctx, 'Impostazioni  ›  Schermata di blocco e AOD\n›  Notifiche  ›  Dettagli', 'Settings  ›  Lock screen and AOD\n›  Notifications  ›  Details'),
      opacity: fade(t, t0 + 1.2, b('ruler') - 0.6),
    };
    s.show = { spec: 1 - ease(t, t0 + 0.4, t0 + 1), calc: 1 };
  }
  // Righello: schermo nero con la parola, aggiornata in tempo reale.
  if (c.after('ruler')) {
    const t0 = b('ruler');
    s.show = { spec: ease(t, t0, t0 + 0.8), calc: 1 };
    s.note = null;
    s.calc.tap = tap('#lockBtn', t, t0 + 4);
    s.calc.ring = t > t0 + 2.2 && t < t0 + 4 ? '#lockBtn' : null;
    if (t > t0 + 4.3) { s.calc.lock = true; s.calc.lockWord = '@outs'; }
    // lo spettatore scorre ancora: la parola cambia (✕ se non c'è un'uscita)
    s.spec.scroll = t < t0 + 6.5 ? STOP(ctx) : ease(t, t0 + 6.5, t0 + 8, STOP(ctx), MISS(ctx));
    s.calc.peek = '@outs';
    s.zoom = { phone: 'calc', sel: '#lockWord', scale: 1.8, amount: Math.min(ease(t, t0 + 4.6, t0 + 5.4), 1 - ease(t, b('exit') - 0.3, b('exit') + 0.4)) };
  }
  // Per uscire: pressione lunga ovunque, circa un secondo.
  if (c.after('exit')) {
    const t0 = b('exit');
    s.calc.lock = t < t0 + 2.4;
    s.calc.tap = tap(undefined, t, t0 + 1.2, 1.3, { x: 196, y: 430, hold: true });
  }
  return s;
}

// ---------------------------------------------------------------- 06 Il ritorno alla vera Wikipedia
export function ritorno(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  const y = Math.max(0, wordY(ctx.article(), ctx.ex.word, 2000) - WORD_AT);
  s.calc = connected(1, { peek: '«' + ctx.ex.word + '»', hTitle: histTitle(ctx), hQ: ctx.ex.query, hWord: ctx.ex.word, hSec: L(ctx, 'Introduzione', 'Introduction'), expr: '39675429396', done: true });
  s.spec = { page: 'article', scroll: y };
  s.zoom = { phone: 'spec', sel: '#mw-content-text', scale: 1, amount: 0 };

  // holdc: pressione lunga su C, vibrazione, la pagina diventa quella vera.
  if (c.after('holdc')) {
    const h = b('holdc') + 3;
    s.calc.tap = tap('#kc', t, h, 1.1, { hold: true });
    if (t > h + 0.95) { s.spec.real = true; s.buzz = t < h + 1.2 ? 1 : 0; }
  }
  // history: dalla cronologia, Articolo reale o Home reale.
  if (c.after('history')) {
    const t0 = b('history');
    s.spec.real = false;
    s.calc.hist = t > t0 + 0.8;
    s.calc.tap = tap('#histBtn', t, t0 + 0.8);
    s.calc.histScroll = ease(t, t0 + 1.5, t0 + 2.5, 0, 500);
    s.calc.ring = t > t0 + 2.6 && t < t0 + 5.6 ? '#rCur' : t > t0 + 5.6 && t < b('end') ? '#rHome' : null;
    s.zoom = { phone: 'calc', sel: '.acts', scale: 1.6, amount: Math.min(ease(t, t0 + 2.2, t0 + 3.2), 1 - ease(t, b('end') - 0.6, b('end') + 0.2)) };
  }
  // end: pressione lunga sul tasto indietro: Wikipedia vera, calcolatrice normale, display invariato.
  if (c.after('end')) {
    const t0 = b('end');
    s.calc.hist = t < t0 + 0.6;
    s.calc.histScroll = 500;
    s.calc.tap = tap('#histBtn', t, t0 + 0.3);
    const h = t0 + 5.4;
    s.calc.tap = tap('#bs', t, h, 1.0, { hold: true }) ?? s.calc.tap;
    s.calc.ring = t > t0 + 2.5 && t < h ? '#bs' : null;
    if (t > h + 0.85) { s.spec.real = true; s.calc.mode = 0; s.calc.dot = ''; s.calc.peek = ''; }
    s.zoom = { phone: 'calc', sel: '#display', scale: 1.4, amount: Math.min(ease(t, h + 1.2, h + 2), 1 - ease(t, b('reset') - 0.6, b('reset'))) };
  }
  // reset: Cancella cronologia per un nuovo spettatore.
  if (c.after('reset')) {
    const t0 = b('reset');
    s.spec = { page: 'cover', scroll: 0 };
    s.show = { spec: 1 - ease(t, t0, t0 + 0.6), calc: 1 };
    s.calc = connected(1, { hTitle: histTitle(ctx), hQ: ctx.ex.query, hWord: ctx.ex.word, hist: true, histScroll: 500 });
    s.calc.ring = t > t0 + 2.4 && t < t0 + 4.4 ? '#reset' : null;
    if (t > t0 + 4.4) { s.calc = { ...calc0(), mode: 1, hist: true, histScroll: 500, tap: tap('#reset', t, t0 + 4.4) }; }
    s.zoom = null;
  }
  return s;
}

// ---------------------------------------------------------------- 07 La forzatura
export function forzatura(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  const fw = ctx.ex.forceWords;
  s.calc = connected(2, { fw, outs: 'live', peek: '@outs', notif: 'on' });
  // idea: lo spettatore scorre e si ferma; dopo un secondo la calcolatrice suggerisce.
  const stop = b('idea') + 6.5;
  s.spec = { page: 'article', scroll: ease(t, b('idea') + 2, stop, 0, STOP(ctx)) };
  const ready = stop + 1;
  if (t < ready) s.calc.peek = '';
  s.buzz = (t > ready && t < ready + 0.12) || (t > ready + 0.3 && t < ready + 0.42) ? 1 : 0;
  s.lens = Math.min(ease(t, ready + 0.3, ready + 1.1), 1 - ease(t, b('words') - 0.5, b('words') + 0.2));

  // words: le parole force, scritte nella cronologia.
  if (c.after('words')) {
    const t0 = b('words');
    s.calc.hist = t < b('buzz') - 0.3;
    s.calc.tap = tap('#histBtn', t, t0 + 0.4) ?? tap('#histBtn', t, b('buzz') - 0.3);
    s.calc.histScroll = 0;
    s.calc.fw = typed(fw, t, t0 + 2, 9);
    s.calc.ring = t > t0 + 1.4 && t < b('buzz') - 0.6 ? '#fw' : null;
    s.zoom = { phone: 'calc', sel: '#fw', scale: 1.7, amount: Math.min(ease(t, t0 + 1, t0 + 1.8), 1 - ease(t, b('buzz') - 1, b('buzz') - 0.3)) };
  }
  // buzz: due brevi (uscita pronta), una lunga (scorri ancora).
  if (c.after('buzz')) {
    const t0 = b('buzz');
    s.zoom = null;
    const miss = t0 + 4.6;
    s.spec.scroll = t < t0 + 3 ? STOP(ctx) : ease(t, t0 + 3, miss - 1, STOP(ctx), MISS(ctx));
    const pulse = (a: number) => (t > a && t < a + 0.12) || (t > a + 0.3 && t < a + 0.42);
    s.buzz = pulse(t0 + 1.2) ? 1 : t > miss && t < miss + 0.6 ? 1 : 0;
    if (t > t0 + 3 && t < miss) s.calc.peek = '';
    s.note = null;
  }
  // say: la parola e l'istruzione in grigio; la parola è nel testo vero.
  if (c.after('say')) {
    const t0 = b('say');
    s.spec.scroll = ease(t, t0, t0 + 1.4, MISS(ctx), STOP(ctx));
    s.buzz = (t > t0 + 2.2 && t < t0 + 2.32) || (t > t0 + 2.5 && t < t0 + 2.62) ? 1 : 0;
    if (t < t0 + 2.2) s.calc.peek = '';
    s.lens = Math.min(ease(t, t0 + 2.4, t0 + 3.2), 1 - ease(t, t0 + 6.4, t0 + 7.2));
    if (t > t0 + 7.2) s.spec.word = '@outs';
    if (t > b('moabt') - 2.4) s.spec.real = true;
  }
  // moabt: attiva la riscrittura; la pagina cambia l'inizio dei paragrafi non ancora visti.
  const mo = ctx.ex.moabt;
  const mfw = mo.words || fw;
  if (c.after('moabt')) {
    const t0 = b('moabt');
    s.spec = { page: 'article', scroll: STOP(ctx) - 1200 };
    s.calc = connected(2, { fw: mfw, outs: 'moabt', peek: '', notif: 'on', hist: true, histScroll: 120 });
    s.calc.tap = tap('#histBtn', t, t0 + 0.2) ?? tap('#mo', t, t0 + 2.2);
    s.calc.mo = t > t0 + 2.4;
    s.calc.ring = t > t0 + 1 && t < t0 + 2.2 ? 'label.mo' : null;
    if (s.calc.mo) s.calc.moInfo = (mo.words ? 'Parole: ' + mo.words : 'Parole predefinite: Successivamente, Inizialmente, Tradizionalmente, Storicamente, Attualmente, Generalmente, Originariamente, Ufficialmente, Recentemente');
    s.zoom = { phone: 'calc', sel: '.force', scale: 1.5, amount: Math.min(ease(t, t0 + 0.8, t0 + 1.6), 1 - ease(t, t0 + 6.5, t0 + 7.3)) };
    // la riscrittura mostrata (evidenziata solo nel video): lo spettatore non la vede mai cambiare.
    if (t > t0 + 7.3) {
      s.calc.hist = false;
      const pY = paraTop(ctx, mo.para);
      s.spec.scroll = ease(t, t0 + 7.5, t0 + 9.5, STOP(ctx) - 1200, pY - 140);
      s.spec.moabt = { para: mo.para, text: mo.text, mark: ease(t, t0 + 9.6, t0 + 10.2) * (1 - ease(t, b('moabt2') - 0.6, b('moabt2'))) };
    }
  }
  if (c.after('moabt2')) {
    const t0 = b('moabt2');
    s.spec.moabt = { para: mo.para, text: mo.text };
    s.calc.hist = false;
    s.calc.peek = t > t0 + 8 ? '@outs' : '';
    s.buzz = (t > t0 + 8 && t < t0 + 8.12) || (t > t0 + 8.3 && t < t0 + 8.42) ? 1 : 0;
    s.lens = Math.min(ease(t, t0 + 8.3, t0 + 9.1), 1 - ease(t, c.timing.duration - 0.4, c.timing.duration + 0.4));
  }
  return s;
}

/** y del paragrafo n della copia (come lo conta la riscrittura). */
function paraTop(ctx: SceneContext, n: number): number {
  const doc = ctx.article();
  if (!doc) return 2000;
  const ps = [...doc.querySelectorAll<HTMLElement>('#mw-content-text p')]
    .filter((p) => (p.dataset.videoOrig ?? p.textContent ?? '').trim().length > 60 && !p.closest('table, figure') && p.offsetHeight > 0);
  const p = ps[n];
  return p ? p.getBoundingClientRect().top + (doc.defaultView?.scrollY ?? 0) : 2000;
}

// ---------------------------------------------------------------- 08 Routine
export function routine(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  const N = coverNumber(ctx.ex.sessionCode);

  // mind: C e % una volta; lo spettatore legge il numero, tu moltiplichi.
  {
    const t0 = b('mind');
    s.calc = { ...calc0() };
    s.calc.tap = tap('#kc', t, t0 + 4);
    if (t > t0 + 4.8) { s.calc.mode = 1; s.calc.tap = tap('.pct', t, t0 + 4.8); }
    const k = typing([...digits(N), '*', '6', '1', '2', '='], t, t0 + 6.4, 0.22);
    if (t > t0 + 6.4) { s.calc.expr = k.expr; s.calc.done = k.done; s.calc.tap = k.tap; }
    if (t > t0 + 6.4 + 9 * 0.22) s.calc.dot = 'on';
  }
  // choice: la ricerca e la parola, viste dal peek.
  if (c.after('choice')) {
    const t0 = b('choice');
    s.calc = connected(1, { expr: '39675429396', done: true });
    s.spec = { page: 'cover', scroll: 0, tap: tap('.biglink', t, t0 + 0.4, 0.4) };
    if (t > t0 + 1) {
      const f = searchFlow(t, t0 + 1.4, ctx, 3);
      s.spec = f.spec;
      s.calc.peek = f.peek;
    }
    if (t > t0 + 8) {
      const w = wordFlow(t, t0 + 8, ctx);
      s.spec = w.spec;
      if (w.selected) s.calc.peek = '«' + ctx.ex.word + '»';
    }
    s.lens = Math.min(ease(t, t0 + 2, t0 + 2.8), 1 - ease(t, b('reveal') + 4, b('reveal') + 4.8));
  }
  // reveal: crescendo; durante l'applauso, pressione lunga su C.
  if (c.after('reveal')) {
    const t0 = b('reveal');
    const y = Math.max(0, wordY(ctx.article(), ctx.ex.word, 2000) - WORD_AT);
    s.spec = { page: 'article', scroll: y, word: ctx.ex.word };
    s.calc = connected(1, { expr: '39675429396', done: true, peek: '«' + ctx.ex.word + '»' });
    const h = t0 + 8.6;
    s.calc.tap = tap('#kc', t, h, 1.1, { hold: true });
    if (t > h + 0.95) { s.spec.real = true; s.spec.word = null; s.buzz = t < h + 1.2 ? 1 : 0; }
  }
  // predict: C e % due volte; la predizione tra le parole force.
  if (c.after('predict')) {
    const t0 = b('predict');
    s.spec = { page: 'cover', scroll: 0 };
    s.show = { spec: 1 - ease(t, t0, t0 + 0.6), calc: 1 };
    s.calc = calc0();
    s.calc.tap = tap('#kc', t, t0 + 1.2);
    if (t > t0 + 1.8) { s.calc.mode = 1; s.calc.tap = tap('.pct', t, t0 + 1.8); }
    if (t > t0 + 2.4) { s.calc.mode = 2; s.calc.tap = tap('.pct', t, t0 + 2.4) ?? s.calc.tap; }
    if (t > t0 + 3.6) {
      s.calc.hist = true;
      s.calc.tap = tap('#histBtn', t, t0 + 3.6) ?? s.calc.tap;
      s.calc.fw = typed(ctx.ex.forceWords, t, t0 + 4.4, 10);
      s.calc.ring = '#fw';
    }
    s.note = {
      title: L(ctx, 'Predizione', 'Prediction'),
      text: L(ctx, `Sul biglietto: «${predWord(ctx)}»\nTra le parole force, con qualche alternativa.`, `On the card: “${predWord(ctx)}”\nAmong your force words, with a few alternatives.`),
      opacity: fade(t, t0 + 2.4, b('stop') - 0.4),
    };
  }
  // stop: lo spettatore scorre, due vibrazioni, l'istruzione in grigio, la parola letta ad alta voce.
  if (c.after('stop')) {
    const t0 = b('stop');
    s.show = { spec: ease(t, t0, t0 + 0.6), calc: 1 };
    s.note = null;
    s.calc = connected(2, { fw: ctx.ex.forceWords, outs: 'live', peek: '@outs', notif: 'on' });
    const stop = t0 + 3.6;
    s.spec = { page: 'article', scroll: ease(t, t0 + 0.6, stop, 0, STOP(ctx)) };
    const ready = stop + 1;
    if (t < ready) s.calc.peek = '';
    s.buzz = (t > ready && t < ready + 0.12) || (t > ready + 0.3 && t < ready + 0.42) ? 1 : 0;
    if (t > ready + 3.4) s.spec.word = '@outs';
    s.lens = Math.min(ease(t, ready + 0.4, ready + 1.2), 1 - ease(t, ready + 3.2, ready + 4));
  }
  return s;
}

/** La parola della predizione: quella che l'esempio fa uscire (vedi forceStop in data/example.ts). */
const predWord = (ctx: SceneContext) => PRED[ctx.lang]!;
