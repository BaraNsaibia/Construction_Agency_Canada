import { frontDoor, garageDoor, partition, wall, type Opening } from '../carpentry.ts';
import { border, deck, fence, flags, grove, hedge, hydrangea, lawn, shrub, steps, street, tree, tuft, type Area } from '../garden.ts';
import { Kit } from '../kit.ts';
import { gable, hip } from '../roofing.ts';
import { bathroom, bed, desk, island, kitchen, lounger, lowTable, pendant, rug, shelves, sofa, table, wardrobe } from './furniture.ts';
import { finish, floor } from './rooms.ts';

const Y0 = 0.55, H = 2.75, TOP = Y0 + H;
const MAIN = { x: 2.6, z: -0.6, w: 15.2, d: 9.6 }, WING = { x: 6.6, z: 5.2, w: 6, d: 2.6 }, GARAGE = { x: -8.2, z: 0.6, w: 6.6, d: 8 };

/** One-storey brick house with a wide hipped roof, a bay to the street and apple trees behind. */
export function orchard() {
  const k = new Kit(31, [Y0]);
  shell(k); rooms(k); site(k);
  return k.build('orchard', 1, 7.2, { azimuth: -0.36, elevation: 0.0, distance: 34, height: 2.9, sun: 0.45 }, {
    room: { base: Y0, height: H, width: 4 },
    inside: [[MAIN.x, MAIN.z, MAIN.w / 2, MAIN.d / 2, TOP], [WING.x, WING.z - 1, WING.w / 2, WING.d / 2 + 1, TOP], [GARAGE.x, GARAGE.z, GARAGE.w / 2, GARAGE.d / 2, TOP - 0.3]],
  });
}

