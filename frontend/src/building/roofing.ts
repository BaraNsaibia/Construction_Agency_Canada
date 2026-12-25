import * as THREE from 'three';
import { rect, span, type Extra, type Kit } from './kit.ts';
import type { MaterialName, Point, Vec3 } from './types.ts';

const v3 = (p: Vec3) => new THREE.Vector3(...p);

/** A flat sheet anywhere in space, given by its corners. It keeps its own axes: along its first edge, up its slope, and out. */
export class Sheet {
  readonly points: Point[];
  readonly quaternion: [number, number, number, number];
  readonly normal: THREE.Vector3;
  private readonly origin: THREE.Vector3;
  private readonly ax: THREE.Vector3;
  private readonly ay: THREE.Vector3;
  private readonly k: Kit;
  constructor(k: Kit, corners: Vec3[]) {
    this.k = k;
    let list = corners.map(v3);
    const normalOf = (p: THREE.Vector3[]) => { const n = new THREE.Vector3(); p.forEach((a, i) => n.add(new THREE.Vector3().crossVectors(a, p[(i + 1) % p.length]))); return n.normalize(); };
    this.normal = normalOf(list);
    // The outside of a roof looks up.
    if (this.normal.y < 0) { list = [list[1], list[0], ...list.slice(2).reverse()]; this.normal = normalOf(list); }
    this.origin = list[0];
    this.ax = list[1].clone().sub(list[0]).normalize();
    this.ay = new THREE.Vector3().crossVectors(this.normal, this.ax).normalize();
    this.points = list.map((p) => { const d = p.clone().sub(this.origin); return [d.dot(this.ax), d.dot(this.ay)]; });
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.ax, this.ay, this.normal));
    this.quaternion = [q.x, q.y, q.z, q.w];
  }
  at(a: number, b: number, out: number): Vec3 { return this.origin.clone().addScaledVector(this.ax, a).addScaledVector(this.ay, b).addScaledVector(this.normal, out).toArray() as Vec3; }
  /** Local coordinates of a point in space, so that something can be cut out of the sheet. */
  local(p: Vec3): Point { const d = v3(p).sub(this.origin); return [d.dot(this.ax), d.dot(this.ay)]; }

  /** `reach` lengthens the sheet up its slope, so that the outer layers of two slopes meet above the ridge. */
  lay(material: MaterialName, thickness: number, out: number, extra: Extra = {}, holes: Point[][] = [], reach = 0) {
    const top = Math.max(...this.points.map((p) => p[1])), points = this.points.map(([a, b]): Point => [a, b > top - 0.01 ? b + reach : b]);
    this.k.add(this.k.panel({ points, holes, depth: thickness }), material, this.at(0, 0, out), [1, 1, 1], { quaternion: this.quaternion, nx: 0, nz: 0, order: 0.5, ...extra });
    return this;
  }
  box(material: MaterialName, a: number, b: number, out: number, size: Vec3, extra: Extra = {}) {
    this.k.box(material, this.at(a, b, out), size, { quaternion: this.quaternion, line: 'none', ...extra });
    return this;
  }
  /** Members that run up the slope at an even distance: rafters below, seams above. */
  ribs(material: MaterialName, step: number, width: number, height: number, out: number, extra: Extra = {}, gaps: { a: number; b: number; w: number; h: number }[] = [], start = 0) {
    const xs = this.points.map((p) => p[0]), from = Math.min(...xs) + width / 2 + 0.01, to = Math.max(...xs) - width / 2 - 0.01, n = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n, reach = span(this.points, a);
      if (!reach || reach[1] - reach[0] < 0.15) continue;
      const gap = gaps.find((g) => Math.abs(g.a - a) < g.w / 2);
      const low = reach[0] + start, runs = gap ? [[low, gap.b - gap.h / 2], [gap.b + gap.h / 2, reach[1]]] : [[low, reach[1]]];
      for (const [lo, hi] of runs) if (hi - lo > 0.1) this.box(material, a, (lo + hi) / 2, out, [width, hi - lo, height], { line: 'axis', ...extra });
    }
    return this;
  }
}

