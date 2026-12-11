// Rendering della video-guida: un mp4 per lingua e capitolo, più il fotogramma di copertina.
//   node scripts/render.ts                 tutti
//   node scripts/render.ts it en-peek      solo una lingua o singoli capitoli
//   node scripts/render.ts --posters       solo le copertine
// Uscita: ../guide/video/<lingua>/<capitolo>.mp4 e .jpg (serviti dal server solo agli utenti con accesso).
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { getCompositions, renderMedia, renderStill } from '@remotion/renderer';

const DIR = path.resolve(import.meta.dirname, '..');
const OUT = path.resolve(DIR, '..', 'guide', 'video');
const browserExecutable = process.env.REMOTION_BROWSER ?? null;
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const postersOnly = process.argv.includes('--posters');

const serveUrl = await bundle({ entryPoint: path.join(DIR, 'src', 'index.ts'), publicDir: path.join(DIR, 'public') });
const comps = (await getCompositions(serveUrl, { browserExecutable }))
  .filter((c) => !only.length || only.some((o) => c.id === o || c.id.startsWith(o + '-')));

for (const composition of comps) {
  const [lang, chapter] = composition.id.split('-') as [string, string];
  const dir = path.join(OUT, lang);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${chapter}.mp4`);
  const t0 = Date.now();
  let last = -1;
  if (!postersOnly) await renderMedia({
    serveUrl, composition, browserExecutable,
    codec: 'h264', crf: 24, x264Preset: 'slow', audioBitrate: '128k',
    pixelFormat: 'yuv420p',
    outputLocation: file,
    concurrency: Number(process.env.CONCURRENCY ?? 4),
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== last) { last = p; process.stdout.write(`\r${composition.id} ${p * 10}%`); }
    },
  });
  // Copertina: l'inizio del capitolo, prima della voce (senza sottotitoli).
  await renderStill({ serveUrl, composition, browserExecutable, frame: Math.round(composition.fps * 0.7), output: path.join(dir, `${chapter}.jpg`), imageFormat: 'jpeg', jpegQuality: 82, scale: 0.5 });
  if (postersOnly) continue;
  const mb = (fs.statSync(file).size / 1e6).toFixed(1);
  console.log(`\r${composition.id}: ${mb} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
