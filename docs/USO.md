# Lemma — prototipo

Prototipo per provare **Pair (calcolatrice) + Live Peek + Redirect**. Niente force per ora.
Nessuna dipendenza: serve solo Node 18 o superiore.

## Avvio

Wikimedia chiede ai programmi di dichiararsi con un contatto. Usa un'email dedicata al progetto: viene inviata **solo** a Wikimedia, dentro l'identificativo (User-Agent) delle richieste.

1. Una volta sola: scarica la skin mobile (Minerva) e genera il template locale.

   ```bash
   LEMMA_CONTACT=tua-email-dedicata@esempio.it node scripts/vendor-skin.cjs
   ```

2. Avvia il server (serve un database PostgreSQL, vedi il README):

   ```bash
   DATABASE_URL=postgres://lemma@localhost/lemma LEMMA_CONTACT=tua-email-dedicata@esempio.it npm start
   ```

Da qui in poi il server contatta Wikimedia solo tramite le API ufficiali:
- `page/html` per gli articoli;
- `page/summary` per il peek;
- `search/title` e `search/page` per la ricerca;
- `page/random` per "Una pagina a caso".

Le richieste sono al massimo 8 al secondo, con cache di 30 minuti e una pausa automatica se Wikimedia risponde 429. Se Wikimedia risponde con un errore, lo spettatore viene mandato in silenzio sulla pagina vera.

Per provarlo dai telefoni, apri `http://IP-DEL-COMPUTER:3000/`: telefoni e Mac devono essere sulla stessa Wi-Fi.

- **Spettatore:** `http://<ip-del-mac>:3000/`, il sito di copertura "Enciclometro".
- **Performer:** `http://<ip-del-mac>:3000/app/`, la calcolatrice (serve un account: crealo da `/admin/`, con `ADMIN_KEY` impostata). È una PWA: su Chrome si installa dal menu ⋮ → *Installa app* (serve HTTPS, quindi in rete locale si può solo aggiungere alla schermata Home).

## Routine di prova

**Scelta dell'effetto (tasto %).** All'apertura la calcolatrice ricorda l'ultimo effetto scelto. Ogni pressione di **%** passa all'effetto successivo quando il display è vuoto, quando mostra un risultato (dopo **=**) o quando finisce con un operatore (per esempio subito dopo il collegamento, con `6…×` sul display). Il display non cambia. Mentre stai scrivendo un numero, % calcola la percentuale come in una calcolatrice normale.

- **Nessun puntino: calcolatrice normale.** Orologio, righello e pressione lunga su C non fanno nulla, in alto non compare niente, niente vibrazioni né notifiche. Il collegamento (punto 2) funziona comunque.
- **Puntino in basso nel tasto %: lettura della mente.** Peek live (punti 5–7): ricerca, voce, parola toccata.
- **Puntino in basso e in alto: forzatura.** Force F5 (punto 8): in alto compare solo l'istruzione per la parola force, e la cronologia mostra le parole force e le uscite. Le notifiche a schermo bloccato arrivano solo con questo effetto.

Si può cambiare effetto anche durante la routine: quello che lo spettatore ha già fatto resta in cronologia.

1. Lo spettatore apre il sito di copertura: l'Enciclometro (in inglese Encyclometer, secondo la lingua del telefono o `?lang=en`) oppure, con `COVER_STYLE=wiki`, una pagina nella grafica di Wikipedia intitolata "Statistiche di Wikipedia". Legge ad alta voce il numero grande (8 cifre, inizia con 6).
2. Tu digiti il numero nella calcolatrice e premi **×**. Se il numero è valido il telefono è collegato: lo senti da una vibrazione brevissima, senza nessun segnale visibile.
3. Lo spettatore legge "Parole in media per voce" (612). Tu digiti `612` e premi **=**: il risultato giustifica l'uso del telefono.
4. Lo spettatore tocca la lente o il logo di Wikipedia, cerca un argomento qualsiasi e apre la voce.
   - Se il pairing non è avvenuto, ogni link porta alla Wikipedia vera: il trucco non si "scopre" mai.
5. **Peek:** la calcolatrice è in stile One UI (Samsung). In alto a sinistra, in grigio chiarissimo, compaiono in tempo reale:
   - la ricerca, lettera per lettera;
   - il titolo della voce aperta;
   - la parola toccata nel testo, tra « ».

   Il telefono vibra quando si apre una voce.
6. L'icona **orologio** (cronologia) sostituisce la tastiera con il **peek completo**: titolo, descrizione, immagine, estratto, ricerca, sezione visibile, parola e log degli eventi. L'icona a puntini riporta alla tastiera.
7. **Redirect:**
   - pressione lunga su **C** (0,8 s);
   - oppure "Articolo reale" o "Home reale" nella cronologia.

   La pagina dello spettatore viene sostituita dalla stessa voce sulla vera it.wikipedia.org, alla sezione o sottosezione che stava guardando. Il tasto Indietro non torna alla copia.