export type Covering = 'seam' | 'shingle' | 'slate' | 'zinc';
/** Rafters, boarding and covering, measured outwards from the line that joins the wall tops. */
export const RAFTER = 0.2, DECK = 0.02;
const COVER: Record<Covering, number> = { seam: 0.03, zinc: 0.03, shingle: 0.05, slate: 0.05 };

export interface Skylight { /** Which slope it lies in, and its middle: along the ridge and as a share of the way up. */ slope: number; along: number; up: number; w: number; h: number }
export interface Gable {
  id: string; level: number; x: number; z: number;
  /** Direction of the ridge. */
  axis: 'x' | 'z';
  /** Length along the ridge, without the overhang. */
  length: number;
  /** Section from one eave over the ridge to the other: distance across and height, both at the wall line and without overhang. */
  section: Point[];
  /** Overhang at the eaves and at the gable ends. */
  eave?: number; verge?: number | [number, number];
  covering: Covering; edge?: MaterialName; soffit?: MaterialName; gutter?: MaterialName | null;
  skylights?: Skylight[]; rafters?: boolean; lining?: boolean;
  /** Eaves with a downpipe: which end of which side. */
  pipes?: { side: 0 | 1; end: 1 | -1; to: number }[];
}

/** Pitched roof of any section: simple gables, steep chalet roofs, and old roofs that flare out at the eaves. */
export function gable(k: Kit, spec: Gable) {
  const { id, level, x, z, axis, length, section, eave = 0.4, verge = 0.35, covering, edge = 'graphite', soffit = 'cedar', gutter = 'graphite', skylights = [], rafters = true, lining = true, pipes = [] } = spec;
  const [near, far] = Array.isArray(verge) ? verge : [verge, verge], from = -length / 2 - near, to = length / 2 + far;
  const put = (a: number, y: number, b: number): Vec3 => (axis === 'z' ? [x + a, y, z + b] : [x + b, y, z + a]);
  // Lengthen the first and last stretch by the overhang.
  const run = section.map((p): Point => [...p]), push = (i: number, j: number) => { const dx = run[i][0] - run[j][0], dy = run[i][1] - run[j][1], s = eave / Math.abs(dx || 1); run[i] = [run[i][0] + dx * s, run[i][1] + dy * s]; };
  push(0, 1); push(run.length - 1, run.length - 2);
  const top = run.reduce((best, p, i) => (p[1] > run[best][1] ? i : best), 0), cover = COVER[covering], total = RAFTER + DECK + cover;
  const sheets = run.slice(1).map((p, i) => {
    const a = run[i], corners = [put(a[0], a[1], from), put(a[0], a[1], to), put(p[0], p[1], to), put(p[0], p[1], from)];
    // Start every sheet at its lower edge.
    return new Sheet(k, i < top ? corners : [corners[3], corners[2], corners[1], corners[0]]);
  });

  if (rafters) {
    k.begin(`RF-${id}`, 'structure', level, 'frame');
    sheets.forEach((s, i) => s.ribs('pine', 0.45, 0.045, RAFTER - 0.01, RAFTER / 2, { line: 'axis' }, gapsOf(skylights, i, s, (b) => put(run[i][0], run[i][1], b))));
    const ridge = run[top];
    k.box('pine', put(ridge[0], ridge[1] + 0.02, 0), axis === 'z' ? [0.09, 0.36, length] : [length, 0.36, 0.09], { line: 'edges' });
  }
  // Seen square on, two slopes would leave a wedge open above the ridge. Every layer runs on until they meet.
  const past = (i: number, out: number) => (i === top || i === top - 1 ? out * Math.abs((run[i + 1][1] - run[i][1]) / (run[i + 1][0] - run[i][0])) : 0);
  k.begin(`R-${id}`, 'roof', level, 'skin');
  sheets.forEach((s, i) => {
    const cuts = gapsOf(skylights, i, s, (b) => put(run[i][0], run[i][1], b)), holes = cuts.map((c) => rect(c.a, c.b - c.h / 2, c.w, c.h)), wide = Math.max(...s.points.map((p) => p[0])), long = Math.max(...s.points.map((p) => p[1])), slide: Extra = { order: 0.2 + (i / sheets.length) * 0.5 };
    s.lay('plywood', DECK, RAFTER, { line: 'none', ...slide }, holes, past(i, RAFTER)).lay(covering, cover, RAFTER + DECK, { line: 'edges', ...slide }, holes, past(i, RAFTER + DECK));
    if (past(i, 1)) s.box(covering, wide / 2, long + past(i, total) - 0.09, total + 0.03, [wide + 0.02, 0.2, 0.024], { order: 0.8 });
    if (covering === 'seam' || covering === 'zinc') s.ribs(covering, 0.42, 0.022, 0.036, total + 0.016, { line: 'axis', ...slide }, cuts);
    // Boards that close the overhang from below and along the gable ends.
    if (lining) s.lay('plaster', 0.012, -0.012, { line: 'none', ...slide }, holes);
    for (const [a, w] of [[near / 2, near], [wide - far / 2, far]]) if (w > 0.05) s.box(soffit, a, long / 2, -0.02, [w + 0.02, long, 0.018], slide);
    if (i === 0 || i === sheets.length - 1) {
      const across = Math.hypot(eave, Math.abs(run[i === 0 ? 0 : run.length - 1][1] - section[i === 0 ? 0 : section.length - 1][1]));
      s.box(soffit, wide / 2, across / 2, -0.022, [wide, across, 0.02], slide).box(edge, wide / 2, 0.01, total / 2 - 0.02, [wide, 0.03, total + 0.06], { line: 'edges', ...slide });
    }
    for (const c of cuts) {
      s.box('graphite', c.a, c.b, total + 0.03, [c.w + 0.14, c.h + 0.14, 0.09], { line: 'edges', ...slide }).box('pane', c.a, c.b, total + 0.082, [c.w, c.h, 0.02], slide);
      for (const e of [-1, 1]) s.box('trim', c.a + e * (c.w / 2 + 0.01), c.b, RAFTER / 2, [0.02, c.h, RAFTER + 0.04], slide).box('trim', c.a, c.b + e * (c.h / 2 + 0.01), RAFTER / 2, [c.w, 0.02, RAFTER + 0.04], slide);
    }
  });
  // Boards along both gable ends, each cut from one piece so that they meet at the ridge.
  const peak = run[top], shift = (out: number) => run.map(([a, y], i): Point => {
    const slopes = [run[i - 1], run[i], run[i + 1]].filter(Boolean).slice(0, -1).map((p, j, list) => { const q = list[j + 1] ?? run[i + 1] ?? run[i]; return Math.atan2(q[1] - p[1], q[0] - p[0]); }), one = slopes[0], two = slopes[1] ?? one, mid = (one + two) / 2, r = out / Math.cos((one - two) / 2);
    return [a - Math.sin(mid) * r, y + Math.cos(mid) * r];
  });
  const board = k.panel({ points: [...shift(-0.05), ...shift(total + 0.035).reverse()], holes: [], depth: 0.03 });
  for (const b of [from - 0.012, to - 0.018]) k.add(board, edge, axis === 'z' ? [x, 0, z + b] : [x + b + 0.03, 0, z], [1, 1, 1], { ry: axis === 'z' ? 0 : -Math.PI / 2, line: 'edges', order: 0.75 });
  if (gutter) for (const side of [0, 1] as const) {
    const p = run[side ? run.length - 1 : 0], outwards = Math.sign(p[0] - peak[0]), sheet = sheets[side ? sheets.length - 1 : 0], out = Math.abs(sheet.normal.x + sheet.normal.z);
    const gy = p[1] + 0.1, ga = p[0] + outwards * (0.075 + out * 0.06);
    k.add('gutter', gutter, put(ga, gy, (from + to) / 2), [0.13, 0.11, to - from], { ry: axis === 'z' ? 0 : Math.PI / 2, line: 'none', order: 0.7 });
    for (const pipe of pipes.filter((q) => q.side === side)) {
      const b = pipe.end > 0 ? length / 2 - 0.1 : -length / 2 + 0.1, wallAt = section[side ? section.length - 1 : 0][0] + outwards * 0.18;
      k.strut(gutter, put(ga, gy - 0.05, b), put(wallAt, gy - 0.05 - Math.abs(ga - wallAt) * 0.9 - 0.1, b), 0.07, { line: 'none' });
      const foot = pipe.to, head = gy - 0.15 - Math.abs(ga - wallAt) * 0.9;
      k.cylinder(gutter, put(wallAt, (head + foot) / 2, b), [0.08, head - foot, 0.08], { line: 'none' });
      for (const t of [0.25, 0.75]) k.cylinder(gutter, put(wallAt, foot + (head - foot) * t, b), [0.1, 0.03, 0.1], { line: 'none' });
    }
  }
  return { sheets, put, from, to, run, total };
}

