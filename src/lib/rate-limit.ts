/** Limite di tentativi in memoria: dopo `max` errori la chiave resta bloccata per `windowMs`. */
export class RateLimiter {
  readonly #hits = new Map<string, { n: number; until: number }>();
  readonly #max: number;
  readonly #windowMs: number;
  constructor(max = 8, windowMs = 15 * 60_000) {
    this.#max = max;
    this.#windowMs = windowMs;
    setInterval(() => this.#sweep(), 60_000).unref();
  }
  blocked(key: string): boolean {
    const h = this.#hits.get(key);
    return !!h && h.n >= this.#max && Date.now() < h.until;
  }
  fail(key: string): void {
    const h = this.#hits.get(key);
    const fresh = !h || Date.now() > h.until;
    this.#hits.set(key, { n: fresh ? 1 : h.n + 1, until: Date.now() + this.#windowMs });
  }
  reset(key: string): void {
    this.#hits.delete(key);
  }
  #sweep(): void {
    for (const [k, h] of this.#hits) if (Date.now() > h.until) this.#hits.delete(k);
  }
}