function shell(k: Kit) {
  for (const [name, b] of [['MAIN', MAIN], ['WING', WING], ['GARAGE', GARAGE]] as const) k.begin(`F-${name}`, 'foundation', -1, 'base').box('concrete', [b.x, -0.5, b.z], [b.w - 0.1, 1.5, b.d - 0.1]).box('concrete', [b.x, -1.35, b.z], [b.w + 0.6, 0.28, b.d + 0.6]);
  floor(k, 'MAIN', 0, MAIN.x, MAIN.z, MAIN.w, MAIN.d, Y0, 'z'); floor(k, 'WING', 0, WING.x, WING.z, WING.w, WING.d + 0.3, Y0, 'z');
  const brick = { material: 'redBrick', skin: 0.18, trim: 'trim', frame: 'trim' } as const, sash = (u: number, w = 1.5, extra: Partial<Opening> = {}): Opening => ({ u, sill: 0.8, w, h: 1.6, bars: w > 1.6 ? 2 : 1, rows: 1, curtain: true, ...extra });
  const front = MAIN.z + MAIN.d / 2;
  // The front wall stops where the bay begins.
  const f = wall(k, { ...brick, id: 'MAIN-FRONT', level: 0, side: 'front', x: MAIN.x - 3, z: front, length: 9.2, y: Y0, shape: H, openings: [sash(-2.6, 2.2), { u: 2.2, sill: 0.02, w: 1.1, h: 2.3, kind: 'void' }, sash(3.7, 0.7, { bars: 0, sill: 0.3, h: 2 })] });
  frontDoor(k, f, 'D-ENTRANCE', 0, 2.2, Y0 + 0.02, 1.06, 2.26, 0.05, 'blue');
  wall(k, { ...brick, id: 'MAIN-FRONT-2', level: 0, side: 'front', x: 9.9, z: front, length: 0.6, y: Y0, shape: H });
  wall(k, { ...brick, id: 'MAIN-RIGHT', level: 0, side: 'right', x: MAIN.x + MAIN.w / 2, z: MAIN.z, length: MAIN.d, y: Y0, shape: H, openings: [sash(-2.6), sash(2.4)] });
  wall(k, { ...brick, id: 'MAIN-LEFT', level: 0, side: 'left', x: MAIN.x - MAIN.w / 2, z: MAIN.z, length: MAIN.d, y: Y0, shape: H });
  wall(k, { ...brick, id: 'MAIN-BACK', level: 0, side: 'back', x: MAIN.x, z: MAIN.z - MAIN.d / 2, length: MAIN.w, y: Y0, shape: H, openings: [sash(-5, 1.8), { u: 0.4, sill: 0.04, w: 3.6, h: 2.35, bars: 2, kind: 'door' }, sash(5.4)] });
  wall(k, { ...brick, id: 'WING-FRONT', level: 0, side: 'front', x: WING.x, z: WING.z + WING.d / 2, length: WING.w, y: Y0, shape: H, openings: [sash(0, 3, { sill: 0.5, h: 1.95, bars: 2 })] });
  for (const s of ['left', 'right'] as const) wall(k, { ...brick, id: `WING-${s.toUpperCase()}`, level: 0, side: s, x: WING.x + (s === 'left' ? -1 : 1) * WING.w / 2, z: WING.z, length: WING.d, y: Y0, shape: H });
  k.begin('PLINTH', 'walls', 0, 'skin', 0);
  for (const [x, z, side, length] of [[MAIN.x - 3, front, 'front', 9.2], [WING.x, WING.z + WING.d / 2, 'front', WING.w], [WING.x - WING.w / 2, WING.z, 'left', WING.d], [WING.x + WING.w / 2, WING.z, 'right', WING.d], [MAIN.x + MAIN.w / 2, MAIN.z, 'right', MAIN.d], [MAIN.x, MAIN.z - MAIN.d / 2, 'back', MAIN.w]] as const) k.face(x, z, side, length).box('limestone', 0, Y0 / 2 + 0.02, 0.1, [length + 0.46, Y0 + 0.1, 0.24], { line: 'top' });
  hip(k, { id: 'MAIN', level: 1, x: MAIN.x, z: MAIN.z, w: MAIN.w, d: MAIN.d, eaves: TOP, pitch: 0.52, eave: 0.62, covering: 'shingle', pipes: [[MAIN.x - MAIN.w / 2 + 0.4, front + 0.24, 0.1], [MAIN.x + MAIN.w / 2 + 0.24, MAIN.z - 4, 0.1]] });
  // Gable over the bay, with shingled infill.
  const reach = 5.4, at = WING.z + WING.d / 2 - reach / 2, half = WING.w / 2, rise = 1.95;
  gable(k, { id: 'WING', level: 1, x: WING.x, z: at, axis: 'z', length: reach, section: [[-half, TOP], [0, TOP + rise], [half, TOP]], eave: 0.55, verge: [0, 0.45], covering: 'shingle', edge: 'trim', soffit: 'trim', gutter: 'trim', lining: false, pipes: [{ side: 1, end: 1, to: 0.1 }] });
  wall(k, { id: 'WING-GABLE', level: 1, side: 'front', x: WING.x, z: WING.z + WING.d / 2, length: WING.w, y: TOP, shape: [[-half, 0], [half, 0], [half, 0.05], [0, rise + 0.15], [-half, 0.05]], material: 'siding', cladding: 'lap', corners: false, skin: 0.1, trim: 'trim', frame: 'trim', openings: [{ u: 0, sill: 0.45, w: 0.8, h: 0.7, bars: 1, rows: 1 }], lining: false });
  // Porch roof on white posts beside the bay.
  k.begin('PORCH', 'structure', 0, 'skin', Y0);
  for (const u of [-1, 1.9]) k.box('trim', [MAIN.x - 1.4 + u, Y0 + 1.32, front + 1.5], [0.2, 2.64, 0.2]).box('trim', [MAIN.x - 1.4 + u, Y0 + 0.12, front + 1.5], [0.28, 0.24, 0.28]).box('trim', [MAIN.x - 1.4 + u, Y0 + 2.5, front + 1.5], [0.28, 0.12, 0.28]);
  k.box('trim', [MAIN.x - 0.95, Y0 + 2.68, front + 1.5], [3.4, 0.2, 0.22]);
  gable(k, { id: 'PORCH', level: 1, x: MAIN.x - 0.95, z: front + 0.4, axis: 'z', length: 2.5, section: [[-1.75, TOP], [0, TOP + 1.05], [1.75, TOP]], eave: 0.2, verge: [0, 0.2], covering: 'shingle', edge: 'trim', soffit: 'trim', gutter: null, lining: false, rafters: false });
  k.begin('PORCH-GABLE', 'walls', 1, 'skin', Y0).face(MAIN.x - 0.95, front + 1.52, 'front', 3.4).panel('siding', [[-1.65, 0], [1.65, 0], [0, 0.98]], [], 0.04, TOP + 0.05, 0);

  const g = wall(k, { ...brick, id: 'GARAGE-FRONT', level: 0, side: 'front', x: GARAGE.x, z: GARAGE.z + GARAGE.d / 2, length: GARAGE.w, y: 0.15, shape: TOP - 0.45, openings: [{ u: 0, sill: 0, w: 4.8, h: 2.35, kind: 'void' }] });
  garageDoor(k, g, 'D-GARAGE', 0, 0.16, 4.78, 2.33, 0, 'trim');
  k.begin('G-LINTEL', 'walls', 0, 'skin').face(GARAGE.x, GARAGE.z + GARAGE.d / 2, 'front', GARAGE.w).box('limestone', 0, 2.64, 0.19, [5.2, 0.26, 0.04], { line: 'edges' });
  wall(k, { ...brick, id: 'GARAGE-LEFT', level: 0, side: 'left', x: GARAGE.x - GARAGE.w / 2, z: GARAGE.z, length: GARAGE.d, y: 0.15, shape: TOP - 0.45, openings: [{ u: 0, sill: 1.1, w: 1.6, h: 1, bars: 1 }] });
  wall(k, { ...brick, id: 'GARAGE-RIGHT', level: 0, side: 'right', x: GARAGE.x + GARAGE.w / 2, z: GARAGE.z, length: GARAGE.d, y: 0.15, shape: TOP - 0.45 });
  wall(k, { ...brick, id: 'GARAGE-BACK', level: 0, side: 'back', x: GARAGE.x, z: GARAGE.z - GARAGE.d / 2, length: GARAGE.w, y: 0.15, shape: TOP - 0.45 });
  k.begin('S-GARAGE', 'slab', 0, 'frame').box('concrete', [GARAGE.x, 0.1, GARAGE.z], [GARAGE.w - 0.1, 0.14, GARAGE.d - 0.1]);
  hip(k, { id: 'GARAGE', level: 1, x: GARAGE.x, z: GARAGE.z, w: GARAGE.w, d: GARAGE.d, eaves: TOP - 0.3, pitch: 0.52, eave: 0.55, covering: 'shingle' });
  k.begin('CHIMNEY', 'structure', 1, 'skin', Y0).box('redBrick', [-2.4, 5.4, -2.4], [1.1, 3.4, 0.8]).box('limestone', [-2.4, 7.14, -2.4], [1.26, 0.12, 0.96]).cylinder('graphite', [-2.4, 7.36, -2.4], [0.24, 0.36, 0.24]);
}

