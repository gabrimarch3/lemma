// Capitoli 1-3: prima dello spettacolo, il collegamento, il tasto %.
import { ease } from '../engine/clock.ts';
import type { Clock } from '../engine/clock.ts';
import type { CalcState, Scene, SceneContext } from '../engine/types.ts';
import { STOP, MISS } from './stops.ts';
import { calc0, coverNumber, digits, fade, scene0, tap, typing } from './kit.ts';

const L = (ctx: SceneContext, it: string, en: string) => (ctx.lang === 'it' ? it : en);

/** Titolo della voce nella cronologia, come lo mostra la calcolatrice dopo article.open. */
export const histTitle = (ctx: SceneContext) => ({
  t: ctx.summary.title, d: ctx.summary.description, img: ctx.summary.image, ex: ctx.summary.extract.split(/(?<=\.)\s/)[0] ?? '',
});

/** Collegato, con effetto attivo e spettatore già nella copia. */
export const connected = (mode: 1 | 2, extra: Partial<CalcState> = {}): CalcState => ({ ...calc0(), mode, dot: 'live', ...extra });

// ---------------------------------------------------------------- 01 Prima dello spettacolo
export function prima(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;

  // idea: la copia di Wikipedia manda tutto alla calcolatrice; alla fine diventa la pagina vera.
  s.spec = { page: 'article', scroll: ease(t, b('idea') + 1.2, b('idea') + 4.5, 0, 70) };
  s.calc = connected(1, { peek: ctx.summary.title, hTitle: histTitle(ctx), hQ: ctx.ex.query });
  if (c.frac('idea') > 0.62) s.spec.real = true;
  if (t > b('idea') + 4.5 && t < b('cover')) s.calc.tap = null;

  // cover: il sito di statistiche e il numero da leggere.
  if (c.after('cover')) {
    s.spec = { page: 'cover', scroll: 0 };
    s.calc = calc0();
    const z = Math.min(ease(t, b('cover') + 3, b('cover') + 4.2), 1 - ease(t, b('install') - 1.2, b('install') - 0.2));
    s.zoom = { phone: 'spec', sel: '#counter', scale: 1.5, amount: z };
  }

  // install: l'icona sulla schermata home, aperta a tutto schermo.
  if (c.after('install')) {
    const t0 = b('install');
    s.show = { spec: 1 - ease(t, t0, t0 + 0.7), calc: 1 };
    s.zoom = null;
    s.home = { opacity: 1 - ease(t, t0 + 10.4, t0 + 10.9), icon: ease(t, t0 + 4.2, t0 + 4.9), tap: t > t0 + 9.4 && t < t0 + 10.4 ? t - (t0 + 9.4) : -1 };
    s.note = {
      title: L(ctx, 'Installa la calcolatrice', 'Install the calculator'),
      text: L(ctx, 'Chrome su Android  ›  menu ⋮  ›  Installa app\n\nPoi aprila sempre dall’icona: si apre a tutto schermo.', 'Chrome on Android  ›  menu ⋮  ›  Install app\n\nThen always open it from the icon: it opens full screen.'),
      opacity: fade(t, t0 + 0.8, b('notify') - 0.6),
    };
  }

  // notify: C, % due volte, orologio, attiva notifiche.
  if (c.after('notify')) {
    const t0 = b('notify');
    s.show = { spec: 0, calc: 1 };
    s.home = null;
    const st = s.calc;
    st.tap = tap('#kc', t, t0 + 2.6);
    if (t > t0 + 3.4) { st.mode = 1; st.tap = tap('.pct', t, t0 + 3.4); }
    if (t > t0 + 4.2) { st.mode = 2; st.tap = tap('.pct', t, t0 + 4.2) ?? st.tap; }
    if (t > t0 + 6.4) { st.hist = true; st.tap = tap('#histBtn', t, t0 + 6.4); }
    st.fw = '';
    st.outs = 'none';
    st.ring = t > t0 + 7.4 && t < t0 + 9.3 ? '#notif' : null;
    if (t > t0 + 9.3) { st.tap = tap('#notif', t, t0 + 9.3); st.notif = 'ready'; }
    s.zoom = { phone: 'calc', sel: '#notif', scale: 1.7, amount: Math.min(ease(t, t0 + 7, t0 + 8), 1 - ease(t, b('rehearse') - 0.8, b('rehearse'))) };
    s.note = {
      title: L(ctx, 'Notifiche, una volta sola', 'Notifications, just once'),
      text: L(ctx, 'C  ›  % %  ›  orologio\n›  Attiva notifiche a schermo bloccato', 'C  ›  % %  ›  clock\n›  enable lock-screen notifications'),
      opacity: fade(t, t0 + 0.6, t0 + 6.8),
    };
  }

  // rehearse: prove con due telefoni, poi Cancella cronologia.
  if (c.after('rehearse')) {
    const t0 = b('rehearse');
    s.show = { spec: ease(t, t0, t0 + 0.8), calc: 1 };
    s.spec = { page: 'article', scroll: 120 };
    s.calc = connected(2, { hist: true, outs: 'live', fw: ctx.ex.forceWords, notif: 'on', hTitle: histTitle(ctx), hQ: ctx.ex.query });
    s.calc.histScroll = ease(t, t0 + 4, t0 + 5.5, 0, 400);
    s.calc.ring = t > t0 + 6.5 && t < t0 + 9.5 ? '#reset' : null;
    if (t > t0 + 9.5) {
      s.calc = { ...calc0(), mode: 2, hist: true, histScroll: 400, fw: ctx.ex.forceWords, notif: 'ready', tap: tap('#reset', t, t0 + 9.5) };
      s.spec = { page: 'cover', scroll: 0 };
    }
    s.zoom = null;
  }
  return s;
}

