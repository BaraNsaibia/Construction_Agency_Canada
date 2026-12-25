import { frontDoor, gableShape, garageDoor, wall, type Opening } from '../carpentry.ts';
import { Kit, rect } from '../kit.ts';
import { FLOORS_AT, ROOF } from '../measures.ts';
import { flat, gable } from '../roofing.ts';
import type { Point } from '../types.ts';
import { floor } from './rooms.ts';
import { hillcrestGarden } from './hillcrest-garden.ts';
import { furnishHillcrest } from './hillcrest-interior.ts';
import { scaffold, stack, truckCrane } from './works.ts';

// Units are metres; y is up; z points towards the street.
/** The main house, the hall that joins it to the garage, and the garage with a studio above. */
export const HOUSE = { x: 5.4, z: 0.2, w: 8.8, d: 12.4 }, HALL = { x: -1.1, z: -0.4, w: 4.2, d: 7.2 }, GARAGE = { x: -6.8, z: 0.2, w: 7.2, d: 9.6 };
const [Y0, Y1, Y2] = FLOORS_AT, EAVES = 0.76, RISE = 4.1, YARD = 0.2, STUDIO = { eaves: 0.95, rise: 3.35 };

/** Family house of two and a half storeys: white boards, a cedar garage and a chimney of field stone. */
export function hillcrest() {
  const k = new Kit(41, [...FLOORS_AT]);
  foundations(k);
  house(k);
  hall(k);
  garage(k);
  chimney(k);
  furnishHillcrest(k);
  hillcrestGarden(k);
  truckCrane(k, -14.6, 9.4);
  scaffold(k, HOUSE.x + HOUSE.w / 2 + 0.5, 0.2, 12, 3, 'z');
  stack(k, 7, 10.4, 4.6, 1.3, 8, Math.PI / 2 + 0.06); stack(k, 1.6, 10.8, 3.6, 1.1, 6, 0.1);
  return k.build('hillcrest', ROOF, 12.6, { azimuth: 0.5, elevation: -0.03, distance: 40, height: 4.2 }, {
    room: { base: Y0, height: 3.1, width: 4 },
    inside: [[HOUSE.x, HOUSE.z, HOUSE.w / 2, HOUSE.d / 2, Y2 + EAVES - 0.05, RISE / (HOUSE.w / 2)], [HALL.x, HALL.z, HALL.w / 2, HALL.d / 2, Y1 - 0.3], [GARAGE.x, GARAGE.z, GARAGE.w / 2, GARAGE.d / 2, Y1 + STUDIO.eaves - 0.05, STUDIO.rise / (GARAGE.w / 2)]],
  });
}

function foundations(k: Kit) {
  // Poured walls on strip footings under each part of the house.
  for (const [name, b, top] of [['HOUSE', HOUSE, Y0 - 0.3], ['HALL', HALL, Y0 - 0.3], ['GARAGE', GARAGE, YARD - 0.12]] as const) {
    k.begin(`F-${name}`, 'foundation', -1, 'base');
    for (const s of [-1, 1]) {
      k.box('concrete', [b.x, (top - 1.5) / 2, b.z + s * (b.d / 2 - 0.12)], [b.w, top + 1.5, 0.24]).box('concrete', [b.x + s * (b.w / 2 - 0.12), (top - 1.5) / 2, b.z], [0.24, top + 1.5, b.d - 0.48]);
      k.box('concrete', [b.x, -1.62, b.z + s * (b.d / 2 - 0.12)], [b.w + 0.5, 0.28, 0.7]).box('concrete', [b.x + s * (b.w / 2 - 0.12), -1.62, b.z], [0.7, 0.28, b.d + 0.2]);
    }
    k.box('concrete', [b.x, -1.42, b.z], [b.w - 0.5, 0.12, b.d - 0.5], { line: 'none' });
  }
  // The part of the foundation that stays in sight.
  k.begin('PLINTH', 'walls', 0, 'skin', 0);
  for (const b of [HOUSE, HALL]) for (const [x, z, side, length] of [[b.x, b.z + b.d / 2, 'front', b.w], [b.x, b.z - b.d / 2, 'back', b.w], [b.x + b.w / 2, b.z, 'right', b.d], [b.x - b.w / 2, b.z, 'left', b.d]] as const)
    k.face(x, z, side, length).box('fieldstone', 0, Y0 / 2 - 0.05, 0.05, [length + 0.26, Y0 + 0.04, 0.22], { line: 'none' }).box('limestone', 0, Y0 + 0.0, 0.09, [length + 0.34, 0.06, 0.26], { line: 'top' });
}