function gapsOf(list: Skylight[], slope: number, s: Sheet, place: (along: number) => Vec3) {
  const long = Math.max(...s.points.map((p) => p[1]));
  return list.filter((l) => l.slope === slope).map((l) => ({ a: s.local(place(l.along))[0], b: long * l.up, w: l.w, h: l.h }));
}

export interface Hip {
  id: string; level: number; x: number; z: number; w: number; d: number;
  /** Height of the wall top, and rise per metre. */
  eaves: number; pitch: number; eave?: number;
  covering: Covering; edge?: MaterialName; soffit?: MaterialName; gutter?: MaterialName;
  pipes?: [x: number, z: number, to: number][];
}
/** Roof that slopes on all four sides. The ridge follows the longer one. */
export function hip(k: Kit, { id, level, x, z, w, d, eaves, pitch, eave = 0.5, covering, edge = 'trim', soffit = 'trim', gutter = 'trim', pipes = [] }: Hip) {
  const W = w / 2 + eave, D = d / 2 + eave, low = eaves - eave * pitch, half = Math.min(W, D), high = low + half * pitch, along = W >= D;
  const a: Vec3 = along ? [x - W + half, high, z] : [x, high, z - D + half], b: Vec3 = along ? [x + W - half, high, z] : [x, high, z + D - half];
  const c: Vec3[] = [[x - W, low, z + D], [x + W, low, z + D], [x + W, low, z - D], [x - W, low, z - D]];
  const corners: Vec3[][] = along ? [[c[0], c[1], b, a], [c[1], c[2], b], [c[2], c[3], a, b], [c[3], c[0], a]] : [[c[0], c[1], b], [c[1], c[2], a, b], [c[2], c[3], a], [c[3], c[0], b, a]];
  const cover = COVER[covering], total = RAFTER + DECK + cover, sheets = corners.map((p) => new Sheet(k, p));
  k.begin(`RF-${id}`, 'structure', level, 'frame');
  for (const s of sheets) s.ribs('pine', 0.5, 0.045, RAFTER - 0.01, RAFTER / 2, {}, [], 0.09);
  const ends: [Vec3, Vec3][] = along ? [[c[0], a], [c[3], a], [c[1], b], [c[2], b], [a, b]] : [[c[2], a], [c[3], a], [c[0], b], [c[1], b], [a, b]];
  for (const [p, q] of ends) k.strut('pine', [p[0], p[1] + RAFTER * 0.6, p[2]], [q[0], q[1] + RAFTER * 0.6, q[2]], 0.12, { line: 'edges' });
  k.begin(`R-${id}`, 'roof', level, 'skin');
  sheets.forEach((s, i) => {
    const slide: Extra = { order: 0.2 + i * 0.15 };
    s.lay('plywood', DECK, RAFTER, { line: 'none', ...slide }).lay(covering, cover, RAFTER + DECK, { line: 'edges', ...slide });
    if (covering === 'seam' || covering === 'zinc') s.ribs(covering, 0.42, 0.022, 0.036, total + 0.016, slide);
  });
  // Level soffit, fascia and gutter around the edge.
  const t = 0.03, y = low - 0.02, slide: Extra = { order: 0.6 };
  k.add(k.panel({ points: rect(0, -D, W * 2, D * 2), holes: [rect(0, -d / 2 + 0.02, w - 0.04, d - 0.04)], depth: t }), soffit, [x, y, z], [1, 1, 1], { quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], line: 'none', ...slide });
  for (const [px, pz, sx, sz] of [[x, z + D, W * 2, t], [x, z - D, W * 2, t], [x + W, z, t, D * 2], [x - W, z, t, D * 2]]) k.box(edge, [px, low + 0.1, pz], [sx + t, 0.25, sz + t], { line: 'edges', ...slide });
  for (const [px, pz, long, ry] of [[x, z + D + 0.08, W * 2 + 0.16, Math.PI / 2], [x, z - D - 0.08, W * 2 + 0.16, Math.PI / 2], [x + W + 0.08, z, D * 2 + 0.16, 0], [x - W - 0.08, z, D * 2 + 0.16, 0]]) k.add('gutter', gutter, [px, low + 0.16, pz], [0.13, 0.11, long], { ry, line: 'none', ...slide });
  for (const [p, q] of ends) k.strut(covering, [p[0], p[1] + total * 1.12, p[2]], [q[0], q[1] + total * 1.12, q[2]], 0.09, { line: 'none', ...slide });
  for (const [px, pz, to] of pipes) k.cylinder(gutter, [px, (low + to) / 2, pz], [0.08, low - to, 0.08], { line: 'none', ...slide });
  return { low, high, sheets };
}

