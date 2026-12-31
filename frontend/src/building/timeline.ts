import { FIELD } from './colour.ts';
import type { SceneState } from './scene.ts';

// Everything that changes with scroll. Position p is measured in chapters:
// whole numbers are where a chapter settles, and each holds until HOLD past it.
export const CHAPTERS = ['home', 'about', 'services'] as const;
export const LAST = CHAPTERS.length - 1;
export const HOLD = 0.42;
/** Up to here nothing at all changes, so a chapter at rest is one single picture. */
export const REST = 0.34;
/** Clear of the house. */
export const TOP = 24;
/** Top of the finished house and its chimney. */
export const CREST = 12.8;
/** Below the deepest foundation. */
export const FOOT = -3;

export type Keys = readonly (readonly [number, number])[];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Piecewise track: hold each value, ease between neighbours. */
export function sample(keys: Keys, p: number) {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [b, vb] = keys[i], [a, va] = keys[i - 1];
    if (p <= b) return va + (vb - va) * smooth((p - a) / (b - a || 1));
  }
  return keys[keys.length - 1][1];
}

/** One settled value per chapter, eased across the gaps between them. */
const chapters = (values: number[]): Keys =>
  values.flatMap((x, i): [number, number][] => (i === values.length - 1 ? [[i, x]] : [[i, x], [i + REST, x]]));

const TRACKS: Record<Exclude<keyof SceneState, 'drawing'> | 'shift', Keys> = {
  // The line first unbuilds the finished building into its drawing, then raises the frame out of it.
  cut: [[0.4, TOP], [0.401, CREST], [0.95, FOOT], [1.45, FOOT], [1.96, CREST], [2.06, TOP]],
  skin: [[1.2, 1], [1.21, 0]],
  life: [[1.2, 1], [1.21, 0]],
  base: [[1.2, 0], [1.21, 1]],
  explode: [[0, 0]],
  city: [[0.34, 1], [0.62, 0]],
  works: [[1.44, 0], [1.45, 1]],
  swing: [[1.45, -2.5], [2, -1.15]],
  night: [[0, 0]],
  shadow: [[0.42, 0.3], [0.8, 0], [1.6, 0], [2, 0.34]],
  azimuth: chapters([0.6, 0.1, -0.66]),
  elevation: chapters([0.02, 0.1, 0.13]),
  distance: chapters([42, 47, 52]),
  height: chapters([5.2, 5, 6.6]),
  shift: chapters([0.2, -0.2, 0.2]),
  sunAzimuth: [[HOLD, -0.62], [1, -0.5], [2, 0.25]],
  sunHeight: [[1, 0.66], [2, 0.72]],
  sunPower: [[0, 4.6]],
  ambient: [[1, 0.62], [2, 0.66]],
};

/** Field colours above and below the travelling line between drawing and building. */
function fields(p: number): { above: string; below: string } {
  if (p < 1) return { above: p > 0.401 ? FIELD.blueprint : FIELD.mist, below: FIELD.mist };
  return p < 2.12 ? { above: FIELD.blueprint, below: p < 1.45 ? FIELD.blueprint : FIELD.stone } : { above: FIELD.stone, below: FIELD.stone };
}

export interface StageState extends SceneState { shift: number; above: string; below: string }

export function stateAt(p: number): StageState {
  const values = Object.fromEntries(Object.entries(TRACKS).map(([name, keys]) => [name, sample(keys, p)])) as Record<keyof typeof TRACKS, number>;
  return { ...values, ...fields(p), drawing: values.cut < TOP - 0.01 };
}

/** Copy is clear while a chapter holds and gone while the building moves. */
export function copyOpacity(p: number, chapter: number) {
  const d = p - chapter;
  if (d < 0) return clamp(1 + (d + 0.16) / 0.16);
  return chapter === LAST ? 1 : clamp(1 - (d - HOLD) / 0.12);
}

/** Chapters per second. */
export const PACE = 0.8;
/** One step of the story towards where the page has been scrolled. The further behind, the faster it catches up; `waiting` for the film, it slows down. */
export function advance(p: number, target: number, dt: number, waiting = false) {
  const far = target - p, most = dt * Math.max(PACE, Math.abs(far) * 1.4) * (waiting ? 0.4 : 1);
  const next = p + Math.sign(far) * Math.min(Math.abs(far) * (1 - Math.exp(-dt * 8)), most);
  return Math.abs(target - next) < 0.0008 ? target : next;
}

/** Where the change that leads to a chapter ends. Coming back, that is where the chapter begins to move. */
const endOf = (p: number, chapter: number) => (chapter < p ? Math.min(p, chapter + REST) : chapter);
/** How much of the change towards a chapter is still to come. */
export const leftOf = (p: number, chapter: number) => Math.abs(p - endOf(p, chapter));
/** One step towards a chapter. What stands still on the way is left out: the building moves at once, and stops only at its goal. */
export function travel(p: number, chapter: number, dt: number, waiting = false) {
  if (p === chapter) return p;
  const here = Math.floor(p + 1e-6), from = p - here > REST ? p : chapter > p ? here + REST : here, end = endOf(from, chapter);
  const next = advance(from, end, dt, waiting);
  return next === end ? chapter : next;
}

/** Page extent of one chapter. */
export interface Span { top: number; height: number }

/** Scroll position in chapters: 0 is the top of the first section, 1 the top of the second. */
export function chapterAt(spans: Span[], y: number) {
  const last = spans.length - 1;
  for (let i = last; i > 0; i--) if (y >= spans[i].top - 1) return i === last ? last : i + clamp((y - spans[i].top) / spans[i].height);
  return clamp((y - spans[0].top) / spans[0].height);
}
