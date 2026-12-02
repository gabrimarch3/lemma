# Lemma — Specifica funzionale (v0.1)

> "Lemma" è un nome provvisorio. Webapp (PWA) di mentalismo che realizza un book test digitale su Wikipedia, con lo stesso effetto percepito di WikiTest ma con implementazione, nome, grafica e contenuti originali.

---

## 0. Scopo e vincoli

**Obiettivo.** Ottenere per lo spettatore e per il pubblico un'esperienza equivalente a quella di WikiTest. Le quattro fasi sono Pair, Peek, Force e Redirect, e lo spettatore usa il proprio telefono senza installare nulla.

**Cosa NON facciamo**
- Non usiamo il nome, il logo, i testi né le liste di parole di WikiTest o di Marc Kerstein.
- Non decompiliamo e non analizziamo il traffico dell'app originale per estrarne il metodo.
- Dove il funzionamento interno di WikiTest non è pubblico lo segnaliamo con **[NON PUBBLICO]** e progettiamo un metodo nostro, marcato **[NOSTRO]**.
- La pagina dello spettatore non contiene alcun form funzionante che raccolga dati personali: login, modifica e donazioni sono finti e non inviano nulla.

**Fatto fisico di partenza.** Lo spettatore usa il proprio dispositivo senza app installate, quindi il suo browser deve aprire una pagina servita da noi e quella pagina deve mandare gli eventi al performer. Non esiste un'alternativa. Il "segreto" dell'effetto sta in tre punti:
1. come lo spettatore arriva su quella pagina senza sospetti (Pair);
2. quanto la pagina è indistinguibile da Wikipedia (fedeltà);
3. come si torna alla Wikipedia reale prima della verifica (Redirect).

**Legenda**
- **[OSSERVABILE]**: comportamento di WikiTest descritto pubblicamente (pagina prodotto, trailer, recensioni). Va comunque confermato su un'installazione reale.
- **[NON PUBBLICO]**: meccanismo interno non documentato.
- **[NOSTRO]**: soluzione progettata per Lemma.
- **[VERIFICARE]**: richiede una prova pratica su dispositivi reali.

---

## 1. Attori e componenti

| Sigla | Componente | Dove gira |
|---|---|---|
| P | Performer | Android, PWA installata in home |
| S | Spettatore | Qualsiasi browser: Android, iOS, desktop |
| PP | Pannello Performer | PWA su telefono di P (più orologio o PeekSmith opzionali) |
| PS | Pagina Spettatore | Sito sul dominio di P, aspetto identico a Wikipedia mobile e desktop |
| R | Relay | Backend realtime: sessioni, WebSocket, push |
| WP | Wikipedia reale | it.wikipedia.org e le altre lingue; fonte dei contenuti e destinazione del redirect |

---

## 2. Flusso completo della routine

### 2.1 Prima dello spettacolo
1. P sceglie un preset (lingua, modalità di pairing, force, redirect e canali di peek).
2. PP apre una sessione su R; la sessione è "in ascolto".
3. Opzionale: P prepara un tag NFC, un QR o un link breve.

### 2.2 Durante
1. **Pair.** S apre la PS sul proprio telefono in uno dei modi descritti al §3. S vede quella che per lui è Wikipedia.
2. **Ricerca.** S digita un argomento qualsiasi. PP riceve in tempo reale i tasti, i suggerimenti mostrati e la ricerca inviata.
3. **Articolo.** S apre l'articolo. PP riceve titolo, estratto, immagine principale, lingua e posizione di scorrimento.
4. **Selezione della parola.** Secondo la routine:
   - la parola è libera e viene trasmessa (Peek);
   - oppure la parola è forzata (Force, §5).
5. **Rivelazione.** P rivela soggetto e parola senza toccare il telefono di S.
6. **Redirect.** Al momento scelto la PS sostituisce sé stessa con la pagina corrispondente di WP (§6). Da quel momento S naviga sulla Wikipedia reale.

### 2.3 Dopo
- S può controllare il telefono e la pagina, che ora è davvero wikipedia.org.
- PP archivia la sessione nella Peek History locale.
- La sessione su R viene chiusa e i dati eliminati (TTL).

### 2.4 Interazioni P ↔ S

