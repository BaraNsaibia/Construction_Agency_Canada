import { frontDoor, partition, wall, type Opening } from '../carpentry.ts';
import { border, deck, flags, grove, lawn, meadow, shrub, steps, tree, tuft, type Area } from '../garden.ts';
import { Kit } from '../kit.ts';
import { flat, gable } from '../roofing.ts';
import type { Point } from '../types.ts';
import { bathroom, bed, island, kitchen, lowTable, pendant, rug, shelves, sofa, table, wardrobe } from './furniture.ts';
import { finish, floor, stair } from './rooms.ts';

const Y0 = 0.95, Y1 = 4.05, W = 13.4, D = 8.6, X = -2.6, FRONT = D / 2, EAVES = 3.95, RIDGE = 9.6;
/** Old roof line: steep above, and flaring out over the gallery. */
const ROOF: Point[] = [[-D / 2 - 1.15, EAVES - 0.35], [-D / 2 + 0.55, EAVES + 0.75], [0, RIDGE], [D / 2 - 0.55, EAVES + 0.75], [D / 2 + 1.15, EAVES - 0.35]];
const NEW = { x: 9.4, z: -1, w: 7, d: 8.4 }, LINK = { x: 5, z: -1.4, w: 1.9, d: 4.4 };

/** Stone farmhouse of the old Québec kind, restored, with a timber extension joined on by a glass passage. */
export function fieldstone() {
  const k = new Kit(97, [Y0, Y1, 7]);
  old(k); extension(k); rooms(k); site(k);
  return k.build('fieldstone', 2, 11.8, { azimuth: 0.46, elevation: 0.0, distance: 38, height: 4, sun: -0.5 }, {
    room: { base: Y0, height: 3, width: 4 },
    inside: [[X, 0, W / 2, D / 2, EAVES + 0.3, -(RIDGE - EAVES) / (D / 2)], [NEW.x, NEW.z, NEW.w / 2, NEW.d / 2, 3.9, 0.9], [LINK.x, LINK.z, LINK.w / 2, LINK.d / 2, 3.3]],
  });
}

