// Traduzioni di vendita, area personale, guida e login.
// Ogni lingua è un file locales/<codice>.json con le stesse chiavi di it.json: per aggiungere l'inglese basta
// creare locales/en.json (e guide/en.html). Il selettore della lingua compare da solo con almeno due file.
// Nei testi {product}, {price}, {name}... vengono sostituiti con i parametri passati.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, esc } from './html.ts';

type Dict = Record<string, string>;
export const DEFAULT_LANG = 'it';
const DIR = path.join(ROOT, 'locales');

const locales: Record<string, Dict> = {};
for (const f of fs.readdirSync(DIR)) {
  if (f.endsWith('.json')) locales[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) as Dict;
}
if (!locales[DEFAULT_LANG]) throw new Error(`Manca locales/${DEFAULT_LANG}.json`);
export const languages = Object.keys(locales).sort((a, b) => (a === DEFAULT_LANG ? -1 : b === DEFAULT_LANG ? 1 : a.localeCompare(b)));

export type Params = Record<string, string | number>;

/** ?lang=en  >  cookie "lang"  >  Accept-Language  >  italiano */
export function pickLanguage(query: string | null, cookie: string | undefined, acceptLanguage: string | undefined): string {
  const want = [query, cookie];
  for (const part of String(acceptLanguage ?? '').split(',')) want.push(part.split(';')[0]?.trim().slice(0, 2));
  for (const w of want) if (w && locales[w.toLowerCase()]) return w.toLowerCase();
  return DEFAULT_LANG;
}

/** Testo tradotto (non escapato) con i parametri {nome} sostituiti. */
export function t(lang: string, key: string, params: Params = {}): string {
  const text = locales[lang]?.[key] ?? locales[DEFAULT_LANG]?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

function langSwitch(lang: string): string {
  if (languages.length < 2) return '';
  return `<nav class="langs">${languages.map((l) => (l === lang ? `<b>${l.toUpperCase()}</b>` : `<a href="?lang=${l}">${l.toUpperCase()}</a>`)).join(' ')}</nav>`;
}

/** Testi per gli script delle pagine: le chiavi "js.*", senza prefisso. */
function clientStrings(lang: string, params: Params): Dict {
  const out: Dict = {};
  for (const k of Object.keys({ ...locales[DEFAULT_LANG], ...locales[lang] })) if (k.startsWith('js.')) out[k.slice(3)] = t(lang, k, params);
  return out;
}

/**
 * Riempie un template: {{t:chiave}} diventa il testo tradotto ed escapato; {{NOME}} il valore in vars
 * (già sicuro per l'HTML). Sono disponibili anche LANG, LANG_SWITCH e I18N (testi js.* in JSON).
 */
export function render(html: string, lang: string, vars: Record<string, string> = {}, params: Params = {}): string {
  const all: Record<string, string> = {
    LANG: lang,
    LANG_SWITCH: langSwitch(lang),
    I18N: JSON.stringify(clientStrings(lang, params)).replace(/</g, '\\u003c'),
    ...vars,
  };
  return html
    .replace(/\{\{t:([\w.-]+)\}\}/g, (_, k: string) => esc(t(lang, k, params)))
    .replace(/\{\{(\w+)\}\}/g, (_, k: string) => all[k] ?? '');
}
