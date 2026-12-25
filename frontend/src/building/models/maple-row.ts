import { frontDoor, partition, wall, type Opening } from '../carpentry.ts';
import { fence, flags, grove, hedge, hydrangea, lawn, shrub, steps, street, tree, tuft, type Area } from '../garden.ts';
import { Kit, rect } from '../kit.ts';
import { flat, gable } from '../roofing.ts';
import type { MaterialName } from '../types.ts';
import { bathroom, bed, island, kitchen, lowTable, rug, sofa, table, wardrobe } from './furniture.ts';
import { finish, floor, stair } from './rooms.ts';

const W = 6.2, D = 10.6, Y0 = 1.05, Y1 = 4.35, Y2 = 7.45, TOP = 8.05, FRONT = D / 2;
/** Five homes side by side: each has its own brick, and either a bay or a gable of its own. */
const HOMES: { brick: MaterialName; trim: MaterialName; door: MaterialName; bay: boolean }[] = [
  { brick: 'redBrick', trim: 'trim', door: 'blue', bay: true }, { brick: 'brick', trim: 'graphite', door: 'charcoal', bay: false }, { brick: 'redBrick', trim: 'trim', door: 'graphite', bay: true },
  { brick: 'limestone', trim: 'graphite', door: 'blue', bay: false }, { brick: 'redBrick', trim: 'trim', door: 'charcoal', bay: true },
];
const middle = (i: number) => (i - 2) * W;

/** Row of brick townhouses on a street with maple trees. */
export function mapleRow() {
  const k = new Kit(53, [Y0, Y1, Y2]);
  HOMES.forEach((_, i) => home(k, i));
  ends(k); roof(k); site(k);
  return k.build('maple-row', 2, 12.4, { azimuth: -0.5, elevation: 0.0, distance: 40, height: 4.6, sun: 0.5 }, {
    room: { base: Y0, height: 3.2, width: W }, inside: [[0, 0, (W * 5) / 2, FRONT, TOP]],
  });
}

