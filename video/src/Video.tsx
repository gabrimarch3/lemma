// Un capitolo della video-guida: voce di ElevenLabs, due telefoni con le pagine vere, sottotitoli.
// Le pagine sono le istantanee generate da scripts/prepare.ts con il codice del server; ogni fotogramma
// la scena (src/scenes) decide lo stato e il motore (src/engine) lo applica al DOM vero, come farebbe il JavaScript dell'app.
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ChromeBar, CHROME_H, BEZEL, Phone, SCREEN_H, SCREEN_W, STATUS_H, StatusBar } from './components/Phone.tsx';
import { HomeScreen, LockScreen } from './components/Overlays.tsx';
import { EXAMPLE, type Lang } from './data/example.ts';
import { CHAPTERS } from './data/script.ts';
import timings from './data/timings.json';
import { applyCalc } from './engine/calc.ts';
import { Clock, ease } from './engine/clock.ts';
import { applySpec, forceOuts, visibleLines } from './engine/spec.ts';
import { prepareDoc, setFontBase } from './engine/touch.ts';
import type { ChapterTiming, Scene, SceneContext, Summary } from './engine/types.ts';
import { SCENES } from './scenes/index.ts';
import sumIt from '../public/snap/it/summary.json';
import sumEn from '../public/snap/en/summary.json';
const summaries: Record<Lang, Summary> = { it: sumIt, en: sumEn };

/** Silenzio prima della voce e dopo, per entrare e uscire con calma. */
export const LEAD = 0.8;
export const TAIL = 1.6;

export const UI = {
  it: { spec: 'Spettatore', calc: 'Tu', app: 'Calcolatrice', guide: 'Guida di Lemma', date: 'ven 11 dic', domain: 'tuodominio.it', wiki: 'it.m.wikipedia.org' },
  en: { spec: 'Spectator', calc: 'You', app: 'Calcolatrice', guide: 'Lemma guide', date: 'Fri 11 Dec', domain: 'yourdomain.com', wiki: 'it.m.wikipedia.org' },
} as const;

export function chapterTiming(lang: Lang, chapter: string): ChapterTiming {
  const t = (timings as Record<string, Record<string, ChapterTiming>>)[lang]?.[chapter];
  if (!t) throw new Error(`manca la voce per ${lang}/${chapter}: esegui npm run timings`);
  return t;
}

// Stage
const W = 1920, H = 1080;
const PHONE_S = 0.9;
const PHONE_TOP = 150;
const PHONE_W = (SCREEN_W + BEZEL * 2) * PHONE_S;

