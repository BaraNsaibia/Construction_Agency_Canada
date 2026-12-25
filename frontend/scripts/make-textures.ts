// Makes the surface textures from scratch. Each file packs three maps:
// red = mix between the material's two colours, green = height, blue = roughness.
// Usage: node scripts/make-textures.ts [names]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number, s = 0) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 11, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Value noise that repeats after `px` by `py` cells. */
function noise(u: number, v: number, px: number, py: number, s: number) {
  const x = u * px, y = v * py, x0 = Math.floor(x), y0 = Math.floor(y), fx = step(0, 1, x - x0), fy = step(0, 1, y - y0);
  const at = (i: number, j: number) => hash(((x0 + i) % px + px) % px, ((y0 + j) % py + py) % py, s);
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}
function fbm(u: number, v: number, px: number, py: number, s: number, octaves = 5) {
  let sum = 0, weight = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) { sum += weight * noise(u, v, px << i, py << i, s + i); total += weight; weight *= 0.55; }
  return sum / total;
}
/** Distance to the nearest joint of a running-bond grid, plus the cell it belongs to. */
function bond(u: number, v: number, cols: number, rows: number, shift: number, aspect: number) {
  const y = v * rows, row = Math.floor(y), x = u * cols + (row % 2 ? shift : 0), col = Math.floor(x);
  const fx = x - col, fy = y - row;
  return { edge: Math.min(Math.min(fx, 1 - fx) * aspect, Math.min(fy, 1 - fy)), id: hash(((col % cols) + cols) % cols, row, 5) };
}

/** Rounded cells of uneven size, repeating after `n` by `m`: distance to the joint, and which cell. */
function cells(u: number, v: number, n: number, m: number, s: number, loose = 0.8) {
  const x = u * n, y = v * m, x0 = Math.floor(x), y0 = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((x0 + i) % n + n) % n, cy = ((y0 + j) % m + m) % m, d = Math.hypot(x0 + i + 0.5 + (hash(cx, cy, s) - 0.5) * loose - x, y0 + j + 0.5 + (hash(cx, cy, s + 1) - 0.5) * loose - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, s + 2); } else if (d < d2) d2 = d;
  }
  return { edge: d2 - d1, near: d1, id };
}

