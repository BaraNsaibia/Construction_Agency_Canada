import { frontDoor, partition, wall, type Opening } from '../carpentry.ts';
import { deck, flags, grove, lawn, meadow, shrub, steps, tree, tuft, type Area } from '../garden.ts';
import { Kit } from '../kit.ts';
import { LAKE_FLOORS, LAKE_ROOF } from '../measures.ts';
import { flat } from '../roofing.ts';
import { bathroom, bed, desk, island, kitchen, lounger, lowTable, pendant, rug, shelves, sofa, spot, table, wardrobe } from './furniture.ts';
import { finish, floor, stair } from './rooms.ts';

const [Y0, Y1, Y2] = LAKE_FLOORS;
/** Ground floor in stone and glass, and the timber storey that reaches out over the terrace. */
const LOW = { x: -1.4, z: -0.6, w: 16, d: 9 }, HIGH = { x: 1.8, z: 0.3, w: 14.4, d: 9.6 }, LAKE = -0.55, SHORE = 12;

/** House by a lake: long, low and open towards the water. */
export function lakeside() {
  const k = new Kit(23, [...LAKE_FLOORS]);
  shell(k); rooms(k); site(k);
  k.water = LAKE;
  return k.build('lakeside', LAKE_ROOF, 7.6, { azimuth: 0.42, elevation: 0.01, distance: 36, height: 3.1 }, {
    room: { base: Y0, height: 3.2, width: 4 },
    inside: [[LOW.x, LOW.z, LOW.w / 2, LOW.d / 2, Y1 - 0.4], [HIGH.x, HIGH.z, HIGH.w / 2, HIGH.d / 2, Y2 - 0.1, 0, Y1 - 0.02]],
  });
}

