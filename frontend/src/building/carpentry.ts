import { rect, span, type Extra, type Face, type Kit, type Side, type WindowStyle } from './kit.ts';
import type { MaterialName, Point } from './types.ts';

// Walls as a house builder makes them: studs and plates, boarding outside, plaster inside, and trimmed openings.
/** Depth of the timber frame, and of everything outside it. */
export const STUD = 0.14, SKIN = 0.11;
const STEP = 0.4;

export type Cladding = 'batten' | 'lap' | 'boards' | 'plain';
export interface Opening extends WindowStyle {
  u: number; sill: number; w: number; h: number;
  /** Doors have no sill board. `void` leaves the opening empty, for what is built into it later. */
  kind?: 'window' | 'door' | 'void';
  /** Boards around the opening; `null` leaves the cladding plain. */
  trim?: MaterialName | null;
  curtain?: boolean;
}
export interface Wall {
  id: string; level: number; side: Side; x: number; z: number; length: number; y: number;
  /** Outline along the wall and up from `y`. A number is the height of a plain rectangle. */
  shape: number | Point[];
  openings?: Opening[];
  material: MaterialName; cladding?: Cladding; trim?: MaterialName; frame?: MaterialName;
  /** Boards at the corners of the wall. */
  corners?: boolean;
  /** Thickness outside the frame: more for masonry. */
  skin?: number;
  studs?: boolean; lining?: boolean;
}

/** What is left of a stretch once the openings are taken out of it. */
function free([lo, hi]: [number, number], gaps: [number, number][]) {
  const out: [number, number][] = [];
  let from = lo;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a - from > 0.02) out.push([from, Math.min(a, hi)]); from = Math.max(from, b); }
  if (hi - from > 0.02) out.push([from, hi]);
  return out;
}

/** Gable outline of a wall: `w` wide, `eaves` high at its ends and `ridge` in its middle. */
export const gableShape = (w: number, eaves: number, ridge: number, middle = 0): Point[] => [[-w / 2, 0], [w / 2, 0], [w / 2, eaves], [middle, ridge], [-w / 2, eaves]];

export function wall(k: Kit, spec: Wall) {
  const { id, level, side, x, z, length, y, openings = [], material, cladding = 'plain', trim = 'trim', frame = 'graphite', corners = cladding !== 'plain', skin = SKIN, studs = true, lining = true } = spec;
  const shape = typeof spec.shape === 'number' ? rect(0, 0, length, spec.shape) : spec.shape, f = k.face(x, z, side, length), holes = openings.map((o) => rect(o.u, o.sill, o.w, o.h));
  if (studs) {
    k.begin(`FR-${id}`, 'structure', level, 'frame');
    framing(f, shape, y, openings);
  }
  k.begin(`W-${id}`, 'walls', level, 'skin');
  f.panel(material, shape, holes, skin, y, 0);
  if (cladding !== 'plain') boards(f, spec, shape, y, openings, skin, cladding);
  if (corners) for (const s of [-1, 1]) {
    const at = s * (length / 2 - 0.05), v = span(shape, at);
    if (v) f.box(trim, at + s * skin, y + (v[0] + v[1]) / 2, skin + 0.012, [0.12, v[1] - v[0], 0.03], { line: 'none' });
  }
  if (lining) f.panel('plaster', shape, holes, 0.015, y, -STUD - 0.015, { line: 'none' });
  for (const o of openings) opening(k, f, spec, o, y, skin, trim, frame);
  return f;
}

function framing(f: Face, shape: Point[], y: number, openings: Opening[]) {
  const mid = -STUD / 2, left = Math.min(...shape.map((p) => p[0])), right = Math.max(...shape.map((p) => p[0])), line: Extra = { line: 'axis' };
  const n = Math.round((right - left - 0.05) / STEP);
  const stud = (u: number, a: number, b: number) => f.box('pine', u, y + (a + b) / 2, mid, [0.04, b - a, STUD], line);
  for (let i = 0; i <= n; i++) {
    const u = left + 0.025 + ((right - left - 0.05) * i) / n, reach = span(shape, u);
    if (!reach) continue;
    const gaps = openings.filter((o) => Math.abs(u - o.u) < o.w / 2 + 0.03).map((o): [number, number] => [o.sill - 0.05, o.sill + o.h + 0.2]);
    for (const [a, b] of free([reach[0] + 0.04, reach[1] - 0.04], gaps)) stud(u, a, b);
  }
  for (const o of openings) {
    for (const s of [-1, 1]) for (const d of [0.03, 0.075]) { const v = span(shape, o.u + s * (o.w / 2 + d)); if (v) stud(o.u + s * (o.w / 2 + d), v[0] + 0.04, v[1] - 0.04); }
    f.box('pine', o.u, y + o.sill + o.h + 0.12, mid, [o.w, 0.2, STUD * 0.9], { line: 'edges' });
    if (o.sill > 0.2) f.box('pine', o.u, y + o.sill - 0.03, mid, [o.w, 0.04, STUD], { line: 'none' });
  }
  // Plates along the bottom and every upper edge.
  shape.forEach(([x1, y1], i) => {
    const [x2, y2] = shape[(i + 1) % shape.length], long = Math.hypot(x2 - x1, y2 - y1);
    if (Math.abs(x2 - x1) < 0.05) return;
    const flat = Math.abs(y2 - y1) < 0.01, level = flat && y1 < 0.01, off = level ? 0.02 : -0.02;
    for (const d of level ? [0] : [0, 0.042]) {
      if (flat) f.box('pine', (x1 + x2) / 2, y + y1 + off - (level ? 0 : d), mid, [long, 0.04, STUD], { line: 'none' });
      else f.add('box', 'pine', (x1 + x2) / 2, y + (y1 + y2) / 2 - 0.02 - d, mid, [long, 0.04, STUD], { quaternion: tilt(f.at.ry, 0, Math.atan2(y2 - y1, x2 - x1)), line: 'none' });
    }
  });
}

