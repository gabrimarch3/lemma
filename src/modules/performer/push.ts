// Notifiche push del peek, per quando la calcolatrice è in tasca o a schermo bloccato.
import { PushSender, type PushSubscription } from '../../lib/webpush.ts';
import type { Session, SessionStore, SpectatorEvent } from './sessions.ts';

// Solo servizi push reali (Chrome/Android, Firefox, Safari, Edge): il server non contatta altri indirizzi.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/;
// Al massimo una notifica ogni PUSH_GAP ms per sessione. Le schermate arrivate nel frattempo non si accumulano:
// allo scadere parte solo l'ultima. Se le righe utili non sono cambiate, non parte niente.
const PUSH_GAP = 3000;

interface Line {
  w: string[];
  ps: boolean;
  pe: boolean;
  /** Paragrafo preparato dal force MOABT. */
  m?: boolean;
}

/** Parole di una riga fino alla prima "lunga" compresa (quelle che servono al MOABT) più l'ultima. */
function moabtPrefix(l: Line): string[] {
  const k = l.w.findIndex((w) => (w.match(/\p{L}+/gu) ?? []).some((x) => x.length > 6));
  const head = l.w.slice(0, k < 0 ? Math.min(4, l.w.length) : k + 1);
  return head.length < l.w.length ? [...head, l.w[l.w.length - 1]!] : head;
}

/** Iscrizione valida e verso un servizio push noto, altrimenti null. */
export function parseSubscription(body: Record<string, unknown>): PushSubscription | null {
  const endpoint = String(body.endpoint ?? '');
  let host = '';
  try {
    const u = new URL(endpoint);
    host = u.protocol === 'https:' ? u.hostname : '';
  } catch {
    return null;
  }
  if (!PUSH_HOSTS.test(host)) return null;
  const keys = (body.keys ?? {}) as Record<string, unknown>;
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return null;
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/**
 * Solo le righe che servono al calcolo dell'uscita (il payload push è limitato a ~4 KB):
 * prima e ultima riga intere, e le prime due righe di inizio/fine paragrafo con la sola parola utile.
 */
export function viewPayload(ev: SpectatorEvent): string {
  const L = (ev.lines as Line[]).filter((l) => l.w.length);
  const n = L.length;
  let ps = 0;
  let pe = 0;
  const lines: Line[] = [];
  L.forEach((l, i) => {
    const edge = i === 0 || i === n - 1;
    const keepPs = l.ps && ++ps <= 2;
    const keepPe = l.pe && ++pe <= 2;
    if (edge) lines.push(l.m ? l : { w: l.w, ps: l.ps, pe: l.pe });
    else if (keepPs) lines.push({ w: moabtPrefix(l), ps: l.ps, pe: l.pe, ...(l.m ? { m: true } : {}) });
    else if (keepPe) lines.push({ w: l.w.length > 1 ? [l.w[0]!, l.w[l.w.length - 1]!] : l.w, ps: l.ps, pe: l.pe });
    else if (ps === 1 && pe === 0 && L[i - 1]?.ps) lines.push({ w: l.w.slice(0, 4), ps: false, pe: false }); // seguito del primo paragrafo
  });
  return JSON.stringify({ type: 'view', t: ev.t, lines });
}

export class PushService {
  readonly sender: PushSender;
  readonly #sessions: SessionStore;

  constructor(sender: PushSender, sessions: SessionStore) {
    this.sender = sender;
    this.#sessions = sessions;
  }

  subscribe(s: Session, sub: PushSubscription): void {
    if (s.pushSubs.size >= 3 && !s.pushSubs.has(sub.endpoint)) s.pushSubs.delete(s.pushSubs.keys().next().value as string);
    s.pushSubs.set(sub.endpoint, sub);
  }

  notify(s: Session, ev: SpectatorEvent): void {
    if (!s.pushSubs.size) return;
    const payload = viewPayload(ev);
    if (Buffer.byteLength(payload) > 3800) return;
    s.pushNext = payload;
    if (s.pushTimer) return;
    s.pushTimer = setTimeout(() => {
      s.pushTimer = null;
      const p = s.pushNext;
      s.pushNext = null;
      const sig = p && JSON.stringify((JSON.parse(p) as { lines: unknown }).lines);
      if (!p || sig === s.pushSig || !this.#sessions.has(s.code)) return;
      s.pushSig = sig;
      s.pushAt = Date.now();
      this.#send(s, p);
    }, Math.max(0, s.pushAt + PUSH_GAP - Date.now()));
  }

  #send(s: Session, payload: string): void {
    for (const [endpoint, sub] of s.pushSubs) {
      this.sender.send(sub, payload).then((st) => {
        if (st === 404 || st === 410) s.pushSubs.delete(endpoint);
        else if (st >= 400) console.warn('[push] rifiutato dal servizio:', st);
      }).catch((e: Error) => console.warn('[push] non inviato:', e.message));
    }
  }
}