function home(k: Kit, i: number) {
  const { brick, trim, door, bay } = HOMES[i], x = middle(i), id = String(i + 1), h0 = Y1 - Y0, h1 = TOP - Y1, side = i % 2 ? -1 : 1, look = { material: brick, skin: 0.18, frame: trim } as const;
  const sash = (u: number, w: number, extra: Partial<Opening> = {}): Opening => ({ u, sill: 0.62, w, h: 2.05, bars: w > 1.3 ? 1 : 0, transom: 1.45, curtain: true, ...extra });
  k.begin(`F-${id}`, 'foundation', -1, 'base').box('concrete', [x, -0.2, 0], [W - 0.04, 2.2, D - 0.1]).box('concrete', [x, -1.42, 0], [W, 0.28, D + 0.7]);
  floor(k, `${id}-0`, 0, x, 0, W, D, Y0, 'x'); floor(k, `${id}-1`, 1, x, 0, W, D, Y1, 'x'); floor(k, `${id}-2`, 2, x, 0, W, D, Y2, 'x');
  // Street side: door on one side, the living room on the other.
  const at = -side * 1.75, room = side * 1.05;
  const f = wall(k, { ...look, id: `${id}-0-FRONT`, level: 0, side: 'front', x, z: FRONT, length: W, y: Y0, shape: h0, openings: [{ u: at, sill: 0.02, w: 1.16, h: 2.75, kind: 'void' }, bay ? { u: room, sill: 0.3, w: 2.5, h: 2.45, kind: 'void' } : sash(room, 2.3, { sill: 0.45, h: 2.25, bars: 1 })] });
  frontDoor(k, f, `D-${id}`, 0, at, Y0 + 0.02, 1.1, 2.2, 0.03, door, side as 1 | -1);
  f.window(at, Y0 + 2.26, 1.12, 0.46, 0.03, { bars: 0, frame: trim }).box('limestone', at, Y0 + 2.92, 0.19, [1.6, 0.26, 0.05], { line: 'edges' });
  // Little roof over the door.
  f.box(trim === 'trim' ? 'zinc' : 'graphite', at, Y0 + 3.16, 0.62, [1.9, 0.09, 1], { line: 'edges' });
  for (const s of [-1, 1]) k.strut('graphite', f.place(at + s * 0.8, Y0 + 2.6, 0.2), f.place(at + s * 0.8, Y0 + 3.1, 0.95), 0.05, { line: 'none', nz: 1 });
  f.box('graphite', at + side * 0.82, Y0 + 1.95, 0.27, [0.12, 0.3, 0.12], { line: 'none' }).box('lamp', at + side * 0.82, Y0 + 1.78, 0.27, [0.08, 0.02, 0.08], { line: 'none' });
  wall(k, { ...look, id: `${id}-1-FRONT`, level: 1, side: 'front', x, z: FRONT, length: W, y: Y1, shape: h1, openings: bay ? [sash(at, 0.95), { u: room, sill: 0.3, w: 2.5, h: 2.3, kind: 'void' }] : [sash(-1.95, 0.95), sash(0, 0.95), sash(1.95, 0.95)] });
  if (bay) bayWindow(k, id, x + room, trim);
  // Courses of limestone tie the fronts together.
  const stone = k.begin(`T-${id}`, 'walls', 1, 'skin').face(x, FRONT, 'front', W);
  for (const [y, tall, out] of [[Y1 - 0.12, 0.2, 0.2], [TOP - 0.14, 0.16, 0.22], [TOP + 0.02, 0.18, 0.28], [TOP + 0.16, 0.1, 0.36]]) if (bay && y < TOP - 0.5) for (const [u, w] of [[(-W / 2 + room - 1.35) / 2, room - 1.35 + W / 2], [(W / 2 + room + 1.35) / 2, W / 2 - room - 1.35]]) stone.box('limestone', u, y, out / 2 + 0.1, [w, tall, out], { line: 'top' }); else stone.box('limestone', 0, y, out / 2 + 0.1, [W, tall, out], { line: 'top' });
  for (let j = 0; j < 13; j++) stone.box('limestone', -W / 2 + 0.25 + j * 0.475, TOP - 0.02, 0.28, [0.13, 0.16, 0.16], { line: 'none' });
  k.begin(`PLINTH-${id}`, 'walls', 0, 'skin', 0).face(x, FRONT, 'front', W).box('limestone', 0, Y0 / 2, 0.12, [W, Y0 + 0.08, 0.26], { line: 'top' }).box('pane', room, 0.58, 0.26, [1.1, 0.42, 0.02], { line: 'edges' });
  // Garden side.
  for (const [l, y, h] of [[0, Y0, h0], [1, Y1, h1]] as const) wall(k, { ...look, id: `${id}-${l}-BACK`, level: l, side: 'back', x, z: -FRONT, length: W, y, shape: h, openings: l ? [sash(-1.5, 1.5), sash(1.5, 1.5)] : [{ u: 0, sill: 0.04, w: 4.2, h: 2.5, bars: 2, kind: 'door' }] });
  rooms(k, i, x, side);
}

/** Bay that rises through both floors, glazed on three sides. */
function bayWindow(k: Kit, id: string, x: number, trim: MaterialName) {
  const w = 2.5, out = 0.75, z = FRONT + 0.18;
  for (const [l, y, sill, h] of [[0, Y0, 0.3, 2.45], [1, Y1, 0.3, 2.3]] as const) {
    k.begin(`BAY-${id}-${l}`, 'glazing', l, 'skin');
    const f = k.face(x, z + out, 'front', w), left = k.face(x - w / 2, z + out / 2, 'left', out), right = k.face(x + w / 2, z + out / 2, 'right', out);
    f.window(0, y + sill, w - 0.16, h, -0.05, { bars: 2, transom: 1.75, frame: trim }); for (const s of [left, right]) s.window(0, y + sill, out - 0.06, h, -0.05, { bars: 0, transom: 1.75, frame: trim });
    f.box('limestone', 0, y + sill / 2 - 0.1, -out / 2, [w + 0.06, sill + 0.24, out + 0.1], { line: 'edges' }).box('limestone', 0, y + sill + h + 0.14, -out / 2 + 0.02, [w + 0.12, 0.28, out + 0.16], { line: 'edges' });
    for (const s of [-1, 1]) f.box(trim, s * (w / 2 - 0.05), y + sill + h / 2, -0.05, [0.12, h, 0.12], { line: 'none' });
    if (l) f.box('zinc', 0, y + sill + h + 0.32, -out / 2 + 0.02, [w + 0.2, 0.07, out + 0.22], { line: 'edges' }); else f.box('limestone', 0, y + sill + h + 0.42, -out / 2, [w + 0.04, 0.34, out + 0.08], { line: 'none' });
  }
  k.begin(`BAY-${id}-F`, 'foundation', 0, 'base', 0).box('limestone', [x, 0.5, z + out / 2], [w - 0.06, 1.1, out - 0.04]);
}