function old(k: Kit) {
  const stone = { material: 'fieldstone', skin: 0.42, trim: 'trim', frame: 'trim', studs: false } as const, x0 = X - W / 2, x1 = X + W / 2;
  k.begin('F-OLD', 'foundation', -1, 'base').box('fieldstone', [X, -0.3, 0], [W + 0.5, 2.1, D + 0.5]).box('concrete', [X, -1.5, 0], [W + 1, 0.3, D + 1]);
  floor(k, 'OLD-0', 0, X, 0, W, D, Y0, 'z'); floor(k, 'OLD-1', 1, X, 0, W, D, Y1, 'z');
  // Old casement windows with their shutters.
  const h = EAVES - Y0, casement = (u: number): Opening => ({ u, sill: 0.72, w: 1.1, h: 1.7, bars: 1, rows: 2, curtain: true });
  const f = wall(k, { ...stone, id: 'OLD-FRONT', level: 0, side: 'front', x: X, z: FRONT, length: W, y: Y0, shape: h, openings: [casement(-4.9), casement(-2.3), { u: 0.2, sill: 0.02, w: 1.12, h: 2.3, kind: 'void' }, casement(2.7), casement(5.1)] });
  frontDoor(k, f, 'D-ENTRANCE', 0, 0.2, Y0 + 0.02, 1.06, 2.26, 0.14, 'blue');
  f.box('limestone', 0.2, Y0 + 2.46, 0.43, [1.6, 0.26, 0.04], { line: 'edges' });
  k.begin('SHUTTERS', 'walls', 0, 'skin');
  for (const u of [-4.9, -2.3, 2.7, 5.1]) for (const s of [-1, 1]) { f.box('blue', u + s * 0.86, Y0 + 1.57, 0.46, [0.52, 1.72, 0.045], { line: 'edges' }); for (let j = 0; j < 14; j++) f.box('blue', u + s * 0.86, Y0 + 0.85 + j * 0.111, 0.485, [0.42, 0.05, 0.02], { line: 'none' }); }
  wall(k, { ...stone, id: 'OLD-BACK', level: 0, side: 'back', x: X, z: -FRONT, length: W, y: Y0, shape: h, openings: [casement(-4.6), casement(0), casement(4.6)] });
  const side: Point[] = [[-D / 2, 0], [D / 2, 0], [D / 2, h], [0, RIDGE - Y0 + 0.1], [-D / 2, h]], up = (u: number): Opening => ({ u, sill: Y1 - Y0 + 0.65, w: 0.95, h: 1.35, bars: 1, rows: 2 });
  wall(k, { ...stone, id: 'OLD-LEFT', level: 0, side: 'left', x: x0, z: 0, length: D, y: Y0, shape: side, openings: [casement(-2.2), casement(2.2), up(-1.3), up(1.3)] });
  wall(k, { ...stone, id: 'OLD-RIGHT', level: 0, side: 'right', x: x1, z: 0, length: D, y: Y0, shape: side, openings: [casement(-2.6), { u: 1.4, sill: 0.02, w: 1.3, h: 2.2, kind: 'void' }, up(-1.3), up(1.3)] });
  gable(k, { id: 'OLD', level: 2, x: X, z: 0, axis: 'x', length: W + 0.84, section: ROOF, eave: 0.35, verge: 0.12, covering: 'zinc', edge: 'trim', soffit: 'trim', gutter: null });
  // Dormers with white cheeks.
  for (const [i, dx] of [-4.4, -0.2, 4].entries()) {
    const x = X + dx, w = 1.5, y = 5.15, z = 3.05, id = `DORMER-${i + 1}`;
    wall(k, { id, level: 2, side: 'front', x, z, length: w, y, shape: [[-w / 2, 0], [w / 2, 0], [w / 2, 1.55], [0, 2.45], [-w / 2, 1.55]], material: 'siding', skin: 0.05, trim: 'trim', frame: 'trim', corners: false, studs: false, openings: [{ u: 0, sill: 0.25, w: 0.92, h: 1.3, bars: 1, rows: 2 }] });
    for (const s of ['left', 'right'] as const) wall(k, { id: `${id}-${s.toUpperCase()}`, level: 2, side: s, x: x + (s === 'left' ? -w / 2 : w / 2), z: z - 0.9, length: 1.8, y, shape: 1.55, material: 'siding', skin: 0.05, studs: false });
    gable(k, { id, level: 2, x, z: z - 1.2, axis: 'z', length: 2.4, section: [[-w / 2, y + 1.45], [0, y + 2.35], [w / 2, y + 1.45]], eave: 0.16, verge: [0, 0.2], covering: 'zinc', edge: 'trim', soffit: 'trim', gutter: null, rafters: false, lining: false });
  }
  for (const [n, x] of [['LEFT', x0 + 0.35], ['RIGHT', x1 - 0.35]] as const) k.begin(`CHIMNEY-${n}`, 'structure', 2, 'skin', Y1).box('fieldstone', [x, RIDGE + 0.4, 0], [0.9, 2.9, 1.4]).box('limestone', [x, RIDGE + 1.9, 0], [1.08, 0.14, 1.58]).cylinder('graphite', [x, RIDGE + 2.12, 0], [0.24, 0.34, 0.24]);
  // Gallery along the front, under the flare of the roof.
  k.begin('GALLERY', 'structure', 0, 'skin', 0);
  const g = k.face(X, FRONT + 2, 'front', W), n = 6;
  for (let i = 0; i <= n; i++) { const u = -W / 2 + 0.2 + ((W - 0.4) * i) / n; g.box('trim', u, (Y0 + 3.42) / 2, 0, [0.13, 3.42 - Y0, 0.13]).box('trim', u, 3.3, 0, [0.24, 0.09, 0.24], { line: 'none' }).box('trim', u, Y0 + 0.08, 0, [0.2, 0.16, 0.2], { line: 'none' }); }
  g.box('trim', 0, 3.44, 0, [W - 0.1, 0.18, 0.15]);
  for (let i = 0; i < n; i++) { const u = -W / 2 + 0.2 + ((W - 0.4) * (i + 0.5)) / n; if (i === 3) continue; g.railing(u, Y0, (W - 0.4) / n - 0.14, 0, 'trim', 0.92, 0.12); }
}