function shell(k: Kit) {
  k.begin('F-RAFT', 'foundation', -1, 'base').box('concrete', [LOW.x, -0.35, LOW.z], [LOW.w - 0.1, 1.2, LOW.d - 0.1]).box('concrete', [LOW.x, -1.1, LOW.z], [LOW.w + 0.8, 0.3, LOW.d + 0.8]);
  // Ground floor: stone at the ends, glass towards the lake.
  floor(k, 'LOW', 0, LOW.x, LOW.z, LOW.w, LOW.d, Y0, 'z');
  const front = LOW.z + LOW.d / 2, back = LOW.z - LOW.d / 2, h = Y1 - Y0 - 0.34, stone = { material: 'limestone', skin: 0.2, trim: 'graphite' } as const, glass = (u: number, w: number, bars: number): Opening => ({ u, sill: 0.03, w, h: 2.62, bars, kind: 'door' });
  wall(k, { ...stone, id: 'LOW-FRONT', level: 0, side: 'front', x: LOW.x, z: front, length: LOW.w, y: Y0, shape: h, openings: [glass(-2.75, 8.6, 4), glass(4.5, 4.6, 2)] });
  wall(k, { ...stone, id: 'LOW-LEFT', level: 0, side: 'left', x: LOW.x - LOW.w / 2, z: LOW.z, length: LOW.d, y: Y0, shape: h, openings: [glass(2.5, 3.2, 1)] });
  wall(k, { ...stone, id: 'LOW-RIGHT', level: 0, side: 'right', x: LOW.x + LOW.w / 2, z: LOW.z, length: LOW.d, y: Y0, shape: h, openings: [{ u: -2.4, sill: 0.9, w: 2.4, h: 1.5, bars: 1 }] });
  const f = wall(k, { ...stone, id: 'LOW-BACK', level: 0, side: 'back', x: LOW.x, z: back, length: LOW.w, y: Y0, shape: h, openings: [{ u: 0.4, sill: 0.02, w: 1.3, h: 2.5, kind: 'void' }, { u: 5, sill: 1.1, w: 2.4, h: 1.2, bars: 1 }, { u: -4.6, sill: 1.1, w: 2.4, h: 1.2, bars: 1 }] });
  frontDoor(k, f, 'D-ENTRANCE', 0, 0.4, Y0 + 0.02, 1.28, 2.46, 0.04, 'charcoal');

  // Upper floor: dark timber around wide openings.
  floor(k, 'HIGH', 1, HIGH.x, HIGH.z, HIGH.w, HIGH.d, Y1, 'z');
  k.begin('S-HIGH', 'slab', 1, 'skin').box('cedar', [HIGH.x, Y1 - 0.36, HIGH.z], [HIGH.w + 0.02, 0.03, HIGH.d + 0.02], { line: 'none' });
  for (const [px, pz, sx, sz] of [[HIGH.x, HIGH.z + HIGH.d / 2 + 0.08, HIGH.w + 0.2, 0.05], [HIGH.x, HIGH.z - HIGH.d / 2 - 0.08, HIGH.w + 0.2, 0.05], [HIGH.x + HIGH.w / 2 + 0.08, HIGH.z, 0.05, HIGH.d + 0.2], [HIGH.x - HIGH.w / 2 - 0.08, HIGH.z, 0.05, HIGH.d + 0.2]]) k.box('graphite', [px, Y1 - 0.17, pz], [sx, 0.4, sz], { line: 'edges' });
  const wood = { material: 'cedar', cladding: 'boards', corners: false, trim: 'graphite' } as const, tall = Y2 - Y1 - 0.02, top = HIGH.z + HIGH.d / 2, wide = (u: number, w: number, bars: number): Opening => ({ u, sill: 0.05, w, h: 2.55, bars, kind: 'door', curtain: true });
  wall(k, { ...wood, id: 'HIGH-FRONT', level: 1, side: 'front', x: HIGH.x, z: top, length: HIGH.w, y: Y1, shape: tall, openings: [wide(-4.7, 3.9, 1), wide(0.1, 3.9, 1), wide(4.9, 3.6, 1)] });
  wall(k, { ...wood, id: 'HIGH-LEFT', level: 1, side: 'left', x: HIGH.x - HIGH.w / 2, z: HIGH.z, length: HIGH.d, y: Y1, shape: tall, openings: [wide(2.6, 2.4, 0), { u: -2.4, sill: 0.95, w: 1.6, h: 1.3, bars: 0 }] });
  wall(k, { ...wood, id: 'HIGH-RIGHT', level: 1, side: 'right', x: HIGH.x + HIGH.w / 2, z: HIGH.z, length: HIGH.d, y: Y1, shape: tall, openings: [wide(-2.8, 2.6, 0), { u: 2.6, sill: 0.95, w: 1.8, h: 1.3, bars: 0 }] });
  wall(k, { ...wood, id: 'HIGH-BACK', level: 1, side: 'back', x: HIGH.x, z: HIGH.z - HIGH.d / 2, length: HIGH.w, y: Y1, shape: tall, openings: [{ u: -4.4, sill: 0.95, w: 2.2, h: 1.3, bars: 1 }, { u: 0, sill: 0.95, w: 1.6, h: 1.3, bars: 0 }, { u: 4.2, sill: 0.95, w: 2.2, h: 1.3, bars: 1 }] });
  // Guards in front of the opening windows.
  k.begin('B-HIGH', 'balustrade', 1, 'skin');
  const face = k.face(HIGH.x, top, 'front', HIGH.w);
  for (const [u, w] of [[-4.7, 3.9], [0.1, 3.9], [4.9, 3.6]]) face.guard(u, Y1 + 0.02, w - 0.04, 0.16);
  // Steel posts and beams that hold up the overhang.
  k.begin('C-STEEL', 'column', 0, 'frame');
  for (const [px, pz] of [[8.6, 4.7], [8.6, -4.1], [2.4, 4.7]]) k.box('graphite', [px, (Y0 + Y1 - 0.4) / 2 - 0.05, pz], [0.14, Y1 - 0.4 - Y0 + 0.1, 0.14]);
  k.begin('B-STEEL', 'beam', 1, 'frame').box('graphite', [HIGH.x, Y1 - 0.5, 4.7], [HIGH.w - 0.3, 0.24, 0.16]).box('graphite', [8.6, Y1 - 0.5, 0.3], [0.16, 0.24, 9]);

  // The flat roofs: one over the timber storey, and a green one beside it.
  flat(k, 'HIGH', 2, HIGH.x, HIGH.z, HIGH.w + 1.7, HIGH.d + 1.9, Y2 - 0.02, { deep: 0.4 });
  const wing = { x: -7.45, w: 4.1 };
  flat(k, 'LOW', 1, wing.x, LOW.z, wing.w + 0.5, LOW.d + 0.7, Y1 - 0.34, { deep: 0.4, surface: 'mulch' });
  k.begin('SEDUM', 'planting', 1, 'life', Y1);
  for (let i = 0; i < 150; i++) shrub(k, wing.x + k.between(-1.95, 1.95), LOW.z + k.between(-4.5, 4.5), k.between(0.4, 0.75), k.between(0.12, 0.24), Y1 + 0.02);
  k.begin('CHIMNEY', 'structure', 1, 'skin').box('limestone', [-3.9, Y2 + 0.1, -2.6], [1.3, 2.4, 0.9]).box('graphite', [-3.9, Y2 + 1.36, -2.6], [1.4, 0.1, 1]);
  k.begin('SOLAR', 'solar', 2, 'skin');
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const a = 0.13; k.box('solar', [-0.6 + i * 1.12, Y2 + 0.62, -1.6 + j * 2.4], [1.06, 0.04, 1.7], { quaternion: [Math.sin(a), 0, 0, Math.cos(a)], line: 'top' }); }
}

