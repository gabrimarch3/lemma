# Lemma

Book test digitale su Wikipedia, in versione webapp. Lo spettatore usa il proprio telefono senza installare nulla; il mago usa una PWA camuffata da calcolatrice.

- Specifica funzionale: [SPEC.md](SPEC.md)
- Uso durante la routine e dettagli tecnici: [docs/USO.md](docs/USO.md)
- Licenze di terze parti: [NOTICE.md](NOTICE.md)

## Architettura

Node 22 + TypeScript (eseguito direttamente da Node, senza build) e PostgreSQL. Un solo processo serve due domini:

- **dominio di vendita** (`APP_HOST`): pagina di vendita, area personale con guida, calcolatrice del mago (`/app/`), pannello clienti (`/admin/`);
- **qualsiasi altro dominio**: sito di copertura e copia di Wikipedia per lo spettatore.

Account, dispositivi e segreti (firma dei cookie, chiavi push) stanno in PostgreSQL: un rebuild o un redeploy non cancella nulla. Le sessioni di spettacolo (spettatore ↔ mago) durano 30 minuti e restano in memoria.

```
src/
  main.ts               avvio: configurazione, migrazioni, segreti, server HTTP, arresto ordinato
  app.ts                composizione dei moduli e instradamento per dominio
  config.ts             variabili d'ambiente, validate all'avvio
  db/                   pool PostgreSQL, migrazioni (db/migrations/NNN_nome.sql), segreti persistenti
  http/                 contesto della richiesta, risposte, router
  lib/                  crypto e firme, i18n, template HTML, Web Push, rate limit
  modules/
    accounts/           account, dispositivi, login, pannello admin (repository → service → routes)
    sales/              pagina di vendita, area personale, guida
    performer/          calcolatrice del mago: pairing, peek in tempo reale, notifiche push
    cover/              sito di copertura e copia di Wikipedia
public/                 pagine HTML, CSS, font, PWA, skin Minerva (GPL)
locales/                testi tradotti (it.json)
guide/                  contenuto della guida riservata per lingua
test/                   test unitari e di integrazione (node:test, PostgreSQL vero)
scripts/                skin di Wikipedia e icone (una tantum)
```

## Sviluppo in locale

Serve PostgreSQL (16 o successivo). Con Docker:

```bash
docker run -d --name lemma-db -e POSTGRES_USER=lemma -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=lemma -p 127.0.0.1:5432:5432 postgres:16-alpine
```

```bash
npm install
```

```bash
DATABASE_URL=postgres://lemma@localhost/lemma LEMMA_CONTACT=tua-email-dedicata ADMIN_KEY=una-chiave-lunga npm run dev
```

- Spettatore: `http://IP-DEL-COMPUTER:3000/`
- Mago (calcolatrice, con login): `http://IP-DEL-COMPUTER:3000/app/`
- Pagina di vendita: `http://IP-DEL-COMPUTER:3000/vendita`
- Area personale: `http://IP-DEL-COMPUTER:3000/area/`
- Pannello clienti: `http://IP-DEL-COMPUTER:3000/admin/`

In locale, senza `APP_HOST`, tutto risponde sullo stesso indirizzo.

**Controlli** (gli stessi che GitHub esegue su ogni pull request):

```bash
npm run check
```

```bash
docker exec lemma-db createdb -U lemma lemma_test
```

```bash
TEST_DATABASE_URL=postgres://lemma@localhost/lemma_test npm test
```

Il database dei test viene **azzerato** a ogni esecuzione: usane uno dedicato. Senza `TEST_DATABASE_URL` i test di integrazione vengono saltati.

**Modifiche al database:** aggiungi un file `src/db/migrations/002_descrizione.sql`. All'avvio il server applica, in ordine e una sola volta, le migrazioni mancanti. Non modificare mai una migrazione già distribuita.

## Deploy su Dokploy