function extension(k: Kit) {
  const { x, z, w, d } = NEW, front = z + d / 2, h = 2.95, wood = { material: 'charcoal', cladding: 'boards', corners: false, trim: 'graphite' } as const;
  k.begin('F-NEW', 'foundation', -1, 'base').box('concrete', [x, -0.35, z], [w - 0.1, 1.9, d - 0.1]).box('concrete', [LINK.x, -0.35, LINK.z], [LINK.w, 1.9, LINK.d - 0.1]).box('concrete', [x, -1.35, z], [w + 0.6, 0.28, d + 0.6]);
  floor(k, 'NEW', 0, x, z, w, d, Y0, 'x');
  const shape: Point[] = [[-w / 2, 0], [w / 2, 0], [w / 2, h + 0.12], [0, h + 3.1], [-w / 2, h + 0.12]];
  wall(k, { ...wood, id: 'NEW-FRONT', level: 0, side: 'front', x, z: front, length: w, y: Y0, shape, openings: [{ u: 0, sill: 0.04, w: 4.6, h: 2.6, bars: 2, kind: 'door' }, { u: 0, sill: 3.05, w: 2.3, h: 1.5, bars: 1, kind: 'door' }] });
  wall(k, { ...wood, id: 'NEW-BACK', level: 0, side: 'back', x, z: z - d / 2, length: w, y: Y0, shape, openings: [{ u: 0, sill: 0.9, w: 2.6, h: 1.4, bars: 1 }] });
  wall(k, { ...wood, id: 'NEW-RIGHT', level: 0, side: 'right', x: x + w / 2, z, length: d, y: Y0, shape: h, openings: [{ u: -1.4, sill: 0.04, w: 3.4, h: 2.4, bars: 1, kind: 'door' }] });
  wall(k, { ...wood, id: 'NEW-LEFT', level: 0, side: 'left', x: x - w / 2, z, length: d, y: Y0, shape: h, openings: [{ u: -0.4, sill: 0.01, w: 2.4, h: 2.4, kind: 'void' }] });
  gable(k, { id: 'NEW', level: 1, x, z, axis: 'z', length: d, section: [[-w / 2, Y0 + h], [0, Y0 + h + 2.95], [w / 2, Y0 + h]], eave: 0.14, verge: 0.14, covering: 'seam', soffit: 'cedar', gutter: null, skylights: [{ slope: 1, along: 0.8, up: 0.5, w: 1, h: 1.5 }, { slope: 1, along: -1.8, up: 0.5, w: 1, h: 1.5 }] });
  // Passage of glass between old and new.
  k.begin('G-LINK', 'glazing', 0, 'skin');
  for (const s of ['front', 'back'] as const) k.face(LINK.x, LINK.z + (s === 'front' ? 1 : -1) * LINK.d / 2, s, LINK.w).window(0, Y0, LINK.w, 2.5, 0, { bars: 1 });
  flat(k, 'LINK', 1, LINK.x, LINK.z, LINK.w + 0.1, LINK.d + 0.5, Y0 + 2.5, { deep: 0.24, along: 'x', surface: 'zinc' });
}

function rooms(k: Kit) {
  stair(k, 'ST-0', 0, X - 1.3, 0.7, 0.95, Y0, Y1);
  k.begin('FO-0', 'fitout', 0, 'life');
  finish(k, X, 0, W, D, Y0, 2.75, 'oak'); finish(k, NEW.x, NEW.z, NEW.w, NEW.d, Y0, null, 'oak'); k.box('oak', [LINK.x, Y0 - 0.01, LINK.z], [LINK.w + 0.4, 0.03, LINK.d - 0.3], { line: 'none' });
  partition(k, 'z', X - 2.2, 0, 8.2, Y0, 2.75, [1.6]); partition(k, 'z', X + 1.5, 0, 8.2, Y0, 2.75, [1.6]);
  rug(k, X - 4.3, Y0, 0.6, 3, 3); sofa(k, X - 4.2, Y0, 2.4, Math.PI, 2.4, 'linen'); lowTable(k, X - 4.3, Y0, 0.9, 1.1, 0.7); shelves(k, X - 4.4, Y0, -3.7, 0, 2.4, 2.1);
  k.box('fieldstone', [X - 6, Y0 + 1.3, 0], [0.7, 2.6, 1.8], { line: 'none' }).box('graphite', [X - 5.63, Y0 + 0.6, 0], [0.05, 0.8, 1], { line: 'none' });
  bed(k, X + 4.3, Y0, -1.6, 0, 1.65); wardrobe(k, X + 2.1, Y0, 1.4, Math.PI / 2, 2.2); rug(k, X + 4.3, Y0, 0.4, 2.4, 1.8);
  kitchen(k, NEW.x + 0.4, Y0, NEW.z - 3.7, 0, 4.4, { fit: 'sink', above: false }); island(k, NEW.x + 0.4, Y0, NEW.z - 1.7, 0, 2.8, 3); table(k, NEW.x, Y0, NEW.z + 1.9, 2.6, 1, 3, 'oak', true); for (const dx of [-0.7, 0.7]) pendant(k, NEW.x + dx, Y0 + 4.6, NEW.z + 1.9, 2.5, 0.36);
  k.begin('FO-1', 'fitout', 1, 'life');
  finish(k, X, 0, W, D - 1.4, Y1, null, 'oak');
  const under: Point[] = [[-3.4, 0], [3.4, 0], [3.4, 0.9], [0.5, 4.8], [-0.5, 4.8], [-3.4, 0.9]];
  for (const dx of [-2.2, 2]) partition(k, 'z', X + dx, 0, 6.8, Y1, under, [0]);
  bed(k, X - 4.4, Y1, 0.4, Math.PI / 2, 1.6); bed(k, X + 4.4, Y1, 0.4, -Math.PI / 2, 1.6, 'carpet'); bathroom(k, X + 0.6, Y1, 0.6, 0); rug(k, X - 3.2, Y1, 0.4, 1.6, 2.2);
  k.lamps.push([X - 4.3, Y0 + 2, 1], [X + 4.2, Y0 + 2, 1], [NEW.x, Y0 + 2.4, NEW.z + 2.2], [X + 0.2, Y0 + 2.2, FRONT + 1.1], [X - 4, Y1 + 1.7, 1.2]);
}

