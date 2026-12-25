import { frontDoor, gableShape, partition, wall } from '../carpentry.ts';
import { deck, flags, grove, lawn, meadow, shrub, steps, tree, tuft, type Area } from '../garden.ts';
import { Kit, span } from '../kit.ts';
import { gable } from '../roofing.ts';
import type { Point } from '../types.ts';
import { bathroom, bed, island, kitchen, lounger, lowTable, pendant, rug, shelves, sofa, table } from './furniture.ts';
import { finish, floor, stair } from './rooms.ts';

const Y0 = 1.3, Y1 = 4.35, HALF = 5.2, LOW = 1.5, HIGH = 8.7, LONG = 11, FRONT = LONG / 2;
/** Outline of the glass gable, set back under the roof. */
const GABLE: Point[] = gableShape(HALF * 2, LOW, HIGH);

/** Mountain chalet: a steep roof almost to the ground and a gable of glass towards the valley. */
export function summit() {
  const k = new Kit(67, [Y0, Y1, Y1 + 2.6]);
  shell(k); rooms(k); site(k);
  return k.build('summit', 2, Y0 + HIGH + 2, { azimuth: 0.5, elevation: -0.02, distance: 34, height: 4.6 }, {
    room: { base: Y0, height: 3, width: 4 }, inside: [[0, 0, HALF, LONG / 2, Y0 + LOW - 0.05, (HIGH - LOW) / HALF, Y0 - 0.02]],
  });
}