function rooms(k: Kit) {
  const { x, z, w, d } = LOW;
  stair(k, 'ST-0', 0, 0.2, 0.9, 1.05, Y0, Y1);
  k.begin('FO-0', 'fitout', 0, 'life');
  finish(k, x, z, w, d, Y0, 2.78, 'oak');
  rug(k, -6, Y0, 1.2, 4.2, 3.2); sofa(k, -6.2, Y0, -0.6, 0, 3); sofa(k, -8.4, Y0, 1.4, Math.PI / 2, 2, 'linen'); lowTable(k, -5.9, Y0, 1.3, 1.5, 0.8);
  k.box('limestone', [-3.9, Y0 + 1.38, -2.6], [1.3, 2.76, 0.9], { line: 'none' }).box('graphite', [-3.9, Y0 + 0.7, -2.13], [1, 0.62, 0.05], { line: 'none' });
  shelves(k, -7.4, Y0, -4.75, 0, 3.4, 2.4); desk(k, -8.6, Y0, -2.6, Math.PI / 2, 1.7);
  table(k, -2, Y0, 1.7, 2.6, 1.05, 3, 'oak', true); pendant(k, -2.6, Y1 - 0.42, 1.7, 1, 0.38); pendant(k, -1.4, Y1 - 0.42, 1.7, 1, 0.38);
  island(k, 3.4, Y0, 1.2, 0, 3); kitchen(k, 3.4, Y0, -1.25, 0, 4.4, { fit: 'cooker' }); partition(k, 'x', 3.6, -1.65, 6, Y0, 2.78, [-2.4]); bathroom(k, 5, Y0, -3.4, 0); partition(k, 'z', 2.9, -3.4, 3.2, Y0, 2.78, [0.4]);
  for (const [px, pz] of [[-7.4, 2.8], [-4.6, 2.8], [2, 2.6], [4.8, 2.6], [-6, -2.6], [-1.2, -3.4]]) spot(k, px, Y1 - 0.42, pz);
  k.lamps.push([-6, Y0 + 2.3, 1.2], [-1.4, Y0 + 2.1, 2.2], [3.8, Y0 + 2.3, 1.6]);

  k.begin('FO-1', 'fitout', 1, 'life');
  finish(k, HIGH.x, HIGH.z, HIGH.w, HIGH.d, Y1, 3, 'oak');
  const h = 3;
  partition(k, 'x', 1.8, -0.9, 14, Y1, h, [-5.2, -0.6, 4.6]); partition(k, 'z', -0.75, 2.05, 5.8, Y1, h); partition(k, 'z', 4.35, 2.05, 5.8, Y1, h); partition(k, 'z', -2.4, -2.7, 3.5, Y1, h, [0.3]); partition(k, 'z', 3.9, -2.7, 3.5, Y1, h, [0.3]);
  bed(k, -3, Y1, 1.1, 0, 1.8); wardrobe(k, -1.1, Y1, 2.6, -Math.PI / 2, 2.6); rug(k, -3, Y1, 2.4, 2.8, 2);
  bed(k, 1.8, Y1, 1.1, 0, 1.65, 'carpet'); wardrobe(k, 4, Y1, 2.6, -Math.PI / 2, 2.4); rug(k, 1.8, Y1, 2.4, 2.6, 2);
  bed(k, 6.6, Y1, 1.1, 0, 1.65); desk(k, 8.2, Y1, 3.4, -Math.PI / 2, 1.4); rug(k, 6.6, Y1, 2.4, 2.4, 2);
  k.box('tile', [-3.9, Y1 + 0.012, -2.7], [2.9, 0.02, 3.4], { line: 'none' }).box('tile', [6.4, Y1 + 0.012, -2.7], [4.8, 0.02, 3.4], { line: 'none' }); bathroom(k, -3.9, Y1, -2.8, 0); bathroom(k, 7.2, Y1, -2.8, 0);
  sofa(k, 1, Y1, -3.4, 0, 2.4, 'linen'); shelves(k, 3, Y1, -4.2, 0, 1.4, 1.9);
  k.lamps.push([-3, Y1 + 2.2, 2.6], [1.8, Y1 + 2.2, 2.6], [6.6, Y1 + 2.2, 2.6]);
}