/** Turn about the upright axis after a lean and a roll in the part's own plane. */
export function tilt(ry: number, rx: number, rz = 0): [number, number, number, number] {
  const [cy, sy, cx, sx, cz, sz] = [ry, rx, rz].flatMap((a) => [Math.cos(a / 2), Math.sin(a / 2)]);
  // y · x · z
  return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
}

function boards(f: Face, { material, length }: Wall, shape: Point[], y: number, openings: Opening[], skin: number, cladding: Cladding) {
  const gaps = (u: number, half: number, border: number) => openings.filter((o) => Math.abs(u - o.u) < o.w / 2 + half).map((o): [number, number] => [o.sill - border, o.sill + o.h + border]);
  if (cladding === 'lap') {
    // Overlapping boards, each leaning out over the one below.
    const top = Math.max(...shape.map((p) => p[1])), rise = 0.165, turned: Point[] = shape.map(([a, b]) => [b, a]);
    for (let v = 0; v < top - 0.05; v += rise) {
      const reach = span(turned, Math.min(top - 0.06, v + rise / 2));
      if (!reach) continue;
      const cut = openings.filter((o) => v + rise * 0.6 > o.sill && v + rise * 0.4 < o.sill + o.h).map((o): [number, number] => [o.u - o.w / 2, o.u + o.w / 2]);
      for (const [a, b] of free(reach, cut)) f.box(material, (a + b) / 2, y + v + rise / 2, skin + 0.008, [b - a, rise + 0.02, 0.014], { quaternion: tilt(f.at.ry, -0.075), line: 'none' });
    }
    return;
  }
  const step = cladding === 'batten' ? 0.405 : 0.142, n = Math.round((length - 0.1) / step), real = (length - 0.1) / n;
  for (let i = cladding === 'batten' ? 1 : 0; i < n; i++) {
    const u = -length / 2 + 0.05 + (i + (cladding === 'batten' ? 0 : 0.5)) * real, reach = span(shape, u);
    if (!reach) continue;
    // Boards lie edge to edge with a dark gap; battens cover the joints of a flat wall.
    for (const [a, b] of free(reach, gaps(u, cladding === 'batten' ? 0.135 : 0, cladding === 'batten' ? 0.08 : 0)))
      f.box(material, u, y + (a + b) / 2, skin + (cladding === 'batten' ? 0.012 : 0.009), [cladding === 'batten' ? 0.045 : real - 0.008, b - a, cladding === 'batten' ? 0.024 : 0.018 + (i % 3) * 0.002], { line: 'none' });
  }
}

function opening(k: Kit, f: Face, spec: Wall, o: Opening, y: number, skin: number, wallTrim: MaterialName, wallFrame: MaterialName) {
  const { u, sill, w, h, kind = 'window' } = o, trim = o.trim === undefined ? wallTrim : o.trim, at = y + sill, mid = at + h / 2, masonry = skin > 0.15, face = skin + (spec.cladding === 'plain' || !spec.cladding ? 0 : 0.02);
  if (kind === 'void') return;
  k.begin(`${kind === 'door' ? 'D' : 'G'}-${spec.id}`, kind === 'door' ? 'door' : 'glazing', spec.level, 'skin');
  f.window(u, at + 0.01, w - 0.02, h - 0.02, masonry ? skin * 0.35 : 0.03, { frame: o.frame ?? wallFrame, ...o });
  // Lining of the opening through the depth of the wall.
  for (const s of [-1, 1]) f.box('trim', u + s * (w / 2 - 0.008), mid, -STUD / 2, [0.016, h, STUD + 0.02], { line: 'none' });
  f.box('trim', u, at + h - 0.008, -STUD / 2, [w, 0.016, STUD + 0.02], { line: 'none' }).box('trim', u, at + 0.012, -STUD / 2 - 0.03, [w, 0.024, STUD + 0.08], { line: 'none' });
  if (trim && !masonry) {
    for (const s of [-1, 1]) f.box(trim, u + s * (w / 2 + 0.045), mid, face + 0.012, [0.09, h, 0.034], { line: 'none' });
    f.box(trim, u, at + h + 0.055, face + 0.014, [w + 0.2, 0.11, 0.04], { line: 'none' }).box(trim, u, at + h + 0.118, face + 0.035, [w + 0.24, 0.016, 0.08], { line: 'none' });
  }
  if (kind === 'window') f.box(masonry ? 'limestone' : trim ?? 'graphite', u, at - 0.03, face * (masonry ? 0.6 : 0.5) + 0.05, [w + (masonry ? 0.16 : 0.2), 0.06, face + 0.09], { line: 'top' });
  if (masonry) f.box('limestone', u, at + h + 0.11, skin + 0.004, [w + 0.36, 0.22, 0.03], { line: 'edges' });
  if (o.curtain) for (const s of [-1, 1]) f.add('drape', 'linen', u + s * (w / 2 - 0.02 - Math.min(0.28, w * 0.11)), y + (sill > 0.4 ? sill - 0.12 : 0.03) + (sill > 0.4 ? h + 0.24 : h) / 2, -STUD - 0.09, [Math.min(0.56, w * 0.22), sill > 0.4 ? h + 0.24 : h, 0.09], { line: 'none' });
}