8. **Force (F5, parola vera):**
   - Nella cronologia scrivi le tue parole force, separate da virgola. Restano solo sul tuo telefono.
   - Quando lo spettatore smette di scorrere (circa 1 secondo), la sua pagina manda righe e parole che ha davvero sullo schermo.
   - La calcolatrice cerca le parole force e mostra, in grigio in alto, l'istruzione da dare a voce. Propone solo istruzioni naturali, senza contare righe:
     - "guarda la prima parola in alto" oppure "l'ultima parola in basso";
     - "la riga più in alto (o più in basso): la prima o l'ultima parola";
     - "come inizia (o dove finisce) il primo o il secondo paragrafo che vedi";
     - "nella riga più in alto (o più in basso), la parola più lunga".
   - Se nessuna parola force è in un punto naturale, non c'è uscita: lasci scorrere ancora lo spettatore.
   - Vibrazione: due colpi brevi se c'è un'uscita, uno lungo se non ce n'è e devi far scorrere ancora.
   - La parola è nel testo vero, quindi dopo il redirect lo spettatore la ritrova sulla Wikipedia reale.
   - **Variante MOABT** (interruttore "Riscrivi l'inizio dei paragrafi" nella cronologia, serve `OPENAI_API_KEY` sul server): la pagina dello spettatore manda al server la prima frase dei paragrafi che non ha ancora visto; OpenAI la riscrive cambiando il meno possibile perché la prima parola lunga (almeno 8 lettere, prima solo parole fino a 6, entro le prime 4) sia una parola force. Il server controlla ogni riscrittura e scarta quelle che non rispettano la regola o toccano link e note; i paragrafi già passati sullo schermo non cambiano mai. Istruzione: «Guarda il primo paragrafo che inizia sullo schermo e pensa alla prima parola lunga». In grigio compare la parola; con «?» il paragrafo non era preparato. Senza parole force valide si usano avverbi d'apertura predefiniti. Con il MOABT le parole force vanno al server (in memoria, solo per la sessione) e a OpenAI.
9. **Fine del gioco:** tieni premuto il tasto indietro (⌫, non C) per poco meno di un secondo. Lo spettatore passa alla stessa voce sulla Wikipedia vera, il telefono si scollega e torna calcolatrice normale (nessun puntino). Il display non cambia.
10. **Reset connessione:** "Cancella cronologia" scollega il telefono e lo rimette pronto per un nuovo pairing. La sessione dello spettatore resta attiva fino alla scadenza.

## Comportamenti di sicurezza

- Se qualcuno apre `/wiki/...` senza essere passato dal sito di copertura, finisce subito sulla vera Wikipedia.
- Il numero ha una cifra di controllo: un errore di battitura non collega a un altro spettatore.
- Le sessioni scadono dopo 30 minuti e non vengono salvate su disco.

## Limiti noti del prototipo

- **Grafica:** template e CSS della skin Minerva (GPL) sono una copia locale in `public/vendor/`. I contenuti (CC BY-SA) arrivano dall'API REST. `public/spectator.js` rifà l'impaginazione mobile di Wikipedia:
  - primo paragrafo prima dell'infobox;
  - sezioni richiudibili con la matita "modifica";
  - ricerca a tutto schermo.

  Anche i computer ricevono per ora la versione mobile. Mancano l'elenco delle lingue e l'icona "salva".
- **Pagine sensibili:** login, registrazione, modifica, preferenze e tutte le richieste POST mandano sulla vera Wikipedia. La copia non raccoglie dati.
- **Peek:** chiunque conosca il codice di sessione può leggerlo. Prima dell'uso pubblico serve un'autenticazione del performer.
- **Rete:** funziona solo in rete locale, su HTTP. Per l'uso reale servono hosting con HTTPS e dominio, necessari anche per vibrazione, wake lock e notifiche affidabili.
- **Lingua:** solo italiano (`WIKI_LANG=en` per l'inglese, non testato).
- **Force:** c'è solo F5. "Riga più in basso" conta solo le righe di testo: se sotto c'è una tabella o un'immagine, scegli un'altra uscita. Le righe sono quelle del telefono dello spettatore: se gira il telefono o cambia la dimensione del testo, la pagina manda una nuova schermata. Le istruzioni contano solo le righe di paragrafi ed elenchi, non titoli, tabelle e didascalie.
- **Mancano ancora:** force F1, preset, notifiche push, PeekSmith e NFC.

## Google (SEO del sito di copertura)

Solo la home `/` (Enciclometro) è indicizzabile. Copia di Wikipedia, calcolatrice e API hanno `X-Robots-Tag: noindex`; con `COVER_STYLE=wiki` anche la copertura è `noindex`, perché una pagina con la grafica di Wikipedia verrebbe segnalata da Google come sito ingannevole e lo spettatore vedrebbe la schermata rossa di avviso.

La pagina ha title, description, canonical, Open Graph, dati strutturati (FAQ) e una risposta testuale con il numero **reale** di voci di Wikipedia, letto dalle API di Wikimedia ogni 6 ore. Servono `robots.txt` e `sitemap.xml`.

Dopo il deploy:
1. Imposta `PUBLIC_URL` con l'indirizzo https del dominio.
2. Aggiungi il dominio a Google Search Console, invia `https://tuodominio/sitemap.xml` e richiedi l'indicizzazione della home.
3. Procurati qualche link verso il sito (profili, blog, forum): senza link esterni la pagina non sale.

Il codice non può garantire la prima pagina: per "quanti articoli ci sono su Wikipedia" i primi risultati sono Wikipedia stessa e siti con molta autorità. Conviene far cercare allo spettatore una frase più specifica, per esempio "enciclometro wikipedia" o "quante parole ci sono su Wikipedia in totale", e tenere sempre il ripiego (URL detto a voce, QR o NFC).
