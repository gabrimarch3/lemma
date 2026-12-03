// Traduzioni per pagina di vendita, login e pannello admin.
// Ogni lingua è un file locales/<codice>.json (stesse chiavi di it.json). Per aggiungere l'inglese basta
// creare locales/en.json: il selettore della lingua compare da solo quando ci sono almeno due file.
// Nei testi: {product}, {price}, {devicePrice} vengono sostituiti con i valori configurati.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'locales');
const DEFAULT = 'it';
const locales = {};
for (const f of fs.readdirSync(DIR)) if (f.endsWith('.json')) locales[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const available = Object.keys(locales).sort((a, b) => (a === DEFAULT ? -1 : b === DEFAULT ? 1 : a.localeCompare(b)));

// ?lang=en  >  cookie "lang"  >  Accept-Language  >  italiano
function pick(url, cookies, req) {
  const want = [url.searchParams.get('lang'), cookies.lang];
  for (const part of String(req.headers['accept-language'] || '').split(',')) want.push(part.split(';')[0].trim().slice(0, 2));
  for (const w of want) if (w && locales[w.toLowerCase()]) return w.toLowerCase();
  return DEFAULT;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Sostituisce nel template {{t:chiave}} (testo tradotto, sicuro per l'HTML) e {{NOME}} (variabili già sicure).
// Testo tradotto (non ancora escapato) con i parametri {nome} sostituiti.
function t(lang, key, params = {}) {
  const dict = locales[lang] || locales[DEFAULT];
  return String(dict[key] ?? locales[DEFAULT][key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m));
}
function render(html, lang, vars = {}, params = {}) {
  const dict = locales[lang] || locales[DEFAULT];
  const fill = (s) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m));
  const all = { LANG: lang, LANG_SWITCH: langSwitch(lang), I18N: JSON.stringify(clientStrings(dict, fill)).replace(/</g, '\\u003c'), ...vars };
  return html
    .replace(/\{\{t:([\w.-]+)\}\}/g, (_, k) => esc(t(lang, k, params)))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => (k in all ? all[k] : ''));
}
// Testi usati dagli script delle pagine (messaggi di errore ecc.): chiavi che iniziano con "js.".
function clientStrings(dict, fill) {
  const out = {};
  for (const [k, v] of Object.entries({ ...locales[DEFAULT], ...dict })) if (k.startsWith('js.')) out[k.slice(3)] = fill(v);
  return out;
}
function langSwitch(lang) {
  if (available.length < 2) return '';
  return `<nav class="langs">${available.map((l) => (l === lang ? `<b>${l.toUpperCase()}</b>` : `<a href="?lang=${l}">${l.toUpperCase()}</a>`)).join(' ')}</nav>`;
}

module.exports = { pick, render, t, esc, available, DEFAULT };
