// Accesso ai dati di account e dispositivi. Solo SQL: nessuna regola di business qui.
import type { Queryable } from '../../db/pool.ts';

export interface Account {
  id: string;
  username: string;
  name: string;
  notes: string;
  passwordHash: string;
  mustChange: boolean;
  maxDevices: number;
  disabled: boolean;
  createdAt: Date;
}

export interface Device {
  id: string;
  accountId: string;
  userAgent: string;
  addedAt: Date;
  lastSeenAt: Date;
}

const ACCOUNT_COLS = `id, username, name, notes, password_hash AS "passwordHash", must_change AS "mustChange",
  max_devices AS "maxDevices", disabled, created_at AS "createdAt"`;
const DEVICE_COLS = `id, account_id AS "accountId", user_agent AS "userAgent", added_at AS "addedAt", last_seen_at AS "lastSeenAt"`;

export async function findAccountById(db: Queryable, id: string, forUpdate = false): Promise<Account | null> {
  const r = await db.query<Account>(`SELECT ${ACCOUNT_COLS} FROM accounts WHERE id = $1${forUpdate ? ' FOR UPDATE' : ''}`, [id]);
  return r.rows[0] ?? null;
}

export async function findAccountByUsername(db: Queryable, username: string): Promise<Account | null> {
  const r = await db.query<Account>(`SELECT ${ACCOUNT_COLS} FROM accounts WHERE username = $1`, [username]);
  return r.rows[0] ?? null;
}

export async function listAccounts(db: Queryable): Promise<Account[]> {
  return (await db.query<Account>(`SELECT ${ACCOUNT_COLS} FROM accounts ORDER BY created_at DESC`)).rows;
}

export async function insertAccount(db: Queryable, a: Pick<Account, 'id' | 'username' | 'name' | 'notes' | 'passwordHash'>): Promise<Account> {
  const r = await db.query<Account>(
    `INSERT INTO accounts (id, username, name, notes, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING ${ACCOUNT_COLS}`,
    [a.id, a.username, a.name, a.notes, a.passwordHash],
  );
  return r.rows[0]!;
}

export type AccountPatch = Partial<Pick<Account, 'name' | 'notes' | 'maxDevices' | 'disabled' | 'passwordHash' | 'mustChange'>>;
const PATCH_COLUMNS: Record<keyof AccountPatch, string> = {
  name: 'name', notes: 'notes', maxDevices: 'max_devices', disabled: 'disabled', passwordHash: 'password_hash', mustChange: 'must_change',
};

export async function updateAccount(db: Queryable, id: string, patch: AccountPatch): Promise<Account | null> {
  const keys = (Object.keys(patch) as (keyof AccountPatch)[]).filter((k) => patch[k] !== undefined);
  if (!keys.length) return findAccountById(db, id);
  const sets = keys.map((k, i) => `${PATCH_COLUMNS[k]} = $${i + 2}`).join(', ');
  const r = await db.query<Account>(`UPDATE accounts SET ${sets} WHERE id = $1 RETURNING ${ACCOUNT_COLS}`, [id, ...keys.map((k) => patch[k])]);
  return r.rows[0] ?? null;
}

export async function deleteAccount(db: Queryable, id: string): Promise<boolean> {
  return ((await db.query('DELETE FROM accounts WHERE id = $1', [id])).rowCount ?? 0) > 0;
}

export async function listDevices(db: Queryable, accountIds: string[]): Promise<Device[]> {
  if (!accountIds.length) return [];
  return (await db.query<Device>(`SELECT ${DEVICE_COLS} FROM devices WHERE account_id = ANY($1) ORDER BY added_at`, [accountIds])).rows;
}

export async function findDevice(db: Queryable, accountId: string, deviceId: string): Promise<Device | null> {
  const r = await db.query<Device>(`SELECT ${DEVICE_COLS} FROM devices WHERE account_id = $1 AND id = $2`, [accountId, deviceId]);
  return r.rows[0] ?? null;
}

export async function countDevices(db: Queryable, accountId: string): Promise<number> {
  const r = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM devices WHERE account_id = $1', [accountId]);
  return r.rows[0]?.n ?? 0;
}

export async function insertDevice(db: Queryable, d: Pick<Device, 'id' | 'accountId' | 'userAgent'>): Promise<Device> {
  const r = await db.query<Device>(
    `INSERT INTO devices (id, account_id, user_agent) VALUES ($1, $2, $3) RETURNING ${DEVICE_COLS}`,
    [d.id, d.accountId, d.userAgent],
  );
  return r.rows[0]!;
}

/** Elimina un dispositivo, o tutti quelli dell'account se deviceId è null. */
export async function deleteDevices(db: Queryable, accountId: string, deviceId: string | null): Promise<void> {
  if (deviceId) await db.query('DELETE FROM devices WHERE account_id = $1 AND id = $2', [accountId, deviceId]);
  else await db.query('DELETE FROM devices WHERE account_id = $1', [accountId]);
}

export async function touchDevice(db: Queryable, deviceId: string): Promise<void> {
  await db.query('UPDATE devices SET last_seen_at = now() WHERE id = $1', [deviceId]);
}
