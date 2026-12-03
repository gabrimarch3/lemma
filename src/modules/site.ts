// Dati comuni alle pagine del dominio di vendita: indirizzi pubblici, lingua, variabili dei template.
import type { Config } from '../config.ts';
import type { Ctx } from '../http/context.ts';
import { esc } from '../lib/html.ts';
import { pickLanguage, type Params } from '../lib/i18n.ts';

export class Site {
  readonly config: Config;
  constructor(config: Config) {
    this.config = config;
  }

  /** La richiesta arriva sul dominio di vendita? Senza APP_HOST (sviluppo) tutto è sullo stesso dominio. */
  isAppHost(ctx: Ctx): boolean {
    return !this.config.appHost || ctx.host === this.config.appHost;
  }
  isCoverHost(ctx: Ctx): boolean {
    return !this.config.appHost || ctx.host !== this.config.appHost;
  }

  /**
   * Indirizzo pubblico (canonical, sitemap, link nei messaggi). Sul dominio di vendita è sempre APP_HOST;
   * PUBLIC_URL vale solo per il sito di copertura.
   */
  baseUrl(ctx: Ctx): string {
    const { appHost, publicUrl } = this.config;
    if (appHost && ctx.host === appHost) return `${ctx.req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https'}://${appHost}`;
    if (publicUrl) return publicUrl;
    const host = String(ctx.req.headers['x-forwarded-host'] ?? ctx.req.headers.host ?? 'localhost').replace(/[^\w.:-]/g, '');
    return `${ctx.https ? 'https' : 'http'}://${host}`;
  }

  lang(ctx: Ctx): string {
    return pickLanguage(ctx.url.searchParams.get('lang'), ctx.cookies.lang, String(ctx.req.headers['accept-language'] ?? ''));
  }

  /** Variabili {{...}} presenti in quasi tutti i template. */
  pageVars(ctx: Ctx): Record<string, string> {
    const { product, sales } = this.config;
    return {
      PRODUCT: esc(product),
      INITIAL: esc(product.slice(0, 1).toUpperCase()),
      BASE: esc(this.baseUrl(ctx)),
      CONTACT_URL: esc(sales.contact),
      YEAR: String(new Date().getFullYear()),
    };
  }

  /** Parametri {product}, {price}... dei testi tradotti (grezzi: l'escape avviene dopo l'inserimento). */
  params(extra: Params = {}): Params {
    const { product, sales } = this.config;
    return { product, price: sales.price, devicePrice: sales.devicePrice, ...extra };
  }
}