type Pixel = (u: number, v: number) => [number, number, number];
const TEXTURES: Record<string, { size: number; pixel: Pixel }> = {
  // 2.4 m square: 32 courses, 10 long bricks each.
  brick: { size: 1024, pixel(u, v) {
    const w = (fbm(u, v, 40, 40, 1, 3) - 0.5) * 0.004, b = bond(u + w, v + w, 10, 32, 0.5, 3.2), body = step(0.05, 0.13, b.edge), grain = fbm(u, v, 90, 180, 2, 4);
    return [clamp(body * (0.18 + b.id * 0.62 + (grain - 0.5) * 0.5 + (fbm(u, v, 3, 3, 9, 3) - 0.5) * 0.35)), body * (0.72 + grain * 0.28), 0.75 + grain * 0.2];
  } },
  // 2.4 m square: panels of 1.2 by 0.6 m with thin open joints.
  stone: { size: 1024, pixel(u, v) {
    const b = bond(u, v, 2, 4, 0.5, 2), body = step(0.004, 0.011, b.edge), cloud = fbm(u, v, 4, 6, 3), pit = fbm(u, v, 120, 120, 4, 3), vein = fbm(u + cloud * 0.06, v, 5, 40, 6, 4);
    return [clamp(body * (0.3 + b.id * 0.3 + (cloud - 0.5) * 0.5 + (vein - 0.5) * 0.45)), body * (0.86 + (pit > 0.3 ? 0.14 : pit * 0.46)), 0.55 + pit * 0.3];
  } },
  // 4.8 m square: shutter joints, tie holes and slow staining.
  concrete: { size: 1024, pixel(u, v) {
    const cloud = fbm(u, v, 3, 3, 7, 6), streak = fbm(u, v, 40, 3, 8, 3), fine = fbm(u, v, 160, 160, 9, 3), fx = (u * 4) % 1, fy = (v * 2) % 1;
    const joint = step(0.002, 0.008, Math.min(Math.min(fx, 1 - fx) * 0.5, Math.min(fy, 1 - fy)));
    const hx = Math.min(Math.abs(fx - 0.2), Math.abs(fx - 0.8)) * 1.2, hy = Math.min(Math.abs(fy - 0.2), Math.abs(fy - 0.8)) * 2.4, hole = step(0.018, 0.03, Math.hypot(hx, hy));
    return [clamp((0.25 + cloud * 0.6 + (streak - 0.5) * 0.25 + (fine - 0.5) * 0.2) * (0.55 + 0.45 * joint) * (0.35 + 0.65 * hole)), (0.8 + fine * 0.12) * (0.6 + 0.4 * joint) * (0.3 + 0.7 * hole), 0.7 + cloud * 0.25];
  } },
  // 1.6 m square: eleven boards, grain along v.
  wood: { size: 1024, pixel(u, v) {
    const n = 11, board = Math.floor(u * n), f = u * n - board, tone = hash(board, 3, 1), gap = step(0.01, 0.045, Math.min(f, 1 - f));
    const bend = (fbm(u, v, 6, 3, 20 + board, 3) - 0.5) * 0.9, ring = Math.sin((f * 5 + bend * 6 + tone * 9) * Math.PI) * 0.5 + 0.5, fibre = fbm(u, v, 220, 7, 31, 3);
    return [clamp(gap * (0.2 + tone * 0.35 + ring * 0.2 + (fibre - 0.5) * 0.6)), gap * (0.8 + fibre * 0.2), 0.5 + fibre * 0.35];
  } },
  // 2.6 m square: field stones of every size, in deep lime mortar.
  rubble: { size: 1024, pixel(u, v) {
    const wu = u + (fbm(u, v, 7, 7, 40, 3) - 0.5) * 0.05, wv = v + (fbm(u, v, 7, 7, 44, 3) - 0.5) * 0.04, c = cells(wu, wv, 6, 10, 41, 0.78), body = step(0.07, 0.2, c.edge), grain = fbm(u, v, 60, 60, 42, 4), vein = fbm(u, v * 1, 9, 26, 43, 4), mortar = 0.72 + fbm(u, v, 120, 120, 45, 2) * 0.25;
    return [clamp((1 - body) * mortar * 1.05 + body * (0.05 + c.id * 0.78 + (grain - 0.5) * 0.45 + (vein - 0.5) * 0.4)), body * (0.62 + step(0, 0.5, c.edge) * 0.25 + (grain - 0.5) * 0.3) + (1 - body) * 0.28, 0.8 + grain * 0.15];
  } },
  // 1.5 m square: brushed paint over timber.
  paint: { size: 512, pixel(u, v) {
    const brush = fbm(u, v, 90, 4, 46, 3), cloud = fbm(u, v, 3, 3, 47, 4);
    return [clamp(0.7 + (brush - 0.5) * 0.35 + (cloud - 0.5) * 0.35), 0.5 + brush * 0.5, 0.65 + brush * 0.25];
  } },
  // 3.4 m square: rolled metal with the faint waves of long sheets.
  metal: { size: 512, pixel(u, v) {
    const wave = fbm(u, v, 4, 9, 48, 3), cloud = fbm(u, v, 5, 3, 12, 5), run = fbm(u, v, 60, 3, 49, 3);
    return [clamp(0.62 + (cloud - 0.5) * 0.6 + (run - 0.5) * 0.35), wave, 0.55 + cloud * 0.35];
  } },
  // 2 m square: fourteen courses of shingles with uneven edges.
  shingle: { size: 1024, pixel(u, v) {
    const rows = 14, y = v * rows, row = Math.floor(y), f = y - row, x = u * 11 + hash(row, 1, 50) * 0.9 + (row % 2) * 0.5, col = Math.floor(x), fx = x - col, id = hash(((col % 11) + 11) % 11, row, 51), low = (hash(((col % 11) + 11) % 11, row, 52) - 0.5) * 0.12;
    const gap = step(0.015, 0.045, Math.min(fx, 1 - fx)), butt = step(0.02 + low * 0.4, 0.1 + low * 0.4, f), grain = fbm(u, v, 210, 210, 53, 2), cloud = fbm(u, v, 3, 3, 54, 4);
    return [clamp(gap * butt * (0.12 + id * 0.62 + (grain - 0.5) * 0.6 + (cloud - 0.5) * 0.35 - f * 0.12)), gap * butt * (1 - f * 0.65) * (0.92 + grain * 0.08), 0.8 + grain * 0.2];
  } },
  // 2.4 m square: slabs of 0.6 by 0.4 m.
  paving: { size: 1024, pixel(u, v) {
    const b = bond(u, v, 4, 6, 0.5, 1.5), body = step(0.012, 0.03, b.edge), speck = fbm(u, v, 200, 200, 14, 2), cloud = fbm(u, v, 3, 3, 15, 4);
    return [clamp(body * (0.25 + b.id * 0.35 + (speck - 0.5) * 0.5 + (cloud - 0.5) * 0.5)), body * (0.85 + speck * 0.15), 0.7 + speck * 0.25];
  } },
  // 3 m square.
  asphalt: { size: 1024, pixel(u, v) {
    const stone = noise(u, v, 260, 260, 16), cloud = fbm(u, v, 3, 3, 17, 5);
    return [clamp(0.15 + step(0.55, 1, stone) * 0.6 + (cloud - 0.5) * 0.6), 0.5 + stone * 0.5, 0.75 + cloud * 0.2];
  } },
  // 1.6 m square: loose stones of two sizes.
  gravel: { size: 1024, pixel(u, v) {
    const c = cells(u, v, 58, 58, 55, 0.95), big = cells(u, v, 21, 21, 58, 0.95), on = big.id > 0.7 && big.near < 0.42, id = on ? big.id * 3 - 2.1 : c.id, near = on ? big.near * 1.1 : c.near, fine = fbm(u, v, 200, 200, 61, 2);
    return [clamp((1 - step(0.32, 0.66, near)) * (0.2 + id * 0.75) + (fine - 0.5) * 0.2), clamp(1.1 - near * (on ? 1 : 1.5)), 0.85];
  } },
  // 1.7 m square: weathered rock with cracks and lichen.
  rock: { size: 512, pixel(u, v) {
    const big = fbm(u, v, 4, 4, 74, 6), grain = fbm(u, v, 40, 40, 75, 4), crack = 1 - Math.abs(fbm(u, v, 5, 7, 76, 5) - 0.5) * 9, moss = step(0.6, 0.72, fbm(u, v, 8, 8, 77, 5));
    return [clamp(0.62 + (big - 0.5) * 0.9 + (grain - 0.5) * 0.5 - clamp(crack) * 0.4 + moss * 0.25), clamp(0.6 + (big - 0.5) * 0.9 + (grain - 0.5) * 0.3 - clamp(crack) * 0.35), 0.9];
  } },
  // 4 m square.
  grass: { size: 1024, pixel(u, v) {
    const blade = fbm(u, v, 170, 90, 18, 3), patch = fbm(u, v, 4, 4, 19, 4), dry = fbm(u, v, 11, 11, 62, 3);
    return [clamp(blade * 1.0 - 0.12 + (patch - 0.5) * 0.7 + (dry - 0.5) * 0.3), blade, 0.95];
  } },
  // 0.9 m square: furrowed bark.
  bark: { size: 512, pixel(u, v) {
    const c = cells(u + (fbm(u, v, 5, 5, 63, 3) - 0.5) * 0.12, v, 15, 5, 64, 0.9), grain = fbm(u, v, 50, 14, 65, 4), body = step(0.02, 0.35, c.edge);
    return [clamp(body * (0.35 + c.id * 0.4) + (grain - 0.5) * 0.6), body * 0.8 + grain * 0.2, 0.9];
  } },
  // 0.8 m square: birch, white with dark bands.
  birch: { size: 512, pixel(u, v) {
    const band = fbm(u, v, 3, 46, 66, 3), peel = fbm(u, v, 5, 7, 67, 4), dash = step(0.63, 0.7, band) * step(0.4, 0.55, noise(u, v, 7, 20, 68)), scar = step(0.7, 0.78, fbm(u, v, 3, 5, 69, 3));
    return [clamp(0.92 - dash * 0.75 - scar * 0.9 + (peel - 0.5) * 0.4), 0.7 - dash * 0.2 - scar * 0.4, 0.8];
  } },
  // 6 m square.
  water: { size: 512, pixel(u, v) {
    const a = fbm(u, v, 5, 7, 21, 5), b = fbm(u + a * 0.12, v, 9, 6, 22, 4);
    return [0.5, a * 0.6 + b * 0.4, 0.5];
  } },
};