function house(k: Kit) {
  const { x, z, w, d } = HOUSE, front = z + d / 2, back = z - d / 2, left = x - w / 2, right = x + w / 2, boards = { material: 'siding', cladding: 'batten' } as const;
  const tall = (u: number, extra: Partial<Opening> = {}): Opening => ({ u, sill: 0.72, w: 1.25, h: 1.72, bars: 0, transom: 0, curtain: true, ...extra });
  for (const [l, y, h] of [[0, Y0, Y1 - Y0], [1, Y1, Y2 - Y1]] as const) {
    floor(k, `HOUSE-${l}`, l, x, z, w, d, y, 'x');
    wall(k, { ...boards, id: `HOUSE-${l}-FRONT`, level: l, side: 'front', x, z: front, length: w, y, shape: h, openings: l === 0 ? [{ u: 0, sill: 0.3, w: 4.9, h: 2.15, bars: 3, curtain: true }] : [tall(-2.35, { w: 1.5 }), tall(0), tall(2.35, { w: 1.5 })] });
    wall(k, { ...boards, id: `HOUSE-${l}-RIGHT`, level: l, side: 'right', x: right, z, length: d, y, shape: h, openings: l === 0 ? [{ u: -4.1, sill: 0.3, w: 2.2, h: 2.15, bars: 1, curtain: true }, tall(3.3, { sill: 1.05, h: 1.4, w: 1.6, bars: 1, curtain: false })] : [tall(-4.1), tall(2.4), tall(4.6)] });
    wall(k, { ...boards, id: `HOUSE-${l}-BACK`, level: l, side: 'back', x, z: back, length: w, y, shape: h, openings: l === 0 ? [{ u: 0, sill: 0.04, w: 5.4, h: 2.4, bars: 2, kind: 'door' }] : [tall(-2.4, { w: 1.6, bars: 1 }), tall(2.4, { w: 1.6, bars: 1 })] });
    wall(k, { ...boards, id: `HOUSE-${l}-LEFT`, level: l, side: 'left', x: left, z, length: d, y, shape: h, openings: l === 0 ? [{ u: -0.6, sill: 0.01, w: 1.7, h: 2.3, kind: 'void' }, tall(4.7)] : [{ u: 0.4, sill: 0.04, w: 1.8, h: 2.25, bars: 1, kind: 'door' }, tall(4.6)] });
  }
  floor(k, 'HOUSE-2', 2, x, z, w, d, Y2, 'x');
  for (const [side, at] of [['front', front], ['back', back]] as const)
    wall(k, { ...boards, id: `HOUSE-2-${side.toUpperCase()}`, level: 2, side, x, z: at, length: w, y: Y2, shape: gableShape(w, EAVES + 0.2, EAVES + RISE + 0.2), corners: false, openings: [{ u: 0, sill: 0.62, w: 1.8, h: 1.75, bars: 1 }] });
  for (const [side, at] of [['left', left], ['right', right]] as const) wall(k, { ...boards, id: `HOUSE-2-${side.toUpperCase()}`, level: 2, side, x: at, z, length: d, y: Y2, shape: EAVES + 0.12, corners: false });
  // Posts and beams that carry the open ground floor.
  k.begin('B-HOUSE', 'beam', 1, 'frame').box('pine', [x, Y1 - 0.5, z + 0.9], [w - 0.3, 0.32, 0.14]).box('pine', [x, Y1 - 0.5, z - 2.2], [w - 0.3, 0.32, 0.14]);
  k.begin('C-HOUSE', 'column', 0, 'frame');
  for (const [px, pz] of [[x - 1.3, z + 0.9], [x + 2.2, z - 2.2]]) k.box('pine', [px, (Y0 + Y1 - 0.66) / 2, pz], [0.16, Y1 - 0.66 - Y0, 0.16]);
  gable(k, {
    id: 'HOUSE', level: 3, x, z, axis: 'z', length: d, section: [[-w / 2, Y2 + EAVES], [0, Y2 + EAVES + RISE], [w / 2, Y2 + EAVES]], eave: 0.42, verge: 0.38, covering: 'seam', soffit: 'cedar',
    skylights: [{ slope: 1, along: 2.2, up: 0.52, w: 0.95, h: 1.35 }, { slope: 1, along: 4.1, up: 0.52, w: 0.95, h: 1.35 }], pipes: [{ side: 1, end: 1, to: 0.15 }, { side: 1, end: -1, to: 0.15 }, { side: 0, end: 1, to: 0.15 }],
  });
  // Small metal roof on brackets above the living-room window.
  k.begin('CANOPY', 'roof', 0, 'skin');
  const f = k.face(x, front, 'front', w), at = Y0 + 2.78;
  f.panel('seam', rect(0, 0, 5.7, 0.05), [], 0.02, at + 0.36, 0.12);
  const lean = Math.atan2(0.34, 0.92), tilted: [number, number, number, number] = [Math.sin(lean / 2), 0, 0, Math.cos(lean / 2)];
  f.box('seam', 0, at + 0.2, 0.58, [5.7, 0.045, 1.02], { quaternion: tilted }).box('cedar', 0, at + 0.155, 0.57, [5.6, 0.03, 0.98], { quaternion: tilted, line: 'none' });
  for (let i = 0; i <= 13; i++) f.box('seam', -2.83 + i * 0.4354, at + 0.24, 0.58, [0.02, 0.035, 1.02], { quaternion: tilted, line: 'none' });
  for (const u of [-2.5, 0, 2.5]) { f.box('cedar', u, at - 0.14, 0.16, [0.09, 0.62, 0.09], { line: 'none' }); f.box('cedar', u, at + 0.05, 0.52, [0.09, 0.09, 0.8], { line: 'none' }); const [a, b] = [f.place(u, at - 0.4, 0.16), f.place(u, at + 0.03, 0.78)]; k.strut('cedar', a, b, 0.07, { line: 'none', nz: 1 }); }
}

