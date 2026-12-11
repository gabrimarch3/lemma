# Video-guida

Un video breve per ogni capitolo della guida (`guide/<lingua>.html`), in italiano e in inglese.
Il server li mostra in cima alle sezioni della guida, solo a chi ha accesso all'area (`/area/guida/video/...`).

Nel video ci sono le pagine vere, non ridisegnate:

- **la calcolatrice** è `public/performer.html` (senza script). Lo stato di ogni fotogramma lo applica
  `src/engine/calc.ts`, come fa il JavaScript della calcolatrice; i numeri passano dalle sue stesse funzioni
  (estratte in `src/generated/calc-logic.js`);
- **il sito di statistiche** è generato da `coverHtml()` del server;
- **la copia di Wikipedia** è quella del server, con `spectator.js` vero (ricerca, sezioni, righe visibili);
- **le uscite della forzatura** e le notifiche le calcola `public/pwa/force.js` sulle righe che lo spettatore
  ha davvero sullo schermo, come la calcolatrice e il service worker.

La voce è di ElevenLabs (modello `eleven_v4`; IT: Valentino, EN: Daniel). Ogni capitolo è generato in un
pezzo solo, con una pausa lunga tra le battute; `scripts/timings.ts` ritrova le battute dalle pause e
l'animazione si sincronizza su quelle.

## Come si rigenera

```bash
cd video && npm install
```

```bash
NODE_USE_ENV_PROXY=1 node scripts/prepare.ts      # istantanee delle pagine (serve la rete verso Wikipedia)
```

```bash
node scripts/timings.ts                           # battute dalle tracce in public/audio/raw/
```

```bash
REMOTION_BROWSER=/percorso/chrome node scripts/render.ts   # tutti, oppure: it  |  en-peek
```

Uscita: `../guide/video/<lingua>/<capitolo>.mp4` e `.jpg`. Per vedere e modificare le scene: `npm run studio`.
Fotogrammi di controllo: `node scripts/stills.ts it-arrivo 5 20 40` (secondi dall'inizio della voce).

- Testi della voce: `src/data/script.ts`. Se li cambi, rigenera la traccia di quel capitolo
  (`public/audio/raw/<lingua>_<capitolo>.mp3`) con le battute separate da `[long pause]`, poi `timings.ts`.
- Esempio mostrato (voce, parole, parole force): `src/data/example.ts`.
- Scene: `src/scenes/` (una funzione per capitolo: dal tempo allo stato dei due telefoni).

Remotion è gratuito per persone e aziende fino a 3 persone; oltre serve la licenza aziendale.
