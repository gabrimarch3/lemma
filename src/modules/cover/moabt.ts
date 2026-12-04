// Force MOABT: l'inizio di ogni paragrafo viene riscritto perché la sua "prima parola lunga" sia una parola force.
// L'articolo resta quello vero: cambia solo la prima frase, il meno possibile, e solo se la riscrittura supera
// i controlli qui sotto. Altrimenti il paragrafo resta originale e la calcolatrice lo segnala.
//
// Regola che legge lo spettatore: "la prima parola lunga del primo paragrafo che inizia sullo schermo".
// Perché non ci siano dubbi su cosa sia "lunga": prima della parola force solo parole di al massimo PRE_MAX lettere,
// la parola force ha almeno MIN_LEN lettere ed è tra le prime MAX_POS parole del paragrafo.
import crypto from 'node:crypto';

export const MIN_LEN = 8;
export const PRE_MAX = 6;
export const MAX_POS = 4;

/** Avverbi d'apertura: stanno bene all'inizio di quasi ogni paragrafo enciclopedico, in qualsiasi voce. */
export const DEFAULT_WORDS = [
  'Successivamente', 'Inizialmente', 'Tradizionalmente', 'Storicamente', 'Attualmente',
  'Generalmente', 'Originariamente', 'Ufficialmente', 'Recentemente',
];

// Segnaposto nel testo mandato al modello: ⟦n⟧testo⟦/n⟧ per link e formattazione, ⟪n⟫ per note e simili.
const TOKEN_RE = /⟦(\d+)⟧([\s\S]*?)⟦\/\1⟧|⟪(\d+)⟫/g;
const WORD_RE = /\p{L}+/gu;

export const normWord = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const letters = (s: string) => [...s.matchAll(WORD_RE)].map((m) => m[0]);

/** Parole force utilizzabili: abbastanza lunghe, senza spazi, senza doppioni. */
export function usableWords(words: string[]): string[] {
  const seen = new Set<string>();
  return words
    .map((w) => w.trim())
    .filter((w) => /^\p{L}+$/u.test(w) && w.length >= MIN_LEN && !seen.has(normWord(w)) && seen.add(normWord(w)));
}

/** Testo che vede lo spettatore: segnaposto di link sostituiti dal loro testo, note tolte. */
export const visibleText = (s: string) => s.replace(TOKEN_RE, (_, _i, inner: string | undefined) => inner ?? '');

/** La parola force che lo spettatore troverebbe in questo testo, o null se la regola non dà una parola force. */
export function forcedWord(text: string, words: string[]): string | null {
  const ws = letters(visibleText(text));
  const targets = new Map(words.map((w) => [normWord(w), w]));
  for (let i = 0; i < ws.length && i < MAX_POS; i++) {
    const w = ws[i]!;
    if (w.length <= PRE_MAX) continue;
    if (w.length < MIN_LEN) return null; // parola di 7 lettere: "lunga" o no? Ambigua, non va bene.
    return targets.get(normWord(w)) ?? null;
  }
  return null;
}

export interface Para {
  id: number;
  /** Prima frase con i segnaposto. */
  text: string;
  /** Il seguito del paragrafo, solo come contesto per il modello. */
  after: string;
}
export interface Rewrite {
  id: number;
  text: string;
  word: string;
}

/** Controlla la riscrittura proposta dal modello. Ritorna la parola force, o null se va scartata. */
export function checkRewrite(orig: string, next: string, words: string[]): string | null {
  if (typeof next !== 'string' || !next.trim()) return null;
  // Segnaposto: nessuno inventato, nessuno ripetuto, testo dei link identico (si riusano gli elementi originali).
  const src = new Map<string, string | null>();
  for (const m of orig.matchAll(TOKEN_RE)) src.set(m[1] ?? m[3]!, m[2] ?? null);
  const used = new Set<string>();
  for (const m of next.matchAll(TOKEN_RE)) {
    const id = m[1] ?? m[3]!;
    if (!src.has(id) || used.has(id)) return null;
    if ((m[2] ?? null) !== src.get(id)) return null;
    used.add(id);
  }
  const rest = next.replace(TOKEN_RE, '');
  if (/[⟦⟧⟪⟫<>]/.test(rest)) return null;
  // Cambio minimo: lunghezza simile all'originale.
  const a = visibleText(orig).length;
  const b = visibleText(next).length;
  if (b < a * 0.6 || b > a * 1.6 + 40) return null;
  const w = forcedWord(next, words);
  if (!w) return null;
  // La parola force una volta sola nella frase: niente ripetizioni innaturali.
  if (letters(visibleText(next)).filter((x) => normWord(x) === normWord(w)).length !== 1) return null;
  return w;
}

