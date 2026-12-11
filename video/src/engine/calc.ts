// Applica uno stato alla calcolatrice vera (public/snap/<lingua>/calc.html, cioè performer.html senza script).
// Fa quello che fa il JavaScript della calcolatrice: classi m0/m1/m2 e histmode, testi del display e della cronologia.
// I numeri passano dalle stesse funzioni della calcolatrice (src/generated/calc-logic.js).
import { evaluate, fmtNum, pretty, resultStr } from '../generated/calc-logic.js';
import { decorate } from './touch.ts';
import type { CalcState } from './types.ts';

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Uscite della forzatura, come le mostra la calcolatrice. */
export interface Outs { html: string; line: string; word: string; title: string; body: string }

/** innerHTML solo se cambia: ricreare le immagini a ogni fotogramma le farebbe ricaricare. */
function setHtml(el: HTMLElement, html: string): void {
  if (el.dataset.html === html) return;
  el.dataset.html = html;
  el.innerHTML = html;
}

export function applyCalc(doc: Document, s: CalcState, outs: Outs | null): void {
  const $ = (id: string) => doc.getElementById(id)!;
  const app = $('app');
  // Altezza della tastiera misurata a cronologia chiusa, come fa setHist().
  if (!app.dataset.padh) {
    app.classList.remove('histmode');
    app.dataset.padh = String($('pad').offsetHeight);
    app.style.setProperty('--padh', app.dataset.padh + 'px');
  }
  app.classList.remove('m0', 'm1', 'm2');
  app.classList.add('m' + s.mode);
  app.classList.toggle('histmode', s.hist && s.mode > 0);

  $('dot').className = s.dot;
  // '@outs': la riga calcolata dalle righe sullo schermo dello spettatore, come show(2, …) della calcolatrice.
  const peek = s.peek === '@outs' ? (outs ? outs.line : '✕') : s.peek;
  $('peekline').textContent = s.mode ? peek : '';

  // Display: come render() della calcolatrice.
  setHtml($('expr'), s.expr ? pretty(s.expr) : '');
  const len = $('expr').textContent!.length;
  $('expr').style.fontSize = (len <= 10 ? 44 : len <= 14 ? 38 : len <= 20 ? 32 : 28) + 'px';
  let pv = '';
  if (!s.done && /[+\-*/%]/.test(s.expr.replace(/^-/, ''))) {
    const v = evaluate(s.expr);
    const r = v === null ? null : resultStr(v);
    if (r !== null) pv = r.includes('E') ? r : (r.startsWith('-') ? '−' : '') + fmtNum(r.replace('-', ''));
  }
  $('preview').textContent = pv;

  // Cronologia.
  setHtml($('hTitle'), s.hTitle
    ? `<div class="t">${esc(s.hTitle.t)}</div><div class="d">${esc(s.hTitle.d)}</div>` +
      (s.hTitle.img ? `<img src="${esc(s.hTitle.img)}" alt="">` : '') + `<div class="ex">${esc(s.hTitle.ex)}</div>`
    : '<div class="row">Nessuna cronologia</div>');
  $('hQ').textContent = s.hQ || '—';
  $('hSec').textContent = s.hSec || '—';
  $('hWord').textContent = s.hWord || '—';
  ($('fw') as HTMLInputElement).value = s.fw ?? '';
  ($('mo') as HTMLInputElement).checked = !!s.mo;
  $('moInfo').textContent = s.moInfo ?? '';
  // Stessi testi di notifUi(): pronte senza collegamento, attive con il collegamento.
  $('notif').className = s.notif && s.notif !== 'off' ? 'on' : '';
  $('notif').textContent = s.notif === 'on' ? 'Notifiche a schermo bloccato attive ✓'
    : s.notif === 'ready' ? 'Notifiche pronte: si attivano col collegamento' : 'Attiva notifiche a schermo bloccato';
  setHtml($('outs'), !s.outs || s.outs === 'none' ? '<div class="none">Nessuna schermata ricevuta</div>'
    : outs ? outs.html
    : s.outs === 'moabt' ? '<div class="none">Nessun paragrafo inizia sullo schermo: fai scorrere ancora</div>'
    : '<div class="none">Nessuna parola force sullo schermo: fai scorrere ancora</div>');
  $('hist').scrollTop = s.histScroll ?? 0;

  $('lock').classList.toggle('on', !!s.lock);
  $('lockWord').textContent = s.lockWord === '@outs' ? (outs ? outs.word : '✕') : s.lockWord ?? '';

  decorate(doc, s.tap ?? null, s.ring ?? null);
}
