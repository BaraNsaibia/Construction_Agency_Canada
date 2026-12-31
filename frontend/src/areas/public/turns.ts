/** Milliseconds without movement after which the next one is meant anew. */
const PAUSE = 180;
/** From this size on, equal steps come from the notches of a mouse wheel. */
const NOTCH = 50;
/** How long a chapter stays at least while somebody keeps turning the wheel. */
const STAY = 500;

/** Tells one turn of the wheel, or one swipe on a touchpad, from the next. A touchpad goes on sending ever smaller
    steps for a second or two after the fingers have left it, and those must not turn a second page. */
export function createTurns() {
  let last = -Infinity, way = 0, sizes: number[] = [];
  /** Whether this step asks for the next chapter. `still` says for how long the page has been at rest: -1 while it moves. */
  return (delta: number, now: number, still: number) => {
    const size = Math.abs(delta), anew = now - last > PAUSE || (Math.sign(delta) !== way && size > 3);
    if (anew) { sizes = []; way = Math.sign(delta); }
    const usual = sizes.reduce((sum, x) => sum + x, 0) / sizes.length, known = sizes.length > 2;
    const harder = known && size > Math.max(12, usual * 1.5), notches = known && size >= NOTCH && sizes.every((x) => x === size);
    last = now;
    sizes = [...sizes.slice(-3), size];
    return still >= 0 && (anew || harder || (notches && still >= STAY));
  };
}