function shell(k: Kit) {
  // A stone base that takes up the slope.
  k.begin('F-BASE', 'foundation', -1, 'base').box('concrete', [0, -0.2, 0], [HALF * 2 - 0.3, 2.4, LONG - 0.3]).box('concrete', [0, -1.5, 0], [HALF * 2 + 0.5, 0.3, LONG + 0.5]);
  k.begin('PLINTH', 'walls', 0, 'skin', 0);
  for (const [x, z, side, length] of [[0, FRONT, 'front', HALF * 2], [0, -FRONT, 'back', HALF * 2], [HALF, 0, 'right', LONG], [-HALF, 0, 'left', LONG]] as const) k.face(x, z, side, length).box('fieldstone', 0, Y0 / 2 - 0.06, 0.06, [length + 0.36, Y0 + 0.08, 0.3], { line: 'edges' });
  floor(k, 'LOW', 0, 0, 0, HALF * 2, LONG, Y0, 'x');
  floor(k, 'HIGH', 1, 0, -2.3, 7.7, LONG - 4.6, Y1, 'x');
  for (const s of ['left', 'right'] as const) wall(k, { id: `SIDE-${s.toUpperCase()}`, level: 0, side: s, x: s === 'left' ? -HALF : HALF, z: 0, length: LONG, y: Y0, shape: LOW, material: 'charcoal', cladding: 'boards', corners: false });

  // Heavy frames every 2.75 m carry the roof; those in front stay in sight.
  k.begin('T-FRAME', 'structure', 0, 'frame');
  for (let i = 0; i <= 4; i++) {
    const z = -FRONT + 0.14 + (i * (LONG - 0.28)) / 4;
    for (const s of [-1, 1]) { k.strut('pine', [s * (HALF - 0.12), Y0 + LOW - 0.1, z], [0, Y0 + HIGH - 0.24, z], 0.2, { line: 'edges' }); k.box('pine', [s * (HALF - 0.14), Y0 + LOW / 2, z], [0.2, LOW, 0.2]); }
    const y = Y0 + 5.9, half = (HALF * (HIGH - 5.9)) / (HIGH - LOW);
    k.box('pine', [0, y, z], [half * 2, 0.2, 0.14]);
  }

  // Glass gable: posts, one beam at the upper floor, and panes cut to the slope.
  const f = k.face(0, FRONT - 0.5, 'front', HALF * 2), posts = [-4.4, -2.75, -1.05, 1.05, 2.75, 4.4], beam = 3.02;
  k.begin('G-GABLE', 'glazing', 0, 'skin');
  const edge = (u: number) => span(GABLE, u)?.[1] ?? LOW, inset = 0.16;
  for (const u of posts) f.box('pine', u, Y0 + (edge(u) - inset) / 2, 0, [0.16, edge(u) - inset, 0.2], { line: 'axis' });
  f.box('pine', 0, Y0 + beam, 0, [2 * ((HALF * (HIGH - beam)) / (HIGH - LOW)) - 0.3, 0.26, 0.22]).box('pine', 0, Y0 + 5.75, 0, [2 * ((HALF * (HIGH - 5.75)) / (HIGH - LOW)) - 0.3, 0.2, 0.2]);
  const all = [-HALF + 0.12, ...posts, HALF - 0.12];
  for (let i = 0; i < all.length - 1; i++) for (const [lo, hi] of [[0.06, beam - 0.13], [beam + 0.13, 5.65], [5.85, HIGH]]) {
    const a = all[i] + 0.08, b = all[i + 1] - 0.08, tops = [a, b].map((u) => Math.min(hi, edge(u) - inset)), peak = a < 0 && b > 0 && HIGH - inset < hi ? [[0, HIGH - inset - 0.1] as Point] : [];
    if (i === 3 && lo < 1) continue;
    if (Math.max(...tops) - lo < 0.12) continue;
    // Below the slope a pane loses its low corner.
    const at = (h: number) => HALF - ((h - LOW + inset) * HALF) / (HIGH - LOW), left = tops[0] < lo ? -at(lo) : a, right = tops[1] < lo ? at(lo) : b, top: Point[] = [];
    if (tops[1] >= hi && b > 0 && edge(b) - inset < hi + 0.001) top.push([b, hi]);
    top.push([right, Math.max(lo, tops[1])]);
    if (tops[1] < hi && tops[0] >= hi) top.push([at(hi), hi]);
    top.push(...peak);
    if (tops[0] < hi && tops[1] >= hi) top.push([-at(hi), hi]);
    top.push([left, Math.max(lo, tops[0])]);
    const pane: Point[] = [[left, lo], [right, lo], ...top].filter(([u, v], j, list) => j === 0 || Math.hypot(u - list[j - 1][0], v - list[j - 1][1]) > 0.02) as Point[];
    f.panel('glass', pane, [], 0.02, Y0, 0, { line: 'none' });
    pane.forEach(([u1, v1], j) => { const [u2, v2] = pane[(j + 1) % pane.length]; if (Math.hypot(u2 - u1, v2 - v1) > 0.02) k.strut('graphite', f.place(u1, Y0 + v1, 0.01), f.place(u2, Y0 + v2, 0.01), 0.055, { line: 'axis', nz: 1, order: 0.5 }); });
  }
  k.begin('D-GABLE', 'door', 0, 'skin');
  f.window(0, Y0 + 0.06, 1.92, beam - 0.2, 0.02, { bars: 1 });

  const back = wall(k, { id: 'BACK', level: 0, side: 'back', x: 0, z: -FRONT, length: HALF * 2, y: Y0, shape: GABLE, material: 'cedar', cladding: 'boards', corners: false, trim: 'graphite', openings: [{ u: 0.9, sill: 0.02, w: 1.1, h: 2.3, kind: 'void' }, { u: -1.8, sill: 1, w: 1.6, h: 1.2, bars: 1 }, { u: 0, sill: 3.9, w: 1.9, h: 1.4, bars: 1 }] });
  frontDoor(k, back, 'D-ENTRANCE', 0, 0.9, Y0 + 0.02, 1.06, 2.26, 0.03, 'blue');
  gable(k, { id: 'MAIN', level: 1, x: 0, z: -0.2, axis: 'z', length: LONG - 0.4, section: [[-HALF, Y0 + LOW], [0, Y0 + HIGH], [HALF, Y0 + LOW]], eave: 0.55, verge: [0.4, 2.25], covering: 'seam', soffit: 'cedar', gutter: null, skylights: [{ slope: 1, along: -0.6, up: 0.42, w: 0.95, h: 1.4 }, { slope: 1, along: -2.4, up: 0.42, w: 0.95, h: 1.4 }, { slope: 0, along: -0.6, up: 0.42, w: 0.95, h: 1.4 }] });
  // Chimney of field stone beside the living room.
  k.begin('CHIMNEY', 'structure', 0, 'skin', 0).box('fieldstone', [HALF - 1.5, 5.4, -1.6], [1.15, 10.8, 1.3], { line: 'edges' }).box('limestone', [HALF - 1.5, 10.86, -1.6], [1.35, 0.14, 1.5]).cylinder('graphite', [HALF - 1.5, 11.1, -1.6], [0.3, 0.4, 0.3]);
}

function rooms(k: Kit) {
  stair(k, 'ST-0', 0, -3.1, 0.9, 1, Y0, Y1);
  k.begin('FO-0', 'fitout', 0, 'life');
  finish(k, 0, 0, HALF * 2, LONG, Y0, null, 'oak');
  rug(k, 0.4, Y0, 2.6, 4, 3); sofa(k, 2.7, Y0, 2.8, -Math.PI / 2, 2.6, 'linen'); sofa(k, 0.2, Y0, 1, 0, 2.2); lowTable(k, 0.4, Y0, 2.7, 1.3, 0.8);
  k.box('graphite', [HALF - 1.5, Y0 + 0.7, -0.93], [0.9, 0.62, 0.06], { line: 'none' });
  table(k, -2.2, Y0, 3, 1.1, 2.2, 1, 'oak', true); kitchen(k, -1.7, Y0, -4.95, 0, 3.4, { fit: 'cooker' }); island(k, -1.4, Y0, -3, 0, 2.4, 3); shelves(k, 1.6, Y0, -2.2, 0, 1.6, 2.2);
  partition(k, 'z', 1.95, -3.9, 2.9, Y0, 2.7, [0.4]); bathroom(k, 3.3, Y0, -4.1, 0);
  pendant(k, 0.4, Y0 + 5.7, 2.6, 2.3, 0.62);
  k.begin('FO-1', 'fitout', 1, 'life');
  finish(k, 0, -2.3, 7.7, LONG - 4.6, Y1, null, 'oak');
  const under: Point[] = [[-3.35, 0], [3.35, 0], [3.35, 0.75], [0.6, 4.7], [-0.6, 4.7], [-3.35, 0.75]];
  partition(k, 'x', 0, -0.7, 6.7, Y1, under, [1.4]);
  bed(k, -0.4, Y1, -3.7, 0, 1.7); rug(k, -0.4, Y1, -2.6, 2.8, 2);
  k.begin('B-LOFT', 'balustrade', 1, 'life').face(0, 0.72, 'front', 7).guard(0, Y1, 6.6, 0);
  k.lamps.push([0.4, Y0 + 3.2, 2.6], [-1.4, Y0 + 2.2, -3], [0, Y1 + 2, -3]);
}

