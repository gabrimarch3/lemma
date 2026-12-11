import type { Example, Lang } from '../data/example.ts';

export interface ChapterTiming { audio: string; duration: number; beats: { id: string; start: number; end: number }[] }

/** Un tocco sullo schermo: selettore CSS (o coordinate) e avanzamento 0..1 (1 = dito sollevato). */
export interface Tap { sel?: string; x?: number; y?: number; p: number; hold?: boolean }

export interface CalcState {
  mode: 0 | 1 | 2;
  /** Espressione interna, come nella calcolatrice: cifre, '.', + - * / ( ) % */
  expr: string;
  /** Risultato già calcolato (dopo =): mostra solo expr, senza anteprima. */
  done?: boolean;
  dot: '' | 'on' | 'live';
  peek: string;
  hist: boolean;
  hTitle?: { t: string; d: string; img?: string | null; ex: string } | null;
  hQ?: string;
  hSec?: string;
  hWord?: string;
  fw?: string;
  /** Mostra le uscite della forzatura calcolate sulle righe visibili dello spettatore. */
  outs?: 'none' | 'live' | 'moabt';
  mo?: boolean;
  moInfo?: string;
  notif?: 'off' | 'ready' | 'on';
  lock?: boolean;
  lockWord?: string;
  tap?: Tap | null;
  /** Evidenzia un elemento (anello) per spiegarlo. */
  ring?: string | null;
  /** Scorrimento della cronologia, in px. */
  histScroll?: number;
}

export interface SpecState {
  page: 'cover' | 'article';
  scroll: number;
  search?: { q: string } | null;
  tap?: Tap | null;
  /** Parola toccata nel testo (evidenziata come selezione). */
  word?: string | null;
  ring?: string | null;
  /** Riscrittura MOABT visibile: prima frase del paragrafo n-esimo sostituita. */
  moabt?: { para: number; text: string; mark?: number } | null;
  /** Etichetta "Wikipedia vera" dopo il ritorno. */
  real?: boolean;
}

/** Cartello di testo accanto al telefono (quando ce n'è uno solo). opacity 0..1. */
export interface Note { title?: string; text: string; opacity: number }

export interface Scene {
  /** Quanto si vede ciascun telefono (0..1): con uno solo, sta al centro. */
  show: { spec: number; calc: number };
  calc: CalcState;
  spec: SpecState;
  /** Scossa della calcolatrice (vibrazione), 0..1. */
  buzz?: number;
  /** Lente d'ingrandimento sulla calcolatrice o sulla pagina. */
  /** Inquadratura ravvicinata su un elemento di una delle pagine; amount 0..1. */
  zoom?: { phone: 'calc' | 'spec'; sel: string; scale: number; amount: number } | null;
  note?: Note | null;
  /** Lente sul display della calcolatrice (seconda copia vera, ingrandita): 0..1. */
  lens?: number;
  /** Schermata di blocco con notifica (capitolo 5). */
  lock?: { notif: number; aod?: boolean; tapIcon?: number; opacity: number } | null;
  /** Schermata home con l'icona della calcolatrice: opacità, comparsa dell'icona, tocco. */
  home?: { opacity: number; icon: number; tap?: number } | null;
}

export interface Summary { title: string; description: string; extract: string; image: string | null }
export interface SceneContext {
  lang: Lang;
  ex: Example;
  summary: Summary;
  /** La copia di Wikipedia dello spettatore, per misurare dove sono le parole (null finché non è caricata). */
  article: () => Document | null;
}