// ---------------------------------------------------------------- 02 Il sito di statistiche e il collegamento
export function arrivo(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  const N = coverNumber(ctx.ex.sessionCode);
  s.calc = { ...calc0(), mode: 1 };

  // number: zoom sul numero grande.
  s.zoom = { phone: 'spec', sel: '#counter', scale: 1.5, amount: Math.min(ease(t, b('number') + 0.4, b('number') + 1.4), 1 - ease(t, b('type') - 0.9, b('type') + 0.1)) };

  // type: il mago digita il numero e preme ×; vibrazione brevissima e puntino.
  if (c.after('type')) {
    const k = typing([...digits(N), '*'], t, b('type') + 2.4, 0.3);
    s.calc.expr = k.expr;
    s.calc.tap = k.tap;
    if (t > k.end) {
      s.calc.dot = 'on';
      s.buzz = t < k.end + 0.25 ? 1 : 0;
    }
  }
  // multiply: 612 =
  if (c.after('multiply')) {
    const k = typing(['6', '1', '2', '='], t, b('multiply') + 0.6, 0.38, { expr: N + '*', done: false });
    s.calc.expr = k.expr;
    s.calc.done = k.done;
    s.calc.tap = k.tap;
    s.calc.dot = 'on';
  }
  // check: numero sbagliato, non succede nulla; lo si ridigita.
  if (c.after('check')) {
    const t0 = b('check');
    const wrong = N.slice(0, 7) + String((Number(N[7]) + 1) % 10);
    s.calc = { ...calc0(), mode: 1 };
    const a = typing(['C', ...digits(wrong), '*'], t, t0 + 1.2, 0.27);
    s.calc.expr = a.expr;
    s.calc.tap = a.tap;
    if (t > a.end + 2.2) {
      const r = typing(['C', ...digits(N), '*'], t, a.end + 2.2, 0.27);
      s.calc.expr = r.expr;
      s.calc.tap = r.tap;
      if (t > r.end) { s.calc.dot = 'on'; s.buzz = t < r.end + 0.25 ? 1 : 0; }
    }
    s.note = null;
  }
  // enter: il puntino; lo spettatore tocca Visita Wikipedia e il puntino si scurisce.
  if (c.after('enter')) {
    const t0 = b('enter');
    s.calc = { ...calc0(), mode: 1, expr: N + '*', dot: 'on' };
    s.zoom = { phone: 'calc', sel: '#dot', scale: 2.4, amount: Math.min(ease(t, t0 + 1, t0 + 2.2), 1 - ease(t, t0 + 5.2, t0 + 6.2)) };
    const tp = t0 + 6.6;
    s.spec.tap = tap('.biglink', t, tp, 0.4);
    if (t > tp + 0.4) { s.spec = { page: 'article', scroll: 0 }; s.calc.dot = 'live'; }
    s.calc.ring = t > t0 + 1.6 ? '#dot' : null;
    if (t > tp + 0.6) s.zoom = { phone: 'calc', sel: '#dot', scale: 2.4, amount: Math.min(ease(t, tp + 0.6, tp + 1.6), 1 - ease(t, c.timing.duration - 0.4, c.timing.duration + 0.6)) };
  }
  return s;
}

