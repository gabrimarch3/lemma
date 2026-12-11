import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Req = IncomingMessage;
export type Res = ServerResponse;

/** Tutto ciò che serve a un handler per una richiesta, calcolato una volta sola. */
export interface Ctx {
  req: Req;
  res: Res;
  url: URL;
  path: string;
  method: string;
  cookies: Record<string, string>;
  /** Nome host richiesto, senza porta (da X-Forwarded-Host dietro al proxy). */
  host: string;
  ip: string;
  https: boolean;
}

export function createCtx(req: Req, res: Res): Ctx {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const forwardedHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '');
  return {
    req,
    res,
    url,
    path: url.pathname,
    method: req.method ?? 'GET',
    cookies: parseCookies(req.headers.cookie),
    host: (forwardedHost.split(',')[0] ?? '').trim().toLowerCase().replace(/:\d+$/, ''),
    ip: (String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0] ?? '').trim(),
    https: req.headers['x-forwarded-proto'] === 'https',
  };
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // cookie malformato: ignorato
    }
  }
  return out;
}

type Headers = Record<string, string | string[]>;

export function send(ctx: Ctx, status: number, body: string | Buffer = '', type = 'text/html; charset=utf-8', headers: Headers = {}): void {
  ctx.res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers });
  ctx.res.end(body);
}
/**
 * File statico con supporto per le richieste Range (i video si possono far scorrere senza scaricarli tutti).
 * Il chiamante ha già controllato accesso e percorso.
 */
export function sendFileRange(ctx: Ctx, file: string, type: string, headers: Headers = {}): void {
  let size: number;
  try {
    size = fs.statSync(file).size;
  } catch {
    return send(ctx, 404, 'Not found', 'text/plain; charset=utf-8');
  }
  const base = { 'content-type': type, 'accept-ranges': 'bytes', ...headers };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(ctx.req.headers.range ?? ''));
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      ctx.res.writeHead(416, { ...base, 'content-range': `bytes */${size}` });
      return void ctx.res.end();
    }
    ctx.res.writeHead(206, { ...base, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) });
    if (ctx.method === 'HEAD') return void ctx.res.end();
    return void fs.createReadStream(file, { start, end }).pipe(ctx.res);
  }
  ctx.res.writeHead(200, { ...base, 'content-length': String(size) });
  if (ctx.method === 'HEAD') return void ctx.res.end();
  fs.createReadStream(file).pipe(ctx.res);
}

export const html = (ctx: Ctx, body: string, headers: Headers = {}, status = 200) => send(ctx, status, body, undefined, headers);
export const json = (ctx: Ctx, obj: unknown, status = 200, headers: Headers = {}) => send(ctx, status, JSON.stringify(obj), 'application/json', headers);
export const text = (ctx: Ctx, status: number, body: string) => send(ctx, status, body, 'text/plain; charset=utf-8');
export const redirect = (ctx: Ctx, location: string, status = 302, headers: Headers = {}) => send(ctx, status, '', undefined, { location, ...headers });
export const notFound = (ctx: Ctx) => text(ctx, 404, 'Not found');

/** Cookie HttpOnly; Secure dietro HTTPS. maxAge 0 lo cancella. */
export function cookie(ctx: Ctx, name: string, value: string, maxAgeSec: number, sameSite: 'Lax' | 'Strict' = 'Lax'): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; SameSite=${sameSite}; HttpOnly${ctx.https ? '; Secure' : ''}`;
}

/** Le POST JSON accettano solo content-type JSON: con i cookie SameSite basta contro il CSRF. */
export const isJsonPost = (ctx: Ctx) => ctx.method === 'POST' && /^application\/json/.test(String(ctx.req.headers['content-type'] ?? ''));

/** Corpo JSON della richiesta (massimo 100 KB). Ritorna {} se vuoto o non valido. */
export function readJson(ctx: Ctx): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let b = '';
    ctx.req.on('data', (c: Buffer) => {
      b += c;
      if (b.length > 100_000) ctx.req.destroy();
    });
    ctx.req.on('end', () => {
      try {
        const v: unknown = JSON.parse(b || '{}');
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    ctx.req.on('error', () => resolve({}));
  });
}

export const str = (v: unknown, max = 500) => (v == null ? '' : String(v).slice(0, max));

/** Server-Sent Events: apre lo stream con ping periodico. */
export function openSse(res: Res): void {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  res.on('close', () => clearInterval(ping));
}
export const sseSend = (res: Res, obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
