// Configurazione da variabili d'ambiente, letta e validata una volta all'avvio.
// Se manca qualcosa di obbligatorio il server non parte e dice cosa impostare.

export interface Config {
  port: number;
  env: 'production' | 'development' | 'test';
  databaseUrl: string;
  /** Contatto dichiarato a Wikimedia nell'User-Agent (policy obbligatoria). */
  contact: string;
  wikiLang: string;
  /** Dominio di vendita, calcolatrice e admin. Vuoto in sviluppo: tutto sullo stesso indirizzo. */
  appHost: string;
  /** Indirizzo pubblico del sito di copertura (canonical e sitemap). */
  publicUrl: string;
  adminKey: string;
  /** Segreto per firmare i cookie. Se vuoto viene generato e salvato nel database. */
  appSecret: string;
  vapid: { publicKey: string; privateKey: string } | null;
  product: string;
  sales: { contact: string; price: string; devicePrice: string };
  cover: { url: string; query: string; style: 'stats' | 'wiki' };
  /** Dominio dedicato alla copia di Wikipedia (es. https://wikipedai.it). Vuoto: la copia sta sul dominio di copertura. */
  wikiUrl: string;
  /** Force MOABT: riscrittura dei paragrafi con OpenAI. Senza chiave la funzione è spenta. */
  openai: { key: string; model: string; reasoning: string; baseUrl: string };
}

export class ConfigError extends Error {}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const missing: string[] = [];
  const need = (k: string) => {
    const v = (env[k] ?? '').trim();
    if (!v) missing.push(k);
    return v;
  };
  const databaseUrl = need('DATABASE_URL');
  const contact = need('LEMMA_CONTACT');
  if (missing.length) {
    throw new ConfigError(
      `Variabili obbligatorie mancanti: ${missing.join(', ')}.\n` +
        '  DATABASE_URL   connessione PostgreSQL, es. postgres://utente:password@host:5432/lemma\n' +
        "  LEMMA_CONTACT  email dedicata da dichiarare a Wikimedia nell'User-Agent",
    );
  }
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) throw new ConfigError(`PORT non valida: ${env.PORT}`);

  const vapidPublic = env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const vapidPrivate = env.VAPID_PRIVATE_KEY?.trim() ?? '';
  if (Boolean(vapidPublic) !== Boolean(vapidPrivate)) throw new ConfigError('Imposta entrambe VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY, oppure nessuna.');

  const nodeEnv = env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'test' ? 'test' : 'development';
  return {
    port,
    env: nodeEnv,
    databaseUrl,
    contact,
    wikiLang: (env.WIKI_LANG || 'it').trim(),
    appHost: String(env.APP_HOST ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, ''),
    publicUrl: trimSlash((env.PUBLIC_URL ?? '').trim()),
    adminKey: (env.ADMIN_KEY ?? '').trim(),
    appSecret: (env.APP_SECRET ?? '').trim(),
    vapid: vapidPublic ? { publicKey: vapidPublic, privateKey: vapidPrivate } : null,
    product: (env.PRODUCT_NAME || 'Lemma').trim(),
    sales: {
      contact: (env.SALES_CONTACT_URL || '#contatto').trim(),
      price: (env.SALES_PRICE || '49 €').trim(),
      devicePrice: (env.SALES_DEVICE_PRICE || '19 €').trim(),
    },
    cover: {
      url: trimSlash((env.COVER_URL ?? '').trim()),
      query: (env.COVER_QUERY || 'quanti articoli ci sono su Wikipedia').trim(),
      style: (env.COVER_STYLE ?? '').trim().toLowerCase() === 'wiki' ? 'wiki' : 'stats',
    },
    wikiUrl: trimSlash((env.WIKI_URL ?? '').trim()),
    openai: {
      key: (env.OPENAI_API_KEY ?? '').trim(),
      model: (env.OPENAI_MODEL || 'gpt-5.4-mini').trim(),
      reasoning: (env.OPENAI_REASONING ?? 'low').trim(),
      baseUrl: trimSlash((env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim()),
    },
  };
}
