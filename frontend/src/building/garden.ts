import type { Kit } from './kit.ts';
import type { MaterialName, Vec3 } from './types.ts';

// Ground, planting and paving around a house. Everything is scattered by the kit's repeatable random source.
export interface Area { x: number; z: number; w: number; d: number }
const inside = (a: Area, x: number, z: number, border = 0) => Math.abs(x - a.x) < a.w / 2 + border && Math.abs(z - a.z) < a.d / 2 + border;
/** Material of the leaves and of the wood of each kind of tree. */
const TREES = {
  maple: { shapes: ['mapleA', 'mapleB', 'mapleC'], leaf: 'leaf', wood: 'bark', spread: 1 },
  birch: { shapes: ['birchA', 'birchB'], leaf: 'birch', wood: 'birchBark', spread: 1 },
  spruce: { shapes: ['spruceA', 'spruceB'], leaf: 'needle', wood: 'bark', spread: 1 },
} as const satisfies Record<string, { shapes: readonly string[]; leaf: MaterialName; wood: MaterialName; spread: number }>;
export type Tree = keyof typeof TREES;

export function tree(k: Kit, kind: Tree, x: number, z: number, height: number, y = 0.1) {
  const { shapes, leaf, wood } = TREES[kind], shape = k.pick(shapes), ry = k.random() * 6.28, wide = height * k.between(0.92, 1.14), s: Vec3 = [wide, height, wide];
  k.add(`wood-${shape}`, wood, [x, y, z], s, { ry, line: 'none' }).add(`crown-${shape}`, leaf, [x, y, z], s, { ry, line: 'none' });
}

/** Trees that stand loosely together behind a house, taller and darker towards the back. */
export function grove(k: Kit, area: Area, count: number, height: [number, number], kinds: Tree[], keep: Area[] = [], apart = 2.6) {
  const placed: [number, number][] = [];
  for (let tries = 0; placed.length < count && tries < count * 30; tries++) {
    const x = area.x + (k.random() - 0.5) * area.w, z = area.z + (k.random() - 0.5) * area.d;
    if (keep.some((a) => inside(a, x, z)) || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < apart)) continue;
    placed.push([x, z]);
    tree(k, k.pick(kinds), x, z, k.between(...height));
  }
}

/** Mown lawn with real blades near the house. `keep` lists what the grass must leave free. */
export function lawn(k: Kit, area: Area, keep: Area[], y = 0.1, blades: Area = area) {
  k.box('grass', [area.x, y - 0.2, area.z], [area.w, 0.4, area.d], { line: 'none' });
  for (let i = 0; i < Math.floor(blades.w); i++) for (let j = 0; j < Math.floor(blades.d); j++) {
    const x = blades.x - blades.w / 2 + i + 0.5, z = blades.z - blades.d / 2 + j + 0.5;
    if (!inside(area, x, z, -0.5) || keep.some((a) => inside(a, x, z, 0.36))) continue;
    k.add('turf', 'blade', [x, y - 0.005, z], [1, k.between(0.8, 1.25), 1], { ry: Math.floor(k.random() * 4) * (Math.PI / 2) + k.between(-0.1, 0.1), line: 'none' });
  }
}
/** Tall unmown grass, for meadows, shores and the edge of a wood. */
export function meadow(k: Kit, area: Area, keep: Area[] = [], y = 0.1, tall: [number, number] = [0.7, 1.3], share = 1) {
  for (let i = 0; i < Math.floor(area.w); i++) for (let j = 0; j < Math.floor(area.d); j++) {
    const x = area.x - area.w / 2 + i + k.random(), z = area.z - area.d / 2 + j + k.random();
    if (k.random() > share || keep.some((a) => inside(a, x, z, 0.4))) continue;
    k.add('meadow', 'blade', [x, y, z], [1.1, k.between(...tall), 1.1], { ry: k.random() * 6.28, line: 'none' });
  }
}