| Momento | Azione di S | Cosa vede S | Cosa riceve o fa P |
|---|---|---|---|
| Pair | apre un link, un QR, tocca un tag NFC o digita un URL | home di Wikipedia | notifica "spettatore collegato", modello del browser |
| Ricerca | digita | suggerimenti reali | testo live, lettera per lettera |
| Apertura | tocca un risultato | articolo | titolo, estratto, immagine |
| Lettura | scorre | articolo | sezione o paragrafo visibile |
| Scelta | si ferma o tocca una parola (dipende dalla routine) | parola o frase | parola (peek) oppure conferma del force |
| Fine | nulla | redirect trasparente a WP | pulsante redirect, eventualmente automatico |

P non tocca mai il telefono di S.

---

## 3. PAIR

### 3.1 Requisiti
- Nessuna app per S, tempo di collegamento sotto i 5 secondi, nessun codice visibile a S quando possibile.
- La PS deve mostrare Wikipedia **prima** di sapere a quale sessione appartiene, così il collegamento non lascia tracce visibili.

### 3.2 Modalità

**QuickLink / link diretto** — [OSSERVABILE: WikiTest offre link diretti] [NOSTRO: implementazione]
- URL breve sul dominio di P, per esempio `dominio/wiki/Pagina_principale?…`, senza parametri sospetti. La sessione si ricava dal percorso o dal sottodominio.
- Distribuzione: copia e incolla in chat, QR, tag NFC, AirDrop o Nearby Share.

**AutoPair** — [OSSERVABILE: esiste un collegamento automatico] [NON PUBBLICO: come funziona] [NOSTRO]
- Ogni performer ha un dominio o un sottodominio dedicato.
- Qualsiasi visita alla PS mentre una sessione è "in ascolto" viene associata a quella sessione.
- Se arrivano più visite insieme, P sceglie lo spettatore giusto da PP (modello del dispositivo, ora di arrivo).

**NFC** — [NOSTRO]
- PP scrive un tag NDEF con l'URL tramite Web NFC (solo Chrome Android).
- S avvicina il telefono al tag: Android e iOS aprono l'URL nativamente, senza app.
- [VERIFICARE] Su iPhone la lettura in background mostra un banner da toccare: è accettabile nella routine?

**Calculator Pairing: sito di copertura + calcolatrice**

Fonte: una descrizione pubblica del flusso di WikiTest fornita dall'utente. Secondo quella descrizione:
- lo spettatore cerca su Google una domanda statistica su Wikipedia e il primo risultato è un sito finto di statistiche;
- legge ad alta voce i numeri riportati dal sito;
- il performer li inserisce in una calcolatrice finta dentro l'app, e questo collega i due telefoni;
- il link "Visita Wikipedia" in fondo al sito porta alla pagina controllata dall'app.

Il meccanismo con cui il numero produce il collegamento non è descritto: quanto segue è una nostra inferenza.

Design [NOSTRO], con sito, tema, testi e numeri originali:
1. **Sito di copertura (SC)** sul nostro dominio, con un tema statistico credibile scelto da noi.
2. All'apertura, SC genera per quel visitatore un **codice di sessione travestito da statistica**: per esempio un totale di 7–8 cifre che contiene il codice e una cifra di controllo contro gli errori di digitazione.
3. Il numero è presentato come "contatore in tempo reale", così due spettatori che vedono numeri diversi non destano sospetti.
4. Un secondo numero, fisso, fa solo da copertura per la moltiplicazione.
5. S legge il primo numero. P lo digita nella **calcolatrice finta** di PP, che si collega alla sessione di S. La moltiplicazione giustifica l'uso del telefono da parte di P.
6. Il link "Vai a Wikipedia" su SC apre la PS già associata.
7. Il codice vale pochi minuti; se c'è una collisione, P sceglie lo spettatore giusto in PP.

Come S arriva su SC:
- **Ricerca Google**: posizionarsi primi per una query non è garantito. [VERIFICARE] Fattibilità SEO su una query di nicchia in italiano e in inglese.
- **Ripiego**: URL breve detto a voce, QR o NFC.

[VERIFICARE] Credibilità del dialogo dal vivo e leggibilità del numero ad alta voce.

**Gestione sessioni e dispositivi**
- Una sessione attiva per performer (configurabile: più sessioni per effetti in sequenza).
- Lista degli spettatori collegati con browser, sistema operativo e lingua.
- Kill switch: P chiude la sessione e la PS fa subito redirect a WP.
- Timeout configurabile (default 30 minuti) e cancellazione dei dati su R alla chiusura.

---

## 4. PEEK

### 4.1 Eventi inviati dalla PS

