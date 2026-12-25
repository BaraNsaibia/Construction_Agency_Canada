// The scroll story is rendered once, offline, and played back as you scroll. This file is what the
// renderer (tools/film.ts) and the player (stage-loop.ts) have to agree on. It must not import three.js.
import { LAKE_FLOORS, LAKE_ROOF, SLAB } from './measures.ts';
import { CREST, FOOT, REST, TOP, smooth, type StageState } from './timeline.ts';

export const FOV = 30;
/** The film shows a little more than the screen, so its edges stay out of sight. */
export const FILM_ZOOM = 1.08;
/** Every eighth picture can be shown without the ones before it. */
export const KEY = 8;
const FRAMES = 128;

/** Stretches of the story in which the building changes. The change from chapter 3 to 4 happens behind the projects. */
export const MOVES = [0, 1, 2, 4].map((from) => ({ from: from + REST, to: from + 1 }));
/** The part of the film that lowers the cut through the building, floor by floor. */
export const FLOORS = MOVES.length;
export const FLOOR_CHAPTER = 4;

const cutAt = (level: number) => (level >= LAKE_ROOF ? 9 : LAKE_FLOORS[level + 1] - SLAB - 0.55);
/** Picture in the floor part at which this level is laid open. The roof stands for the whole building. */
export const floorFrame = (level: number) => (level >= LAKE_ROOF ? 0 : 30 + (LAKE_ROOF - 1 - level) * 24);
export const framesIn = (part: number) => (part === FLOORS ? floorFrame(0) + 1 : FRAMES);

/** Height of the cut in one picture of the floor part. */
export function cutIn(frame: number) {
  for (let level = LAKE_ROOF; level > 0; level--) {
    const a = floorFrame(level), b = floorFrame(level - 1);
    if (frame <= b) return cutAt(level) + (cutAt(level - 1) - cutAt(level)) * smooth((frame - a) / (b - a));
  }
  return cutAt(0);
}

/** Story position of one picture. */
export function positionOf(part: number, frame: number) {
  if (part === FLOORS) return FLOOR_CHAPTER;
  const { from, to } = MOVES[part];
  return from + ((to - from) * frame) / (FRAMES - 1);
}

export type Shown = { rest: number } | { part: number; frame: number };
/** What to show at a story position: a chapter at rest, or one picture of a move. */
export function shownAt(p: number): Shown {
  const chapter = Math.floor(p + 1e-6), part = MOVES.findIndex((m) => p > m.from && p < m.to);
  if (part >= 0) {
    const frame = Math.round(((p - MOVES[part].from) / (MOVES[part].to - MOVES[part].from)) * (FRAMES - 1));
    if (frame > 0 && frame < FRAMES - 1) return { part, frame };
  }
  return { rest: p - chapter > 0.7 ? chapter + 1 : chapter };
}

/** Place of a point beside the building, measured from the middle of the picture in picture heights. */
export function project(s: Pick<StageState, 'elevation' | 'distance' | 'height'>, y: number, column = 0): [x: number, y: number] {
  const up = y - s.height, scale = 0.5 / Math.tan((FOV * Math.PI) / 360) / (s.distance - up * Math.sin(s.elevation));
  return [column * scale, -up * Math.cos(s.elevation) * scale];
}

/** How far the travelling line runs on past the building, above and below, in picture heights. */
export type Reach = readonly [above: number, below: number];
export const REACH = { wide: [-0.85, 0.8], tall: [-2.4, 1.2] } as const satisfies Record<string, Reach>;

/** Height of the line between drawing and building. It follows the cut, then runs on out of the picture. */
export function lineAt(s: StageState, [above, below]: Reach) {
  const f = Math.min(1, Math.max(0, (s.cut - FOOT) / (CREST - FOOT)));
  const up = smooth(Math.max(0, (f - 0.72) / 0.28)), down = smooth(Math.max(0, (0.24 - f) / 0.24)), y = project(s, s.cut)[1];
  return s.cut >= TOP ? above : y + (above - y) * up + (below - y) * down;
}