function site(k: Kit) {
  const terrace: Area = { x: 0, z: FRONT + 2.5, w: 12.4, d: 5.6 }, house: Area = { x: 0, z: 0, w: 11.4, d: 12 }, path: Area = { x: -1, z: 15, w: 1.6, d: 8 };
  k.begin('SITE', 'site', 0, 'city', 0);
  k.box('fieldstone', [0, 0.5, FRONT + 2.4], [11.6, 1.3, 5.1], { line: 'none' });
  deck(k, terrace, Y0 - 0.03, 'x'); steps(k, -1, terrace.z + terrace.d / 2, 2.8, 0.1, Y0 - 0.03, 'front', 'limestone', 0.34); flags(k, path, 0.13, [1.1, 0.7], 'stone', 0.05);
  steps(k, -0.9, -FRONT - 0.2, 2, 0.1, Y0, 'back', 'limestone');
  for (const [x, z, side, w] of [[-6.15, terrace.z, 'left', 5.5], [6.15, terrace.z, 'right', 5.5], [-4.35, terrace.z + 2.75, 'front', 3.6], [3.35, terrace.z + 2.75, 'front', 5.6]] as const) k.face(x, z, side, w).guard(0, Y0 - 0.02, w, 0);
  k.begin('TERRACE', 'fitout', 0, 'life'); lounger(k, 3.6, Y0, 8.6, 0.25); lounger(k, 4.8, Y0, 8.6, 0.2); table(k, -3.4, Y0, 8, 2.1, 0.95, 2, 'cedar');
  k.begin('GARDEN', 'planting', 0, 'city', 0.1);
  lawn(k, { x: 0, z: 0, w: 84, d: 62 }, [terrace, house, path], 0.1, { x: 0, z: 9, w: 30, d: 14 });
  meadow(k, { x: 0, z: 13, w: 34, d: 12 }, [terrace, path, house], 0.1, [0.5, 1.2], 0.75); meadow(k, { x: -14, z: 2, w: 12, d: 12 }, [], 0.1, [0.6, 1.3], 0.8); meadow(k, { x: 14, z: 2, w: 12, d: 12 }, [], 0.1, [0.6, 1.3], 0.8);
  for (let i = 0; i < 26; i++) { const s = 0.4 + 1.7 * k.random() ** 2, side = k.random() < 0.5 ? -1 : 1, x = side * k.between(6.6, 15), z = k.between(-2, 17); k.add(k.pick(['rock0', 'rock1', 'rock2']), 'stone', [x, s * 0.16, z], [s * 1.3, s * 0.8, s], { ry: k.random() * 6.28, line: 'none' }); if (i % 2) { tuft(k, x + s * 0.8, z + 0.2, 0.8); shrub(k, x - s * 0.8, z + 0.3, 0.7, 0.55); } }
  for (const x of [-5.2, -3.8, 1.6, 3, 4.6]) shrub(k, x, 11.3 + k.random() * 0.4, k.between(0.7, 1.1), k.between(0.6, 0.9));

  k.backdrop('city');
  tree(k, 'spruce', -9.4, -3.6, 15); tree(k, 'spruce', -11.8, -0.4, 12); tree(k, 'spruce', 9.8, -4.4, 16.5); tree(k, 'spruce', 12.6, -1.6, 13); tree(k, 'birch', 10.6, 2.6, 8.5); tree(k, 'spruce', -14.6, 5, 10); tree(k, 'birch', -10.4, 4.4, 8); tree(k, 'spruce', 16.4, 5.6, 11); tree(k, 'spruce', -7.6, -8.4, 17);
  grove(k, { x: 0, z: -18, w: 60, d: 18 }, 34, [12, 19], ['spruce', 'spruce', 'spruce', 'birch'], [], 2.8);
  grove(k, { x: 32, z: 0, w: 26, d: 34 }, 17, [10, 17], ['spruce', 'spruce', 'birch'], [], 3.4); grove(k, { x: -32, z: 0, w: 26, d: 34 }, 17, [10, 17], ['spruce', 'spruce', 'birch'], [], 3.4);
}