| Evento | Contenuto |
|---|---|
| `connect` | user agent, lingua del browser, dimensioni dello schermo |
| `search.input` | testo corrente, aggiornato a ogni tasto con debounce di 50 ms |
| `search.suggestions` | suggerimenti mostrati |
| `search.submit` | query definitiva |
| `article.open` | titolo, lingua, ID pagina |
| `article.scroll` | sezione e paragrafo visibili |
| `word.select` | parola toccata o selezionata, con contesto |
| `image.open` | immagine aperta |

### 4.2 Funzioni
- **Peek del soggetto**: titolo dell'articolo in grande.
- **Live Peek**: ricerca digitata lettera per lettera.
- **Image Peek**: immagine principale dell'articolo, utile per rivelazioni disegnate.
- **Article Extract**: riassunto in 2 o 3 frasi dall'endpoint REST `page/summary`, più parole chiave suggerite.
- **Peek History**: archivio delle sessioni su IndexedDB locale; esportabile e cancellabile.
- **Traduzione automatica**: titolo equivalente nella lingua di P tramite i langlinks di Wikipedia; per l'estratto, API di traduzione opzionale.

### 4.3 Canali di visualizzazione
- **Schermata dedicata**: interfaccia "innocente" (finto lockscreen, finte note, finta calcolatrice) con il peek in piccolo o in testo a basso contrasto.
- **Notifiche push** (Web Push): leggibili anche su un orologio Wear OS abbinato tramite mirroring delle notifiche.
- **Vibrazione codificata** (Oblivious Notifier, [NOSTRO]): schema di vibrazioni per lettere e numeri. Vibration API, solo Android.
- **PeekSmith** via Web Bluetooth (Chrome Android). [VERIFICARE] Disponibilità e licenza del protocollo BLE.
- **Altri dispositivi BLE**: adattatori modulari per singolo dispositivo.

---

## 5. FORCE

### 5.1 Cosa deve ottenere
Lo spettatore sceglie liberamente l'argomento e l'articolo (coperti dal Peek). La **parola** finale invece è decisa in anticipo da P, mentre S percepisce una scelta libera.

### 5.2 Meccanismo di WikiTest
[NON PUBBLICO] Il modo in cui WikiTest ottiene il force non è documentato pubblicamente. Non lo ricostruiamo e non lo deduciamo dall'app. Quelle che seguono sono soluzioni nostre, possibili perché la PS è sotto il nostro controllo.

### 5.3 Metodi [NOSTRO]

**F1 — Parola iniettata al punto di arresto**
- S scorre e si ferma dove vuole, oppure P chiede: "fermati e guarda la prima parola del paragrafo".
- Al primo arresto stabile (scroll fermo per più di N ms) la PS adatta la frase visibile in quel punto, in modo coerente e grammaticalmente corretto, perché contenga la force word nella posizione indicata dalla routine.
- La modifica avviene fuori dalla vista di S (righe appena sotto la piega) per non mostrare cambi visibili. [VERIFICARE] Tempi e assenza di sfarfallii.

**F2 — Force a conteggio**
- S sceglie un numero (pagina, riga, parola) in voce o tocca "Voce casuale".
- La PS garantisce che la parola N-esima del punto indicato sia la force word.

**F3 — Force sull'articolo** (opzionale)
- "Voce casuale" porta a un articolo predefinito, oppure a un articolo personalizzato (§7.5).

**F5 — Parola vera con istruzione a voce** (implementato nel prototipo, metodo principale)
- All'arresto dello scorrimento la PS manda le righe interamente visibili sullo schermo di S, con le parole nell'ordine in cui le vede (posizioni reali sul suo telefono).
- PP cerca le parole force di P e propone l'istruzione più semplice per arrivarci: prima o ultima parola di una riga, prima o ultima di un paragrafo, N-esima parola della prima riga, oppure riga e parola.
- Il testo non viene modificato, quindi la verifica sulla Wikipedia reale dopo il redirect torna sempre.

**F6 — Lettura del pensiero**
- Nessuna previsione: S sceglie e la PS trasmette la parola toccata (già attivo nel prototipo tramite `word.select`).

**F4 — Solo peek**
- Nessun force: la parola toccata o selezionata viene trasmessa a P.

