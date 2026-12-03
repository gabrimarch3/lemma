# Lemma

Book test digitale su Wikipedia, in versione webapp. Lo spettatore usa il proprio telefono senza installare nulla; il mago usa una PWA camuffata da calcolatrice.

- Specifica funzionale: [SPEC.md](SPEC.md)
- Uso durante la routine e dettagli del prototipo: [prototype/README.md](prototype/README.md)
- Licenze di terze parti: [NOTICE.md](NOTICE.md)

## Struttura

```
Dockerfile              immagine per Dokploy
.env.example            variabili d'ambiente
prototype/
  server.js             server Node (nessuna dipendenza npm)
  webpush.js            notifiche Web Push (cifratura + VAPID, senza dipendenze)
  public/
    performer.html      calcolatrice del mago (PWA)
    pwa/                manifest, service worker, icone, force.js (calcolo uscite)
    spectator.js/.css   script iniettato nella copia di Wikipedia
    vendor/             skin Minerva in copia locale (GPL)
  scripts/
    vendor-skin.js      riscarica la skin (una tantum)
    make-icons.py       rigenera le icone della PWA
```

## Avvio in locale

```bash
LEMMA_CONTACT=tua-email-dedicata ADMIN_KEY=una-chiave-lunga node prototype/server.js
```

- Spettatore: `http://IP-DEL-COMPUTER:3000/`
- Mago (calcolatrice, con login): `http://IP-DEL-COMPUTER:3000/app/`
- Pagina di vendita: `http://IP-DEL-COMPUTER:3000/vendita`
- Pannello clienti: `http://IP-DEL-COMPUTER:3000/admin/`

In locale, senza `APP_HOST`, tutto risponde sullo stesso indirizzo. Gli account finiscono in `prototype/data/` (ignorata da git).

## Deploy su Dokploy

1. **Crea l'applicazione.** In Dokploy: *Create Application*, poi come sorgente questo repository GitHub (branch `main`).
2. **Build Type:** `Dockerfile`. Percorso `Dockerfile`, contesto `.`.
3. **Environment**, dal file `.env.example`:
   - `LEMMA_CONTACT`: obbligatoria, email dedicata dichiarata a Wikimedia.
   - `APP_HOST`: il dominio di vendita (es. `lemma-magic.com`), **diverso** da quello di copertura.
   - `ADMIN_KEY`: chiave del pannello clienti, stringa lunga e casuale (`openssl rand -hex 24`).
   - `APP_SECRET`: facoltativa, firma i cookie di accesso. Se manca viene generata e salvata nel volume.
   - `COVER_URL` e `COVER_QUERY`: indirizzo del sito di copertura e ricerca Google da far fare allo spettatore. Compaiono nella guida riservata.
   - `PRODUCT_NAME`, `SALES_PRICE`, `SALES_DEVICE_PRICE`, `SALES_CONTACT_URL`: nome, prezzi e link del pulsante "Acquista" (mailto:, WhatsApp `https://wa.me/39…`, Instagram).
   - `WIKI_LANG`: `it` (default) o `en`.
   - `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`: chiavi per le notifiche push del peek. Generale una volta con `node prototype/webpush.js`. Se mancano vengono rigenerate a ogni avvio: funziona lo stesso, perché la calcolatrice si re-iscrive al pairing.
4. **Volume:** in *Advanced → Volumes* monta un volume persistente su `/data`. Lì ci sono gli account dei clienti: senza volume si perdono a ogni deploy.
5. **Domains:** aggiungi **entrambi** i domini (copertura e vendita) alla stessa applicazione, *Container Port* `3000`, HTTPS attivo con Let's Encrypt. Il server distingue i due domini dall'indirizzo richiesto.
6. **Deploy.** L'immagine ha un healthcheck su `/healthz`.

Dopo il deploy:
- **Spettatore:** `https://dominio-copertura/`, il sito di statistiche con il numero da leggere ad alta voce. Su questo dominio non c'è nessun percorso del mago.
- **Vendita:** `https://dominio-vendita/`, la pagina di presentazione con i pulsanti "Acquista".
- **Clienti:** `https://dominio-vendita/admin/`, entra con `ADMIN_KEY`. Da qui:
  - *Crea e genera password*: crea l'account e mostra una password temporanea, con il messaggio pronto da copiare e mandare al cliente;
  - *Dispositivi + / −*: un dispositivo aggiuntivo pagato;
  - *Sblocca*: il cliente ha cambiato telefono o cancellato i dati del browser;
  - *Nuova password*, *Disattiva*, *Elimina*.
- **Area riservata:** `https://dominio-vendita/area/`, dopo l'accesso: metodo completo, forzatura, routine e soluzioni ai problemi. Il testo è in `prototype/guide/it.html`; per un'altra lingua basta `guide/<lingua>.html`. Il pulsante "Accedi" della pagina di vendita porta qui.
- **Mago:** il cliente apre `https://dominio-vendita/app/` con Chrome su Android, entra con le credenziali, sceglie la sua password e poi installa l'app dal menu ⋮ → *Installa app*. Sulla home compare "Calcolatrice". L'account resta legato a quel browser: un secondo telefono viene rifiutato finché non aggiungi un dispositivo o sblocchi il vecchio.

**Peek a schermo bloccato (notifiche):** nella calcolatrice apri la cronologia e tocca *Attiva notifiche a schermo bloccato*, poi accetta il permesso (una volta sola). Da quel momento, a ogni pairing, quando lo spettatore si ferma su una schermata arriva una notifica con la parola force come titolo e l'istruzione come testo. Le parole force non lasciano il telefono: il server manda solo le righe visibili, il calcolo lo fa il service worker. Se la calcolatrice è aperta e in primo piano la notifica non arriva (il peek è già sullo schermo). Su Samsung, per leggerla dall'Always On Display: *Impostazioni → Schermata di blocco e AOD → Notifiche* su "Dettagli" e AOD attivo; tocca l'icona della notifica sull'AOD per vederne il testo.

**Finto blocco schermo:** nella calcolatrice tocca l'icona del righello. Lo schermo diventa nero, come spento, con la parola del peek in grigio in alto, aggiornata in tempo reale. Per tornare alla calcolatrice tieni premuto un punto qualsiasi per circa un secondo.

Note per la produzione:
- **HTTPS obbligatorio:** la PWA, la vibrazione e lo schermo sempre acceso funzionano solo in HTTPS.
- **Sessioni in memoria:** un riavvio del container scollega le sessioni in corso. Usa una sola replica.
- **Server-Sent Events:** il peek arriva al mago tramite una connessione aperta (SSE). Il proxy di Dokploy (Traefik) li gestisce senza configurazioni extra.
