import { border, deck, flags, grove, hedge, hydrangea, lawn, shrub, steps, street, tree, tuft, type Area } from '../garden.ts';
import type { Kit } from '../kit.ts';
import { lounger, table } from './furniture.ts';

/** The lot: a lawn between hedges, a paved drive and old trees behind the house. */
export function hillcrestGarden(k: Kit) {
  const drive: Area = { x: -6.8, z: 9.3, w: 5.8, d: 8.6 }, path: Area = { x: -1.1, z: 10.6, w: 1.6, d: 6 }, house: Area = { x: -0.3, z: 0.2, w: 20.8, d: 12.8 }, porch: Area = { x: -1.1, z: 5.5, w: 4.6, d: 5 };
  const beds: Area[] = [{ x: 5.4, z: 7.25, w: 8.9, d: 1.5 }, { x: 10.55, z: 4.5, w: 1.3, d: 3.8 }, { x: 10.5, z: -3.6, w: 1.2, d: 4 }, { x: -11.1, z: 0.2, w: 1.1, d: 9 }];
  k.begin('SITE', 'site', 0, 'city', 0);
  k.box('gravel', [house.x, 0, house.z], [house.w + 0.6, 0.24, house.d + 0.6], { line: 'none' });
  flags(k, drive, 0.15, [0.6, 0.3], 'paving', 0.008); flags(k, path, 0.15, [0.8, 0.5], 'limestone', 0.014);
  steps(k, -1.1, 6.1, 2.6, 0.12, 0.54, 'front', 'limestone');
  k.begin('GARDEN', 'planting', 0, 'city', 0.1);
  border(k, beds[0], 'z-'); border(k, beds[1], 'x-'); border(k, beds[2], 'x-'); border(k, beds[3], 'x+');
  hydrangea(k, -3.7, 6.5, 0.9, 0.85); tuft(k, -3.75, 7.4, 0.8); shrub(k, 1.35, 6.9, 0.7, 0.7); hydrangea(k, 0.1, 8.3, 0.7, 0.7); hydrangea(k, 0.15, 9.2, 0.6, 0.6); tuft(k, 0.1, 10.1, 0.6);
  // Terrace behind the kitchen.
  deck(k, { x: 4.4, z: -8.2, w: 10.4, d: 3.8 }, 0.5, 'x'); table(k, 3.4, 0.5, -8.2, 2.4, 1, 3, 'cedar'); lounger(k, 7.4, 0.5, -8.2, 0.2); lounger(k, 8.5, 0.5, -8.2, 0.1);
  const area: Area = { x: 0, z: -6, w: 62, d: 39.4 };
  lawn(k, area, [drive, path, house, porch, ...beds, { x: 4.4, z: -8.2, w: 10.4, d: 3.8 }], 0.1, { x: 0, z: 4, w: 34, d: 19 });
  street(k, 13.8);

  k.backdrop('city');
  tree(k, 'maple', 14.6, 8.4, 9.4); tree(k, 'birch', -13.2, 7.6, 8.2); tree(k, 'birch', -14.4, 6.2, 9); tree(k, 'birch', -12.7, 5.4, 7.4);
  hedge(k, 17.4, 0, 24, 1.5, 0.9, 'z'); hedge(k, -17, -2, 26, 1.5, 0.9, 'z');
  tree(k, 'maple', 15.4, -5, 11); tree(k, 'spruce', -14.8, -6, 12.5); tree(k, 'spruce', -17.4, -10.6, 14.5);
  grove(k, { x: 0, z: -19, w: 48, d: 13 }, 17, [10, 15], ['maple', 'maple', 'spruce'], [], 3.6);
  grove(k, { x: 34, z: -4, w: 24, d: 30 }, 9, [9, 14], ['maple', 'spruce'], [], 4.4); grove(k, { x: -34, z: -4, w: 24, d: 30 }, 9, [9, 14], ['maple', 'spruce'], [], 4.4);
  const across = k.scenery.length;
  for (const x of [-26, -12, 4, 19, 31]) tree(k, k.pick(['maple', 'birch']), x + k.between(-2, 2), 26 + k.random() * 4, k.between(8, 11));
  for (const part of k.scenery.slice(across)) part.faint = true;
}
