import { partition } from '../carpentry.ts';
import type { Kit } from '../kit.ts';
import { FLOORS_AT } from '../measures.ts';
import type { Point } from '../types.ts';
import { bathroom, bed, desk, island, kitchen, lowTable, pendant, rug, shelves, sofa, spot, table, wardrobe } from './furniture.ts';
import { GARAGE, HALL, HOUSE } from './hillcrest.ts';
import { finish, stair } from './rooms.ts';

const [Y0, Y1, Y2] = FLOORS_AT;

export function furnishHillcrest(k: Kit) {
  const { x, z, w, d } = HOUSE, front = z + d / 2;
  stair(k, 'ST-0', 0, 1.95, 3.6, 1, Y0, Y1); stair(k, 'ST-1', 1, 1.95, 3.6, 1, Y1, Y2);

  k.begin('FO-0', 'fitout', 0, 'life');
  finish(k, x, z, w, d, Y0, 2.8, 'oak'); finish(k, HALL.x, HALL.z, HALL.w, HALL.d, Y0, 2.62, 'tile');
  // Living room at the front, around the fireplace.
  rug(k, 6.4, Y0, 3.7, 3.6, 2.8); sofa(k, 6.3, Y0, 5.1, Math.PI, 2.8); sofa(k, 4, Y0, 3.4, Math.PI / 2, 1.9, 'linen'); lowTable(k, 6.4, Y0, 3.6, 1.3, 0.75);
  k.box('fieldstone', [9.4, Y0 + 1.4, 0.9], [0.5, 2.8, 2.2], { line: 'none' }).box('graphite', [9.14, Y0 + 0.55, 0.9], [0.06, 0.62, 1.05], { line: 'none' }).box('walnut', [9.12, Y0 + 1.25, 0.9], [0.22, 0.1, 2], { line: 'none' });
  shelves(k, 9.3, Y0, 2.75, -Math.PI / 2, 1.3, 2.4);
  // Dining and kitchen at the back.
  table(k, 5, Y0, -0.9, 2.5, 1, 3, 'oak', true); pendant(k, 4.4, Y1 - 0.32, -0.9, 1, 0.36); pendant(k, 5.6, Y1 - 0.32, -0.9, 1, 0.36);
  island(k, 6.1, Y0, -3.6, Math.PI, 2.7); kitchen(k, 9.2, Y0, -3.5, -Math.PI / 2, 3.8, { fit: 'sink' }); kitchen(k, 7.8, Y0, -5.55, 0, 1.6, { fit: 'cooker', above: false });
  k.box('trim', [9, Y0 + 1.1, -5.5], [0.8, 2.2, 0.7], { line: 'none' });
  for (const [px, pz] of [[4, 5], [7.8, 5], [4, 2.2], [7.8, 2.2], [7.4, -2.4], [7.4, -4.6], [3.4, -4.6], [3.4, -2.4]]) spot(k, px, Y1 - 0.32, pz);
  partition(k, 'x', 2.1, -2.6, 1.8, Y0, 2.8, [0.1]);
  bathroom(k, 2.2, Y0, -4.6, 0); partition(k, 'z', 3.05, -4.2, 3.2, Y0, 2.8);
  // Hall.
  k.box('oak', [-2.75, Y0 + 0.42, -1.4], [0.42, 0.06, 1.6], { line: 'none' }).box('walnut', [-2.86, Y0 + 1.6, -1.4], [0.06, 0.12, 1.6], { line: 'none' }); rug(k, -1.1, Y0, 1.6, 1.4, 2.2); spot(k, -1.1, Y0 + 2.62, 2); spot(k, -1.1, Y0 + 2.62, -0.6); spot(k, -1.1, Y0 + 2.62, -3);

  k.begin('FO-1', 'fitout', 1, 'life');
  finish(k, x, z, w, d, Y1, 2.6, 'oak');
  const h = 2.6;
  // Landing beside the stair, bedrooms at the front and back, a bathroom between them.
  partition(k, 'z', 3.1, 3.2, front - 0.5 - 0.6, Y1, h, [-1.9]); partition(k, 'x', 6.35, 1.6, 6.3, Y1, h); partition(k, 'z', 6.4, 4, 4.7, Y1, h); partition(k, 'x', 5.4, -2.1, 8.4, Y1, h, [-2.6]); partition(k, 'z', 5.6, -0.25, 3.6, Y1, h, [0.9]);
  bed(k, 4.75, Y1, 4.9, Math.PI, 1.4); wardrobe(k, 5.95, Y1, 2.9, -Math.PI / 2, 1.9); bed(k, 8, Y1, 4.9, Math.PI, 1.4, 'carpet'); wardrobe(k, 9.1, Y1, 2.4, -Math.PI / 2, 1.2); rug(k, 4.75, Y1, 3.4, 2, 1.4); rug(k, 8, Y1, 3.4, 2, 1.4);
  bed(k, 7.6, Y1, -4.7, 0, 1.8); wardrobe(k, 1.7, Y1, -4.3, Math.PI / 2, 3); rug(k, 7.6, Y1, -3.4, 2.8, 1.8); desk(k, 4, Y1, -5.4, 0, 1.4);
  k.box('tile', [7.65, Y1 + 0.012, -0.25], [3.9, 0.02, 3.5], { line: 'none' }); bathroom(k, 7.9, Y1, -0.6, 0);
  // Studio above the garage.
  finish(k, GARAGE.x, GARAGE.z, GARAGE.w, GARAGE.d, Y1, null, 'oak');
  desk(k, -6.8, Y1, 3.6, Math.PI, 2.4); sofa(k, -8.4, Y1, -1.2, Math.PI / 2, 2.1, 'linen'); rug(k, -7, Y1, -1.2, 2.4, 2.6); lowTable(k, -7, Y1, -1.2, 0.8, 0.8); shelves(k, -5.2, Y1, -3.6, 0, 1.8, 1.7);

  k.begin('FO-2', 'fitout', 2, 'life');
  finish(k, x, z, w, d, Y2, null, 'oak');
  const under: Point[] = [[-3.1, 0], [3.1, 0], [3.1, 1.9], [0.9, 3.95], [-0.9, 3.95], [-3.1, 1.9]];
  partition(k, 'x', x, -2.4, 6.2, Y2, under, [-1.6]);
  rug(k, 5.8, Y2, 2.8, 3, 3.2); sofa(k, 7.6, Y2, 2.8, -Math.PI / 2, 2.2, 'wool'); lowTable(k, 5.9, Y2, 2.8, 0.7, 1); shelves(k, 5.4, Y2, -2.1, 0, 2, 1.6); desk(k, 5.4, Y2, 5.3, Math.PI, 1.6); bed(k, 6.6, Y2, -4.4, 0, 1.4);
  // Six lamps at most: the studio draws the shadows of each.
  k.lamps.push([6.4, Y0 + 2.2, 3.6], [5, Y0 + 2.2, -1.4], [4.75, Y1 + 2.1, 4.4], [-6.8, Y1 + 2.1, 2.6]);
}