function ends(k: Kit) {
  for (const [s, side, brick] of [[-1, 'left', HOMES[0].brick], [1, 'right', HOMES[4].brick]] as const) for (const [l, y, h] of [[0, Y0, Y1 - Y0], [1, Y1, TOP - Y1 + 0.2]] as const)
    wall(k, { id: `END-${side.toUpperCase()}-${l}`, level: l, side, x: (s * W * 5) / 2, z: 0, length: D, y, shape: h, material: brick, skin: 0.18, frame: 'trim', openings: [{ u: s * -2.6, sill: 0.8, w: 1.1, h: 1.8, bars: 0, transom: 1.3 }, { u: s * 1.8, sill: 0.8, w: 1.1, h: 1.8, bars: 0, transom: 1.3 }] });
  // Fire walls between the homes, seen above the roof.
  for (let i = 0; i <= 5; i++) { const x = (i - 2.5) * W; k.begin(`P-${i}`, 'walls', 2, 'skin', TOP).box('redBrick', [x, TOP + 0.45, -0.5], [0.3, 1.1, D - 1.4], { nx: 0 }).box('limestone', [x, TOP + 1.03, -0.5], [0.4, 0.08, D - 1.3]); }
}

function roof(k: Kit) {
  HOMES.forEach(({ bay }, i) => {
    const x = middle(i), id = String(i + 1);
    if (bay) {
      // Slate slope to the street with a gabled dormer.
      const deep = 3.4, rise = 2.5, z = FRONT + 0.15;
      k.begin(`M-${id}`, 'roof', 2, 'skin', TOP);
      const f = k.face(x, z - 0.55, 'front', W), lean = Math.atan2(1.05, rise), q: [number, number, number, number] = [Math.sin(-lean / 2), 0, 0, Math.cos(lean / 2)], u = (i % 2 ? -1 : 1) * 0;
      f.box('slate', 0, TOP + 0.2 + rise / 2, 0, [W - 0.32, Math.hypot(1.05, rise), 0.12], { quaternion: q, line: 'edges' }).box('zinc', 0, TOP + rise + 0.24, -0.55, [W - 0.3, 0.12, 0.3], { line: 'edges' });
      k.box('plywood', [x, TOP + rise + 0.1, z - 1.1 - deep / 2], [W - 0.34, 0.06, deep], { line: 'none' }).box('zinc', [x, TOP + rise + 0.15, z - 1.1 - deep / 2], [W - 0.34, 0.04, deep], { line: 'none' }).box('slate', [x, TOP + 0.15 + rise / 2, z - 1.1 - deep], [W - 0.34, rise, 0.1]);
      for (const s of [-1, 1]) k.add(k.panel({ points: [[-1.05, 0], [deep, 0], [deep, rise], [0, rise]], holes: [], depth: 0.1 }), 'redBrick', [x + s * (W / 2 - 0.16) + 0.05, TOP + 0.2, z - 1.05], [1, 1, 1], { ry: Math.PI / 2, line: 'edges' });
      const w = 1.9, y = TOP + 0.55, face = z - 0.2;
      wall(k, { id: `DORMER-${id}`, level: 2, side: 'front', x: x + u, z: face, length: w, y, shape: [[-w / 2, 0], [w / 2, 0], [w / 2, 1.45], [0, 2.15], [-w / 2, 1.45]], material: 'siding', skin: 0.05, trim: 'trim', frame: 'trim', corners: false, studs: false, openings: [{ u: 0, sill: 0.25, w: 1.15, h: 1.2, bars: 1, rows: 1, trim: 'trim' }] });
      for (const s of ['left', 'right'] as const) wall(k, { id: `DORMER-${id}-${s.toUpperCase()}`, level: 2, side: s, x: x + (s === 'left' ? -w / 2 : w / 2), z: face - 0.75, length: 1.5, y, shape: 1.45, material: 'slate', skin: 0.05, studs: false });
      gable(k, { id: `DORMER-${id}`, level: 2, x: x + u, z: face - 0.9, axis: 'z', length: 1.8, section: [[-w / 2, y + 1.35], [0, y + 2.05], [w / 2, y + 1.35]], eave: 0.16, verge: [0, 0.2], covering: 'slate', edge: 'trim', soffit: 'trim', gutter: null, rafters: false, lining: false });
    }
    flat(k, id, 2, x, bay ? -2.6 : -0.15, W - 0.34, bay ? 5.2 : D - 0.3, TOP - 0.25, { deep: 0.34, along: 'x', edge: 'zinc' });
    if (!bay) k.begin(`A-${id}`, 'roof', 2, 'skin', TOP).face(x, FRONT, 'front', W).box(HOMES[i].brick, 0, TOP + 0.55, 0.02, [W - 0.02, 0.72, 0.3], { line: 'edges' }).box('limestone', 0, TOP + 0.95, 0.02, [W, 0.1, 0.42], { line: 'edges' });
    k.begin(`V-${id}`, 'ventilation', 2, 'skin', TOP).box('zinc', [x + 1.2, TOP + 0.5, -3], [0.9, 0.7, 0.9]).cylinder('zinc', [x - 1.6, TOP + 0.5, -2.2], [0.24, 0.9, 0.24]);
  });
  for (const i of [1, 4]) k.begin(`CHIMNEY-${i}`, 'structure', 2, 'skin', TOP).box('redBrick', [(i - 2.5) * W, TOP + 1.9, -1.4], [0.7, 3.2, 1.7]).box('limestone', [(i - 2.5) * W, TOP + 3.54, -1.4], [0.86, 0.12, 1.86]).cylinder('redBrick', [(i - 2.5) * W, TOP + 3.8, -1.8], [0.26, 0.44, 0.26]).cylinder('redBrick', [(i - 2.5) * W, TOP + 3.8, -1], [0.26, 0.44, 0.26]);
}

