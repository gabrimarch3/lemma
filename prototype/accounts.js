// Account dei maghi: niente registrazione, li crea l'amministratore.
// Salvati in un file JSON (DATA_DIR/accounts.json), scritto in modo atomico. Nessuna dipendenza.
//
// Account: { id, user, name, notes, pw, mustChange, maxDevices, devices: [{ id, ua, added, lastSeen }], disabled, created }
// Il "dispositivo" è un segreto casuale salvato in un cookie persistente del browser (lmd):
// se il cliente cancella i dati del sito risulta un dispositivo nuovo e serve un reset dall'admin.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const FILE = path.join(DATA_DIR, 'accounts.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Segreto per firmare i cookie: APP_SECRET, altrimenti generato una volta e salvato accanto agli account.
const SECRET = (() => {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  const f = path.join(DATA_DIR, 'secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch {}
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
})();

let db = { accounts: [] };
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }

function save() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
}
// lastSeen cambia spesso: si salva al massimo una volta al minuto.
let saveTimer = null;
function saveSoon() { if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; save(); }, 60_000).unref(); }

const rid = (n = 16) => crypto.randomBytes(n).toString('base64url');
const hmac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const normUser = (u) => String(u || '').trim().toLowerCase().slice(0, 120);

function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}
function checkPw(pw, stored) {
  const [alg, salt, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !h) return false;
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64url'), 32, { N: 16384, r: 8, p: 1 });
  return same(got.toString('base64url'), h);
}
// Password temporanea facile da dettare: 3 gruppi da 4 caratteri, senza 0/O/1/l/I.
function tempPassword() {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789';
  const g = () => Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join('');
  return `${g()}-${g()}-${g()}`;
}

const byId = (id) => db.accounts.find((a) => a.id === id) || null;
const byUser = (u) => db.accounts.find((a) => a.user === normUser(u)) || null;

// ---------- Limite tentativi (in memoria) ----------
const attempts = new Map(); // chiave -> { n, until }
function limited(key) {
  const a = attempts.get(key);
  return !!(a && a.n >= 8 && Date.now() < a.until);
}
function fail(key) {
  const a = attempts.get(key);
  const fresh = !a || Date.now() > a.until;
  attempts.set(key, { n: fresh ? 1 : a.n + 1, until: Date.now() + 15 * 60 * 1000 });
}
setInterval(() => { for (const [k, a] of attempts) if (Date.now() > a.until) attempts.delete(k); }, 60_000).unref();

// ---------- Login ----------
// deviceCookie: valore del cookie lmd del browser (può mancare).
// bind: true per la calcolatrice (collega questo browser all'account e occupa un dispositivo),
// false per l'area personale (controlla solo le credenziali).
// Ritorna { ok, account, device?, newDeviceCookie? } oppure { error: 'rate'|'bad'|'disabled'|'needNew'|'weak'|'devices' }.
function login({ user, pass, newPass, deviceCookie, ua, ip, bind = true }) {
  if (limited('ip:' + ip) || limited('u:' + normUser(user))) return { error: 'rate' };
  const a = byUser(user);
  if (!a || !checkPw(pass, a.pw)) { fail('ip:' + ip); fail('u:' + normUser(user)); return { error: 'bad' }; }
  if (a.disabled) return { error: 'disabled' };
  if (a.mustChange) {
    if (!newPass) return { error: 'needNew' };
    if (String(newPass).length < 8 || newPass === pass) return { error: 'weak' };
  }
  if (!bind) {
    if (a.mustChange) { a.pw = hashPw(newPass); a.mustChange = false; }
    attempts.delete('u:' + a.user);
    save();
    return { ok: true, account: a };
  }
  // Dispositivo già registrato?
  const dev = parseDevice(deviceCookie);
  let device = dev && dev.account === a.id ? a.devices.find((d) => d.id === dev.id) : null;
  let newDeviceCookie = null;
  if (!device) {
    if (a.devices.length >= a.maxDevices) return { error: 'devices' };
    device = { id: rid(), ua: String(ua || '').slice(0, 200), added: Date.now(), lastSeen: Date.now() };
    a.devices.push(device);
    newDeviceCookie = deviceToken(a.id, device.id);
  }
  if (a.mustChange) { a.pw = hashPw(newPass); a.mustChange = false; }
  device.lastSeen = Date.now();
  attempts.delete('u:' + a.user);
  save();
  return { ok: true, account: a, device, newDeviceCookie };
}

