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
LEMMA_CONTACT=tua-email-dedicata PERFORMER_KEY=una-chiave-lunga node prototype/server.js
```

- Spettatore: `http://IP-DEL-COMPUTER:3000/`
- Mago: `http://IP-DEL-COMPUTER:3000/p/`

## Deploy su Dokploy

1. **Crea l'applicazione.** In Dokploy: *Create Application*, poi come sorgente questo repository GitHub (branch `main`).
2. **Build Type:** `Dockerfile`. Percorso `Dockerfile`, contesto `.`.
3. **Environment**, dal file `.env.example`:
   - `LEMMA_CONTACT`: obbligatoria, email dedicata dichiarata a Wikimedia.
   - `PERFORMER_KEY`: una stringa lunga e casuale, da generare per esempio con `openssl rand -hex 24`.
   - `PERFORMER_PATH`: facoltativa, cambia `/p/` con un percorso meno ovvio.
   - `WIKI_LANG`: `it` (default) o `en`.
   - `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`: chiavi per le notifiche push del peek. Generale una volta con `node prototype/webpush.js`. Se mancano vengono rigenerate a ogni avvio: funziona lo stesso, perché la calcolatrice si re-iscrive al pairing.
4. **Domains:** aggiungi il dominio, *Container Port* `3000`, HTTPS attivo con Let's Encrypt.
5. **Deploy.** L'immagine ha un healthcheck su `/healthz`.

Dopo il deploy:
- **Spettatore:** `https://tuodominio/`, cioè la pagina "Statistiche di Wikipedia" con il numero da leggere ad alta voce.
- **Mago:** apri `https://tuodominio/p/` (o il tuo `PERFORMER_PATH`) con Chrome su Android, poi menu ⋮ e *Installa app*. Sulla home compare "Calcolatrice" con un'icona generica e si apre a tutto schermo come un'app.

**Peek a schermo bloccato (notifiche):** nella calcolatrice apri la cronologia e tocca *Attiva notifiche a schermo bloccato*, poi accetta il permesso (una volta sola). Da quel momento, a ogni pairing, quando lo spettatore si ferma su una schermata arriva una notifica con la parola force come titolo e l'istruzione come testo. Le parole force non lasciano il telefono: il server manda solo le righe visibili, il calcolo lo fa il service worker. Se la calcolatrice è aperta e in primo piano la notifica non arriva (il peek è già sullo schermo). Su Samsung, per leggerla dall'Always On Display: *Impostazioni → Schermata di blocco e AOD → Notifiche* su "Dettagli" e AOD attivo; tocca l'icona della notifica sull'AOD per vederne il testo.

**Finto blocco schermo:** nella calcolatrice tocca l'icona del righello. Lo schermo diventa nero, come spento, con la parola del peek in grigio in alto, aggiornata in tempo reale. Per tornare alla calcolatrice tieni premuto un punto qualsiasi per circa un secondo.

Note per la produzione:
- **HTTPS obbligatorio:** la PWA, la vibrazione e lo schermo sempre acceso funzionano solo in HTTPS.
- **Sessioni in memoria:** un riavvio del container scollega le sessioni in corso. Usa una sola replica.
- **Server-Sent Events:** il peek arriva al mago tramite una connessione aperta (SSE). Il proxy di Dokploy (Traefik) li gestisce senza configurazioni extra.