/** Draws one leaf into the picture: red = tone, green = coverage. `edge` gives its half width along its length. */
function leaf(data: Uint8Array, size: number, cx: number, cy: number, turn: number, long: number, wide: number, tone: number, edge: (t: number) => number) {
  const c = Math.cos(turn), s = Math.sin(turn), reach = long * 1.05;
  for (let y = Math.floor((cy - reach) * size); y < (cy + reach) * size; y++) for (let x = Math.floor((cx - reach) * size); x < (cx + reach) * size; x++) {
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const dx = x / size - cx, dy = y / size - cy, along = (dx * c + dy * s) / long, across = (-dx * s + dy * c) / wide;
    if (Math.abs(along) > 1 || Math.abs(across) > edge(along)) continue;
    const k = (y * size + x) * 3, vein = Math.abs(across) < 0.05 || Math.abs(((along + Math.abs(across) * 0.5) * 5) % 1) < 0.09;
    data[k] = 255 * clamp(tone + (vein ? 0.12 : 0) + (across > 0 ? 0.05 : -0.05)); data[k + 1] = 255;
  }
}
const blank = (size: number) => { const data = new Uint8Array(size * size * 3); for (let i = 0; i < size * size; i++) { data[i * 3] = 110; data[i * 3 + 2] = 160; } return data; };