function site(k: Kit) {
  const terrace: Area = { x: -1.4, z: 6.3, w: 17.4, d: 4.6 }, path: Area = { x: -1.8, z: -9, w: 2, d: 7 }, house: Area = { x: 0, z: -0.4, w: 18.4, d: 10 }, jetty: Area = { x: -4.6, z: 16, w: 2.2, d: 9 };
  k.begin('SITE', 'site', 0, 'city', 0);
  deck(k, terrace, Y0 - 0.02, 'x'); steps(k, -4.6, 8.62, 3.4, 0.1, Y0 - 0.02, 'front', 'limestone'); flags(k, path, 0.14, [1, 0.6], 'limestone', 0.02); steps(k, -1.8, -5.6, 2.2, 0.12, Y0 - 0.02, 'back', 'limestone');
  deck(k, jetty, 0.12, 'x');
  for (const dx of [-1, 1]) for (const dz of [-3.6, -1.2, 1.2, 3.6]) k.cylinder('bark', [jetty.x + dx, -0.5, jetty.z + dz], [0.2, 1.7, 0.2], { line: 'none' });
  k.begin('TERRACE', 'fitout', 0, 'life');
  lounger(k, -7.8, Y0, 6.6, 0.15); lounger(k, -6.5, Y0, 6.6, 0.1); table(k, 4.2, Y0, 6.4, 2.4, 1, 3, 'cedar'); sofa(k, -1.2, Y0, 6.2, 0, 2.4, 'linen'); lowTable(k, -1.2, Y0, 7.4, 1.1, 0.6);
  k.begin('GARDEN', 'planting', 0, 'city', 0.1);
  const land: Area = { x: 0, z: -11, w: 74, d: SHORE * 2 + 22 };
  lawn(k, land, [terrace, path, house, jetty, { x: -4.6, z: 9.4, w: 3.6, d: 1.6 }], 0.1, { x: 0, z: 4.5, w: 34, d: 14 });
  for (const [px, pz, s] of [[8.2, 8.2, 1.1], [9.4, 7.4, 0.8], [-11, 6.6, 1.2], [-11.8, 5, 0.9], [10, -2, 1], [-10.6, -1.6, 1]]) { shrub(k, px, pz, s, s * 0.9); tuft(k, px + 0.9, pz + 0.5, 0.95); tuft(k, px - 0.7, pz + 0.8, 0.8); }
  for (let i = 0; i < 9; i++) tuft(k, 7.9 + k.between(-0.3, 2), 5 + i * 0.42, k.between(0.7, 1.05));

  k.backdrop('city');
  // The shore: stones in every size, with tall grass between them.
  for (let i = 0; i < 300; i++) { const px = k.between(-36, 36); if (Math.abs(px - jetty.x) < 1.5) continue; const s = 0.3 + 1.5 * k.random() ** 2.4; k.add(k.pick(['rock0', 'rock1', 'rock2']), 'stone', [px, -0.35 + k.random() * 0.2, SHORE + k.between(-0.7, 1.1)], [s * 1.3, s * 0.75, s], { ry: k.random() * 6.28, line: 'none' }); }
  k.box('mulch', [0, -1, SHORE], [74, 1.6, 0.6], { line: 'none' });
  meadow(k, { x: -21, z: SHORE - 1, w: 28, d: 2.4 }, [], 0.08, [1, 2]); meadow(k, { x: 16, z: SHORE - 1, w: 38, d: 2.4 }, [], 0.08, [1, 2]);
  k.box('water', [0, LAKE - 0.5, SHORE + 90], [260, 1, 180], { line: 'none' });
  tree(k, 'birch', -13.2, 3.4, 10.5); tree(k, 'birch', -14.6, 1.6, 9); tree(k, 'birch', -12.6, 0.2, 8.4); tree(k, 'birch', 13, 1.6, 10); tree(k, 'birch', 14.4, -0.6, 11); tree(k, 'spruce', -17, -3, 14); tree(k, 'spruce', 17.6, -4, 15); tree(k, 'maple', 14, -8.4, 11); tree(k, 'spruce', -14, -7.6, 15.5);
  grove(k, { x: 0, z: -17, w: 56, d: 14 }, 24, [11, 17], ['spruce', 'spruce', 'maple', 'birch'], [{ x: -1.8, z: -12, w: 3, d: 10 }], 3.3);
  grove(k, { x: 34, z: -4, w: 24, d: 26 }, 12, [10, 16], ['spruce', 'maple', 'birch'], [], 4); grove(k, { x: -34, z: -4, w: 24, d: 26 }, 12, [10, 16], ['spruce', 'maple', 'birch'], [], 4);
}
