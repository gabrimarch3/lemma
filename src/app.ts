// Composizione dell'applicazione: servizi, router per dominio e gestore HTTP.
// Non apre porte né legge l'ambiente: main.ts lo usa in produzione, i test lo usano direttamente.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Config } from './config.ts';
import type { Db } from './db/pool.ts';
import { createCtx, notFound, text } from './http/context.ts';
import { Router } from './http/router.ts';
import { PushSender, type VapidKeys } from './lib/webpush.ts';
import { accountRoutes } from './modules/accounts/routes.ts';
import { AccountService } from './modules/accounts/service.ts';
import { Moabt } from './modules/cover/moabt.ts';
import { coverRoutes } from './modules/cover/routes.ts';
import { Wikipedia } from './modules/cover/wikipedia.ts';
import { PushService } from './modules/performer/push.ts';
import { performerRoutes } from './modules/performer/routes.ts';
import { SessionStore } from './modules/performer/sessions.ts';
import { salesRoutes } from './modules/sales/routes.ts';
import { Site } from './modules/site.ts';

export interface AppSecrets {
  /** Segreto per firmare i cookie. */
  cookieSecret: string;
  vapid: VapidKeys;
}

export interface App {
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  accounts: AccountService;
  sessions: SessionStore;
  wiki: Wikipedia;
  close: () => void;
}

// Solo le home (copertura e vendita) sono indicizzabili: copia di Wikipedia, calcolatrice, area, admin e API mai.
const INDEXABLE = new Set(['/', '/robots.txt', '/sitemap.xml']);

export function createApp(config: Config, db: Db, secrets: AppSecrets): App {
  const site = new Site(config);
  const accounts = new AccountService(db, secrets.cookieSecret, config.adminKey);
  const sessions = new SessionStore();
  const wiki = new Wikipedia(config.wikiLang, config.contact);
  const subject = /^https?:/.test(config.contact) ? config.contact : 'mailto:' + config.contact;
  const push = new PushService(new PushSender(secrets.vapid, subject), sessions);
  const moabt = new Moabt(config.openai);

  // Dominio di vendita: pagina di vendita, area, account/admin, calcolatrice.
  const appRouter = new Router();
  salesRoutes(appRouter, { accounts, site });
  accountRoutes(appRouter, { accounts, site });
  performerRoutes(appRouter, { accounts, sessions, push, site, moabt });

  // Dominio dello spettatore: sito di copertura e copia di Wikipedia.
  const coverRouter = new Router();
  coverRoutes(coverRouter, { sessions, wiki, push, site, moabt });

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const ctx = createCtx(req, res);
    try {
      if (!INDEXABLE.has(ctx.path)) res.setHeader('x-robots-tag', 'noindex, nofollow');
      if (ctx.path === '/healthz') {
        // Pronto solo se il database risponde: il proxy non manda traffico a un'istanza senza dati.
        const ok = await db.query('SELECT 1').then(() => true, () => false);
        return text(ctx, ok ? 200 : 503, ok ? 'ok' : 'database non raggiungibile');
      }
      if (site.isAppHost(ctx) && (await appRouter.handle(ctx))) return;
      if (site.isCoverHost(ctx) && (await coverRouter.handle(ctx))) return;
      notFound(ctx);
    } catch (e) {
      console.error(`[http] ${ctx.method} ${ctx.path}:`, e);
      if (!res.headersSent) text(ctx, 500, 'Errore interno');
      else res.end();
    }
  };

  return { handle, accounts, sessions, wiki, close: () => sessions.closeAll() };
}
