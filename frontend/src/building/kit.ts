import type { BuildingModel, Category, Component, MaterialName, Panel, Part, Point, Stage, Vec3, View } from './types.ts';

export type Extra = Partial<Pick<Part, 'rx' | 'ry' | 'nx' | 'nz' | 'order' | 'quaternion' | 'line' | 'jib' | 'faint'>>;
export type Side = 'front' | 'back' | 'left' | 'right';
const TURN: Record<Side, number> = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };
export const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** Hole or rectangle given by its middle, its bottom, its width and its height. */
export const rect = (u: number, y: number, w: number, h: number): Point[] => [[u - w / 2, y], [u + w / 2, y], [u + w / 2, y + h], [u - w / 2, y + h]];

/** Lowest and highest point of a convex shape at one place along its first axis. */
export function span(points: Point[], u: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    if (u < Math.min(x1, x2) - 1e-6 || u > Math.max(x1, x2) + 1e-6) return;
    for (const y of Math.abs(x2 - x1) < 1e-6 ? [y1, y2] : [y1 + ((y2 - y1) * (u - x1)) / (x2 - x1)]) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  });
  return hi - lo > 1e-3 ? [lo, hi] : null;
}

export interface WindowStyle { glass?: MaterialName; frame?: MaterialName; bars?: number; transom?: number; rows?: number; depth?: number; width?: number }

/** One flat side of a building. `u` runs along it, `y` is up and `out` points to the outside. */
export class Face {
  readonly k: Kit;
  readonly at: { x: number; z: number; ry: number; nx: number; nz: number; length: number };
  constructor(k: Kit, x: number, z: number, side: Side, length: number) {
    const ry = TURN[side];
    this.k = k;
    this.at = { x, z, ry, nx: round(Math.sin(ry)), nz: round(Math.cos(ry)), length };
  }

  /** Place in the world of a point on this side. */
  place(u: number, y: number, out: number): Vec3 {
    const { x, z, nx, nz } = this.at;
    return [round(x + nz * u + nx * out), y, round(z - nx * u + nz * out)];
  }
  add(geometry: string, material: MaterialName, u: number, y: number, out: number, size: Vec3, extra: Extra = {}) {
    const { ry, nx, nz, length } = this.at;
    this.k.add(geometry, material, this.place(u, y, out), size, { ry, nx, nz, order: Math.min(1, Math.max(0, u / length + 0.5)), ...extra });
    return this;
  }
  box(material: MaterialName, u: number, y: number, out: number, size: Vec3, extra?: Extra) { return this.add('box', material, u, y, out, size, extra); }
  /** Board of any shape, `thickness` deep towards the outside. Points are given along the side and up from `y`. */
  panel(material: MaterialName, points: Point[], holes: Point[][], thickness: number, y: number, out: number, extra: Extra = {}) {
    return this.add(this.k.panel({ points, holes, depth: thickness }), material, 0, y, out, [1, 1, 1], extra);
  }

  /** Framed window. `u` is its centre, `y` its sill, and `out` the plane of the glass. */
  window(u: number, y: number, w: number, h: number, out: number, style: WindowStyle = {}) {
    const { glass = 'glass', frame = 'graphite', bars = 1, transom = 0, rows = 0, depth = 0.09, width = 0.06 } = style, mid = y + h / 2;
    this.box(glass, u, mid, out, [w - 0.02, h - 0.02, 0.02], { line: 'none' });
    for (const s of [-1, 1]) {
      this.box(frame, u + s * (w - width) / 2, mid, out, [width, h, depth], { line: 'axis' });
      this.box(frame, u, mid + s * (h - width) / 2, out, [w, width, depth], { line: s > 0 ? 'top' : 'none' });
    }
    for (let i = 1; i <= bars; i++) this.box(frame, u - w / 2 + (w * i) / (bars + 1), mid, out, [width * (rows ? 0.45 : 0.8), h, depth * 0.9], { line: 'axis' });
    for (let i = 1; i <= rows; i++) this.box(frame, u, y + (h * i) / (rows + 1), out, [w, width * 0.45, depth * 0.9], { line: 'none' });
    if (transom) this.box(frame, u, y + transom, out, [w, width * 0.8, depth * 0.9], { line: 'none' });
    return this;
  }

  /** Glass guard with a metal top rail. */
  guard(u: number, y: number, w: number, out: number, height = 1.07) {
    this.box('rail', u, y + height / 2, out, [w, height - 0.06, 0.02], { line: 'none' });
    return this.box('graphite', u, y + height, out, [w, 0.04, 0.05], { line: 'top' });
  }
  /** Guard of slim upright bars between two rails. */
  railing(u: number, y: number, w: number, out: number, material: MaterialName = 'graphite', height = 1, step = 0.11) {
    const n = Math.max(2, Math.round(w / step));
    for (const v of [0.09, height]) this.box(material, u, y + v, out, [w, 0.045, 0.06], { line: v > 0.5 ? 'top' : 'none' });
    for (let i = 0; i <= n; i++) { const post = i % Math.max(1, Math.round(n / Math.max(1, Math.round(w / 1.6)))) === 0; this.box(material, u - w / 2 + (w * i) / n, y + height / 2 + (post ? 0.02 : 0.03), out, [post ? 0.07 : 0.02, post ? height + 0.04 : height - 0.08, post ? 0.07 : 0.02], { line: 'none' }); }
    return this;
  }
}

