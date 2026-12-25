import type { Kit } from '../kit.ts';
import type { MaterialName, Vec3 } from '../types.ts';

/** Truck crane that lifts a roof truss. Its upper part turns about the point it stands on. */
export function truckCrane(k: Kit, x: number, z: number, lean = 1.08, reach = 21) {
  k.backdrop('works');
  const y = 0.1, box = (m: MaterialName, dx: number, dy: number, dz: number, s: Vec3) => k.box(m, [x + dx, y + dy, z + dz], s, { line: 'none' });
  box('graphite', 0, 0.86, 0, [9.2, 0.36, 2.2]); box('crane', 0.6, 1.22, 0, [6.6, 0.4, 2.5]); box('crane', -4.7, 1.5, 0, [1.9, 1.5, 2.5]); box('darkGlass', -4.9, 1.98, 0, [1.56, 0.62, 2.54]); box('darkGlass', -5.62, 1.98, 0, [0.1, 0.62, 2.1]); box('graphite', -5.7, 0.78, 0, [0.16, 0.4, 2.5]);
  for (const dx of [-4.2, -2.6, 1.6, 3]) for (const s of [-1, 1]) k.cylinder('rubber', [x + dx, y + 0.55, z + s * 1.02], [1.1, 0.42, 1.1], { rx: Math.PI / 2, line: 'none' }).cylinder('steel', [x + dx, y + 0.55, z + s * 1.24], [0.5, 0.04, 0.5], { rx: Math.PI / 2, line: 'none' });
  for (const dx of [-1.4, 4.3]) for (const s of [-1, 1]) { box('crane', dx, 0.95, s * 1.9, [0.32, 0.26, 1.7]); box('steel', dx, 0.5, s * 2.68, [0.18, 0.95, 0.18]); box('pine', dx, 0.05, s * 2.68, [0.8, 0.12, 0.8]); }
  k.crane = [x + 1.4, y + 1.45, z];
  const jib = { jib: true, line: 'none' } as const, c = Math.cos(lean), s = Math.sin(lean), along = (t: number, off = 0): Vec3 => [-0.9 + c * t - s * off, 0.95 + s * t + c * off, 0];
  k.cylinder('graphite', [0, 0.05, 0], [1.9, 0.3, 1.9], jib).box('crane', [-0.6, 0.6, 0], [3.4, 0.9, 1.7], jib).box('graphite', [-2.5, 0.7, 0], [0.9, 1.3, 2.4], jib);
  k.box('crane', [1.2, 0.95, -1.2], [1.6, 1.5, 0.85], jib).box('darkGlass', [1.35, 1.15, -1.2], [1.5, 0.95, 0.89], jib);
  let from = 0;
  // Four sections that slide out of one another.
  for (const [i, to] of [0.34, 0.58, 0.8, 1].entries()) { k.strut('crane', along(from), along(to * reach), 0.62 - i * 0.11, jib); k.strut('graphite', along(to * reach - 0.1), along(to * reach + 0.06), 0.68 - i * 0.11, jib); from = to * reach - 0.6; }
  k.strut('steel', [0.5, 0.7, 0], along(reach * 0.22, -0.3), 0.26, jib);
  const [tx, ty] = along(reach), hang = 5.4;
  k.box('graphite', [tx + 0.2, ty, 0], [0.5, 0.4, 0.42], jib);
  for (const dz of [-0.06, 0.06]) k.strut('graphite', [tx + 0.3, ty, dz], [tx + 0.3, ty - hang, dz], 0.022, jib);
  k.box('crane', [tx + 0.3, ty - hang, 0], [0.26, 0.42, 0.2], jib);
  // Roof truss: two rafters, a tie and its web.
  const hx = tx + 0.3, hy = ty - hang - 4.3, w = 4.4, r = 3.1, bar = (a: [number, number], b: [number, number]) => k.strut('pine', [hx, hy + a[1], a[0]], [hx, hy + b[1], b[0]], 0.12, jib);
  bar([-w, 0], [w, 0]); bar([-w, 0], [0, r]); bar([w, 0], [0, r]); bar([-w / 3, 0], [-w / 2, r / 2]); bar([w / 3, 0], [w / 2, r / 2]); bar([-w / 3, 0], [0, r]); bar([w / 3, 0], [0, r]);
  for (const e of [-1, 1]) k.strut('graphite', [hx, ty - hang - 0.2, 0], [hx, hy + r * 0.52, e * w * 0.48], 0.022, jib);
}

/** Scaffold along one side of a house. */
export function scaffold(k: Kit, x: number, z: number, long: number, levels: number, along: 'x' | 'z') {
  k.backdrop('works');
  const n = Math.round(long / 2.4), at = (t: number, v: number, y: number): Vec3 => (along === 'x' ? [x + t, y, z + v] : [x + v, y, z + t]), top = levels * 2 + 1;
  for (let i = 0; i <= n; i++) for (const v of [0, 0.8]) k.cylinder('steel', at((i / n - 0.5) * long, v, top / 2 + 0.1), [0.05, top, 0.05], { line: 'none' });
  for (let l = 1; l <= levels; l++) {
    k.box('plywood', at(0, 0.4, l * 2 + 0.05), along === 'x' ? [long, 0.05, 0.72] : [0.72, 0.05, long], { line: 'none' });
    for (const h of [0.5, 1]) k.strut('steel', at(-long / 2, 0.8, l * 2 + h), at(long / 2, 0.8, l * 2 + h), 0.045, { line: 'none' });
    for (let i = 0; i < n; i += 2) k.strut('steel', at((i / n - 0.5) * long, 0.8, l * 2 - 2 + 0.1), at(((i + 1) / n - 0.5) * long, 0.8, l * 2), 0.04, { line: 'none' });
  }
}

/** Neat stack of timber on bearers. */
export function stack(k: Kit, x: number, z: number, long: number, wide: number, layers: number, ry = 0, y = 0.1) {
  k.backdrop('works');
  const c = Math.cos(ry), s = Math.sin(ry), n = Math.round(wide / 0.16);
  for (const u of [-0.35, 0.35]) k.box('pine', [x + s * u * long, y + 0.05, z + c * u * long], [wide, 0.1, 0.1], { ry, line: 'none' });
  for (let l = 0; l < layers; l++) for (let i = 0; i < n; i++) { const v = ((i + 0.5) / n - 0.5) * wide; k.box('pine', [x + c * v, y + 0.13 + l * 0.06, z - s * v], [wide / n - 0.012, 0.05, long * k.between(0.96, 1)], { ry, line: 'none' }); }
}
