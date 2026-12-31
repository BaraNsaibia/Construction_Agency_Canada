import { describe, expect, it } from 'vitest';
import { createTurns } from '../../src/areas/public/turns.ts';

/** How many pages turn when these steps arrive, if a page takes 900 ms to turn. */
function pages(steps: [time: number, delta: number][]) {
  const turn = createTurns(), turned: number[] = [];
  let until = -Infinity;
  for (const [now, delta] of steps) if (turn(delta, now, now < until ? -1 : until === -Infinity ? 1e4 : now - until)) { turned.push(now); until = now + 900; }
  return turned;
}
/** A swipe on a touchpad: it grows for a moment, then rolls out for over a second. */
const swipe = (from: number, way = 1) => Array.from({ length: 95 }, (_, i): [number, number] => [from + i * 16, way * Math.max(1, Math.round(i < 8 ? 6 + i * 14 : 104 * 0.955 ** (i - 8)))]);

describe('one turn of the wheel', () => {
  it('turns one page for one notch, and for several in one go', () => {
    expect(pages([[0, 100]])).toEqual([0]);
    expect(pages([[0, 100], [70, 100], [150, 100], [240, 100], [330, 100]])).toEqual([0]);
  });
  it('turns one page for one swipe on a touchpad, however long it rolls out', () => {
    expect(pages(swipe(0))).toEqual([0]);
    expect(pages(swipe(0, -1))).toEqual([0]);
  });
  it('turns another one for the next swipe, even if the first one still rolls', () => {
    expect(pages([...swipe(0).filter(([t]) => t < 1100), ...swipe(1100)])).toHaveLength(2);
    expect(pages([...swipe(0), ...swipe(1800)])).toHaveLength(2);
  });
  it('gives every chapter its time while the wheel keeps turning', () => {
    const turned = pages(Array.from({ length: 60 }, (_, i): [number, number] => [i * 80, 100]));
    expect(turned.length).toBeGreaterThan(2);
    for (const [i, now] of turned.entries()) if (i) expect(now - turned[i - 1]).toBeGreaterThanOrEqual(1400);
  });
});
