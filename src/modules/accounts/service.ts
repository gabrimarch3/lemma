// Regole degli account: login, attivazione dei dispositivi, cookie firmati e operazioni dell'amministratore.
import { transaction, type Db } from '../../db/pool.ts';
import { hashPassword, randomId, safeEqual, Signer, tempPassword, verifyPassword } from '../../lib/crypto.ts';
import { RateLimiter } from '../../lib/rate-limit.ts';
import * as repo from './repository.ts';
import type { Account, Device } from './repository.ts';

export type LoginError = 'rate' | 'bad' | 'disabled' | 'needNew' | 'weak' | 'devices';
export type LoginResult =
  | { ok: true; account: Account; device: Device | null; newDeviceCookie: string | null }
  | { ok: false; error: LoginError };

export interface LoginInput {
  user: string;
  pass: string;
  newPass?: string;
  /** Cookie lmd del browser, se presente. */
  deviceCookie?: string;
  userAgent: string;
  ip: string;
  /** true per la calcolatrice (attiva il dispositivo), false per l'area personale (solo credenziali). */
  bind: boolean;
}

/** Forma pubblica usata dal pannello admin (date in millisecondi). */
export interface AccountView {
  id: string;
  user: string;
  name: string;
  notes: string;
  mustChange: boolean;
  maxDevices: number;
  disabled: boolean;
  created: number;
  devices: { id: string; ua: string; added: number; lastSeen: number }[];
}

export const TTL = {
  device: 400 * 86400, // cookie lmd: identifica il browser
  login: 180 * 86400, // cookie lms: la calcolatrice deve restare aperta a lungo
  area: 30 * 86400, // cookie lma: area personale
  admin: 12 * 3600, // cookie lmadm
} as const;

export const normUser = (u: unknown) => String(u ?? '').trim().toLowerCase().slice(0, 120);
const MIN_PASSWORD = 8;

export class AccountService {
  readonly #db: Db;
  readonly #sign: Signer;
  readonly #adminKey: string;
  readonly limiter = new RateLimiter();
  /** Ultima scrittura di last_seen per dispositivo: al massimo una al minuto. */
  readonly #touched = new Map<string, number>();

  constructor(db: Db, secret: string, adminKey: string) {
    this.#db = db;
    this.#sign = new Signer(secret);
    this.#adminKey = adminKey;
  }

  get adminEnabled(): boolean {
    return Boolean(this.#adminKey);
  }

  // ---------- Login ----------

  async login(input: LoginInput): Promise<LoginResult> {
    const user = normUser(input.user);
    const keys = ['ip:' + input.ip, 'u:' + user];
    if (keys.some((k) => this.limiter.blocked(k))) return { ok: false, error: 'rate' };
    const found = user ? await repo.findAccountByUsername(this.#db, user) : null;
    if (!found || !(await verifyPassword(String(input.pass ?? ''), found.passwordHash))) {
      keys.forEach((k) => this.limiter.fail(k));
      return { ok: false, error: 'bad' };
    }
    if (found.disabled) return { ok: false, error: 'disabled' };
    const newPass = input.newPass ? String(input.newPass) : '';
    if (found.mustChange) {
      if (!newPass) return { ok: false, error: 'needNew' };
      if (newPass.length < MIN_PASSWORD || newPass === input.pass) return { ok: false, error: 'weak' };
    }
    const newHash = found.mustChange ? await hashPassword(newPass) : null;

    const result = await transaction(this.#db, async (c): Promise<LoginResult> => {
      // Riga bloccata: due login contemporanei non possono superare il limite di dispositivi.
      let account = (await repo.findAccountById(c, found.id, true))!;
      let device: Device | null = null;
      let newDeviceCookie: string | null = null;
      if (input.bind) {
        const known = this.#parseDeviceCookie(input.deviceCookie);
        device = known && known.accountId === account.id ? await repo.findDevice(c, account.id, known.deviceId) : null;
        if (!device) {
          if ((await repo.countDevices(c, account.id)) >= account.maxDevices) return { ok: false, error: 'devices' };
          device = await repo.insertDevice(c, { id: randomId(), accountId: account.id, userAgent: input.userAgent.slice(0, 200) });
          newDeviceCookie = this.#sign.sign('d', [account.id, device.id]);
        } else {
          await repo.touchDevice(c, device.id);
        }
      }
      if (newHash) account = (await repo.updateAccount(c, account.id, { passwordHash: newHash, mustChange: false }))!;
      return { ok: true, account, device, newDeviceCookie };
    });
    if (result.ok) this.limiter.reset('u:' + user);
    return result;
  }

  #parseDeviceCookie(v: string | undefined): { accountId: string; deviceId: string } | null {
    const p = this.#sign.verify('d', v, 2);
    return p ? { accountId: p[0]!, deviceId: p[1]! } : null;
  }

  // ---------- Cookie di accesso ----------

  /** Cookie lms della calcolatrice: account.dispositivo.scadenza.firma */
  loginToken(accountId: string, deviceId: string): string {
    return this.#sign.sign('l', [accountId, deviceId, String(Date.now() + TTL.login * 1000)]);
  }