function site(k: Kit) {
  const gallery: Area = { x: X, z: FRONT + 1.35, w: W + 0.4, d: 1.8 }, path: Area = { x: X + 0.2, z: 12.4, w: 1.6, d: 9 }, terrace: Area = { x: NEW.x, z: 4.9, w: 7.4, d: 3.4 }, house: Area = { x: 3, z: -0.6, w: 26, d: 10 };
  const beds: Area[] = [{ x: X - 3.6, z: 7.35, w: 6, d: 1.1 }, { x: X + 4, z: 7.35, w: 5.2, d: 1.1 }];
  k.begin('SITE', 'site', 0, 'city', 0);
  deck(k, gallery, Y0, 'x', 'plywood'); k.box('fieldstone', [X, 0.38, FRONT + 2.18], [W + 0.3, 0.76, 0.16], { line: 'none' }); steps(k, X + 0.2, FRONT + 2.26, 2.1, 0.1, Y0 - 0.02, 'front', 'limestone');
  deck(k, terrace, Y0 - 0.04, 'z'); steps(k, NEW.x, terrace.z + 1.7, 3, 0.1, Y0 - 0.06, 'front', 'limestone'); flags(k, path, 0.13, [0.9, 0.6], 'stone', 0.04);
  table(k, NEW.x + 0.6, Y0 - 0.02, 5, 2, 0.95, 2, 'cedar');
  for (const [px, ry] of [[X - 3, 0.1], [X - 1.9, -0.15], [X + 2.6, 0.12]] as const) { k.soft('trim', [px, Y0 + 0.4, FRONT + 1.1], [0.62, 0.06, 0.6], { ry }).soft('trim', [px, Y0 + 0.78, FRONT + 0.84], [0.62, 0.74, 0.05], { ry }); for (const s of [-1, 1]) k.box('trim', [px + s * 0.3, Y0 + 0.3, FRONT + 1.1], [0.05, 0.6, 0.6], { ry, line: 'none' }); }
  k.begin('GARDEN', 'planting', 0, 'city', 0.1);
  border(k, beds[0], 'z-'); border(k, beds[1], 'z-');
  for (const z of [9.6, 11, 12.4, 13.8, 15.2]) for (const s of [-1, 1]) tuft(k, X + 0.2 + s * 1.15, z, k.between(0.5, 0.75));
  for (const [px, pz, s] of [[13.8, 4.6, 1.1], [14.2, 2.8, 0.9], [-10.6, 4, 1.2], [-10.9, 1.8, 1]]) { shrub(k, px, pz, s, s * 0.9); tuft(k, px + 0.8, pz + 0.7, 0.8); }
  lawn(k, { x: 0, z: 0, w: 92, d: 64 }, [gallery, path, terrace, house, ...beds], 0.1, { x: 0, z: 11, w: 38, d: 16 });
  meadow(k, { x: 0, z: 17.5, w: 40, d: 6 }, [path], 0.1, [0.6, 1.4], 0.8); meadow(k, { x: -20, z: 5, w: 14, d: 20 }, [], 0.1, [0.7, 1.4], 0.8);
  // Low wall of dry stones along the lane.
  for (let i = 0; i < 90; i++) { const px = -22 + i * 0.5; if (Math.abs(px - path.x) < 1.5) continue; for (const y of [0.22, 0.52]) k.add(k.pick(['rock0', 'rock1', 'rock2']), 'stone', [px + k.between(-0.1, 0.1), y, 14.8 + k.between(-0.08, 0.08)], [k.between(0.62, 0.86), 0.44, k.between(0.5, 0.66)], { ry: k.between(-0.4, 0.4), line: 'none' }); }
  k.backdrop('city');
  tree(k, 'maple', -13.4, 6.6, 11.5); tree(k, 'maple', 17, 5.6, 9); tree(k, 'birch', 15.4, -4, 9.6); tree(k, 'birch', 16.8, -5.4, 10.6); tree(k, 'maple', -14.6, -5, 12.5); tree(k, 'spruce', 14.6, -9, 14);
  grove(k, { x: 0, z: -18, w: 66, d: 16 }, 28, [11, 17], ['maple', 'maple', 'spruce', 'birch'], [], 3.4); grove(k, { x: 36, z: 0, w: 26, d: 34 }, 13, [9, 15], ['maple', 'birch', 'spruce'], [], 4); grove(k, { x: -36, z: 0, w: 26, d: 34 }, 13, [9, 15], ['maple', 'birch', 'spruce'], [], 4);
}
