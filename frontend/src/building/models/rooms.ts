import { STUD } from '../carpentry.ts';
import type { Kit } from '../kit.ts';
import type { MaterialName } from '../types.ts';

const IN = STUD * 2 + 0.03;

/** Joists with a boarded floor on top; `y` is the finished floor. */
export function floor(k: Kit, id: string, level: number, x: number, z: number, w: number, d: number, y: number, along: 'x' | 'z', deep = 0.28) {
  k.begin(`J-${id}`, 'slab', level, 'frame');
  const n = Math.round((along === 'x' ? d : w) / 0.4), long = (along === 'x' ? w : d) - STUD * 2;
  for (let i = 0; i <= n; i++) { const t = (i / n - 0.5) * ((along === 'x' ? d : w) - STUD * 2 - 0.05); k.box('pine', along === 'x' ? [x, y - 0.05 - deep / 2, z + t] : [x + t, y - 0.05 - deep / 2, z], along === 'x' ? [long, deep, 0.05] : [0.05, deep, long], { line: 'edges' }); }
  k.box('plywood', [x, y - 0.035, z], [w - STUD * 2, 0.03, d - STUD * 2], { line: 'edges' });
}

/** Finished floor and ceiling of one storey. */
export function finish(k: Kit, x: number, z: number, w: number, d: number, y: number, clear: number | null, cover: MaterialName) {
  k.box(cover, [x, y - 0.01, z], [w - IN, 0.03, d - IN], { line: 'none' });
  if (clear) k.box('plaster', [x, y + clear, z], [w - IN, 0.02, d - IN], { line: 'none' });
}
/** Stair between two floors, climbing towards -z. */
export function stair(k: Kit, key: string, level: number, x: number, z: number, w: number, from: number, to: number) {
  k.begin(key, 'stair', level, 'frame');
  const n = Math.round((to - from) / 0.185), rise = (to - from) / n, run = 0.255;
  for (let i = 0; i < n; i++) k.box('oak', [x, from + rise * (i + 1) - 0.02, z - run * i], [w, 0.045, run + 0.03], { line: 'edges' }).box('trim', [x, from + rise * (i + 0.5), z - run * i + run / 2], [w, rise, 0.02], { line: 'none' });
  for (const s of [-1, 1]) k.strut('trim', [x + s * (w / 2 + 0.02), from + 0.02, z + 0.1], [x + s * (w / 2 + 0.02), to - 0.12, z - run * n], 0.05, { line: 'none' });
}
