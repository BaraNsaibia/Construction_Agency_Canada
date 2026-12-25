import { describe, expect, it } from 'vitest';
import { FIELD } from '../../src/building/colour.ts';
import { FLOORS, KEY, MOVES, REACH, cutIn, floorFrame, framesIn, lineAt, positionOf, shownAt } from '../../src/building/film.ts';
import { LAKE_ROOF } from '../../src/building/measures.ts';
import { CREST, HOLD, LAST, PACE, REST, advance, chapterAt, copyOpacity, stateAt, type Span } from '../../src/building/timeline.ts';

const view = 800;
// Chapter, chapter with content that waits, chapter with content that hides the change, last chapter.
const spans: Span[] = [
  { top: 0, height: 1680 },
  { top: 1680, height: 1680, gap: { from: 6000, to: 7000 } },
  { top: 7000, height: 1680, gap: { from: 8680, to: 9600 } },
  { top: 11000, height: 800 },
];

describe('pace of the story', () => {
  const play = (from: number, to: number, dt = 1 / 60, waiting = false) => {
    const steps = [from];
    while (steps.at(-1) !== to && steps.length < 2000) steps.push(advance(steps.at(-1)!, to, dt, waiting));
    return steps;
  };
  it('plays the whole change after a flick, in both directions', () => {
    for (const [from, to] of [[0, 1], [3, 2]]) {
      const steps = play(from, to), largest = Math.max(...steps.slice(1).map((p, i) => Math.abs(p - steps[i])));
      expect(steps.at(-1)).toBe(to);
      // Never more than three of the 128 pictures of a change at once.
      expect(largest * 128).toBeLessThan(3.1);
      expect(steps.length / 60).toBeLessThan(2.2);
    }
  });
  it('hurries when it is several chapters behind, and never overshoots', () => {
    const steps = play(0, 4);
    expect(steps.length / 60).toBeLessThan(3.5);
    expect(Math.max(...steps)).toBe(4);
  });
  it('takes the same time on a slow screen, and waits for a film that lags', () => {
    expect(play(0, 1, 1 / 30).length / 30).toBeCloseTo(play(0, 1, 1 / 120).length / 120, 1);
    expect(advance(0, 1, 1 / 60, true)).toBeLessThan(PACE / 60);
  });
});

describe('scroll position in chapters', () => {
  it('starts at zero and ends at the last chapter', () => {
    expect(chapterAt(spans, 0, view)).toBe(0);
    expect(chapterAt(spans, 20000, view)).toBe(3);
  });
  it('is a whole number exactly at the top of each chapter', () => {
    spans.forEach((s, i) => expect(chapterAt(spans, s.top, view)).toBeCloseTo(i, 5));
  });
  it('holds still while content covers the building', () => {
    expect(chapterAt(spans, 3400, view)).toBeCloseTo(1 + HOLD, 5);
    expect(chapterAt(spans, 5999, view)).toBeCloseTo(1 + HOLD, 5);
  });
  it('has settled on the next chapter before the covering content leaves', () => {
    expect(chapterAt(spans, 9600, view)).toBe(3);
  });
  it('never runs backwards or jumps', () => {
    let last = 0;
    for (let y = 0; y <= 12000; y += 10) {
      const p = chapterAt(spans, y, view);
      expect(p).toBeGreaterThanOrEqual(last - 1e-9);
      expect(p - last).toBeLessThan(0.05);
      last = p;
    }
  });
});

describe('stage state', () => {
  it('shows the chapter colours when settled', () => {
    expect(stateAt(0).below).toBe(FIELD.mist);
    expect(stateAt(1).above).toBe(FIELD.blueprint);
    expect(stateAt(2).below).toBe(FIELD.stone);
    expect(stateAt(LAST).above).toBe('rgb(17, 31, 42)');
  });
  it('is finished at the start, bare while the frame stands, and lit at the end', () => {
    expect(stateAt(0)).toMatchObject({ skin: 1, life: 1, drawing: false, night: 0 });
    expect(stateAt(2.2)).toMatchObject({ skin: 0, life: 0, drawing: false });
    expect(stateAt(1.2).drawing).toBe(true);
    expect(stateAt(LAST)).toMatchObject({ night: 1, skin: 1, explode: 0, dark: true });
  });
  it('sweeps the colour line across the whole screen', () => {
    for (const reach of [REACH.wide, REACH.tall]) {
      expect(lineAt({ ...stateAt(0.4), cut: 30 }, reach)).toBeCloseTo(reach[0], 5);
      expect(lineAt(stateAt(1), reach)).toBeCloseTo(reach[1], 5);
    }
  });
  it('clears the text before the building moves', () => {
    expect(copyOpacity(1.3, 1)).toBe(1);
    expect(copyOpacity(1.6, 1)).toBe(0);
    expect(copyOpacity(LAST, LAST)).toBe(1);
  });
});

describe('film', () => {
  it('needs only one picture for a chapter at rest', () => {
    for (let i = 0; i < LAST; i++) {
      const { skin: _a, life: _b, base: _c, ...start } = stateAt(i), { skin: _d, life: _e, base: _f, ...end } = stateAt(i + REST - 1e-6);
      // Chapter 1 is a line drawing, where light has no effect.
      const unseen = i === 1 ? ['sunAzimuth', 'sunHeight', 'sunPower', 'ambient'] : [];
      for (const key of Object.keys(start) as (keyof typeof start)[]) if (typeof start[key] === 'number' && !unseen.includes(key) && !(key === 'cut' && start.cut > CREST)) expect(end[key], `${key} in chapter ${i}`).toBeCloseTo(start[key] as number, 4);
    }
  });
  it('runs from one chapter to the next without a gap', () => {
    MOVES.forEach(({ from, to }, part) => {
      expect(positionOf(part, 0)).toBe(from);
      expect(positionOf(part, framesIn(part) - 1)).toBeCloseTo(to, 9);
      expect(shownAt(from)).toEqual({ rest: Math.floor(from) });
      expect(shownAt(to)).toEqual({ rest: to });
      expect(shownAt(positionOf(part, 50))).toEqual({ part, frame: 50 });
    });
    expect(shownAt(3.6)).toEqual({ rest: 3 });
    expect(shownAt(3.9)).toEqual({ rest: 4 });
  });
  it('opens the floors in order', () => {
    let last = Infinity;
    for (let f = 0; f < framesIn(FLOORS); f++) { const cut = cutIn(f); expect(cut).toBeLessThanOrEqual(last); last = cut; }
    for (let l = LAKE_ROOF - 1; l >= 0; l--) expect(floorFrame(l)).toBeGreaterThan(floorFrame(l + 1));
    expect(KEY).toBeGreaterThan(1);
  });
});
