// The scroll story is rendered once, offline, and played back as you scroll. This file is what the
// renderer (tools/film.ts) and the player (stage-loop.ts) have to agree on. It must not import three.js.
import { CREST, FOOT, REST, TOP, smooth, type StageState } from './timeline.ts';

export const FOV = 30;
/** The film shows a little more than the screen, so its edges stay out of sight. */
export const FILM_ZOOM = 1.08;
/** Every eighth picture can be shown without the ones before it. */
export const KEY = 8;
/** Pictures in one change of the building. */
export const FRAMES = 128;

/** Stretches of the story in which the building changes. */
export const MOVES = [0, 1].map((from) => ({ from: from + REST, to: from + 1 }));

/** Story position of one picture. */
export function positionOf(part: number, frame: number) {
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
