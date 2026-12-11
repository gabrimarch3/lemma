// Fotogrammi di controllo: node scripts/stills.ts it-arrivo 3 10 25   (secondi dalla partenza della voce)
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';

const [id, ...times] = process.argv.slice(2);
if (!id) throw new Error('uso: node scripts/stills.ts <lingua-capitolo> <secondi>...');
const DIR = path.resolve(import.meta.dirname, '..');
const browserExecutable = process.env.REMOTION_BROWSER ?? null;
const serveUrl = await bundle({ entryPoint: path.join(DIR, 'src', 'index.ts'), publicDir: path.join(DIR, 'public') });
const composition = await selectComposition({ serveUrl, id, browserExecutable });
for (const s of times) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round((Number(s) + 0.8) * composition.fps));
  const output = path.join(DIR, 'out', 'stills', `${id}-${s}.png`);
  await renderStill({ serveUrl, composition, frame, output, browserExecutable, scale: 0.5, onBrowserLog: (l) => { if (l.text.includes('DBG')) console.log(l.text.slice(0, 700)); } });
  console.log(output);
}
