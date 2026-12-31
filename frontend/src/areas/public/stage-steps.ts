import { LAST, chapterAt, smooth } from '../../building/timeline.ts';
import type { StageLayout } from './stage-layout.ts';
import { createTurns } from './turns.ts';

interface Needs { layout: () => StageLayout; /** How far the building still is from its chapter. */ left: () => number; changed: () => void; /** The scene and the first section below it. */ pages: HTMLElement[] }

/** Distance in pixels after which a finger means the next chapter. */
const SWIPE = 16;
/** What has to be scrolled by hand between the last chapter and the page below, in parts of the way, to be taken along: down, and back up. */
const NUDGE = { down: 0.12, up: 0.03 };
/** Milliseconds for the way from the last chapter to the page below. A picture that comes late counts for no more than SLOW: then the page is late as well, but never leaps. */
const GLIDE = 700, SLOW = 34;
const KEYS: Record<string, 1 | -1> = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 };
/** The first section below the story, and the stretch in which the scene gives way to it. */
const BELOW = LAST + 1, BETWEEN = LAST + 0.5;

/** Turns the pages of the scroll story: one turn of the wheel, one swipe or one key leads to the next chapter, all the way.
    While the scene stands still only the chapter counts. Where exactly the page has been scrolled to cannot be seen, and is put right afterwards. */