export function shrub(k: Kit, x: number, z: number, w: number, h: number, y = 0.12, material: MaterialName = 'shrub') {
  return k.add(k.pick(['shrubA', 'shrubB']), material, [x, y, z], [w * 1.12, h * 1.1, w * 1.12], { ry: k.random() * 6.28, line: 'none' });
}
export function hydrangea(k: Kit, x: number, z: number, w: number, h: number, y = 0.12) {
  const ry = k.random() * 6.28;
  return k.add('shrubA', 'shrub', [x, y, z], [w * 1.1, h, w * 1.1], { ry, line: 'none' }).add('hydrangea', 'bloom', [x, y, z], [w, h * 1.05, w], { ry, line: 'none' });
}
export function tuft(k: Kit, x: number, z: number, h: number, y = 0.12) {
  return k.add('tuft', 'blade', [x, y, z], [h * 1.1, h, h * 1.1], { ry: k.random() * 6.28, line: 'none' });
}
/** Clipped hedge between two ends. */
export function hedge(k: Kit, x: number, z: number, long: number, h: number, deep: number, along: 'x' | 'z' = 'x', y = 0.1) {
  const n = Math.max(1, Math.round(long / (h * 1.1)));
  for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * long; k.add('hedge', 'shrub', [x + (along === 'x' ? t : 0), y, z + (along === 'z' ? t : 0)], along === 'x' ? [long / n + 0.1, h, deep] : [deep, h, long / n + 0.1], { line: 'none' }); }
}

/** Bed along a wall, planted in groups with the tallest at the back. `back` is the side of the wall. */
export function border(k: Kit, { x, z, w, d }: Area, back: 'z-' | 'z+' | 'x-' | 'x+', y = 0.12) {
  k.box('mulch', [x, y - 0.06, z], [w, 0.12, d], { line: 'none' });
  const along = back[0] === 'z', long = along ? w : d, deep = along ? d : w, sign = back[1] === '-' ? 1 : -1;
  const at = (t: number, v: number): [number, number] => (along ? [x + t, z + sign * v] : [x + sign * v, z + t]);
  for (let t = -long / 2 + 0.5; t < long / 2 - 0.3; t += k.between(0.75, 1.15)) {
    const what = k.random(), size = k.between(0.8, 1.15), [bx, bz] = at(t, -deep / 2 + 0.45);
    if (what < 0.42) hydrangea(k, bx, bz, size, size * 0.95, y); else if (what < 0.75) shrub(k, bx, bz, size, size * 0.9, y); else tuft(k, bx, bz, size * 1.05, y);
  }
  if (deep > 0.9) for (let t = -long / 2 + 0.3; t < long / 2 - 0.2; t += k.between(0.42, 0.66)) {
    const [bx, bz] = at(t, deep / 2 - k.between(0.25, 0.4)), size = k.between(0.38, 0.6);
    if (k.random() < 0.5) k.add('tuft', 'blade', [bx, y, bz], [0.42, size * 0.75, 0.42], { ry: k.random() * 6.28, line: 'none' }).add('lavender', 'bloom', [bx, y - 0.04, bz], [0.42, size, 0.42], { ry: k.random() * 6.28, line: 'none' }); else shrub(k, bx, bz, size, size * 0.8, y);
  }
}

