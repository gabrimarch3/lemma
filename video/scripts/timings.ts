// Tempi delle battute dalla voce: trova le pause lunghe tra le battute (ffmpeg silencedetect) e scrive
// src/data/timings.json con, per lingua e capitolo, la durata e l'inizio/fine di ogni battuta.
// La voce va messa in public/audio/raw/<lingua>_<capitolo>.mp3 (una delle varianti scaricate da ElevenLabs).
// Uso: npm run timings
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { LANGS } from '../src/data/example.ts';
import { CHAPTERS } from '../src/data/script.ts';

const DIR = path.resolve(import.meta.dirname, '..');
const RAW = path.join(DIR, 'public', 'audio', 'raw');

interface Silence { start: number; end: number }
export interface ChapterTiming { audio: string; duration: number; beats: { id: string; start: number; end: number }[] }

function parse(log: string): { duration: number; silences: Silence[] } {
  const silences: Silence[] = [];
  let start = 0;
  for (const m of log.matchAll(/silence_(start|end): ([\d.]+)/g)) {
    if (m[1] === 'start') start = Number(m[2]);
    else silences.push({ start, end: Number(m[2]) });
  }
  const d = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  return { duration, silences };
}

const result: Record<string, Record<string, ChapterTiming>> = {};
let missing = 0;
for (const lang of LANGS) {
  result[lang] = {};
  for (const c of CHAPTERS) {
    const file = path.join(RAW, `${lang}_${c.id}.mp3`);
    if (!fs.existsSync(file)) {
      console.warn(`manca ${path.relative(DIR, file)}`);
      missing++;
      continue;
    }
    // ffmpeg scrive il rapporto su stderr.
    // Le pause tra battute sono le N-1 più lunghe (le pause tra frasi sono più brevi).
    // Se la voce ha fatto pause più corte del solito, si abbassa la soglia.
    const n = c.beats.length;
    let duration = 0, inner: { start: number; end: number }[] = [];
    for (const d of [0.8, 0.6, 0.45]) {
      const log = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', `silencedetect=noise=-40dB:d=${d}`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
      const r = parse(log);
      duration = r.duration;
      inner = r.silences.filter((s) => s.start > 0.3 && s.end < duration - 0.3);
      if (inner.length >= n - 1) break;
    }
    if (inner.length < n - 1) throw new Error(`${lang}/${c.id}: trovate ${inner.length} pause, ne servono ${n - 1}`);
    const cuts = [...inner].sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, n - 1).sort((a, b) => a.start - b.start);
    const beats = c.beats.map((b, i) => ({
      id: b.id,
      start: i === 0 ? 0 : +(cuts[i - 1]!.end - 0.1).toFixed(3),
      end: i === n - 1 ? +duration.toFixed(3) : +(cuts[i]!.start + 0.1).toFixed(3),
    }));
    const out = path.join(DIR, 'public', 'audio', lang, `${c.id}.mp3`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(file, out);
    result[lang][c.id] = { audio: `audio/${lang}/${c.id}.mp3`, duration: +duration.toFixed(3), beats };
    console.log(`${lang}/${c.id}: ${duration.toFixed(1)} s, battute a ${beats.map((b) => b.start.toFixed(1)).join(' ')}`);
  }
}
fs.writeFileSync(path.join(DIR, 'src', 'data', 'timings.json'), JSON.stringify(result, null, 1) + '\n');
if (missing) console.warn(`${missing} voci mancanti: quei capitoli non si possono ancora renderizzare.`);