/** Sottotitoli: la battuta divisa in frasi, ognuna per una durata proporzionale alla sua lunghezza. */
function subtitle(text: string, t: number, start: number, end: number): { line: string; opacity: number } {
  const parts = text.match(/[^.!?»”]+(?:[.!?]+[»”]?|[»”]|$)\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  // Frasi troppo brevi unite alla successiva.
  const lines: string[] = [];
  for (const p of parts) {
    if (lines.length && lines[lines.length - 1]!.length < 28) lines[lines.length - 1] += ' ' + p;
    else lines.push(p);
  }
  const total = lines.reduce((a, l) => a + l.length, 0);
  let t0 = start;
  for (const l of lines) {
    const t1 = t0 + ((end - start) * l.length) / total;
    if (t < t1) return { line: l, opacity: Math.min(1, (t - start + 0.3) / 0.3, (end + 0.25 - t) / 0.25) };
    t0 = t1;
  }
  return { line: lines[lines.length - 1]!, opacity: Math.max(0, Math.min(1, (end + 0.25 - t) / 0.25)) };
}

export const GuideVideo: React.FC<{ lang: Lang; chapter: string }> = ({ lang, chapter }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timing = chapterTiming(lang, chapter);
  const ch = CHAPTERS.find((c) => c.id === chapter)!;
  const ui = UI[lang];
  const [handle] = useState(() => delayRender('pagine della guida', { timeoutInMilliseconds: 120000 }));
  const [ready, setReady] = useState(false);
  const articleRef = useRef<HTMLIFrameElement>(null);
  const t = frame / fps - LEAD;
  const clock = new Clock(t, timing);
  const ctx: SceneContext = { lang, ex: EXAMPLE[lang], summary: summaries[lang], article: () => (ready ? articleRef.current?.contentDocument ?? null : null) };
  const scene: Scene = SCENES[chapter]!(clock, ctx);

  // Pagine vere negli iframe: si aspetta che siano caricate (immagini e font compresi) prima del primo fotogramma.
  const calcRef = useRef<HTMLIFrameElement>(null);
  const lensRef = useRef<HTMLIFrameElement>(null);
  const coverRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(new Set<string>());
  const onLoad = useCallback((name: string) => async () => {
    loaded.current.add(name);
    if (loaded.current.size < 4) return;
    setFontBase(staticFile('fonts/'));
    const docs = [calcRef, coverRef, articleRef, lensRef].map((r) => r.current!.contentDocument!);
    for (const d of docs) prepareDoc(d);
    await Promise.all(docs.flatMap((d) => [400, 500, 700].map((w) => d.fonts.load(`${w} 16px Roboto`).catch(() => null))));
    await Promise.all(docs.map((d) => d.fonts.ready));
    // L'immagine della voce nella cronologia: già decodificata prima del primo fotogramma.
    if (ctx.summary.image) {
      const img = docs[0]!.createElement('img');
      img.src = ctx.summary.image;
      await img.decode().catch(() => null);
    }
    setReady(true);
  }, [ctx.summary.image]);

  useLayoutEffect(() => {
    if (!ready) return;
    const calc = calcRef.current!.contentDocument!;
    const cover = coverRef.current!.contentDocument!;
    const article = articleRef.current!.contentDocument!;
    applySpec(cover, article, scene.spec);
    const outs = scene.calc.outs && scene.calc.outs !== 'none'
      ? forceOuts(visibleLines(article), scene.calc.fw ?? '', scene.calc.outs === 'moabt')
      : null;
    // La parola dell'uscita evidenziata sulla pagina dello spettatore.
    if (scene.spec.word === '@outs') applySpec(cover, article, scene.spec, outs?.word ?? null);
    applyCalc(calc, scene.calc, outs);
    applyCalc(lensRef.current!.contentDocument!, { ...scene.calc, tap: null, ring: null }, outs);
    stageRef.current!.style.transform = camera(scene, positions(scene), { calc, cover, article });
    if (scene.lock) {
      const n = lockText(scene, ctx, article);
      for (const el of stageRef.current!.querySelectorAll<HTMLElement>('[data-lock]')) el.textContent = el.dataset.lock === 'title' ? n.title : n.body;
    }
    continueRender(handle);
  });

  const pos = positions(scene);
  const sub = (() => {
    const b = clock.current();
    const beat = ch.beats.find((x) => x.id === b.id)!;
    return t < 0 || t > timing.duration ? { line: '', opacity: 0 } : subtitle(beat[lang], t, b.start, b.end);
  })();
  const buzz = scene.buzz ? Math.sin(frame * 2.6) * 5 * scene.buzz : 0;
  const snap = (f: string) => staticFile(`snap/${lang}/${f}`);
  const url = scene.spec.page === 'cover' ? ui.domain : scene.spec.real ? `${ui.wiki}/wiki/${ctx.ex.article}` : `${ui.domain}/wiki/${ctx.ex.article}`;
  const intro = ease(t, -LEAD, -LEAD + 0.5);

  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, #f4f6fa 0%, #e8ecf3 100%)', fontFamily: 'Inter, sans-serif', overflow: 'hidden' }}>
      <Sequence from={Math.round(LEAD * fps)} layout="none">
        <Audio src={staticFile(timing.audio)} />
      </Sequence>
      <div ref={stageRef} style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', opacity: intro }}>
        <Phone x={pos.spec.x} y={PHONE_TOP} scale={PHONE_S} opacity={pos.spec.o} label={ui.spec}>
          <StatusBar bg="#fff" />
          <ChromeBar url={url} />
          <iframe ref={coverRef} src={snap('cover.html')} onLoad={onLoad('cover')} style={frameStyle(STATUS_H + CHROME_H, scene.spec.page === 'cover')} />
          <iframe ref={articleRef} src={snap('article.html')} onLoad={onLoad('article')} style={frameStyle(STATUS_H + CHROME_H, scene.spec.page === 'article')} />
        </Phone>
        <Phone x={pos.calc.x} y={PHONE_TOP} scale={PHONE_S} opacity={pos.calc.o} shake={buzz} label={ui.calc}>
          <StatusBar bg={scene.calc.lock ? "#000" : "#fcfcfc"} dark={!!scene.calc.lock} />
          <iframe ref={calcRef} src={snap('calc.html')} onLoad={onLoad('calc')} style={frameStyle(STATUS_H, true)} />
          {scene.home && scene.home.opacity > 0 && <HomeScreen {...scene.home} label={ui.app} />}
          {scene.lock && scene.lock.opacity > 0 && <LockScreen {...scene.lock} app={ui.app} date={ui.date} />}
        </Phone>
        <Lens x={pos.calc.x} amount={(scene.lens ?? 0) * pos.calc.o}>
          <iframe ref={lensRef} src={snap('calc.html')} onLoad={onLoad('lens')} style={{ ...frameStyle(0, true), top: 0, height: SCREEN_H - STATUS_H }} />
        </Lens>
      </div>
      {/* Fuori dalla camera: il cartello non si ingrandisce con le inquadrature ravvicinate. */}
      {scene.note && scene.note.opacity > 0 && <NoteCard note={{ ...scene.note, opacity: scene.note.opacity * (1 - (scene.zoom?.amount ?? 0)) }} x={noteX(pos)} />}

      {/* Titolo del capitolo */}
      <div style={{ position: 'absolute', left: 64, top: 44, display: 'flex', alignItems: 'baseline', gap: 18, opacity: intro }}>
        <span style={{ fontSize: 26, fontWeight: 700, color: '#1f5fd1', fontVariantNumeric: 'tabular-nums' }}>{ch.num}</span>
        <span style={{ fontSize: 32, fontWeight: 700, color: '#1d2433' }}>{ch.title[lang]}</span>
      </div>
      <div style={{ position: 'absolute', right: 64, top: 50, fontSize: 20, fontWeight: 500, color: '#7a8296', opacity: intro }}>{ui.guide}</div>

      {/* Sottotitoli */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 42, display: 'flex', justifyContent: 'center', opacity: sub.opacity }}>
        {sub.line && (
          <div style={{ maxWidth: 1380, padding: '14px 28px', borderRadius: 14, background: 'rgba(22,27,38,.86)', color: '#fff', fontSize: 33, lineHeight: 1.32, fontWeight: 500, textAlign: 'center' }}>
            {sub.line}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/** Lente: la parte alta del display, ingrandita, appoggiata sullo schermo della calcolatrice. */
const LENS_K = 1.85, LENS_SRC_H = 44;
const Lens: React.FC<{ x: number; amount: number; children: React.ReactNode }> = ({ x, amount, children }) => {
  const w = SCREEN_W * LENS_K, h = LENS_SRC_H * LENS_K;
  return (
    <div style={{ position: 'absolute', left: x - w / 2, top: PHONE_TOP + 70, width: w, height: h, borderRadius: 22, overflow: 'hidden', background: '#fcfcfc',
      boxShadow: '0 18px 40px rgba(20,30,60,.28), 0 0 0 3px #1f5fd1', opacity: amount, transform: `scale(${0.9 + 0.1 * amount})`, visibility: amount > 0 ? 'visible' : 'hidden' }}>
      <div style={{ width: SCREEN_W, height: SCREEN_H, transform: `scale(${LENS_K})`, transformOrigin: '0 0' }}>{children}</div>
    </div>
  );
};

function frameStyle(top: number, visible: boolean): React.CSSProperties {
  return { position: 'absolute', left: 0, top, width: SCREEN_W, height: SCREEN_H - top, border: 0, visibility: visible ? 'visible' : 'hidden', background: '#fff' };
}

type Pos = { spec: { x: number; o: number }; calc: { x: number; o: number } };
/** Con due telefoni: spettatore a sinistra, tu a destra. Con uno solo: al centro. */
function positions(s: Scene): Pos {
  const gap = 330;
  return {
    spec: { x: W / 2 - gap * s.show.calc + -260 * (1 - s.show.spec) * s.show.calc, o: s.show.spec },
    calc: { x: W / 2 + gap * s.show.spec + 260 * (1 - s.show.calc) * s.show.spec, o: s.show.calc },
  };
}

/** Cartello di testo: dalla parte opposta al telefono visibile. */
function noteX(p: Pos): number {
  return p.calc.o >= p.spec.o ? p.calc.x - PHONE_W / 2 - 80 - 560 : p.spec.x + PHONE_W / 2 + 80;
}

const NoteCard: React.FC<{ note: NonNullable<Scene['note']>; x: number }> = ({ note, x }) => (
  <div style={{ position: 'absolute', left: x, top: 330, width: 560, opacity: note.opacity, transform: `translateY(${(1 - note.opacity) * 16}px)` }}>
    {note.title && <div style={{ fontSize: 40, fontWeight: 700, color: '#1d2433', marginBottom: 14, lineHeight: 1.15 }}>{note.title}</div>}
    <div style={{ fontSize: 28, lineHeight: 1.45, color: '#3d4350', whiteSpace: 'pre-line' }}>{note.text}</div>
  </div>
);

/** Inquadratura: avvicina la camera a un elemento della pagina (coordinate prese dal DOM vero). */
function camera(s: Scene, p: Pos, docs: { calc: Document; cover: Document; article: Document }): string {
  const z = s.zoom;
  if (!z || z.amount <= 0) return 'none';
  const doc = z.phone === 'calc' ? docs.calc : s.spec.page === 'cover' ? docs.cover : docs.article;
  const el = doc.querySelector(z.sel);
  if (!el) return 'none';
  const r = el.getBoundingClientRect();
  const top = z.phone === 'calc' ? STATUS_H : STATUS_H + CHROME_H;
  const px = p[z.phone].x - PHONE_W / 2 + (BEZEL + r.left + r.width / 2) * PHONE_S;
  const py = PHONE_TOP + (BEZEL + top + r.top + r.height / 2) * PHONE_S;
  const k = 1 + (z.scale - 1) * z.amount;
  const cx = W / 2, cy = 520;
  const dx = (cx - px) * z.amount, dy = (cy - py) * z.amount;
  return `translate(${dx}px, ${dy}px) translate(${px}px, ${py}px) scale(${k}) translate(${-px}px, ${-py}px)`;
}

/** Testo della notifica: lo stesso che calcola il service worker per le righe sullo schermo dello spettatore. */
function lockText(s: Scene, ctx: SceneContext, article: Document): { title: string; body: string } {
  const outs = forceOuts(visibleLines(article), s.calc.fw ?? ctx.ex.forceWords, s.calc.outs === 'moabt');
  return outs ? { title: outs.title, body: outs.body } : { title: '✕', body: 'Fai scorrere ancora' };
}