### 5.4 Configurazione
- **Liste di force word**: predefinite (originali, scritte da noi) e personalizzate, per lingua.
- **Principio "MOABT"**: le liste di terzi non vengono copiate. L'app supporta la *struttura* di una lista multi-parola (una parola per categoria o per lunghezza) con contenuti forniti da P.
- **Profilo per routine**: metodo F1–F4, lista, lingua, posizione (prima parola, ultima parola o N-esima), soglia di arresto.
- **Indicatore su PP**: "force attivo, parola X", "force eseguito", "spettatore fuori dal punto previsto".

### 5.5 Coerenza con la verifica finale
La pagina reale di Wikipedia **non** contiene la frase modificata, quindi il redirect (§6) deve avvenire **dopo** la scelta e **prima** che S possa riaprire quel punto per controllare. Questo è il nodo critico da provare dal vivo. [VERIFICARE]

---

## 6. REDIRECT

- **Manuale**: pulsante su PP, oppure su orologio o notifica. La PS esegue `location.replace()` verso l'URL reale di WP.
- **Automatico**, con innesco configurabile:
  - N secondi dopo `word.select` o dopo l'esecuzione del force;
  - quando la pagina passa in background (`visibilitychange`), cioè quando S blocca il telefono o cambia app;
  - alla chiusura della sessione o con il kill switch.
- **Destinazioni**:
  - l'articolo corrente reale, alla stessa sezione (default);
  - la home di Wikipedia;
  - un URL personalizzato.
- **Prima dell'effetto**: se la PS viene aperta senza una sessione attiva, fa subito redirect a WP. Un link condiviso per errore porta così alla vera Wikipedia.
- **Integrazione con QuickLink**: lo stesso link funziona prima (redirect), durante (PS) e dopo (redirect).
- **Limiti noti**:
  - `location.replace` non lascia la PS nella cronologia del tasto Indietro, ma la cronologia completa del browser e i suggerimenti della barra degli indirizzi conservano il nostro dominio.
  - [VERIFICARE] Comportamento di Safari, Chrome, Samsung Internet e Firefox.

---

## 7. Pagina Spettatore: fedeltà a Wikipedia

### 7.1 Requisito
La PS deve essere **indistinguibile** da Wikipedia nell'uso normale, su mobile e su desktop: layout, caratteri, ricerca con suggerimenti, menu, cambio lingua, immagini, tabelle, note, modalità scura, tempi di caricamento.

### 7.2 Come la otteniamo legittimamente
- **Skin**: Wikipedia usa MediaWiki con le skin *Minerva Neue* (mobile) e *Vector 2022* (desktop), entrambe open source con licenza GPL. Usiamo il loro CSS e la loro struttura HTML ospitandoli noi, senza caricarli da wikimedia.org.
- **Contenuti**: HTML Parsoid dall'API REST di Wikimedia (`/api/rest_v1/page/html/…`), con licenza CC BY-SA. L'attribuzione è già nel footer standard, che manteniamo.
- **Ricerca**: API `opensearch` o `rest.php/v1/search/title`, quindi i suggerimenti sono quelli reali.
- **Immagini**: servite direttamente da `upload.wikimedia.org`, come fa la vera Wikipedia.
- **Link interni**: riscritti verso la PS. I link esterni si aprono normalmente.
- **Elementi interattivi finti**: Accedi, Modifica, Dona, Cronologia. Visivamente identici, aprono pagine statiche o la vera WP e non raccolgono dati.

### 7.3 Limiti non eliminabili
- **Barra degli indirizzi**: mostra il nostro dominio. È l'unico elemento non clonabile. Mitigazioni:
  - nome di dominio scelto con cura;
  - su mobile la barra spesso mostra solo il dominio ridotto o si nasconde scorrendo;
  - redirect tempestivo.
- **Marchio**: il logo e il nome "Wikipedia" sono marchi registrati di Wikimedia Foundation. Usarli in modo identico su un altro dominio è una scelta di P, sotto la sua responsabilità, e conviene limitarlo all'uso dal vivo.

### 7.4 Altri siti
Architettura ad **adattatori**: ogni sito sorgente fornisce ricerca, contenuto, skin e URL di redirect. Il primo adattatore è Wikipedia; in seguito altre enciclopedie o siti di contenuti.

### 7.5 Contenuti personalizzati
Articoli creati da P (testo e immagini) resi con la stessa skin, per routine con contenuto preparato.

---

## 8. Funzioni avanzate