function rooms(k: Kit, i: number, x: number, side: number) {
  const id = String(i + 1), a = -side;
  // The wall it shares with the house before it.
  if (i) k.begin(`WALL-${id}`, 'walls', 0, 'life');
  if (i) for (const [y, h] of [[Y0, Y1 - Y0 - 0.33], [Y1, TOP - Y1]]) k.face(x - W / 2, 0, 'right', D - 0.5).panel('plaster', rect(0, 0, D - 0.5, h), [], 0.2, y, -0.1, { line: 'none' });
  stair(k, `ST-${id}`, 0, x + a * 2.35, 1.6, 0.95, Y0, Y1);
  k.begin(`FO-${id}-0`, 'fitout', 0, 'life');
  finish(k, x, 0, W, D, Y0, 2.95, 'oak');
  rug(k, x + side * 0.7, Y0, 3.2, 2.6, 2.4); sofa(k, x + side * 2.3, Y0, 3, -side * Math.PI / 2, 2.2, i % 2 ? 'linen' : 'wool'); lowTable(k, x + side * 0.8, Y0, 3.1, 0.7, 1.1); table(k, x + side * 0.6, Y0, 0, 1, 1.9, 1, 'oak', true); island(k, x + side * 0.7, Y0, -2.4, 0, 2.2, 2); kitchen(k, x + side * 2.6, Y0, -3.6, -side * Math.PI / 2, 2.8, { fit: 'sink' });
  k.begin(`FO-${id}-1`, 'fitout', 1, 'life');
  finish(k, x, 0, W, D, Y1, 2.8, 'oak');
  partition(k, 'x', x, 0.9, W - 0.4, Y1, 2.8, [side * 0.4]); partition(k, 'x', x, -1.6, W - 0.4, Y1, 2.8, [side * 0.4]);
  bed(k, x + side * 0.7, Y1, 2.7, 0, 1.65, i % 2 ? 'wool' : 'carpet'); wardrobe(k, x + side * 2.55, Y1, 3, -side * Math.PI / 2, 2.4); bed(k, x + side * 0.8, Y1, -3.6, Math.PI, 1.4); bathroom(k, x + side * 1.5, Y1, -0.3, 0);
  if (i < 5) k.lamps.push([x + side * 0.7, Y0 + 2.3, 3]);
}

