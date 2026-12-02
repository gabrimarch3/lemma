// Web Push senza dipendenze: cifratura del messaggio (RFC 8291, aes128gcm) e firma VAPID (RFC 8292).
const crypto = require('crypto');

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s), 'base64url');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// Chiavi VAPID nello stesso formato della libreria "web-push" (base64url: pubblica 65 byte, privata 32 byte).
function generateVapidKeys() {
  const e = crypto.createECDH('prime256v1');
  e.generateKeys();
  return { publicKey: b64u(e.getPublicKey()), privateKey: b64u(e.getPrivateKey()) };
}

function createSender({ publicKey, privateKey, subject }) {
  const pub = fromB64u(publicKey);
  if (pub.length !== 65 || fromB64u(privateKey).length !== 32) throw new Error('Chiavi VAPID non valide');
  const signKey = crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: privateKey },
    format: 'jwk',
  });
  const jwtCache = new Map(); // audience -> { jwt, exp }

  function vapidJwt(aud) {
    const now = Math.floor(Date.now() / 1000);
    const hit = jwtCache.get(aud);
    if (hit && hit.exp - now > 3600) return hit.jwt;
    const exp = now + 12 * 3600;
    const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const body = b64u(JSON.stringify({ aud, exp, sub: subject }));
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: signKey, dsaEncoding: 'ieee-p1363' });
    const jwt = `${head}.${body}.${b64u(sig)}`;
    jwtCache.set(aud, { jwt, exp });
    return jwt;
  }

  // Un solo record: payload + delimitatore 0x02, senza padding.
  function encrypt(sub, payload) {
    const uaPublic = fromB64u(sub.keys.p256dh);
    const authSecret = fromB64u(sub.keys.auth);
    const as = crypto.createECDH('prime256v1');
    as.generateKeys();
    const asPublic = as.getPublicKey();
    const shared = as.computeSecret(uaPublic);
    const prkKey = hmac(authSecret, shared);
    const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
    const salt = crypto.randomBytes(16);
    const prk = hmac(salt, ikm);
    const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
    const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
    const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
    const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
    const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
    return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, ct]);
  }

  // Restituisce lo status HTTP del servizio push (201 = consegnato; 404/410 = iscrizione scaduta).
  async function send(sub, payload, { ttl = 60, urgency = 'high' } = {}) {
    const endpoint = new URL(sub.endpoint);
    const body = encrypt(sub, payload);
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(ttl),
        urgency,
        authorization: `vapid t=${vapidJwt(endpoint.origin)}, k=${publicKey}`,
      },
      body,
    });
    return r.status;
  }

  return { publicKey, send, encrypt, vapidJwt };
}

module.exports = { generateVapidKeys, createSender };

// node webpush.js  ->  stampa una coppia di chiavi da mettere nelle variabili d'ambiente.
if (require.main === module) {
  const k = generateVapidKeys();
  console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`);
}