function rooms(k: Kit) {
  k.begin('FO-0', 'fitout', 0, 'life');
  finish(k, MAIN.x, MAIN.z, MAIN.w, MAIN.d, Y0, 2.6, 'oak'); finish(k, WING.x, WING.z - 0.1, WING.w, WING.d + 0.4, Y0, 2.6, 'oak');
  rug(k, -2.4, Y0, 1.2, 3.6, 3); sofa(k, -2.4, Y0, 2.8, Math.PI, 2.6); sofa(k, -4.2, Y0, 0.8, Math.PI / 2, 1.9, 'linen'); lowTable(k, -2.4, Y0, 1.2, 1.3, 0.8); shelves(k, -4.9, Y0, -1.6, Math.PI / 2, 1.8, 2.2);
  k.box('redBrick', [-2.4, Y0 + 1.3, -2.4], [1.8, 2.6, 0.8], { line: 'none' }).box('graphite', [-2.4, Y0 + 0.62, -1.98], [0.9, 0.7, 0.05], { line: 'none' });
  partition(k, 'z', 0.4, 2.2, 3.7, Y0, 2.6, [1]); partition(k, 'z', 3.4, 1.5, 5, Y0, 2.6, [-1.2]); partition(k, 'x', 6.7, -1.1, 6.6, Y0, 2.6, [-2.4]); partition(k, 'z', 6.6, -3.2, 4.2, Y0, 2.6, [1.2]);
  table(k, 1.6, Y0, -2.6, 2.4, 1, 3, 'oak', true); pendant(k, 1.6, Y0 + 2.6, -2.6, 0.9, 0.42); island(k, 4.2, Y0, -2.8, Math.PI / 2, 2.2, 2); kitchen(k, 6.2, Y0, -3.2, -Math.PI / 2, 3.6, { fit: 'sink' });
  bed(k, 6.6, Y0, 3.4, Math.PI, 1.8); wardrobe(k, 9.2, Y0, 1.6, -Math.PI / 2, 3); rug(k, 6.6, Y0, 4.4, 2.8, 1.6); bed(k, 8.6, Y0, -4.1, 0, 1.5, 'carpet'); desk(k, 4.4, Y0, 1.2, Math.PI / 2, 1.3); bathroom(k, 1.8, Y0, 1.6, 0);
  k.lamps.push([-2.4, Y0 + 2.1, 1.4], [2.4, Y0 + 2.1, -2.6], [6.6, Y0 + 2.1, 4.4], [1.65, Y0 + 2.3, 5.1]);
}