function hall(k: Kit) {
  const { x, z, w, d } = HALL, front = z + d / 2, h = Y1 - Y0 - 0.42;
  floor(k, 'HALL-0', 0, x, z, w, d, Y0, 'x');
  const f = wall(k, { id: 'HALL-0-FRONT', level: 0, side: 'front', x, z: front, length: w, y: Y0, shape: h, material: 'cedar', cladding: 'boards', corners: false, trim: 'graphite', openings: [{ u: -1.12, sill: 0.02, w: 1.5, h: 2.42, bars: 0, kind: 'door' }, { u: 0.3, sill: 0.02, w: 1.12, h: 2.42, kind: 'void' }] });
  frontDoor(k, f, 'D-ENTRANCE', 0, 0.3, Y0 + 0.02, 1.04, 2.36, 0.01, 'blue');
  for (const s of [-1, 1]) f.box('graphite', 0.3 + s * 0.54, Y0 + 1.22, 0.03, [0.06, 2.42, 0.16], { line: 'none' });
  f.box('graphite', 0.3, Y0 + 2.42, 0.03, [1.14, 0.06, 0.16], { line: 'none' });
  for (const u of [1.45]) f.box('graphite', u, Y0 + 1.85, 0.2, [0.12, 0.34, 0.14], { line: 'none' }).box('lamp', u, Y0 + 1.67, 0.2, [0.09, 0.02, 0.1], { line: 'none' });
  wall(k, { id: 'HALL-0-BACK', level: 0, side: 'back', x, z: z - d / 2, length: w, y: Y0, shape: h, material: 'cedar', cladding: 'boards', corners: false, openings: [{ u: 0, sill: 0.04, w: 3.4, h: 2.4, bars: 2, kind: 'door' }] });
  // Flat roof over the hall and the porch, with a terrace on top.
  const deep = 2.9, long = d + deep;
  flat(k, 'HALL', 1, x, z + deep / 2, w - 0.12, long, Y0 + h, { deep: 0.4, along: 'x', surface: 'paving' });
  k.begin('B-HALL', 'balustrade', 1, 'skin');
  k.face(x, front + deep - 0.12, 'front', w).guard(0, Y1 + 0.02, w - 0.3, 0);
  k.begin('PORCH', 'structure', 0, 'frame');
  for (const u of [-1.85, 1.85]) k.box('cedar', [x + u, (Y0 - 0.06 + Y0 + h) / 2, front + deep - 0.34], [0.2, h + 0.06, 0.2]);
  k.begin('PORCH-FLOOR', 'site', 0, 'life', 0.1).box('concrete', [x, 0.25, front + deep / 2], [w - 0.1, 0.6, deep - 0.06], { line: 'none' }).box('limestone', [x, Y0 - 0.06, front + deep / 2], [w, 0.08, deep], { line: 'edges' });
  k.lamps.push([x, Y0 + 2.3, front + 1.4]);
}

