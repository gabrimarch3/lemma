// Sessioni spettatore ↔ mago, in memoria: durano 30 minuti e vivono solo durante l'effetto.
// Una sessione nasce quando lo spettatore apre il sito di copertura; il mago la "prende" digitando il numero.
import crypto from 'node:crypto';
import type { Res } from '../../http/context.ts';
import { sseSend } from '../../http/context.ts';
import type { PushSubscription } from '../../lib/webpush.ts';

export const SESSION_TTL_MS = 30 * 60 * 1000;

export interface SpectatorEvent {
  type: string;
  t?: number;
  [k: string]: unknown;
}

export interface Session {
  code: string;
  created: number;
  lastSeen: number;
  /** Account del mago che ha digitato il numero: solo lui vede gli eventi. */
  owner: string | null;
  paired: boolean;
  connected: boolean;
  events: SpectatorEvent[];
  performers: Set<Res>;
  spectators: Set<Res>;
  pushSubs: Map<string, PushSubscription>;
  pushTimer: NodeJS.Timeout | null;
  pushNext: string | null;
  pushSig: string | null;
  pushAt: number;
  /** Force MOABT scelto dal mago: parole force (solo per la durata della sessione) e paragrafi già riscritti. */
  moabt: { on: boolean; words: string[]; used: number };
}

// ---------- Numero di collegamento ----------
// Mostrato allo spettatore: "6" + codice (6 cifre) + cifra di controllo = 8 cifre, es. 61.234.567

/** Cifra di controllo pesata (1,3,1,3...): intercetta errori di battitura e scambi di cifre. */
export function checkDigit(s: string): string {
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}
export function encodeCode(code: string): string {
  const d = '6' + code;
  return d + checkDigit(d);
}
/** Codice di sessione dal numero digitato dal mago, o null se non valido. */
export function decodeNumber(num: string): string | null {
  const d = String(num).replace(/\D/g, '');
  if (d.length !== 8 || d[0] !== '6') return null;
  if (checkDigit(d.slice(0, 7)) !== d[7]) return null;
  return d.slice(1, 7);
}
export const formatThousands = (n: number | string) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export class SessionStore {
  readonly #sessions = new Map<string, Session>();
  readonly #sweeper: NodeJS.Timeout;

  constructor() {
    this.#sweeper = setInterval(() => {
      for (const code of this.#sessions.keys()) this.get(code);
    }, 60_000);
    this.#sweeper.unref();
  }

  create(): Session {
    let code: string;
    do code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    while (this.#sessions.has(code));
    const s: Session = {
      code, created: Date.now(), lastSeen: Date.now(), owner: null, paired: false, connected: false,
      events: [], performers: new Set(), spectators: new Set(), pushSubs: new Map(),
      pushTimer: null, pushNext: null, pushSig: null, pushAt: 0,
      moabt: { on: false, words: [], used: 0 },
    };
    this.#sessions.set(code, s);
    return s;
  }

  /** Sessione attiva, oppure null (scaduta o inesistente). */
  get(code: string | null | undefined): Session | null {
    const s = code ? this.#sessions.get(code) : undefined;
    if (!s) return null;
    if (Date.now() - s.lastSeen > SESSION_TTL_MS) {
      this.close(s);
      return null;
    }
    return s;
  }

  has(code: string): boolean {
    return this.#sessions.has(code);
  }

  close(s: Session): void {
    if (s.pushTimer) clearTimeout(s.pushTimer);
    for (const r of [...s.performers, ...s.spectators]) r.end();
    this.#sessions.delete(s.code);
  }

  /** Registra un evento e lo inoltra ai maghi collegati. */
  emit(s: Session, ev: SpectatorEvent): void {
    ev.t = Date.now();
    s.events.push(ev);
    if (s.events.length > 300) s.events.shift();
    for (const r of s.performers) sseSend(r, ev);
  }

  /** Chiude tutti gli stream (arresto del server). */
  closeAll(): void {
    clearInterval(this.#sweeper);
    for (const s of this.#sessions.values()) this.close(s);
  }
}
