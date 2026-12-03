// Web Push senza dipendenze: cifratura del messaggio (RFC 8291, aes128gcm) e firma VAPID (RFC 8292).
import crypto from 'node:crypto';

const b64u = (buf: Uint8Array | string) => Buffer.from(buf).toString('base64url');
const fromB64u = (s: string) => Buffer.from(s, 'base64url');
const hmac = (key: crypto.BinaryLike, data: crypto.BinaryLike) => crypto.createHmac('sha256', key).update(data).digest();

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}
export interface PushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Chiavi VAPID nello stesso formato della libreria "web-push" (base64url: pubblica 65 byte, privata 32). */
export function generateVapidKeys(): VapidKeys {
  const e = crypto.createECDH('prime256v1');
  e.generateKeys();
  return { publicKey: b64u(e.getPublicKey()), privateKey: b64u(e.getPrivateKey()) };
}

export class PushSender {
  readonly publicKey: string;
  readonly #subject: string;
  readonly #signKey: crypto.KeyObject;
  readonly #jwtCache = new Map<string, { jwt: string; exp: number }>();

  constructor({ publicKey, privateKey }: VapidKeys, subject: string) {
    const pub = fromB64u(publicKey);
    if (pub.length !== 65 || fromB64u(privateKey).length !== 32) throw new Error('Chiavi VAPID non valide');
    this.publicKey = publicKey;
    this.#subject = subject;
    this.#signKey = crypto.createPrivateKey({
      key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: privateKey },
      format: 'jwk',
    });
  }

  vapidJwt(aud: string): string {
    const now = Math.floor(Date.now() / 1000);
    const hit = this.#jwtCache.get(aud);
    if (hit && hit.exp - now > 3600) return hit.jwt;
    const exp = now + 12 * 3600;
    const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const body = b64u(JSON.stringify({ aud, exp, sub: this.#subject }));
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: this.#signKey, dsaEncoding: 'ieee-p1363' });
    const jwt = `${head}.${body}.${b64u(sig)}`;
    this.#jwtCache.set(aud, { jwt, exp });
    return jwt;
  }

  /** Un solo record: payload + delimitatore 0x02, senza padding. */
  encrypt(sub: PushSubscription, payload: string): Buffer {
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
    const rs = Buffer.alloc(4);
    rs.writeUInt32BE(4096);
    return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, ct]);
  }

  /** Ritorna lo status HTTP del servizio push (201 = consegnato; 404/410 = iscrizione scaduta). */
  async send(sub: PushSubscription, payload: string, { ttl = 60, urgency = 'high' } = {}): Promise<number> {
    const endpoint = new URL(sub.endpoint);
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(ttl),
        urgency,
        authorization: `vapid t=${this.vapidJwt(endpoint.origin)}, k=${this.publicKey}`,
      },
      body: this.encrypt(sub, payload),
    });
    return r.status;
  }
}