/** Rectangular flags laid with a joint, each with its own tone and a hair out of level. */
export function flags(k: Kit, { x, z, w, d }: Area, y: number, [sx, sz]: [number, number], material: MaterialName = 'paving', joint = 0.012, shift = 0.5) {
  const nx = Math.max(1, Math.round(w / sx)), nz = Math.max(1, Math.round(d / sz)), a = w / nx, b = d / nz;
  for (let j = 0; j < nz; j++) for (let i = 0; i <= nx; i++) {
    const off = (j % 2) * shift, from = Math.max(0, i - off), to = Math.min(nx, i + 1 - off);
    if (to - from < 0.05) continue;
    k.box(material, [x - w / 2 + ((from + to) / 2) * a, y - 0.03 + k.random() * 0.004, z - d / 2 + (j + 0.5) * b], [(to - from) * a - joint, 0.06, b - joint], { line: 'none' });
  }
}
/** Terrace of long boards. `along` is the way they run. */
export function deck(k: Kit, { x, z, w, d }: Area, y: number, along: 'x' | 'z' = 'x', material: MaterialName = 'cedar') {
  const n = Math.round((along === 'x' ? d : w) / 0.146), step = (along === 'x' ? d : w) / n;
  for (let i = 0; i < n; i++) {
    const t = -0.5 + (i + 0.5) / n, long = along === 'x' ? w : d, cut = k.between(0.25, 0.75);
    for (const [c, share] of [[-0.5 + cut / 2, cut], [0.5 - (1 - cut) / 2, 1 - cut]]) k.box(material, along === 'x' ? [x + c * long, y - 0.015, z + t * d] : [x + t * w, y - 0.015, z + c * long], along === 'x' ? [share * long - 0.004, 0.03, step - 0.007] : [step - 0.007, 0.03, share * long - 0.004], { line: 'none' });
  }
  for (const [px, pz, sx, sz] of [[x, z + d / 2, w, 0.03], [x, z - d / 2, w, 0.03], [x + w / 2, z, 0.03, d], [x - w / 2, z, 0.03, d]]) k.box(material, [px, y - 0.13, pz], [sx + 0.03, 0.2, sz + 0.03], { line: 'edges' });
}
/** Steps that climb towards a wall, seen from its outside. */
export function steps(k: Kit, x: number, z: number, w: number, from: number, to: number, facing: 'front' | 'back' | 'left' | 'right', material: MaterialName, tread = 0.32) {
  const n = Math.max(1, Math.round((to - from) / 0.165)), rise = (to - from) / n, [nx, nz] = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] }[facing];
  for (let i = 0; i < n; i++) { const out = (n - i - 0.5) * tread, h = rise * (i + 1); k.box(material, [x + nx * out, from + h / 2 - 0.02, z + nz * out], nx ? [tread + 0.02, h, w] : [w, h, tread + 0.02], { line: 'edges' }); }
}

/** Upright boards between posts. */
export function fence(k: Kit, x: number, z: number, long: number, h: number, along: 'x' | 'z', material: MaterialName = 'cedar', y = 0.1) {
  const n = Math.round(long / 0.15), at = (t: number): [number, number] => (along === 'x' ? [x + t, z] : [x, z + t]);
  for (let i = 0; i < n; i++) { const [px, pz] = at(((i + 0.5) / n - 0.5) * long); k.box(material, [px, y + h / 2 + 0.04, pz], along === 'x' ? [long / n - 0.012, h, 0.02] : [0.02, h, long / n - 0.012], { line: 'none' }); }
  for (const v of [0.3, h - 0.15]) k.box(material, [x, y + v, z + (along === 'x' ? -0.03 : 0)], along === 'x' ? [long, 0.08, 0.04] : [0.04, 0.08, long], { line: 'none' });
  for (let i = 0; i <= Math.round(long / 2.4); i++) { const [px, pz] = at((i / Math.round(long / 2.4) - 0.5) * long); k.box(material, [px, y + h / 2 + 0.06, pz], [0.1, h + 0.12, 0.1], { line: 'none' }); }
}

/** Quiet residential street along the front of a lot, with a kerb and a pavement. */
export function street(k: Kit, z: number, { walk = 1.8, road = 7, far = true } = {}) {
  k.beyond(() => {
    k.box('asphalt', [0, -0.12, z + walk + road / 2 + 0.3], [170, 0.2, road + 0.8], { line: 'none' });
    k.box('concrete', [0, 0, z + walk + 0.1], [170, 0.24, 0.18], { line: 'none' });
    flags(k, { x: 0, z: z + walk / 2, w: 90, d: walk }, 0.12, [1.5, walk], 'concrete', 0.014, 0);
    if (far) k.box('concrete', [0, 0, z + walk + road + 0.5], [170, 0.24, 0.18], { line: 'none' }).box('grass', [0, -0.1, z + walk + road + 14], [170, 0.4, 27], { line: 'none' });
  });
}