function site(k: Kit) {
  const front = MAIN.z + MAIN.d / 2, drive: Area = { x: GARAGE.x, z: 9.2, w: 5.6, d: 9.2 }, path: Area = { x: 1.6, z: 9.9, w: 1.5, d: 7.4 }, porch: Area = { x: 1.65, z: front + 0.9, w: 3.6, d: 1.9 }, terrace: Area = { x: 2.6, z: -8, w: 9, d: 4.4 };
  const beds: Area[] = [{ x: 6.6, z: 7.35, w: 6.2, d: 1.3 }, { x: -2.6, z: front + 0.85, w: 4.6, d: 1.2 }, { x: 10.9, z: -0.6, w: 1.1, d: 8 }];
  k.begin('SITE', 'site', 0, 'city', 0);
  k.box('concrete', [porch.x, 0.24, porch.z], [porch.w, 0.56, porch.d], { line: 'none' }).box('limestone', [porch.x, Y0 - 0.05, porch.z], [porch.w + 0.1, 0.08, porch.d + 0.1], { line: 'edges' });
  steps(k, porch.x, porch.z + porch.d / 2, 1.9, 0.12, Y0 - 0.02, 'front', 'limestone'); flags(k, drive, 0.15, [0.4, 0.2], 'paving', 0.007); flags(k, path, 0.15, [0.5, 0.5], 'limestone', 0.012); deck(k, terrace, Y0 - 0.04, 'x');
  table(k, 1, Y0 - 0.02, -8, 2, 1, 2, 'cedar'); lounger(k, 5, Y0 - 0.02, -8, 0.2);
  k.begin('GARDEN', 'planting', 0, 'city', 0.1);
  border(k, beds[0], 'z-'); border(k, beds[1], 'z-'); border(k, beds[2], 'x-');
  for (const z of [8.6, 9.7, 10.8, 11.9]) { hydrangea(k, 0.35, z, 0.6, 0.6); shrub(k, 2.85, z, 0.55, 0.5); }
  tuft(k, -5, 5.8, 0.9);
  lawn(k, { x: 0, z: -6, w: 74, d: 39.6 }, [drive, path, porch, terrace, ...beds, { x: 0, z: 0, w: 23, d: 10.4 }, { x: 6.6, z: 5, w: 6.4, d: 3.6 }], 0.1, { x: 0, z: 4, w: 36, d: 19 });
  street(k, 13.9);
  k.backdrop('city');
  // Apple trees in rows, low and round.
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) tree(k, 'maple', -15 + i * 6 + k.between(-0.3, 0.3), -14 - j * 5 + k.between(-0.3, 0.3), k.between(4.4, 5.4));
  tree(k, 'maple', 14, 8, 7.6); tree(k, 'birch', -14.2, 7.4, 8.6); tree(k, 'birch', -15.6, 6, 7.4);
  fence(k, 16.6, -4, 26, 1.5, 'z'); hedge(k, -16.8, -4, 26, 1.4, 0.9, 'z');
  grove(k, { x: 0, z: -31, w: 70, d: 8 }, 22, [10, 15], ['maple', 'spruce', 'maple'], [], 3.4); grove(k, { x: 32, z: -6, w: 24, d: 30 }, 11, [8, 13], ['maple', 'birch', 'spruce'], [], 4); grove(k, { x: -32, z: -6, w: 24, d: 30 }, 11, [8, 13], ['maple', 'birch', 'spruce'], [], 4);
}