/** A spray of pointed leaves along a forked twig. */
function leaves(size: number) {
  const data = blank(size), pointed = (t: number) => Math.max(0, (1 - t * t) * (1 - 0.32 * t)) * (1 + 0.1 * Math.sin(t * 40));
  // Spread evenly, so the card itself never shows as a clump.
  for (let i = 0; i < 118; i++) {
    const a = i * 2.39996 + hash(i, 1) * 0.5, d = Math.sqrt((i + 0.5) / 118) * 0.45, long = 0.03 + hash(i, 4) * 0.019;
    leaf(data, size, 0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, hash(i, 3) * 6.28, long, long * 0.56, 0.15 + hash(i, 5) * 0.75, pointed);
  }
  return data;
}
/** A spruce branch: side twigs that hang from a stem, all set with needles. */
function needles(size: number) {
  const data = blank(size), thin = () => 1;
  const twig = (x0: number, y0: number, a: number, long: number, seed: number) => {
    const n = Math.round(long * 230);
    for (let i = 0; i < n; i++) {
      const t = i / n, x = x0 + Math.cos(a) * long * t, y = y0 + Math.sin(a) * long * t, l = 0.024 * (1.1 - t * 0.5) * (0.8 + hash(i, seed, 71) * 0.4);
      for (const e of [-1, 1]) leaf(data, size, x + Math.cos(a + e * 0.75) * l, y + Math.sin(a + e * 0.75) * l, a + e * 0.75, l, 0.0024, 0.25 + hash(i, seed, 72 + e) * 0.45 + t * 0.25, thin);
    }
  };
  twig(0.5, 0.99, -Math.PI / 2, 0.95, 1);
  for (let i = 0; i < 17; i++) { const t = i / 17, e = i % 2 ? 1 : -1; twig(0.5, 0.95 - t * 0.84, -Math.PI / 2 + e * (1.02 - t * 0.35), 0.46 * (1 - t) ** 0.6 * (0.8 + hash(i, 3, 73) * 0.35) + 0.03, i + 5); }
  return data;
}

const out = fileURLToPath(new URL('../public/textures/', import.meta.url));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
async function save(name: string, size: number, rgb: Uint8Array, quality: number) {
  const url = await page.evaluate(([b64, n, q]) => {
    const raw = atob(b64 as string), s = n as number, canvas = Object.assign(document.createElement('canvas'), { width: s, height: s }), ctx = canvas.getContext('2d')!, image = ctx.createImageData(s, s);
    for (let i = 0; i < s * s; i++) { for (let c = 0; c < 3; c++) image.data[i * 4 + c] = raw.charCodeAt(i * 3 + c); image.data[i * 4 + 3] = 255; }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/webp', q as number);
  }, [Buffer.from(rgb).toString('base64'), size, quality] as const);
  const file = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(`${out}${name}.webp`, file);
  console.log(name, `${Math.round(file.length / 1024)} KB`);
}
const wanted = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
for (const [name, { size, pixel }] of Object.entries(TEXTURES).filter(([name]) => wanted(name))) {
  const rgb = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const value = pixel((x + 0.5) / size, 1 - (y + 0.5) / size);
    for (let c = 0; c < 3; c++) rgb[(y * size + x) * 3 + c] = 255 * clamp(value[c]);
  }
  await save(name, size, rgb, 0.8);
}
if (wanted('leaves')) await save('leaves', 1024, leaves(1024), 0.9);
if (wanted('needles')) await save('needles', 512, needles(512), 0.92);
await browser.close();
