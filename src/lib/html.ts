import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ENTITIES[c] as string);

/** JSON da inserire in un <script>: impedisce di chiudere il tag. */
export const jsonForScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

// In produzione i file si leggono una volta; in sviluppo a ogni richiesta, così le modifiche si vedono subito.
const cache = new Map<string, string>();
const live = process.env.NODE_ENV !== 'production';
export function readText(file: string): string {
  if (!live) {
    const hit = cache.get(file);
    if (hit !== undefined) return hit;
  }
  const s = fs.readFileSync(file, 'utf8');
  if (!live) cache.set(file, s);
  return s;
}
export const template = (name: string) => readText(path.join(PUBLIC_DIR, name));

/** Sostituisce {{NOME}} con vars[NOME] (valori già sicuri per l'HTML) in un solo passaggio. */
export function fill(html: string, vars: Record<string, string>): string {
  return html.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');
}
