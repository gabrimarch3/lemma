// npm run vapid-keys: stampa una coppia di chiavi VAPID da mettere nelle variabili d'ambiente (facoltative:
// senza, il server le genera una volta e le salva nel database).
import { generateVapidKeys } from '../lib/webpush.ts';

const k = generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`);
