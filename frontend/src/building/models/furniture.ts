import type { Kit } from '../kit.ts';
import type { MaterialName, Vec3 } from '../types.ts';

// Furniture stands on `y` and faces its own +z after a turn of `ry`.
/** Places things in the piece's own axes: across, up and towards its front. */
const local = (x: number, y: number, z: number, ry: number) => { const s = Math.sin(ry), c = Math.cos(ry); return (u: number, h: number, v: number): Vec3 => [x + c * u + s * v, y + h, z - s * u + c * v]; };

export function chair(k: Kit, x: number, y: number, z: number, ry: number, seat: MaterialName = 'walnut') {
  const at = local(x, y, z, ry);
  k.soft(seat, at(0, 0.46, 0), [0.46, 0.05, 0.46], { ry }).soft(seat, at(0, 0.74, -0.21), [0.44, 0.3, 0.04], { ry });
  for (const a of [-1, 1]) { k.box(seat, at(a * 0.19, 0.22, 0.19), [0.035, 0.44, 0.035], { ry, line: 'none' }).box(seat, at(a * 0.19, 0.42, -0.21), [0.035, 0.84, 0.035], { ry, line: 'none' }); }
}
export function table(k: Kit, x: number, y: number, z: number, w: number, d: number, seats: number, top: MaterialName = 'oak', ends = false) {
  k.box(top, [x, y + 0.74, z], [w, 0.045, d], { line: 'none' });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(top, [x + a * (w / 2 - 0.12), y + 0.36, z + b * (d / 2 - 0.1)], [0.07, 0.72, 0.07], { line: 'none' });
  for (let i = 0; i < seats; i++) { const u = ((i + 0.5) / seats - 0.5) * w * 0.94; chair(k, x + u, y, z + d / 2 + 0.2, Math.PI); chair(k, x + u, y, z - d / 2 - 0.2, 0); }
  if (ends) { chair(k, x + w / 2 + 0.25, y, z, -Math.PI / 2); chair(k, x - w / 2 - 0.25, y, z, Math.PI / 2); }
}
export function rug(k: Kit, x: number, y: number, z: number, w: number, d: number, material: MaterialName = 'carpet') {
  k.box(material, [x, y + 0.055, z], [w, 0.02, d], { line: 'none' });
}
export function sofa(k: Kit, x: number, y: number, z: number, ry: number, w = 2.4, cover: MaterialName = 'wool') {
  const at = local(x, y, z, ry), n = Math.round(w / 0.8);
  k.soft(cover, at(0, 0.24, 0), [w, 0.26, 0.94], { ry }).soft(cover, at(0, 0.48, -0.4), [w, 0.62, 0.2], { ry });
  for (const a of [-1, 1]) k.soft(cover, at(a * (w / 2 - 0.1), 0.38, 0.02), [0.2, 0.48, 0.94], { ry });
  const each = (w - 0.4) / n;
  for (let i = 0; i < n; i++) { const u = -w / 2 + 0.2 + each * (i + 0.5); k.soft(cover, at(u, 0.42, 0.08), [each - 0.015, 0.17, 0.72], { ry }).soft(cover, at(u, 0.66, -0.24), [each - 0.03, 0.42, 0.17], { ry }); }
  k.soft('linen', at(w / 2 - 0.42, 0.66, -0.1), [0.42, 0.4, 0.14], { ry });
}
export function lowTable(k: Kit, x: number, y: number, z: number, w: number, d: number) {
  k.soft('walnut', [x, y + 0.36, z], [w, 0.06, d]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('graphite', [x + a * (w / 2 - 0.1), y + 0.17, z + b * (d / 2 - 0.1)], [0.03, 0.33, 0.03], { line: 'none' });
  k.soft('books', [x - w * 0.2, y + 0.42, z], [0.3, 0.05, 0.22]);
}
/** Double bed with its head at -z. */
export function bed(k: Kit, x: number, y: number, z: number, ry: number, w = 1.65, cover: MaterialName = 'wool') {
  const at = local(x, y, z, ry);
  k.box('walnut', at(0, 0.2, 0), [w + 0.1, 0.22, 2.1], { ry, line: 'none' }).box('walnut', at(0, 0.58, -1.06), [w + 0.16, 1.05, 0.07], { ry, line: 'none' });
  k.soft('linen', at(0, 0.43, 0), [w, 0.3, 2.02], { ry }).soft('linen', at(0, 0.54, 0.24), [w + 0.06, 0.16, 1.5], { ry }).soft(cover, at(0, 0.58, 0.68), [w + 0.1, 0.13, 0.72], { ry });
  for (const a of w > 1.2 ? [-1, 1] : [0]) k.soft('trim', at(a * w * 0.24, 0.63, -0.72), [w > 1.2 ? w * 0.42 : w * 0.7, 0.16, 0.44], { ry });
  for (const a of w > 1.2 ? [-1, 1] : [1]) { const u = a * (w / 2 + 0.34); k.box('walnut', at(u, 0.26, -0.82), [0.46, 0.5, 0.4], { ry, line: 'none' }).cylinder('linen', at(u, 0.82, -0.82), [0.26, 0.22, 0.26], { line: 'none' }).cylinder('graphite', at(u, 0.61, -0.82), [0.03, 0.22, 0.03], { line: 'none' }); }
}
export function wardrobe(k: Kit, x: number, y: number, z: number, ry: number, w: number, h = 2.3) {
  const at = local(x, y, z, ry), n = Math.max(2, Math.round(w / 0.55));
  k.box('trim', at(0, h / 2, 0), [w, h, 0.6], { ry, line: 'none' });
  for (let i = 0; i < n; i++) { const u = -w / 2 + (w * (i + 0.5)) / n; k.box('trim', at(u, h / 2, 0.305), [w / n - 0.012, h - 0.06, 0.02], { ry, line: 'none' }).box('graphite', at(u + (i % 2 ? -1 : 1) * (w / n / 2 - 0.05), 1.05, 0.325), [0.014, 0.26, 0.02], { ry, line: 'none' }); }
}
/** Run of kitchen cupboards along a wall, with a worktop, a sink or a cooker, and shelves or cupboards above. */
export function kitchen(k: Kit, x: number, y: number, z: number, ry: number, w: number, { fit = 'sink' as 'sink' | 'cooker' | 'none', above = true, front = 'charcoal' as MaterialName, top = 'limestone' as MaterialName } = {}) {
  const at = local(x, y, z, ry), n = Math.max(1, Math.round(w / 0.62)), put = (m: MaterialName, u: number, h: number, v: number, s: Vec3) => k.box(m, at(u, h, v), s, { ry, line: 'none' });
  put(front, 0, 0.45, 0, [w, 0.82, 0.58]); put('graphite', 0, 0.05, -0.03, [w, 0.1, 0.5]); put(top, 0, 0.895, 0.015, [w + 0.03, 0.04, 0.64]);
  for (let i = 0; i < n; i++) { const u = -w / 2 + (w * (i + 0.5)) / n; put(front, u, 0.46, 0.297, [w / n - 0.012, 0.76, 0.02]); put('steel', u, 0.79, 0.315, [w / n * 0.45, 0.012, 0.02]); }
  if (fit === 'sink') { put('steel', 0, 0.905, 0.02, [0.72, 0.03, 0.42]); put('graphite', 0, 0.922, 0.02, [0.64, 0.004, 0.34]); put('steel', 0, 1.06, -0.2, [0.025, 0.3, 0.025]); put('steel', 0, 1.2, -0.1, [0.025, 0.025, 0.22]); }
  if (fit === 'cooker') { put('graphite', 0, 0.918, 0.02, [0.78, 0.012, 0.5]); put('steel', 0, 1.75, -0.08, [0.7, 0.32, 0.42]); put('steel', 0, 2.15, -0.18, [0.26, 0.6, 0.24]); }
  if (above) for (const a of [-1, 1]) { const long = w / 2 - 0.5; if (long > 0.4) put('oak', a * (w / 2 - long / 2), 1.52, -0.17, [long, 0.035, 0.24]); if (long > 0.4) for (let i = 0; i < 4; i++) k.cylinder('linen', at(a * (w / 2 - long / 2) + (i - 1.5) * 0.2, 1.6, -0.17), [0.1, 0.12, 0.1], { line: 'none' }); }
}
export function island(k: Kit, x: number, y: number, z: number, ry: number, w: number, stools = 3) {
  const at = local(x, y, z, ry);
  k.box('oak', at(0, 0.45, 0), [w - 0.1, 0.84, 0.72], { ry, line: 'none' }).box('limestone', at(0, 0.9, 0.08), [w, 0.05, 1], { ry, line: 'none' });
  for (let i = 0; i < stools; i++) { const u = ((i + 0.5) / stools - 0.5) * w * 0.9; k.soft('walnut', at(u, 0.66, 0.78), [0.38, 0.05, 0.36], { ry }); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('graphite', at(u + a * 0.14, 0.32, 0.78 + b * 0.13), [0.022, 0.64, 0.022], { ry, line: 'none' }); }
  k.sphere('leaf', at(-w * 0.3, 1.1, 0), [0.2, 0.26, 0.2]).cylinder('trim', at(-w * 0.3, 0.98, 0), [0.12, 0.14, 0.12], { line: 'none' });
}
export function bathroom(k: Kit, x: number, y: number, z: number, ry: number) {
  const at = local(x, y, z, ry);
  k.soft('trim', at(-0.7, 0.3, -0.1), [0.78, 0.58, 1.66], { ry }).soft('plaster', at(-0.7, 0.56, -0.1), [0.6, 0.1, 1.46], { ry });
  k.box('oak', at(0.55, 0.55, -0.62), [1.1, 0.42, 0.48], { ry, line: 'none' }).box('trim', at(0.55, 0.79, -0.62), [1.14, 0.06, 0.5], { ry, line: 'none' }).box('steel', at(0.55, 1.5, -0.86), [1, 0.9, 0.02], { ry, line: 'none' });
  k.soft('trim', at(0.8, 0.22, 0.42), [0.36, 0.42, 0.5], { ry }).soft('trim', at(1.02, 0.55, 0.42), [0.18, 0.5, 0.42], { ry });
}
export function desk(k: Kit, x: number, y: number, z: number, ry: number, w = 1.5) {
  const at = local(x, y, z, ry);
  k.box('oak', at(0, 0.74, 0), [w, 0.04, 0.68], { ry, line: 'none' }).box('graphite', at(0, 1.02, -0.18), [0.62, 0.36, 0.025], { ry, line: 'none' });
  for (const a of [-1, 1]) k.box('graphite', at(a * (w / 2 - 0.05), 0.37, 0), [0.03, 0.72, 0.6], { ry, line: 'none' });
  const [cx, , cz] = at(0, 0, 0.55);
  chair(k, cx, y, cz, ry + Math.PI, 'wool');
}
export function shelves(k: Kit, x: number, y: number, z: number, ry: number, w: number, h: number) {
  const at = local(x, y, z, ry), rows = Math.round(h / 0.38);
  for (const a of [-1, 1]) k.box('oak', at(a * w / 2, h / 2, 0), [0.03, h, 0.32], { ry, line: 'none' });
  for (let i = 0; i <= rows; i++) { const v = (h * i) / rows; k.box('oak', at(0, Math.max(0.03, v), 0), [w, 0.03, 0.32], { ry, line: 'none' }); if (i < rows) { const share = k.between(0.45, 0.9); k.box('books', at(-w / 2 + (w * share) / 2 + 0.03, v + 0.15, 0.02), [w * share - 0.06, 0.25, 0.2], { ry, line: 'none' }); } }
}
/** Warm lamp under a ceiling, or hanging from it. */
export function pendant(k: Kit, x: number, ceiling: number, z: number, drop = 0.9, size = 0.34) {
  k.cylinder('graphite', [x, ceiling - drop / 2, z], [0.012, drop, 0.012], { line: 'none' }).cylinder('graphite', [x, ceiling - drop, z], [size, 0.16, size], { line: 'none' }).cylinder('lamp', [x, ceiling - drop - 0.082, z], [size * 0.86, 0.012, size * 0.86], { line: 'none' });
}
export function spot(k: Kit, x: number, ceiling: number, z: number) { k.cylinder('lamp', [x, ceiling - 0.012, z], [0.13, 0.02, 0.13], { line: 'none' }); }
export function lounger(k: Kit, x: number, y: number, z: number, ry: number) {
  const at = local(x, y, z, ry);
  k.box('cedar', at(0, 0.26, 0.1), [0.68, 0.05, 1.8], { ry, line: 'none' }).soft('linen', at(0, 0.34, 0.36), [0.64, 0.1, 1.3], { ry });
  for (const a of [-1, 1]) for (const b of [-0.6, 0.85]) k.box('cedar', at(a * 0.29, 0.12, b), [0.06, 0.26, 0.06], { ry, line: 'none' });
  const s = Math.sin(ry / 2), c = Math.cos(ry / 2), l = 0.42;
  k.add('soft', 'linen', at(0, 0.52, -0.56), [0.64, 0.1, 0.78], { quaternion: [c * Math.sin(l), s * Math.cos(l), -s * Math.sin(l), c * Math.cos(l)], line: 'none' });
}
