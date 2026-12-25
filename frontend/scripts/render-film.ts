// Renders the scroll story of the home page into public/film.
//   node scripts/render-film.ts            everything
//   node scripts/render-film.ts encode     only compress again, from the master copies in .film
//   node scripts/render-film.ts tall       only the film for phones (or: wide). Can be combined with encode.
// A part whose master copy is already in .film is not rendered again, so a stopped run can go on.
// Needs ffmpeg with VP9: set FFMPEG to its path if it is not on the PATH.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FLOORS, KEY, MOVES, floorFrame, framesIn } from '../src/building/film.ts';
import { LAKE_ROOF } from '../src/building/measures.ts';
import { CHAPTERS } from '../src/building/timeline.ts';
import { openStudio } from './studio.ts';

const LAYOUTS = {
  wide: { width: 2048, height: 1152, crf: 27, still: { width: 2560, height: 1440, webp: 0.88 } },
  tall: { width: 1280, height: 960, crf: 36, still: { width: 1536, height: 1152, webp: 0.84 } },
} as const;
type LayoutName = keyof typeof LAYOUTS;
const asked = (Object.keys(LAYOUTS) as LayoutName[]).filter((name) => process.argv.includes(name)), chosen = asked.length ? asked : (Object.keys(LAYOUTS) as LayoutName[]);
const TAKES = 64, STILL_TAKES = 128;
const folder = (path: string) => { const f = fileURLToPath(new URL(path, import.meta.url)); mkdirSync(f, { recursive: true }); return f; };
const out = folder('../public/film/'), masters = folder('../.film/');
/** The lake house among its trees, going dark. All those leaves weigh a lot, and less of them is seen than anywhere else. */
const DUSK = 3;
const parts = Array.from({ length: MOVES.length + 1 }, (_, i) => i);

function ffmpeg(args: string[]) {
  const process_ = spawn(process.env.FFMPEG ?? 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  return { input: process_.stdin, done: once(process_, 'close').then(([code]) => { if (code) throw new Error(`ffmpeg stopped with ${code}`); }) };
}

async function render() {
  const studio = await openStudio();
  console.log(await studio.gpu());
  for (const layout of chosen) {
    const { width, height, still } = LAYOUTS[layout];
    for (const rest of CHAPTERS.keys()) writeFileSync(`${out}${layout}-rest-${rest}.webp`, await studio.shoot({ layout, takes: STILL_TAKES, rest, ...still }));
    for (let level = 0; level < LAKE_ROOF; level++) writeFileSync(`${out}${layout}-floor-${level}.webp`, await studio.shoot({ layout, takes: STILL_TAKES, part: FLOORS, frame: floorFrame(level), ...still }));
    for (const part of parts) {
      const file = `${masters}${layout}-${part}.mkv`, draft = `${masters}draft.mkv`;
      if (existsSync(file)) continue;
      const master = ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', '60', '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int', '-pix_fmt', 'yuv444p10le', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:v', 'libx264', '-crf', '4', '-preset', 'veryfast', draft]);
      for (let frame = 0; frame < framesIn(part); frame++) if (!master.input.write(await studio.shoot({ layout, width, height, takes: TAKES, part, frame }))) await once(master.input, 'drain');
      master.input.end();
      await master.done;
      renameSync(draft, file);
      console.log(layout, part, `${framesIn(part)} pictures`);
    }
  }
  await studio.close();
}

/** Compress, then store the pictures one after another with a list of their sizes. */
async function encode() {
  const list = `${out}film.json`, index: Record<string, { width: number; height: number; parts: number[][] }> = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};
  for (const layout of chosen) {
    const { width, height, crf } = LAYOUTS[layout];
    index[layout] = { width, height, parts: [] };
    for (const part of parts) {
      const source = `${masters}${layout}-${part}.mkv`, ivf = `${masters}${layout}-${part}.ivf`;
      if (!existsSync(source)) throw new Error(`${source} is missing. Render first.`);
      await ffmpeg(['-i', source, '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-c:v', 'libvpx-vp9', '-crf', String(crf + (part === DUSK ? 7 : 0)), '-b:v', '0', '-g', String(KEY), '-keyint_min', String(KEY), '-auto-alt-ref', '0', '-lag-in-frames', '0', '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1', '-tile-columns', '2', '-threads', '8', ivf]).done;
      const data = readFileSync(ivf), sizes: number[] = [], pictures: Buffer[] = [];
      for (let at = data.readUInt16LE(6); at < data.length;) { const size = data.readUInt32LE(at); pictures.push(data.subarray(at + 12, at + 12 + size)); sizes.push(size); at += 12 + size; }
      if (sizes.length !== framesIn(part)) throw new Error(`${layout} ${part}: ${sizes.length} pictures`);
      writeFileSync(`${out}${layout}-${part}.bin`, Buffer.concat(pictures));
      index[layout].parts.push(sizes);
      console.log(layout, part, `${(sizes.reduce((a, b) => a + b) / 1e6).toFixed(2)} MB`);
    }
  }
  writeFileSync(list, JSON.stringify(index));
}
if (!process.argv.includes('encode')) await render();
await encode();
