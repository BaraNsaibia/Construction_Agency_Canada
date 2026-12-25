import { Kit } from '../kit.ts';
import { FLOORS_AT } from '../measures.ts';
import type { BuildingModel, MaterialName, Vec3 } from '../types.ts';
import { GARAGE, HOUSE } from './hillcrest.ts';

const [Y0, Y1, Y2] = FLOORS_AT;

/** Round run of pipe or duct through the given points. */
function run(k: Kit, material: MaterialName, points: Vec3[], thick: number) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], long = Math.hypot(...d), [dx, dy, dz] = d.map((v) => v / long), w = 1 + dy, n = Math.hypot(dz, dx, w);
    k.cylinder(material, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [thick, long + thick * 0.8, thick], { quaternion: w < 1e-6 ? [1, 0, 0, 0] : [dz / n, 0, -dx / n, w / n], line: 'none' });
  }
}

/** What runs through the floors and walls of Hillcrest: water, electricity and fresh air. The team follows this work too. */
export function hillcrestServices(): Pick<BuildingModel, 'parts' | 'components'> {
  const k = new Kit(7, [...FLOORS_AT]), wall = GARAGE.x + GARAGE.w / 2 - 0.3, left = HOUSE.x - HOUSE.w / 2 + 0.4, right = HOUSE.x + HOUSE.w / 2 - 0.35;
  // Below the joists of the floor above.
  const under = (y: number) => y - 0.42;

  // Hot and cold water from the tank in the garage, and the drains that lead out under the ground floor.
  k.begin('PL-0', 'plumbing', 0, 'frame');
  k.cylinder('steel', [wall - 0.2, 1.2, -3.6], [0.6, 1.7, 0.6], { line: 'none' });
  for (const [i, metal] of (['bronze', 'steel'] as const).entries()) {
    const y = under(Y1) + i * 0.07, z = -3.6 + i * 0.12;
    run(k, metal, [[wall - 0.2, 2, z], [wall - 0.2, y, z], [2.2, y, z], [2.2, Y0 + 0.5, z]], 0.032);
    run(k, metal, [[2.2, y, z], [right, y, z], [right, Y0 + 0.9, z]], 0.032);
  }
  run(k, 'zinc', [[2.2, Y0 + 0.3, -4.6], [2.2, -0.3, -4.6], [right, -0.42, -4.6], [right, Y0 + 0.4, -3.9]], 0.11);
  k.begin('PL-1', 'plumbing', 1, 'frame');
  for (const [i, metal] of (['bronze', 'steel'] as const).entries()) run(k, metal, [[right, Y0 + 0.9, -3.6 + i * 0.12], [right, Y1 + 0.5, -3.6 + i * 0.12], [right, Y1 + 0.5, -0.6 + i * 0.12], [7.2, Y1 + 0.5, -0.6 + i * 0.12]], 0.032);
  run(k, 'zinc', [[7.6, Y1 + 0.2, -0.6], [7.6, under(Y1), -0.6], [right, under(Y1) - 0.05, -0.6], [right, -0.4, -0.6]], 0.11);
  k.begin('PL-2', 'plumbing', 2, 'frame');
  run(k, 'zinc', [[right, Y1 + 0.3, -0.6], [right, Y2 + 0.5, -0.6], [HOUSE.x + 1.2, Y2 + 3.4, -0.6], [HOUSE.x + 1.2, Y2 + 4.3, -0.6]], 0.09);

  // The distribution board in the garage feeds a run of cable on every floor, with drops to sockets and switches.
  const cable = (level: number, y: number, z: number[], drops: number[]) => {
    k.begin(`EL-${level}`, 'electrical', level, 'frame');
    for (const at of z) {
      run(k, 'graphite', [[left, y, at], [right, y, at]], 0.03);
      for (const x of drops) { run(k, 'graphite', [[x, y, at], [x, y - 1.95, at]], 0.022); k.box('trim', [x, y - 1.98, at], [0.09, 0.13, 0.05], { line: 'none' }); }
    }
    run(k, 'graphite', [[left, y, Math.min(...z)], [left, y, Math.max(...z)]], 0.04);
  };
  cable(0, under(Y1) - 0.02, [-5.4, -1.2, 2.6, 5.8], [3.4, 5.6, 7.8]);
  k.box('graphite', [wall, 1.75, 1.4], [0.12, 0.95, 0.5], { line: 'none' }); run(k, 'graphite', [[wall, 2.2, 1.4], [wall, under(Y1), 1.4], [left, under(Y1), 1.4]], 0.05);
  cable(1, under(Y2), [-5.4, -1.9, 1.8, 5.8], [3.6, 6.2, 8.6]);
  cable(2, Y2 + 2.3, [-4.8, 0.4, 4.8], [4.2, 6.6]);

  // Fresh air: the unit hangs in the garage, one duct supplies the rooms and one takes used air back.
  const ducts = (level: number, y: number, x: number, z: number[]) => {
    k.begin(`VE-${level}`, 'ventilation', level, 'frame');
    k.box('zinc', [x, y, HOUSE.z], [0.36, 0.2, HOUSE.d - 1.6], { line: 'edges' });
    for (const at of z) { run(k, 'zinc', [[x, y, at], [x + 3.4, y, at]], 0.15); k.cylinder('trim', [x + 3.4, y - 0.12, at], [0.24, 0.06, 0.24], { line: 'none' }); }
  };
  ducts(0, under(Y1) + 0.02, 4.2, [-4.4, -1.6, 1.4, 4.4]);
  k.box('steel', [wall - 0.5, 2.7, -0.4], [0.9, 0.7, 1.2], { line: 'edges' }); run(k, 'zinc', [[wall - 0.1, 2.85, -0.4], [4.2, under(Y1), -0.4]], 0.2);
  ducts(1, under(Y2) + 0.02, 4.2, [-4.6, 0.2, 4.6]);
  run(k, 'zinc', [[4.2, under(Y1), 0.8], [4.2, under(Y2), 0.8]], 0.2);
  k.begin('VE-2', 'ventilation', 2, 'frame');
  run(k, 'zinc', [[4.2, under(Y2), 1.6], [4.2, Y2 + 0.3, 1.6], [3, Y2 + 0.3, 1.6]], 0.15); run(k, 'zinc', [[4.2, Y2 + 0.3, 1.6], [4.2, Y2 + 0.3, -3.6]], 0.15);
  return { parts: k.parts, components: [...k.components.values()] };
}