function garage(k: Kit) {
  const { x, z, w, d } = GARAGE, front = z + d / 2, back = z - d / 2, h = Y1 - YARD, boards = { material: 'cedar', cladding: 'boards', trim: 'graphite', corners: false } as const;
  k.begin('S-GARAGE', 'slab', 0, 'frame').box('concrete', [x, YARD - 0.07, z], [w - 0.06, 0.14, d - 0.06]);
  const f = wall(k, { ...boards, id: 'GARAGE-0-FRONT', level: 0, side: 'front', x, z: front, length: w, y: YARD, shape: h, openings: [{ u: 0, sill: 0, w: 5, h: 2.5, kind: 'void' }] });
  garageDoor(k, f, 'D-GARAGE', 0, YARD + 0.01, 4.98, 2.48, -0.02, 'charcoal');
  for (const s of [-1, 1]) f.box('graphite', s * 2.54, YARD + 1.25, 0.03, [0.08, 2.5, 0.2], { line: 'none' });
  f.box('graphite', 0, YARD + 2.55, 0.03, [5.16, 0.1, 0.2], { line: 'none' });
  for (const u of [-3.02, 3.02]) { f.box('graphite', u, YARD + 2.2, 0.17, [0.05, 0.05, 0.16], { line: 'none' }).add('cylinder', 'graphite', u, YARD + 2.12, 0.27, [0.24, 0.12, 0.24], { line: 'none' }).add('cylinder', 'lamp', u, YARD + 2.055, 0.27, [0.18, 0.01, 0.18], { line: 'none' }); }
  k.lamps.push([x + 3, YARD + 1.95, front + 0.55]);
  wall(k, { ...boards, id: 'GARAGE-0-BACK', level: 0, side: 'back', x, z: back, length: w, y: YARD, shape: h, openings: [{ u: 1.6, sill: 0.9, w: 1.8, h: 1.2, bars: 1 }] });
  wall(k, { ...boards, id: 'GARAGE-0-LEFT', level: 0, side: 'left', x: x - w / 2, z, length: d, y: YARD, shape: h, openings: [{ u: -2.6, sill: 1.1, w: 1.5, h: 1.25, bars: 1 }, { u: 2, sill: 1.1, w: 1.5, h: 1.25, bars: 1 }] });
  wall(k, { ...boards, id: 'GARAGE-0-RIGHT', level: 0, side: 'right', x: x + w / 2, z, length: d, y: YARD, shape: h });
  floor(k, 'STUDIO', 1, x, z, w, d, Y1, 'x');
  const shape: Point[] = gableShape(w, STUDIO.eaves + 0.2, STUDIO.eaves + STUDIO.rise + 0.2);
  for (const [side, at] of [['front', front], ['back', back]] as const) wall(k, { ...boards, id: `STUDIO-${side.toUpperCase()}`, level: 1, side, x, z: at, length: w, y: Y1, shape, openings: [{ u: 0, sill: 0.55, w: 2.1, h: 1.75, bars: 1 }] });
  for (const s of ['left', 'right'] as const) wall(k, { ...boards, id: `STUDIO-${s.toUpperCase()}`, level: 1, side: s, x: x + (s === 'left' ? -w / 2 : w / 2), z, length: d, y: Y1, shape: STUDIO.eaves + 0.12 });
  gable(k, { id: 'GARAGE', level: 2, x, z, axis: 'z', length: d, section: [[-w / 2, Y1 + STUDIO.eaves], [0, Y1 + STUDIO.eaves + STUDIO.rise], [w / 2, Y1 + STUDIO.eaves]], eave: 0.4, verge: 0.36, covering: 'seam', soffit: 'cedar', pipes: [{ side: 0, end: 1, to: 0.15 }, { side: 0, end: -1, to: 0.15 }], skylights: [{ slope: 0, along: 1.6, up: 0.55, w: 0.9, h: 1.2 }] });
}

function chimney(k: Kit) {
  const x = HOUSE.x + HOUSE.w / 2 + 0.5, z = 0.7, top = 12.25;
  k.begin('CHIMNEY', 'structure', 0, 'skin', 0.1);
  k.box('fieldstone', [x, 1.9, z], [1.05, 3.8, 2.3], { nx: 1, line: 'edges' }).box('limestone', [x + 0.02, 3.86, z], [1.1, 0.12, 2.36], { nx: 1 });
  k.box('fieldstone', [x - 0.12, (3.9 + top) / 2, z], [0.8, top - 3.9, 1.5], { nx: 1, line: 'edges' }).box('limestone', [x - 0.12, top + 0.05, z], [1, 0.12, 1.7], { nx: 1 });
  for (const s of [-0.36, 0.36]) k.cylinder('graphite', [x - 0.12, top + 0.32, z + s], [0.26, 0.44, 0.26], { line: 'edges', nx: 1 });
  // Joins the stack to the wall behind it.
  k.box('fieldstone', [x - 0.48, 5.4, z], [0.4, 10.4, 1.2], { nx: 1, line: 'none' });
}