1. **Crea il database.** Nello stesso progetto Dokploy: *Create Service → Database → PostgreSQL* (versione 16 o successiva). Dopo il deploy del database copia la **Internal Connection URL** (es. `postgresql://utente:password@lemma-db-xxxx:5432/lemma`). Nella scheda *Backups* del database attiva un backup automatico (giornaliero) verso una destinazione S3: è l'unica copia degli account dei clienti.
2. **Crea l'applicazione.** In Dokploy: *Create Application*, poi come sorgente questo repository GitHub (branch `main`).
3. **Build Type:** `Dockerfile`. Percorso `Dockerfile`, contesto `.`.
4. **Environment**, dal file `.env.example`:
   - `DATABASE_URL`: obbligatoria, la Internal Connection URL del punto 1.
   - `LEMMA_CONTACT`: obbligatoria, email dedicata dichiarata a Wikimedia.
   - `APP_HOST`: il dominio di vendita (es. `lemma-magic.com`), **diverso** da quello di copertura.
   - `ADMIN_KEY`: chiave del pannello clienti, stringa lunga e casuale (`openssl rand -hex 24`).
   - `APP_SECRET`: facoltativa, firma i cookie di accesso. Se manca viene generata una volta e salvata nel database.
   - `COVER_URL` e `COVER_QUERY`: indirizzo del sito di copertura e ricerca Google da far fare allo spettatore. Compaiono nella guida riservata.
   - `WIKI_URL`: dominio dedicato alla copia di Wikipedia (es. `https://wikipedai.it`). Quando la sessione è collegata, "Visita Wikipedia" dell'Enciclometro porta lo spettatore lì (il codice di sessione passa firmato nell'indirizzo e diventa un cookie del nuovo dominio); senza collegamento si va alla Wikipedia vera. Vuoto: la copia resta sul dominio di copertura.
   - `PRODUCT_NAME`, `SALES_PRICE`, `SALES_DEVICE_PRICE`, `SALES_CONTACT_URL`: nome, prezzi e link del pulsante "Acquista" (mailto:, WhatsApp `https://wa.me/39…`, Instagram).
   - `WIKI_LANG`: `it` (default) o `en`.
   - `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`: chiavi per le notifiche push del peek. Facoltative: se mancano vengono generate una volta e salvate nel database (oppure generale con `npm run vapid-keys`).
5. **Domains:** aggiungi **tutti** i domini (copertura, vendita e, se impostato, quello di `WIKI_URL`) alla stessa applicazione, *Container Port* `3000`, HTTPS attivo con Let's Encrypt. Il server distingue i due domini dall'indirizzo richiesto.
6. **Deploy.** Le migrazioni del database partono da sole all'avvio. L'healthcheck `/healthz` risponde 200 solo se il database è raggiungibile.

Ogni modifica alle variabili d'ambiente richiede un nuovo **Deploy** per avere effetto. *Rebuild* e *Deploy* non toccano più i dati: stanno nel servizio PostgreSQL, non nel container. Non eliminare il servizio database.

Dopo il deploy:
- **Spettatore:** `https://dominio-copertura/`, il sito di statistiche con il numero da leggere ad alta voce. Su questo dominio non c'è nessun percorso del mago.
- **Vendita:** `https://dominio-vendita/`, la pagina di presentazione con i pulsanti "Acquista".
- **Clienti:** `https://dominio-vendita/admin/`, entra con `ADMIN_KEY`. Da qui:
  - *Crea e genera password*: crea l'account e mostra una password temporanea, con il messaggio pronto da copiare e mandare al cliente;
  - *Dispositivi + / −*: un dispositivo aggiuntivo pagato;
  - *Sblocca*: il cliente ha cambiato telefono o cancellato i dati del browser;
  - *Nuova password*, *Disattiva*, *Elimina*.
- **Area riservata:** `https://dominio-vendita/area/`, dopo l'accesso: metodo completo, forzatura, routine e soluzioni ai problemi. Il testo è in `guide/it.html`; per un'altra lingua basta `guide/<lingua>.html`. Il pulsante "Accedi" della pagina di vendita porta qui.
- **Mago:** il cliente apre `https://dominio-vendita/app/` con Chrome su Android, entra con le credenziali, sceglie la sua password e poi installa l'app dal menu ⋮ → *Installa app*. Sulla home compare "Calcolatrice". L'account resta legato a quel browser: un secondo telefono viene rifiutato finché non aggiungi un dispositivo o sblocchi il vecchio.

**Peek a schermo bloccato (notifiche):** nella calcolatrice apri la cronologia e tocca *Attiva notifiche a schermo bloccato*, poi accetta il permesso (una volta sola). Da quel momento, a ogni pairing, quando lo spettatore si ferma su una schermata arriva una notifica con la parola force come titolo e l'istruzione come testo. Le parole force non lasciano il telefono: il server manda solo le righe visibili, il calcolo lo fa il service worker. Se la calcolatrice è aperta e in primo piano la notifica non arriva (il peek è già sullo schermo). Su Samsung, per leggerla dall'Always On Display: *Impostazioni → Schermata di blocco e AOD → Notifiche* su "Dettagli" e AOD attivo; tocca l'icona della notifica sull'AOD per vederne il testo.

**Finto blocco schermo:** nella calcolatrice tocca l'icona del righello. Lo schermo diventa nero, come spento, con la parola del peek in grigio in alto, aggiornata in tempo reale. Per tornare alla calcolatrice tieni premuto un punto qualsiasi per circa un secondo.

Note per la produzione:
- **HTTPS obbligatorio:** la PWA, la vibrazione e lo schermo sempre acceso funzionano solo in HTTPS.
- **Sessioni in memoria:** un riavvio del container scollega le sessioni in corso. Usa una sola replica.
- **Server-Sent Events:** il peek arriva al mago tramite una connessione aperta (SSE). Il proxy di Dokploy (Traefik) li gestisce senza configurazioni extra.