/** Flat roof with an insulated edge, laid over joists. */
export function flat(k: Kit, id: string, level: number, x: number, z: number, w: number, d: number, y: number, { deep = 0.42, edge = 'graphite' as MaterialName, soffit = 'cedar' as MaterialName, surface = 'gravel' as MaterialName, along = 'z' as 'x' | 'z' } = {}) {
  k.begin(`RF-${id}`, 'structure', level, 'frame');
  const n = Math.round((along === 'z' ? w : d) / 0.42);
  for (let i = 0; i <= n; i++) { const t = -0.5 + i / n; k.box('pine', along === 'z' ? [x + t * (w - 0.12), y + deep / 2 - 0.02, z] : [x, y + deep / 2 - 0.02, z + t * (d - 0.12)], along === 'z' ? [0.045, deep - 0.12, d - 0.1] : [w - 0.1, deep - 0.12, 0.045], { line: 'edges' }); }
  k.begin(`R-${id}`, 'roof', level, 'skin');
  k.box('plywood', [x, y + deep - 0.05, z], [w - 0.06, 0.02, d - 0.06], { line: 'none' }).box(surface, [x, y + deep - 0.03, z], [w - 0.1, 0.03, d - 0.1], { line: 'none' });
  k.box(soffit, [x, y - 0.012, z], [w - 0.02, 0.024, d - 0.02], { line: 'none' });
  for (const [px, pz, sx, sz] of [[x, z + d / 2, w + 0.06, 0.04], [x, z - d / 2, w + 0.06, 0.04], [x + w / 2, z, 0.04, d + 0.06], [x - w / 2, z, 0.04, d + 0.06]]) {
    k.box(edge, [px, y + deep / 2, pz], [sx, deep + 0.05, sz], { line: 'edges' }).box(edge, [px, y + deep + 0.03, pz], [sx + 0.04, 0.02, sz + 0.07], { line: 'none' });
  }
}
