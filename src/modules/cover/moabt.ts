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
  if (used.size !== src.size) return null; // link o note persi: si perderebbero informazioni (date, nomi)
  const rest = next.replace(TOKEN_RE, '');
  if (/[⟦⟧⟪⟫<>]/.test(rest)) return null;
  // Cambio minimo: lunghezza simile all'originale.
  const a = visibleText(orig).length;
  const b = visibleText(next).length;
  if (b < a * 0.6 || b > a * 1.6 + 40) return null;
  const w = forcedWord(next, words);
  if (!w) return null;
  // Maiuscola rimasta a metà frase: "Inizialmente La costruzione…", "Successivamente, Nel 1990…".
  const plain = next.replace(TOKEN_RE, '⟦⟧');
  const after = plain.slice(plain.search(new RegExp(w, 'i')) + w.length).match(/^[\s,;:]*(\p{Lu}\p{Ll}*)/u);
  const firstOrig = (orig.replace(TOKEN_RE, '⟦⟧').match(/^\s*(\p{L}+)/u) ?? [])[1];
  if (after && firstOrig && after[1] === firstOrig) return null;
  // Cambio minimo, controllato parola per parola: si aggiunge solo la parola force e se ne tolgono al massimo 2
  // (es. "Oggi" sostituito da "Attualmente"). Nessun fatto aggiunto, tolto o cambiato.
  const bag = (t: string) => {
    const m = new Map<string, number>();
    for (const x of visibleText(t).match(/[\p{L}\p{N}]+/gu) ?? []) m.set(normWord(x), (m.get(normWord(x)) ?? 0) + 1);
    return m;
  };
  const before = bag(orig);
  const now = bag(next);
  now.set(normWord(w), (now.get(normWord(w)) ?? 0) - 1);
  let added = 0;
  let removed = 0;
  for (const [k, n] of now) added += Math.max(0, n - (before.get(k) ?? 0));
  for (const [k, n] of before) removed += Math.max(0, n - (now.get(k) ?? 0));
  if (added > 0 || removed > 2) return null;
  // Due avverbi di tempo di fila ("Attualmente oggi", "Recentemente dal 2007").
  if (new RegExp(w + '[\\s,]+(oggi|ora|poi|inoltre|dal|in seguito|in origine|ancora)\\b', 'iu').test(visibleText(next))) return null;
  // La parola force una volta sola nella frase: niente ripetizioni innaturali.
  if (letters(visibleText(next)).filter((x) => normWord(x) === normWord(w)).length !== 1) return null;
  return w;
}

const SYSTEM = `Sei un redattore esperto di Wikipedia in lingua italiana. Ricevi la prima frase di alcuni paragrafi di una voce e una lista di PAROLE.
Per ogni paragrafo riscrivi SOLO quella frase perché contenga una delle PAROLE. Chi legge deve pensare che la frase sia sempre stata così: italiano impeccabile, registro enciclopedico neutro.

REGOLE DURE (se ne violi una la riscrittura viene scartata):
- La parola va scritta esattamente come nella lista (iniziale maiuscola solo se apre la frase). Mai flessa.
- Deve stare tra le prime 4 parole della frase e TUTTE le parole prima di essa devono avere al massimo 6 lettere. Quasi sempre: la metti come prima parola.
- Compare una volta sola. Prima di essa nessuna parola di 7 o più lettere.
- I segnaposto ⟦n⟧testo⟦/n⟧ (link) e ⟪n⟫ (note) restano identici, testo interno compreso. Puoi spostarli, mai crearne o modificarne il testo.
- Il resto della frase resta uguale all'originale.

QUALITÀ (fondamentale):
- Quando metti la parola in testa, la parola che prima apriva la frase va in minuscolo (articoli, preposizioni, avverbi: "La costruzione" → "Inizialmente la costruzione"). I nomi propri restano maiuscoli.
- Metti la virgola dove l'italiano la richiede, per esempio prima di un complemento di tempo o luogo: "Successivamente, nel Medioevo, il Colosseo…".
- Se la frase inizia già con un avverbio o una locuzione di senso simile (Oggi, Poi, In seguito, Inizialmente, In origine, Inoltre, Ancora oggi…), SOSTITUISCILA invece di accumulare: "Oggi l'anfiteatro è…" → "Attualmente l'anfiteatro è…". Mai "Attualmente oggi", mai "Recentemente dal 2007".
- Scegli la parola che è VERA e naturale per quel contenuto: "Attualmente" per il presente, "Successivamente" per un fatto che segue cronologicamente il paragrafo precedente, "Inizialmente/Originariamente" per le origini, "Storicamente/Tradizionalmente" per usi e consuetudini del passato, "Generalmente" per affermazioni generali. Non aggiungere sfumature false (non usare "Ufficialmente" se nulla è ufficiale).
- Non creare accostamenti goffi o ridondanti: niente "Inizialmente … fu iniziata", niente "Generalmente … deriva probabilmente" (due modalità che si scontrano), niente avverbio che contraddice un "probabilmente", "forse", "secondo alcuni". In questi casi scegli un'altra parola o rispondi null.
- Non togliere né cambiare informazioni: date, nomi, numeri e link restano tutti. Puoi togliere al massimo l'avverbio iniziale che sostituisci.
- Paragrafi vicini usano parole diverse, se possibile.
- Se nessuna parola si adatta senza cambiare il senso o suonare forzata, rispondi null: è molto meglio di una frase innaturale.

ESEMPI
Originale: "Nel ⟦1⟧Medioevo⟦/1⟧ il Colosseo fu adibito a fortezza."
Buona: "Successivamente, nel ⟦1⟧Medioevo⟦/1⟧, il Colosseo fu adibito a fortezza."
Cattiva: "Storicamente Nel ⟦1⟧Medioevo⟦/1⟧ il Colosseo fu adibito a fortezza." (maiuscola sbagliata, virgole mancanti)

Originale: "Oggi l'edificio ospita un museo."
Buona: "Attualmente l'edificio ospita un museo."
Cattiva: "Attualmente oggi l'edificio ospita un museo."

Originale: "La chiesa fu costruita nel 1200 dai monaci benedettini."
Buona: "Originariamente la chiesa fu costruita nel 1200 dai monaci benedettini."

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
      // La stessa parola al massimo due volte per gruppo di paragrafi: ripetuta di continuo si noterebbe.
      const uses = new Map<string, number>();
      for (const o of out) uses.set(normWord(o.word), (uses.get(normWord(o.word)) ?? 0) + 1);
      for (const p of todo) {
        const it = items.find((x) => Number(x.id) === p.id);
        const text = typeof it?.text === 'string' ? it.text.trim() : '';
        let word = text ? checkRewrite(p.text, text, ws) : null;
        if (word && (uses.get(normWord(word)) ?? 0) >= 2) word = null;
        if (word) uses.set(normWord(word), (uses.get(normWord(word)) ?? 0) + 1);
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