// Cookie dispositivo (persistente): account.device.firma
function deviceToken(accountId, deviceId) { const b = `${accountId}.${deviceId}`; return `${b}.${hmac('d:' + b)}`; }
function parseDevice(v) {
  const [account, id, sig] = String(v || '').split('.');
  if (!account || !id || !sig || !same(sig, hmac(`d:${account}.${id}`))) return null;
  return { account, id };
}
// Cookie di accesso: account.device.scadenza.firma (180 giorni: la calcolatrice deve restare aperta a lungo).
const LOGIN_TTL = 180 * 24 * 3600 * 1000;
function loginToken(accountId, deviceId) {
  const b = `${accountId}.${deviceId}.${Date.now() + LOGIN_TTL}`;
  return `${b}.${hmac('l:' + b)}`;
}
// Verifica il cookie di accesso: account attivo e dispositivo ancora autorizzato (un reset dall'admin lo scollega subito).
function authenticate(v) {
  const [account, device, exp, sig] = String(v || '').split('.');
  if (!sig || !same(sig, hmac(`l:${account}.${device}.${exp}`)) || Date.now() > Number(exp)) return null;
  const a = byId(account);
  if (!a || a.disabled) return null;
  const d = a.devices.find((x) => x.id === device);
  if (!d) return null;
  if (Date.now() - d.lastSeen > 60_000) { d.lastSeen = Date.now(); saveSoon(); }
  return a;
}

// Cookie dell'area personale: account.scadenza.firma. Non occupa un dispositivo.
// La firma dipende dalla password: se la password cambia (anche da admin) l'accesso decade.
const AREA_TTL = 30 * 24 * 3600 * 1000;
function areaToken(a) {
  const b = `${a.id}.${Date.now() + AREA_TTL}`;
  return `${b}.${hmac('r:' + b + '.' + a.pw)}`;
}
function authArea(v) {
  const [account, exp, sig] = String(v || '').split('.');
  const a = sig && byId(account);
  if (!a || a.disabled || Date.now() > Number(exp) || !same(sig, hmac(`r:${account}.${exp}.${a.pw}`))) return null;
  return a;
}
// Dispositivo attivo di questo browser per l'account (dal cookie della calcolatrice), oppure null.
function activeDevice(a, lms) {
  const b = authenticate(lms);
  return b && b.id === a.id ? String(lms).split('.')[1] : null;
}

// ---------- Amministrazione ----------
const pub = (a) => ({
  id: a.id, user: a.user, name: a.name, notes: a.notes, mustChange: a.mustChange, maxDevices: a.maxDevices,
  disabled: !!a.disabled, created: a.created,
  devices: a.devices.map((d) => ({ id: d.id, ua: d.ua, added: d.added, lastSeen: d.lastSeen })),
});
const admin = {
  list: () => db.accounts.map(pub),
  create({ user, name, notes }) {
    const u = normUser(user);
    if (!u) return { error: 'Inserisci un nome utente o un’email.' };
    if (byUser(u)) return { error: 'Esiste già un account con questo nome utente.' };
    const password = tempPassword();
    const a = { id: rid(9), user: u, name: String(name || '').slice(0, 120), notes: String(notes || '').slice(0, 1000), pw: hashPw(password), mustChange: true, maxDevices: 1, devices: [], disabled: false, created: Date.now() };
    db.accounts.push(a);
    save();
    return { account: pub(a), password };
  },
  update(id, { name, notes, maxDevices, disabled }) {
    const a = byId(id);
    if (!a) return { error: 'Account non trovato.' };
    if (name != null) a.name = String(name).slice(0, 120);
    if (notes != null) a.notes = String(notes).slice(0, 1000);
    if (maxDevices != null) a.maxDevices = Math.max(1, Math.min(20, Math.floor(Number(maxDevices)) || 1));
    if (disabled != null) a.disabled = !!disabled;
    save();
    return { account: pub(a) };
  },
  resetPassword(id) {
    const a = byId(id);
    if (!a) return { error: 'Account non trovato.' };
    const password = tempPassword();
    a.pw = hashPw(password);
    a.mustChange = true;
    save();
    return { account: pub(a), password };
  },
  removeDevice(id, deviceId) {
    const a = byId(id);
    if (!a) return { error: 'Account non trovato.' };
    a.devices = deviceId ? a.devices.filter((d) => d.id !== deviceId) : [];
    save();
    return { account: pub(a) };
  },
  remove(id) {
    const n = db.accounts.length;
    db.accounts = db.accounts.filter((a) => a.id !== id);
    if (db.accounts.length === n) return { error: 'Account non trovato.' };
    save();
    return { ok: true };
  },
};

// Cookie dell'amministratore: firmato, 12 ore.
function adminToken() { const exp = Date.now() + 12 * 3600 * 1000; return `${exp}.${hmac('a:' + exp)}`; }
function adminOk(v) {
  const [exp, sig] = String(v || '').split('.');
  return !!sig && same(sig, hmac('a:' + exp)) && Date.now() < Number(exp);
}

module.exports = { login, authenticate, loginToken, areaToken, authArea, activeDevice, admin, adminToken, adminOk, limited, fail, same, DATA_DIR };