| Funzione | Implementazione webapp | Note |
|---|---|---|
| Preset | profili salvati in locale, cambio rapido | |
| Quick Actions | scorciatoie del manifest PWA (pressione prolungata sull'icona) | Android |
| Wear OS | mirroring delle notifiche Web Push | niente app dedicata sull'orologio |
| PeekSmith | Web Bluetooth | [VERIFICARE] protocollo |
| Oblivious Notifier | Vibration API con codici | solo Android |
| Bluetooth generico | adattatori Web Bluetooth | solo Chrome |
| NFC | Web NFC, lettura e scrittura | solo Chrome Android |
| AI Book Test | [NOSTRO] un LLM genera un articolo personalizzato o sceglie la frase del force coerente con il contesto (F1) | definire la routine |
| Integrazioni | webhook in uscita verso altri strumenti | |

---

## 9. Matrice di confronto

| Area | WikiTest (pubblico/osservabile) | Lemma | Stato |
|---|---|---|---|
| Pair: link diretti, QuickLink | presenti | link sul dominio di P, QR, NFC | da fare |
| Pair: AutoPair | presente; meccanismo [NON PUBBLICO] | sessione "in ascolto" per dominio | da fare |
| Pair: Calculator | sito statistico finto, numero letto ad alta voce, calcolatrice finta (descrizione pubblica) | sito di copertura nostro con numero che contiene il codice di sessione | [VERIFICARE] SEO e dialogo |
| Peek: soggetto, live, immagine, estratto | presenti | §4 | da fare |
| Peek: history | presente | IndexedDB | da fare |
| Peek: traduzione | presente | langlinks | da fare |
| Peek: dispositivi esterni | presenti (orologio, PeekSmith) | Push, Web Bluetooth | [VERIFICARE] PeekSmith |
| Force | presente; meccanismo [NON PUBBLICO] | F1–F4 originali | [VERIFICARE] F1 dal vivo |
| Force: liste predefinite e MOABT | presenti; contenuti proprietari | liste nostre e struttura per liste dell'utente | da fare |
| Redirect: manuale e automatico | presenti | §6 | da fare |
| Preset, Quick Actions | presenti | PWA | da fare |
| App per orologio | Apple Watch | solo notifiche su Wear OS | differenza accettata |
| Supporto spettatore | qualsiasi browser | qualsiasi browser | — |

Nota: la colonna "WikiTest" elenca solo funzioni dichiarate pubblicamente. Ogni voce va confermata su un'installazione reale prima di considerare chiusa la parità.

---

## 10. Architettura tecnica

- **Frontend PP**: PWA (Svelte o React, TypeScript), Service Worker, Web Push, IndexedDB, Web Bluetooth, Web NFC, Vibration API, Wake Lock API.
- **Frontend PS**: pagine rese lato server (o all'edge) con la skin Minerva o Vector; JavaScript minimo per gli eventi e il force; nessun framework visibile.
- **Backend**:
  - Cloudflare Workers e Pages, con proxy edge verso l'API di Wikimedia e cache;
  - Durable Objects, uno per sessione, con WebSocket tra PS e PP;
  - Web Push con chiavi VAPID.
- **Dati**: nessuna persistenza lato server oltre la durata della sessione. History solo sul dispositivo di P.
- **Domini**: un dominio per PS, separato dal dominio di PP.
- **Rispetto delle API Wikimedia**: User-Agent identificativo, cache aggressiva, limiti di frequenza.
- **Costo previsto**: piano gratuito di Cloudflare per un uso personale. [VERIFICARE] Limiti dei Durable Objects nel piano gratuito.

---

## 11. Verifiche pratiche richieste

1. Fedeltà visiva della PS rispetto a WP: confronto affiancato su iPhone (Safari) e Android (Chrome, Samsung Internet) e su desktop.
2. Latenza del Live Peek su rete mobile: obiettivo sotto i 300 ms.
3. F1: invisibilità della modifica, robustezza su paragrafi e lingue diverse.
4. Tempistica del redirect rispetto alla verifica dello spettatore.
5. Apertura dei tag NFC su iOS e Android.
6. Protocollo PeekSmith e Web Bluetooth.
7. Leggibilità del peek tramite notifiche su Wear OS.
8. Pairing Calculator: credibilità del passaggio dal vivo.

---

## 12. Decisioni aperte

1. Nome definitivo dell'app.
2. Dominio della PS.
3. Lingue iniziali (proposta: italiano e inglese).
4. Priorità per l'MVP. Proposta:
   - QuickLink e AutoPair;
   - Live Peek con estratto;
   - force F1 e F4;
   - redirect manuale e automatico;
   - PS mobile.
5. Disegno finale del Calculator Pairing.