/** Collects parts into named components. Call `begin` before adding parts. */
export class Kit {
  parts: Part[] = [];
  scenery: Part[] = [];
  components = new Map<string, Component>();
  panels: Record<string, Panel> = {};
  lamps: Vec3[] = [];
  crane?: Vec3;
  water?: number;
  /** Finished floor of every level. Parts of the envelope and the interior rise from it. */
  readonly floors: number[];
  private shapes = new Map<string, string>();
  private now = { component: '', level: 0, stage: 'frame' as Stage, floor: 0 };
  private outside = false;
  private seed: number;

  constructor(seed: number, floors: number[] = [0]) { this.seed = seed; this.floors = floors; }

  /** Repeatable random source, so a building is identical on every visit. */
  random = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };
  between = (a: number, b: number) => a + (b - a) * this.random();
  pick = <T>(list: readonly T[]) => list[Math.floor(this.random() * list.length)];

  begin(key: string, category: Category, level: number, stage: Stage, floor = this.floors[Math.min(Math.max(level, 0), this.floors.length - 1)]) {
    if (!this.components.has(key)) this.components.set(key, { key, category, level });
    this.now = { component: key, level, stage, floor };
    this.outside = false;
    return this;
  }
  /** Everything added next sets the scene and is left out of the component list. */
  backdrop(stage: 'city' | 'works') { this.now = { component: '', level: 0, stage, floor: 0 }; this.outside = true; return this; }
  /** Surroundings in the middle of a component, which goes on afterwards. */
  beyond(build: () => void) { const { now, outside } = this; this.backdrop('city'); build(); this.now = now; this.outside = outside; }

  add(geometry: string, material: MaterialName, p: Vec3, s: Vec3, extra: Extra = {}) {
    (this.outside ? this.scenery : this.parts).push({ geometry, material, p, s, rx: 0, ry: 0, nx: 0, nz: 0, order: 0, ...this.now, ...extra });
    return this;
  }
  box(material: MaterialName, p: Vec3, s: Vec3, extra?: Extra) { return this.add('box', material, p, s, extra); }
  /** Box with rounded edges, for furniture and cushions. */
  soft(material: MaterialName, p: Vec3, s: Vec3, extra?: Extra) { return this.add('soft', material, p, s, { line: 'none', ...extra }); }
  cylinder(material: MaterialName, p: Vec3, s: Vec3, extra?: Extra) { return this.add('cylinder', material, p, s, extra); }
  sphere(material: MaterialName, p: Vec3, s: Vec3) { return this.add('sphere', material, p, s); }
  face(x: number, z: number, side: Side, length: number) { return new Face(this, x, z, side, length); }

  /** Registers a flat board of any shape. Equal boards share one geometry. */
  panel({ points, holes, depth }: Panel) {
    const flat = (list: Point[]) => list.map(([a, b]): Point => [round(a), round(b)]), panel = { points: flat(points), holes: holes.map(flat), depth: round(depth) };
    const id = JSON.stringify(panel), known = this.shapes.get(id);
    if (known) return known;
    const name = `panel:${this.shapes.size}`;
    this.panels[name.slice(6)] = panel;
    this.shapes.set(id, name);
    return name;
  }

  /** Straight member between two points, such as a cable or a brace. */
  strut(material: MaterialName, a: Vec3, b: Vec3, thickness: number, extra: Extra = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length = Math.hypot(...d);
    const [dx, dy, dz] = d.map((v) => v / length), w = 1 + dy, n = Math.hypot(dz, dx, w);
    const q: [number, number, number, number] = w < 1e-6 ? [1, 0, 0, 0] : [dz / n, 0, -dx / n, w / n];
    return this.box(material, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [thickness, length, thickness], { quaternion: q, line: 'axis', ...extra });
  }

  build(id: string, levels: number, top: number, view: View, options: { roof?: number; room?: BuildingModel['room']; inside?: BuildingModel['inside'] } = {}): BuildingModel {
    const { roof = levels, room = { base: 0.3, height: 3, width: 4 }, inside = [] } = options;
    return { id, roof, parts: this.parts, scenery: this.scenery, crane: this.crane, water: this.water, components: [...this.components.values()], panels: this.panels, levels, top, lamps: this.lamps, view, room, inside };
  }
}
