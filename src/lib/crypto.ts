import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number, opts: crypto.ScryptOptions) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export const randomId = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');

/** Confronto a tempo costante tra due stringhe. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(pw, salt, 32, SCRYPT);
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, salt, h] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !h) return false;
  const got = await scrypt(pw, Buffer.from(salt, 'base64url'), 32, SCRYPT);
  return safeEqual(got.toString('base64url'), h);
}

/** Password temporanea facile da dettare: 3 gruppi da 4 caratteri, senza 0/O/1/l/I. */
export function tempPassword(): string {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789';
  const g = () => Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join('');
  return `${g()}-${g()}-${g()}`;
}

/**
 * Token firmati con HMAC: "parte1.parte2...firma". Lo scopo (purpose) entra nella firma,
 * così un token di un tipo non vale mai per un altro. `bind` lega la firma a un valore che
 * non viaggia nel token (es. l'hash della password): se cambia, il token decade.
 */
export class Signer {
  readonly #secret: string;
  constructor(secret: string) {
    this.#secret = secret;
  }
  #mac(purpose: string, body: string): string {
    return crypto.createHmac('sha256', this.#secret).update(`${purpose}:${body}`).digest('base64url');
  }
  sign(purpose: string, parts: string[], bind = ''): string {
    const body = parts.join('.');
    return `${body}.${this.#mac(purpose, body + bind)}`;
  }
  /** Ritorna le parti se la firma è valida, altrimenti null. */
  verify(purpose: string, token: string | undefined, count: number, bind = ''): string[] | null {
    const parts = String(token ?? '').split('.');
    if (parts.length !== count + 1) return null;
    const sig = parts.pop() as string;
    const body = parts.join('.');
    return safeEqual(sig, this.#mac(purpose, body + bind)) ? parts : null;
  }
}