export function createSteps({ layout, left, changed, pages }: Needs) {
  const abort = new AbortController(), { signal } = abort, passive = { signal, passive: true };
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), tells = 'onscrollend' in window, turn = createTurns();
  let goal = Math.round(chapterAt(layout().spans, scrollY));
  /** Where the page is visibly being taken and how far that still is, its last position, and the direction of the last movement. */
  let target: number | null = null, far = 0, seen = scrollY, way = 0;
  /** When the page last moved, and how fast, in pixels per millisecond. */
  let since = 0, pace = 0;
  /** The page may still roll on by itself. Coming from below, that ends at the last chapter. */
  let thrown = false, touching = false, swipe: { x: number; y: number; since: number } | null = null, idle = 0, gliding = 0;
  /** This finger turns a page, so the browser must not scroll with it. */
  let held = false;
  /** Since when the wheel has found the page at rest, and in which place. */
  let rested = 0, where = -1;

  const last = () => layout().spans[LAST].top, below = () => layout().next;
  const place = (y: number) => (y >= below() - 2 ? BELOW : y > last() + 2 ? BETWEEN : goal);
  const panelOpen = () => document.body.hasAttribute('data-scroll-locked');
  const busy = () => (target !== null && Math.abs(scrollY - target) > 2) || left() > 0.02;
  const wait = (ms: number) => { clearTimeout(idle); idle = window.setTimeout(settle, ms); };

  /** Brings the page to a place. A finger or a page that already moves hands over its `speed`, so that nothing stops in between. */
  function take(y: number, visibly: boolean, speed = 0) {
    const from = scrollY, up = y < from, whole = GLIDE * (0.4 + 0.6 * Math.min(1, Math.abs(from - y) / (below() - last())));
    const push = (ms: number) => Math.min(2.4, Math.max(0, (speed * ms) / (y - from || 1))), time = whole / (1 + push(whole) / 4), start = push(time);
    cancelAnimationFrame(gliding);
    far = Math.abs(from - y);
    seen = y;
    if (!visibly || calm.matches) { target = null; scrollTo({ top: y, behavior: 'instant' }); return; }
    target = y;
    let gone = 0, before = performance.now();
    const glide = (now: number) => {
      if (target !== y) return;
      gone = Math.min(1, gone + Math.max(0, Math.min(SLOW, now - before)) / time);
      before = now;
      const to = from + (y - from) * Math.min(1, smooth(gone) + start * gone * (1 - gone) ** 2);
      // Where the page still rolls by itself and is ahead, it is not pulled back.
      scrollTo({ top: up ? Math.max(y, Math.min(to, scrollY)) : Math.min(y, Math.max(to, scrollY)), behavior: 'instant' });
      if (gone < 1) gliding = requestAnimationFrame(glide); else { target = null; wait(60); }
    };
    gliding = requestAnimationFrame(glide);
    // In a hidden window no pictures are made.
    wait(3000);
  }

  function step(by: number, speed = 0) {
    // On its way back up to the scene the page counts as there already: the building may go on while it arrives.
    const inSight = scrollY > last() + 2, back = inSight && target === last();
    const at = back && (by < 0 || goal < LAST) ? goal : place(scrollY), to = by > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1;
    if (to < 0 || to > BELOW || scrollY > below() + 2) return;
    way = by;
    if (to < BELOW) goal = to;
    // Between chapters the scene stands still, so the page may jump. What lies below visibly scrolls in.
    if (to === BELOW) take(below(), true, speed); else if (!inSight) take(layout().spans[to].top, false); else if (!back) take(last(), true, speed);
    changed();
  }

  /** Once nothing scrolls any more: the page never stays between two sections. */
  function settle() {
    clearTimeout(idle);
    if (touching) return;
    if (panelOpen()) { wait(300); return; }
    const y = scrollY, at = place(y);
    target = null;
    // A link may have moved the page a moment ago, and the story has not heard of it yet.
    if (Math.abs(y - seen) > 1) { seen = y; requestAnimationFrame(() => wait(tells ? 1000 : 160)); return; }
    if (at !== BETWEEN) thrown = false;
    if (at === BELOW) return;
    if (at < BETWEEN) { if (Math.abs(y - layout().spans[goal].top) > 1) take(layout().spans[goal].top, false); return; }
    const gone = (y - last()) / (below() - last());
    take((way < 0 ? gone > 1 - NUDGE.up : gone > NUDGE.down) ? below() : last(), true, performance.now() - since < 60 ? pace : 0);
  }

  addEventListener('scroll', () => {
    const y = scrollY;
    if (target !== null) {
      const now = Math.abs(y - target);
      if (now <= far + 2) { far = now; return; }
      // Something else moves the page: it has the last word.
      target = null;
    }
    const now = performance.now();
    if (Math.abs(y - seen) > 1) { way = Math.sign(y - seen); pace = (y - seen) / Math.max(8, now - since); }
    seen = y;
    since = now;
    // Rolling up out of the page below, it is taken along at once, not only when it has run out of speed.
    if (thrown && !touching && way < 0 && y > last() + 2 && y < below() - NUDGE.up * (below() - last())) { goal = LAST; take(last(), true, pace); changed(); return; }
    // The scroll bar, a link or a search in the page: the building follows, from chapter to chapter.
    const to = y > last() + 2 ? LAST : thrown ? goal : Math.round(chapterAt(layout().spans, y));
    if (to !== goal) { goal = to; changed(); }
    wait(tells ? 1000 : 160);
  }, passive);
  addEventListener('scrollend', () => { if (target === null) settle(); }, passive);

  addEventListener('wheel', (e) => {
    if (e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) || panelOpen()) return;
    // When it happened, not when a busy computer gets round to it.
    const by = Math.sign(e.deltaY), now = e.timeStamp, at = place(scrollY), moving = busy();
    if (moving || at !== where) { rested = now; where = at; }
    const meant = turn(e.deltaY * [1, 40, 800][e.deltaMode], now, !moving ? now - rested : by === way ? -1 : 0);
    // Below the story the page scrolls as always. Only the rest of the swipe that led there is held back.
    if (scrollY > below() + 2 || (at === BELOW && by > 0 && meant && !moving)) { thrown = true; return; }
    if (e.cancelable) e.preventDefault();
    if (meant) step(by);
    // The browser no longer asks when a movement began further down.
    if (!e.cancelable) { thrown = true; wait(tells ? 1000 : 160); }
  }, { signal, passive: false });

  addEventListener('touchstart', (e) => {
    touching = true;
    thrown = held = false;
    pace = 0;
    const { clientX: x, clientY: y } = e.touches[0], section = (e.target as Element).closest<HTMLElement>('.panel');
    swipe = e.touches.length === 1 && !panelOpen() && (!section || pages.includes(section)) && (visualViewport?.scale ?? 1) < 1.01 ? { x, y, since: e.timeStamp } : null;
  }, passive);
  // At the upper edge of the page below, a finger that pulls back turns the page like anywhere else. Everything further down scrolls as always.
  for (const page of pages) page.addEventListener('touchmove', (e) => {
    if (swipe && !held && scrollY <= below() + 2) {
      const up = swipe.y - e.touches[0].clientY;
      held = Math.abs(up) >= Math.abs(swipe.x - e.touches[0].clientX) && (up < 0 || (scrollY < below() - 2 && target !== below()));
    }
    if (held && e.cancelable) e.preventDefault();
  }, { signal, passive: false });
  addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) swipe = null;
    if (!swipe) { thrown = !held; return; }
    const up = swipe.y - e.touches[0].clientY, across = swipe.x - e.touches[0].clientX;
    if (Math.abs(up) < SWIPE || Math.abs(up) < Math.abs(across) * 1.2) return;
    const speed = up / Math.max(8, e.timeStamp - swipe.since);
    swipe = null;
    thrown = !held;
    // Every swipe counts. A finger is never mistaken for the end of an earlier movement, so it may hurry the story, or turn it back.
    step(Math.sign(up), speed);
  }, passive);
  const lift = (left: number) => { touching = left > 0; if (!touching) wait(target !== null ? 3000 : place(scrollY) === BETWEEN ? 40 : tells ? 400 : 160); };
  addEventListener('touchend', (e) => lift(e.touches.length), passive);
  addEventListener('touchcancel', (e) => lift(e.touches.length), passive);
  // If what was touched is gone from the page, only this one still arrives.
  addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && touching) lift(0); }, passive);

  addEventListener('keydown', (e) => {
    thrown = false;
    const on = e.target as Element, by = e.key === ' ' && e.shiftKey ? -1 : KEYS[e.key];
    if (!by || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || panelOpen()) return;
    if (on.closest('input, textarea, select, [contenteditable]') || (e.key === ' ' && on.closest('button, summary'))) return;
    if (scrollY > below() + 2 || (place(scrollY) === BELOW && by > 0)) return;
    e.preventDefault();
    if (!busy()) step(by);
  }, { signal });

  // A link or the scroll bar takes over. A finger on the screen stops nothing: what it wants shows when it moves.
  addEventListener('pointerdown', (e) => { thrown = false; if (target !== null && e.pointerType !== 'touch') { target = null; seen = scrollY; wait(tells ? 1000 : 160); } }, passive);
  // Enlarged with two fingers, the page has to be moved freely.
  visualViewport?.addEventListener('resize', () => document.documentElement.toggleAttribute('data-enlarged', visualViewport!.scale > 1.01), passive);

  // Loading the page again may have left it anywhere.
  wait(1000);
  return {
    goal: () => goal,
    /** After the page has changed its size, the section on screen stays the same. */
    resized(before: StageLayout) {
      if (target !== null) return;
      const y = scrollY, { top } = layout().spans[goal];
      if (y >= before.next - 2) { if (y < below()) take(below(), false); }
      else if (y > before.spans[LAST].top + 2) wait(400);
      else if (Math.abs(top - before.spans[goal].top) > 1) take(top, false);
    },
    stop() { abort.abort(); clearTimeout(idle); cancelAnimationFrame(gliding); document.documentElement.removeAttribute('data-enlarged'); },
  };
}