function site(k: Kit) {
  k.begin('SITE', 'site', 0, 'city', 0);
  const keep: Area[] = [{ x: 0, z: 0, w: W * 5 + 0.5, d: D + 0.6 }];
  HOMES.forEach(({ bay }, i) => {
    const x = middle(i), side = i % 2 ? -1 : 1, door = x - side * 1.75, room = x + side * 1.05, z = FRONT + 0.2;
    // Landing, steps with an iron rail, and a path to the pavement.
    k.box('limestone', [door, Y0 / 2, z + 0.65], [1.7, Y0 + 0.02, 1.3], { line: 'edges' }); steps(k, door, z + 1.3, 1.7, 0.1, Y0 - 0.02, 'front', 'limestone', 0.3);
    for (const s of [-1, 1]) {
      const px = door + s * 0.8, foot = z + 1.3 + 1.75, run = (t: number, up: number): [number, number, number] => [px, Y0 + up - (Y0 - 0.1) * t, z + 1.3 + 1.7 * t];
      for (const up of [0.9, 0.12]) { k.strut('graphite', [px, Y0 + up, z + 0.1], [px, Y0 + up, z + 1.3], 0.04, { line: 'none' }); k.strut('graphite', run(0, up), run(1, up), 0.04, { line: 'none' }); }
      for (let j = 0; j <= 9; j++) k.box('graphite', [px, Y0 + 0.51, z + 0.1 + j * 0.133], [0.018, 0.78, 0.018], { line: 'none' });
      for (let j = 1; j <= 13; j++) { const p = run(j / 13, 0.51); k.box('graphite', p, [0.018, 0.78, 0.018], { line: 'none' }); }
      k.box('graphite', [px, 0.62, foot], [0.07, 1.1, 0.07], { line: 'none' });
    }
    const path: Area = { x: door, z: 10.6, w: 1.5, d: 4.2 };
    flags(k, path, 0.14, [0.5, 0.5], 'paving', 0.01); keep.push(path, { x: door, z: z + 1.6, w: 1.8, d: 3.4 });
    const bed_: Area = { x: room, z: bay ? 7.9 : 7, w: 3, d: bay ? 2.4 : 2.6 };
    k.box('mulch', [bed_.x, 0.06, bed_.z], [bed_.w, 0.14, bed_.d], { line: 'none' }); keep.push(bed_);
    for (let j = 0; j < 4; j++) { const px = room - 1.1 + j * 0.74; if (j % 2) hydrangea(k, px, bed_.z - 0.3, 0.85, 0.85); else shrub(k, px, bed_.z - 0.3, 0.85, 0.75); tuft(k, px + 0.2, bed_.z + 0.75, 0.6); }
    hedge(k, room, 12, 3.4, 0.75, 0.5); keep.push({ x: room, z: 12, w: 3.4, d: 0.5 });
  });
  k.begin('GARDEN', 'planting', 0, 'city', 0.1);
  lawn(k, { x: 0, z: -4, w: 84, d: 33.6 }, keep, 0.1, { x: 0, z: 9, w: 40, d: 8 });
  street(k, 12.8);
  for (let i = 0; i <= 5; i++) fence(k, (i - 2.5) * W, -10.4, 9.4, 1.7, 'z'); fence(k, 0, -15.2, W * 5, 1.7, 'x');
  k.backdrop('city');
  for (const [i, x] of [-20.6, -23.8, 20.4, 24.6].entries()) tree(k, 'maple', x, i % 2 ? 3.6 : 9.2, k.between(7.6, 9.6));
  for (const x of [-12, -6, 1, 6.5, 12.6]) tree(k, k.pick(['maple', 'birch']), x, -13 + k.random() * 2, k.between(6, 8.5));
  grove(k, { x: 0, z: -24, w: 72, d: 12 }, 26, [10, 16], ['maple', 'maple', 'spruce'], [], 3.2); grove(k, { x: 35, z: -4, w: 24, d: 26 }, 12, [9, 14], ['maple', 'birch', 'spruce'], [], 3.6); grove(k, { x: -35, z: -4, w: 24, d: 26 }, 12, [9, 14], ['maple', 'birch', 'spruce'], [], 3.6);
}