  /** Cookie lma dell'area personale. La firma dipende dalla password: se cambia, l'accesso decade. */
  areaToken(account: Account): string {
    return this.#sign.sign('r', [account.id, String(Date.now() + TTL.area * 1000)], account.passwordHash);
  }

  /** Account e dispositivo della calcolatrice; null se il dispositivo è stato sbloccato o l'account disattivato. */
  async authenticateDevice(lms: string | undefined): Promise<{ account: Account; deviceId: string } | null> {
    const p = this.#sign.verify('l', lms, 3);
    if (!p || Date.now() > Number(p[2])) return null;
    const [accountId, deviceId] = p as [string, string];
    const account = await repo.findAccountById(this.#db, accountId);
    if (!account || account.disabled || !(await repo.findDevice(this.#db, accountId, deviceId))) return null;
    const last = this.#touched.get(deviceId) ?? 0;
    if (Date.now() - last > 60_000) {
      this.#touched.set(deviceId, Date.now());
      repo.touchDevice(this.#db, deviceId).catch(() => {});
    }
    return { account, deviceId };
  }

  async authenticateArea(lma: string | undefined): Promise<Account | null> {
    const parts = String(lma ?? '').split('.');
    if (parts.length !== 3 || Date.now() > Number(parts[1])) return null;
    const account = await repo.findAccountById(this.#db, parts[0]!);
    if (!account || account.disabled || !this.#sign.verify('r', lma, 2, account.passwordHash)) return null;
    return account;
  }

  // ---------- Amministratore ----------

  checkAdminKey(key: unknown): boolean {
    return this.adminEnabled && safeEqual(String(key ?? ''), this.#adminKey);
  }
  adminToken(): string {
    return this.#sign.sign('a', [String(Date.now() + TTL.admin * 1000)]);
  }
  adminOk(v: string | undefined): boolean {
    const p = this.#sign.verify('a', v, 1);
    return !!p && Date.now() < Number(p[0]);
  }

  async devicesOf(accountId: string): Promise<Device[]> {
    return repo.listDevices(this.#db, [accountId]);
  }

  async list(): Promise<AccountView[]> {
    const accounts = await repo.listAccounts(this.#db);
    const devices = await repo.listDevices(this.#db, accounts.map((a) => a.id));
    return accounts.map((a) => view(a, devices.filter((d) => d.accountId === a.id)));
  }

  async create(input: { user?: unknown; name?: unknown; notes?: unknown }): Promise<{ account: AccountView; password: string } | { error: string }> {
    const username = normUser(input.user);
    if (!username) return { error: 'Inserisci un nome utente o un’email.' };
    if (await repo.findAccountByUsername(this.#db, username)) return { error: 'Esiste già un account con questo nome utente.' };
    const password = tempPassword();
    try {
      const a = await repo.insertAccount(this.#db, {
        id: randomId(9),
        username,
        name: String(input.name ?? '').slice(0, 120),
        notes: String(input.notes ?? '').slice(0, 1000),
        passwordHash: await hashPassword(password),
      });
      return { account: view(a, []), password };
    } catch (e) {
      if ((e as { code?: string }).code === '23505') return { error: 'Esiste già un account con questo nome utente.' };
      throw e;
    }
  }

  async update(id: string, input: { name?: unknown; notes?: unknown; maxDevices?: unknown; disabled?: unknown }) {
    const a = await repo.updateAccount(this.#db, id, {
      name: input.name != null ? String(input.name).slice(0, 120) : undefined,
      notes: input.notes != null ? String(input.notes).slice(0, 1000) : undefined,
      maxDevices: input.maxDevices != null ? Math.max(1, Math.min(20, Math.floor(Number(input.maxDevices)) || 1)) : undefined,
      disabled: input.disabled != null ? Boolean(input.disabled) : undefined,
    });
    return a ? { account: await this.#view(a) } : { error: 'Account non trovato.' };
  }

  async resetPassword(id: string) {
    const password = tempPassword();
    const a = await repo.updateAccount(this.#db, id, { passwordHash: await hashPassword(password), mustChange: true });
    return a ? { account: await this.#view(a), password } : { error: 'Account non trovato.' };
  }

  async removeDevice(id: string, deviceId: string | null) {
    const a = await repo.findAccountById(this.#db, id);
    if (!a) return { error: 'Account non trovato.' };
    await repo.deleteDevices(this.#db, id, deviceId);
    return { account: await this.#view(a) };
  }

  async remove(id: string) {
    return (await repo.deleteAccount(this.#db, id)) ? { ok: true } : { error: 'Account non trovato.' };
  }

  async #view(a: Account): Promise<AccountView> {
    return view(a, await this.devicesOf(a.id));
  }
}

function view(a: Account, devices: Device[]): AccountView {
  return {
    id: a.id,
    user: a.username,
    name: a.name,
    notes: a.notes,
    mustChange: a.mustChange,
    maxDevices: a.maxDevices,
    disabled: a.disabled,
    created: a.createdAt.getTime(),
    devices: devices.map((d) => ({ id: d.id, ua: d.userAgent, added: d.addedAt.getTime(), lastSeen: d.lastSeenAt.getTime() })),
  };
}
