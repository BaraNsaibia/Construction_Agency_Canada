import { FIELD, toCss, toLab } from './colour.ts';
import type { SceneState } from './scene.ts';

// Everything that changes with scroll. Position p is measured in chapters:
// whole numbers are where a chapter settles, and each holds until HOLD past it.
export const CHAPTERS = ['home', 'about', 'structure', 'services', 'building', 'contact'] as const;
export const LAST = CHAPTERS.length - 1;
export const HOLD = 0.42;
/** Up to here nothing at all changes, so a chapter at rest is one single picture. */
export const REST = 0.34;
/** Clear of the house even when its levels are separated. */
export const TOP = 24;
/** Top of the finished house and its chimney. */
export const CREST = 12.8;
/** Below the deepest foundation. */
export const FOOT = -3;
/** The family house of the opening chapters gives way to the house by the lake behind the project list. */
export const HOUSE_IN = (p: number) => (p < 3.5 ? 'hillcrest' : 'lakeside') as 'hillcrest' | 'lakeside';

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
  skin: [[1.2, 1], [1.21, 0], [2.4, 0], [2.92, 1]],
  life: [[1.2, 1], [1.21, 0], [2.6, 0], [3, 1]],
  base: [[1.2, 0], [1.21, 1], [3.42, 1], [3.7, 0]],
  explode: [[2.76, 0], [3, 1], [3.42, 1], [3.9, 0]],
  city: [[0.34, 1], [0.62, 0], [3.44, 0], [3.95, 1]],
  works: [[1.44, 0], [1.45, 1], [2.46, 1], [2.72, 0]],
  swing: [[1.45, -2.5], [2, -1.15], [REST + 2, -1.15], [2.46, -0.95], [2.72, -0.1]],
  // Late afternoon runs into dusk between the last two chapters.
  night: [[4.5, 0], [4.96, 1]],
  shadow: [[0.42, 0.3], [0.8, 0], [1.6, 0], [2, 0.34], [2.7, 0.34], [3, 0.22]],
  azimuth: chapters([0.6, 0.1, -0.66, -0.98, 0.66 - Math.PI * 2, 0.52 - Math.PI * 2]),
  elevation: chapters([0.02, 0.1, 0.13, 0.27, 0.46, 0.02]),
  distance: chapters([42, 47, 52, 60, 44, 40]),
  height: chapters([5.2, 5, 6.6, 7.6, 3, 4]),
  shift: chapters([0.2, -0.2, 0.2, 0.13, -0.19, 0.2]),
  sunAzimuth: [[HOLD, -0.62], [1, -0.5], [2, 0.25], [REST + 2, 0.25], [3, -0.1], [3.42, -0.1], [4, -0.5], [REST + 4, -0.5], [4.76, -1.5], [4.77, 1.5], [5, 1.4]],
  sunHeight: [[1, 0.66], [2, 0.72], [REST + 2, 0.72], [3, 0.85], [3.42, 0.85], [4, 0.78], [REST + 4, 0.78], [4.76, 0.03], [4.77, 0.8]],
  sunPower: [[REST + 2, 4.6], [3, 4.3], [3.42, 4.3], [4, 4.6], [4.42, 4.6], [4.64, 3.6], [4.76, 0], [4.77, 0], [5, 0.7]],
  ambient: [[1, 0.62], [2, 0.66], [REST + 2, 0.66], [3, 0.72], [3.42, 0.72], [4, 0.62], [4.42, 0.62], [5, 0.62]],
};

// Dusk passes through warm light before it settles into deep blue.
const BLENDS = ([[2.42, FIELD.stone], [3, FIELD.paper], [3.42, FIELD.paper], [3.95, FIELD.haze], [4.42, FIELD.haze], [4.64, '#e2bfa0'], [4.8, '#6f6574'], [5, FIELD.ink]] as const)
  .map(([at, c]) => [at, toLab(c)] as const);
const background = ([0, 1, 2] as const).map((k): Keys => BLENDS.map(([at, c]) => [at, c[k]]));

/** Field colours above and below the travelling line between drawing and building. */
function fields(p: number): { above: string; below: string } {
  if (p < 1) return { above: p > 0.401 ? FIELD.blueprint : FIELD.mist, below: FIELD.mist };
  if (p < 2.12) return { above: FIELD.blueprint, below: p < 1.45 ? FIELD.blueprint : FIELD.stone };
  const colour = toCss([sample(background[0], p), sample(background[1], p), sample(background[2], p)]);
  return { above: colour, below: colour };
}

export interface StageState extends SceneState { shift: number; above: string; below: string; dark: boolean }

export function stateAt(p: number): StageState {
  const values = Object.fromEntries(Object.entries(TRACKS).map(([name, keys]) => [name, sample(keys, p)])) as Record<keyof typeof TRACKS, number>;
  return { ...values, ...fields(p), dark: p > 4.74, drawing: values.cut < TOP - 0.01 };
}

/** Copy is clear while a chapter holds and gone while the building moves. */
export function copyOpacity(p: number, chapter: number) {
  const d = p - chapter;
  if (d < 0) return clamp(1 + d / 0.16);
  return chapter === LAST ? 1 : clamp(1 - (d - HOLD) / 0.12);
}

/**
 * Page extent of one chapter. Where ordinary content covers the building before the next chapter,
 * `gap` says over which scroll distance the building changes.
 */
/** Chapters per second. A flick of the finger plays the change at this speed instead of skipping most of it. */
export const PACE = 0.95;
/** One step of the story towards where the page has been scrolled. The further behind, the faster it catches up; `waiting` for the film, it slows down. */
export function advance(p: number, target: number, dt: number, waiting = false) {
  const far = target - p, most = dt * Math.max(PACE, Math.abs(far) * 1.4) * (waiting ? 0.4 : 1);
  const next = p + Math.sign(far) * Math.min(Math.abs(far) * (1 - Math.exp(-dt * 8)), most);
  return Math.abs(target - next) < 0.0008 ? target : next;
}

export interface Span { top: number; height: number; gap?: { from: number; to: number } }

/** Scroll position in chapters: 0 is the top of the first section, 1 the top of the second. */
export function chapterAt(spans: Span[], y: number, view: number) {
  const last = spans.length - 1;
  for (let i = last; i >= 0; i--) {
    const { top, height, gap } = spans[i];
    if (y < top - 1 && i > 0) continue;
    if (i === last) return last;
    if (!gap) return i + clamp((y - top) / height);
    if (y <= gap.from) return i + HOLD * clamp((y - top) / Math.max(1, height - view));
    return i + HOLD + (1 - HOLD) * clamp((y - gap.from) / Math.max(1, gap.to - gap.from));
  }
  return 0;
}