/** Panelled door with a small window, seen from outside. */
export function frontDoor(k: Kit, f: Face, key: string, level: number, u: number, y: number, w: number, h: number, out: number, paint: MaterialName, handle: 1 | -1 = 1) {
  k.begin(key, 'door', level, 'skin');
  f.box(paint, u, y + h / 2, out, [w, h, 0.055], { line: 'edges' });
  for (const [v, tall] of [[0.42, 0.5], [1.12, 0.6]]) for (const s of [-1, 1]) f.box(paint, u + s * w * 0.225, y + v, out + 0.032, [w * 0.33, tall, 0.016], { line: 'none' });
  f.box('graphite', u, y + h - 0.36, out + 0.03, [w * 0.8, 0.42, 0.012], { line: 'none' }).box('glass', u, y + h - 0.36, out + 0.04, [w * 0.72, 0.34, 0.012], { line: 'none' });
  f.box('steel', u + handle * (w / 2 - 0.09), y + 1.02, out + 0.07, [0.03, 0.42, 0.03], { line: 'none' });
  for (const s of [-1, 1]) f.box('steel', u + handle * (w / 2 - 0.09), y + 1.02 + s * 0.17, out + 0.045, [0.025, 0.025, 0.05], { line: 'none' });
  return f;
}

/** Sectional garage door in long boards, with a row of windows at the top. */
export function garageDoor(k: Kit, f: Face, key: string, u: number, y: number, w: number, h: number, out: number, material: MaterialName) {
  k.begin(key, 'door', 0, 'skin');
  const rows = 4, tall = h / rows, bays = Math.round(w / 1.25);
  for (let r = 0; r < rows; r++) {
    const v = y + tall * (r + 0.5);
    if (r < rows - 1) { f.box(material, u, v, out, [w, tall - 0.012, 0.05], { line: 'edges' }); for (let i = 1; i < 4; i++) f.box('graphite', u, v - tall / 2 + (tall * i) / 4, out + 0.024, [w, 0.006, 0.004], { line: 'none' }); continue; }
    f.box('graphite', u, v, out, [w, tall - 0.012, 0.02], { line: 'edges' });
    for (let i = 0; i <= bays; i++) f.box(material, u - w / 2 + (w * i) / bays, v, out + 0.01, [0.1, tall - 0.012, 0.05], { line: 'none' });
    for (const s of [-1, 1]) f.box(material, u, v + s * (tall / 2 - 0.05), out + 0.01, [w, 0.09, 0.05], { line: 'none' });
    for (let i = 0; i < bays; i++) f.box('pane', u - w / 2 + (w * (i + 0.5)) / bays, v, out + 0.012, [w / bays - 0.1, tall - 0.18, 0.012], { line: 'none' });
  }
  return f.box('steel', u, y + 0.62, out + 0.05, [0.3, 0.025, 0.03], { line: 'none' });
}

/** Partition with doorways, lined on both sides. `along` is the axis it follows. */
export function partition(k: Kit, along: 'x' | 'z', x: number, z: number, length: number, y: number, height: number | Point[], doors: number[] = [], thickness = 0.11) {
  const f = k.face(along === 'x' ? x : x - thickness / 2, along === 'x' ? z - thickness / 2 : z, along === 'x' ? 'front' : 'right', length);
  // Seen from the right-hand side the axis runs backwards.
  const at = doors.map((d) => (along === 'x' ? d : -d));
  f.panel('plaster', typeof height === 'number' ? rect(0, 0, length, height) : height, at.map((d) => rect(d, 0.001, 0.86, 2.06)), thickness, y, 0, { line: 'none' });
  for (const d of at) {
    for (const s of [-1, 1]) f.box('trim', d + s * 0.455, y + 1.05, thickness / 2, [0.07, 2.1, thickness + 0.03], { line: 'none' });
    f.box('trim', d, y + 2.095, thickness / 2, [0.98, 0.07, thickness + 0.03], { line: 'none' });
    f.box('trim', d + 0.43, y + 1.02, thickness / 2 + 0.4, [0.04, 2.02, 0.82], { line: 'none' });
  }
  return f;
}