const SYSTEM = `Sei un redattore esperto di Wikipedia in italiano. Ricevi le prime frasi di alcuni paragrafi di una voce e una lista di PAROLE.
Per ogni paragrafo riscrivi SOLO la frase data, in modo che contenga una delle PAROLE, rispettando TUTTE queste regole:
1. La parola va scritta esattamente come nella lista (al massimo con l'iniziale maiuscola se apre la frase). Non flettere, non cambiare genere o numero.
2. La parola deve stare tra le prime 4 parole della frase e TUTTE le parole prima di essa devono avere al massimo 6 lettere. La soluzione migliore è quasi sempre metterla come prima parola.
3. Scegli la parola che si adatta meglio al senso del paragrafo. Paragrafi vicini dovrebbero usare parole diverse.
4. Cambia il meno possibile: il resto della frase resta identico all'originale, parola per parola. Al massimo aggiusta una congiunzione o un avverbio vicino (es. togli "Inoltre," o "Poi" se metti "Successivamente").
5. Non inventare fatti, date o nomi. Il registro resta neutro ed enciclopedico, come Wikipedia. Grammatica e punteggiatura perfette.
6. La parola scelta deve comparire una volta sola nella frase. Nessun'altra parola di 7 o più lettere prima di essa.
7. I segnaposto ⟦n⟧testo⟦/n⟧ (link) e ⟪n⟫ (note) vanno conservati tali e quali, con lo stesso testo interno. Puoi spostarli, mai crearne di nuovi o modificarne il testo.
8. Se non è possibile senza forzare il senso o la grammatica, rispondi null per quel paragrafo.
Rispondi solo con JSON: {"items":[{"id":<id>,"text":"<frase riscritta>"|null}]}`;

export interface OpenAiConfig {
  key: string;
  model: string;
  reasoning: string;
  baseUrl: string;
}

/** Riscrive i paragrafi con OpenAI. Mette in cache il risultato per testo e parole: ricaricare la pagina non costa nulla. */
export class Moabt {
  readonly #cfg: OpenAiConfig | null;
  readonly #cache = new Map<string, { t: number; v: Rewrite | null }>();

  constructor(cfg: OpenAiConfig | null) {
    this.#cfg = cfg?.key ? cfg : null;
  }

  get available(): boolean {
    return !!this.#cfg;
  }

  async rewrite(title: string, paras: Para[], words: string[]): Promise<Rewrite[]> {
    const ws = usableWords(words);
    if (!this.#cfg || !ws.length || !paras.length) return [];
    const key = (p: Para) => crypto.createHash('sha1').update(ws.join('|') + '\n' + p.text).digest('hex');
    const out: Rewrite[] = [];
    const todo: Para[] = [];
    for (const p of paras) {
      // Il paragrafo funziona già così com'è: nessuna modifica.
      const already = forcedWord(p.text, ws);
      if (already) { out.push({ id: p.id, text: p.text, word: already }); continue; }
      const hit = this.#cache.get(key(p));
      if (hit) { if (hit.v) out.push({ ...hit.v, id: p.id }); continue; }
      todo.push(p);
    }
    if (todo.length) {
      let items: { id?: unknown; text?: unknown }[] = [];
      try {
        items = await this.#ask(title, todo, ws);
      } catch (e) {
        console.warn('[moabt] OpenAI non ha risposto:', (e as Error).message);
        return out;
      }
      for (const p of todo) {
        const it = items.find((x) => Number(x.id) === p.id);
        const text = typeof it?.text === 'string' ? it.text.trim() : '';
        const word = text ? checkRewrite(p.text, text, ws) : null;
        const v = word ? { id: p.id, text, word } : null;
        this.#remember(key(p), v);
        if (v) out.push(v);
      }
    }
    return out;
  }

  #remember(k: string, v: Rewrite | null): void {
    this.#cache.set(k, { t: Date.now(), v });
    if (this.#cache.size > 3000) this.#cache.delete(this.#cache.keys().next().value as string);
  }

  async #ask(title: string, paras: Para[], words: string[]): Promise<{ id?: unknown; text?: unknown }[]> {
    const cfg = this.#cfg!;
    const user = JSON.stringify({
      voce: title,
      PAROLE: words,
      paragrafi: paras.map((p) => ({ id: p.id, frase: p.text, seguito: p.after })),
    });
    const body: Record<string, unknown> = {
      model: cfg.model,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
    };
    if (cfg.reasoning) body.reasoning_effort = cfg.reasoning;
    const ctrl = AbortSignal.timeout(25_000);
    const r = await fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key },
      body: JSON.stringify(body),
      signal: ctrl,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
    const d = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = JSON.parse(d.choices?.[0]?.message?.content ?? '{}') as { items?: unknown };
    return Array.isArray(parsed.items) ? (parsed.items as { id?: unknown; text?: unknown }[]) : [];
  }
}
