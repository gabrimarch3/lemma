import type { Ctx } from './context.ts';

export type Handler = (ctx: Ctx) => void | Promise<void>;
type Method = 'GET' | 'POST' | '*';

/**
 * Router minimo: percorsi esatti per metodo, più regole con un test sul percorso (prefissi, regex).
 * handle() ritorna false se nessuna rotta corrisponde.
 */
export class Router {
  readonly #exact = new Map<string, Handler>();
  readonly #rules: { method: Method; test: (path: string) => boolean; handler: Handler }[] = [];

  on(method: Method, path: string | RegExp | ((p: string) => boolean), handler: Handler): this {
    if (typeof path === 'string') this.#exact.set(`${method} ${path}`, handler);
    else this.#rules.push({ method, test: path instanceof RegExp ? (p) => path.test(p) : path, handler });
    return this;
  }
  get(path: string | RegExp | ((p: string) => boolean), h: Handler): this {
    return this.on('GET', path, h);
  }
  post(path: string | RegExp | ((p: string) => boolean), h: Handler): this {
    return this.on('POST', path, h);
  }
  all(path: string | RegExp | ((p: string) => boolean), h: Handler): this {
    return this.on('*', path, h);
  }

  async handle(ctx: Ctx): Promise<boolean> {
    // HEAD si comporta come GET (Node non invia il corpo).
    const method = ctx.method === 'HEAD' ? 'GET' : ctx.method;
    const h = this.#exact.get(`${method} ${ctx.path}`) ?? this.#exact.get(`* ${ctx.path}`)
      ?? this.#rules.find((r) => (r.method === '*' || r.method === method) && r.test(ctx.path))?.handler;
    if (!h) return false;
    await h(ctx);
    return true;
  }
}
