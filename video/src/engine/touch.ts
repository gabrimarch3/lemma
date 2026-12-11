// Tocchi e evidenziazioni disegnati dentro la pagina vera (come "Mostra tocchi" delle opzioni sviluppatore di Android).
import type { Tap } from './types.ts';

const STYLE = `
#__tap { position:fixed; z-index:2147483646; width:46px; height:46px; margin:-23px 0 0 -23px; border-radius:50%;
  background:rgba(40,40,40,.28); border:2px solid rgba(255,255,255,.9); box-shadow:0 0 0 1px rgba(0,0,0,.12); pointer-events:none; display:none; }
#__tap svg { position:absolute; inset:-9px; width:60px; height:60px; transform:rotate(-90deg); }
#__ring { position:fixed; z-index:2147483645; border-radius:14px; pointer-events:none; display:none;
  box-shadow:0 0 0 3px #3b5bdb, 0 0 0 9px rgba(59,91,219,.18); }
.__pressed { filter:brightness(.9); }
`;

let fontBase = '';
/** Cartella dei font (Roboto, come sui telefoni Android): la imposta il video con staticFile(). */
export function setFontBase(url: string): void {
  fontBase = url.replace(/\/?$/, '/');
}
const fontFaces = () => [400, 500, 700].flatMap((w) => ['latin', 'latin-ext'].map((r) =>
  `@font-face{font-family:Roboto;font-weight:${w};font-style:normal;font-display:block;src:url(${fontBase}roboto-${r}-${w}-normal.woff2) format('woff2');` +
  (r === 'latin' ? 'unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}' : 'unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;}'))).join('\n');

/** Prepara un documento appena caricato: font del telefono e livelli per tocchi ed evidenziazioni. */
export function prepareDoc(doc: Document): void {
  ensure(doc);
}

function ensure(doc: Document): { tap: HTMLElement; ring: HTMLElement } {
  if (!doc.getElementById('__tap')) {
    const st = doc.createElement('style');
    st.textContent = fontFaces() + STYLE;
    doc.head.appendChild(st);
    const tap = doc.createElement('div');
    tap.id = '__tap';
    tap.innerHTML = '<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="27" fill="none" stroke="#3b5bdb" stroke-width="4" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/></svg>';
    const ring = doc.createElement('div');
    ring.id = '__ring';
    doc.body.append(tap, ring);
  }
  return { tap: doc.getElementById('__tap')!, ring: doc.getElementById('__ring')! };
}

export function target(doc: Document, sel: string): HTMLElement | null {
  return doc.querySelector<HTMLElement>(sel);
}

export function decorate(doc: Document, tap: Tap | null, ring: string | null): void {
  const { tap: t, ring: r } = ensure(doc);
  for (const el of doc.querySelectorAll('.__pressed')) el.classList.remove('__pressed');

  if (tap && tap.p >= 0 && tap.p < 1) {
    let x = tap.x ?? 0, y = tap.y ?? 0;
    if (tap.sel) {
      const el = target(doc, tap.sel);
      if (el) {
        const rc = el.getBoundingClientRect();
        x = rc.left + rc.width / 2;
        y = rc.top + rc.height / 2;
        if (tap.p < 0.85) el.classList.add('__pressed');
      }
    }
    // Compare, resta premuto, scompare.
    const fadeIn = Math.min(1, tap.p / 0.12), fadeOut = tap.p > 0.85 ? (1 - tap.p) / 0.15 : 1;
    t.style.display = 'block';
    t.style.left = x + 'px';
    t.style.top = y + 'px';
    t.style.opacity = String(Math.min(fadeIn, fadeOut));
    t.style.transform = `scale(${0.7 + 0.3 * fadeIn})`;
    const c = t.querySelector('circle')!;
    // Pressione lunga: l'anello si riempie mentre il dito resta giù.
    c.setAttribute('stroke-dasharray', tap.hold ? `${Math.min(100, (tap.p / 0.85) * 100)} 100` : '0 100');
  } else t.style.display = 'none';

  const el = ring ? target(doc, ring) : null;
  if (el) {
    const rc = el.getBoundingClientRect();
    const pad = 6;
    Object.assign(r.style, { display: 'block', left: rc.left - pad + 'px', top: rc.top - pad + 'px', width: rc.width + pad * 2 + 'px', height: rc.height + pad * 2 + 'px' });
  } else r.style.display = 'none';
}
