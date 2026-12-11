// Tempo di un capitolo: secondi dall'inizio e posizione rispetto alle battute della voce.
import { Easing, interpolate } from 'remotion';
import type { ChapterTiming } from './types.ts';

export class Clock {
  readonly t: number;
  readonly timing: ChapterTiming;
  constructor(t: number, timing: ChapterTiming) {
    this.t = t;
    this.timing = timing;
  }
  beat(id: string) {
    const b = this.timing.beats.find((x) => x.id === id);
    if (!b) throw new Error(`battuta sconosciuta: ${id}`);
    return b;
  }
  /** Secondi dall'inizio della battuta (negativo prima). */
  since(id: string, offset = 0): number {
    return this.t - this.beat(id).start - offset;
  }
  /** Secondi dall'inizio della battuta, ma come frazione della sua durata (0..1, limitata). */
  frac(id: string): number {
    const b = this.beat(id);
    return Math.min(1, Math.max(0, (this.t - b.start) / Math.max(0.1, b.end - b.start)));
  }
  /** La battuta è iniziata (più offset secondi)? */
  after(id: string, offset = 0): boolean {
    return this.since(id, offset) >= 0;
  }
  /** Momento assoluto: inizio battuta + offset, oppure una frazione della battuta se offset è tra 0 e 1 e frac=true. */
  at(id: string, offset = 0): number {
    return this.beat(id).start + offset;
  }
  /** Battuta corrente. */
  current() {
    const bs = this.timing.beats;
    let cur = bs[0]!;
    for (const b of bs) if (this.t >= b.start) cur = b;
    return cur;
  }
}

/** Transizione morbida da a a b tra i secondi t0 e t1. */
export function ease(t: number, t0: number, t1: number, a = 0, b = 1): number {
  return interpolate(t, [t0, t1], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
}

/** Testo digitato lettera per lettera a partire da t0 (cps lettere al secondo). */
export function typed(text: string, t: number, t0: number, cps = 6): string {
  if (t < t0) return '';
  return text.slice(0, Math.min(text.length, Math.floor((t - t0) * cps) + 1));
}