// ---------------------------------------------------------------- 03 Scegliere l'effetto: il tasto %
export function effetto(c: Clock, ctx: SceneContext): Scene {
  const t = c.t, s = scene0();
  const b = (id: string) => c.beat(id).start;
  s.show = { spec: 0, calc: 1 };
  s.calc = calc0();
  const pctAt = (times: number[]) => {
    let m = 0;
    for (const x of times) if (t > x) m++;
    s.calc.mode = (m % 3) as 0 | 1 | 2;
    for (const x of times) s.calc.tap = tap('.pct', t, x) ?? s.calc.tap;
  };

  // how: a display vuoto ogni % cambia effetto senza toccare il display.
  const h = b('how');
  pctAt([h + 5.5, h + 6.6, h + 7.7]);
  s.note = {
    title: L(ctx, 'Il tasto %', 'The % key'),
    text: L(ctx, 'A display vuoto, sul risultato dopo =, o subito dopo un operatore:\nogni % passa all’effetto successivo.', 'With an empty display, on the result after =, or right after an operator:\neach % moves to the next effect.'),
    opacity: fade(t, h + 0.6, b('dots') - 0.5),
  };

  // dots: zoom sui puntini dentro il tasto.
  if (c.after('dots')) {
    const t0 = b('dots');
    pctAt([t0 + 1.6, t0 + 3.4]);
    s.zoom = { phone: 'calc', sel: '.pct', scale: 3.4, amount: Math.min(ease(t, t0 + 0.2, t0 + 1.2), 1 - ease(t, b('m0') - 0.7, b('m0') + 0.2)) };
    s.note = null;
  }
  const modeNote = (id: string, mode: 0 | 1 | 2, title: string, text: string, peek: string) => {
    if (!c.after(id)) return;
    const t0 = c.beat(id).start;
    s.calc = { ...calc0(), mode, dot: mode ? 'live' : '', peek, tap: mode === 0 ? null : tap('.pct', t, t0 + 0.2) };
    s.zoom = { phone: 'calc', sel: '.pct', scale: 2.6, amount: Math.min(ease(t, t0 + 0.4, t0 + 1.2), 1 - ease(t, t0 + 2.6, t0 + 3.4)) };
    s.note = { title, text, opacity: fade(t, t0 + 3.2, c.beat(id).end - 0.3) };
  };
  modeNote('m0', 0, L(ctx, 'Nessun puntino', 'No dots'), L(ctx, 'Calcolatrice normale.\nOrologio, righello e pressione lunga su C non fanno nulla.', 'A normal calculator.\nClock, ruler and long-press on C do nothing.'), '');
  modeNote('m1', 1, L(ctx, 'Un puntino in basso', 'One dot at the bottom'), L(ctx, 'Lettura della mente.\nIn grigio: la ricerca, la voce aperta, la parola toccata.', 'Mind reading.\nIn grey: the search, the article opened, the word tapped.'), ctx.summary.title);
  if (c.after('m1') && c.since('m1') > 4.5) s.lens = Math.min(ease(t, b('m1') + 4.5, b('m1') + 5.3), 1 - ease(t, b('m2') - 0.8, b('m2')));
  modeNote('m2', 2, L(ctx, 'Un puntino in basso e uno in alto', 'One dot at the bottom, one on top'), L(ctx, 'Forzatura.\nIn grigio solo l’istruzione per la tua parola force.\nLe notifiche a schermo bloccato arrivano solo qui.', 'Force.\nIn grey, only the instruction for your force word.\nLock-screen notifications only arrive here.'), '');
  if (c.after('m2')) {
    s.calc.outs = 'live';
    s.calc.fw = ctx.ex.forceWords;
    s.calc.peek = '@outs';
    s.spec = { page: 'article', scroll: STOP(ctx) };
    if (c.since('m2') > 4) s.lens = Math.min(ease(t, b('m2') + 4, b('m2') + 4.8), 1 - ease(t, b('percent') - 0.8, b('percent')));
  }

  // percent: mentre scrivi un numero, % è la percentuale; il terzo % torna a nessun puntino.
  if (c.after('percent')) {
    const t0 = b('percent');
    s.calc = { ...calc0(), mode: 2 };
    const k = typing(['2', '0', '0', '*', '1', '0', '%'], t, t0 + 0.8, 0.36);
    s.calc.expr = k.expr;
    s.calc.tap = k.tap;
    s.zoom = { phone: 'calc', sel: '#display', scale: 1.5, amount: Math.min(ease(t, t0 + 0.6, t0 + 1.4), 1 - ease(t, t0 + 5.4, t0 + 6.2)) };
    if (t > t0 + 6.4) {
      const r = typing(['C'], t, t0 + 6.4, 0.3);
      s.calc.expr = r.expr;
      s.calc.tap = r.tap;
      if (t > t0 + 7.4) { s.calc.mode = 0; s.calc.tap = tap('.pct', t, t0 + 7.4) ?? s.calc.tap; }
      s.zoom = { phone: 'calc', sel: '.pct', scale: 2.6, amount: Math.min(ease(t, t0 + 6.8, t0 + 7.4), 1 - ease(t, t0 + 9.6, t0 + 10.4)) };
    }
    s.note = { title: L(ctx, '200 × 10 %', '200 × 10 %'), text: L(ctx, 'Mentre scrivi un numero, % è una percentuale come in ogni calcolatrice.\n\nL’effetto resta salvato anche se chiudi l’app.', 'While typing a number, % is a percentage, like any calculator.\n\nThe effect stays saved even if you close the app.'), opacity: fade(t, t0 + 1, c.timing.duration) };
  }
  return s;
}
