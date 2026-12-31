import { LAST, chapterAt, smooth } from '../../building/timeline.ts';
import type { StageLayout } from './stage-layout.ts';
import { createTurns } from './turns.ts';

interface Needs { layout: () => StageLayout; /** How far the building still is from its chapter. */ left: () => number; changed: () => void }

/** Distance in pixels after which a finger means the next chapter. */
const SWIPE = 24;
/** What has to be scrolled by hand between the last chapter and the page below, in parts of the way, to be taken along. */
const NUDGE = 0.12;
/** Milliseconds for the way from the last chapter to the page below. A picture that comes late counts for no more than SLOW: then the page is late as well, but never leaps. */
const GLIDE = 700, SLOW = 34;
const KEYS: Record<string, 1 | -1> = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 };
/** The first section below the story, and the stretch in which the scene gives way to it. */
const BELOW = LAST + 1, BETWEEN = LAST + 0.5;

/** Turns the pages of the scroll story: one turn of the wheel, one swipe or one key leads to the next chapter, all the way.
    While the scene stands still only the chapter counts. Where exactly the page has been scrolled to cannot be seen, and is put right afterwards. */
export function createSteps({ layout, left, changed }: Needs) {
  const abort = new AbortController(), { signal } = abort, passive = { signal, passive: true };
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), tells = 'onscrollend' in window, turn = createTurns();
  let goal = Math.round(chapterAt(layout().spans, scrollY));
  /** Where the page is visibly being taken and how far that still is, its last position, and the direction of the last movement. */
  let target: number | null = null, far = 0, seen = scrollY, way = 0;
  /** The page may still roll on by itself. Coming from below, that ends at the last chapter. */
  let thrown = false, touching = false, swipe: { x: number; y: number } | null = null, idle = 0, gliding = 0;
  /** Since when the wheel has found the page at rest, and in which place. */
  let rested = 0, where = -1;

  const last = () => layout().spans[LAST].top, below = () => layout().next;
  const place = (y: number) => (y >= below() - 2 ? BELOW : y > last() + 2 ? BETWEEN : goal);
  const panelOpen = () => document.body.hasAttribute('data-scroll-locked');
  const busy = (near: number) => (target !== null && Math.abs(scrollY - target) > 2) || left() > near;
  const wait = (ms: number) => { clearTimeout(idle); idle = window.setTimeout(settle, ms); };

  function take(y: number, visibly: boolean) {
    const from = scrollY, time = GLIDE * (0.4 + 0.6 * Math.min(1, Math.abs(from - y) / (below() - last())));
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
      scrollTo({ top: from + (y - from) * smooth(gone), behavior: 'instant' });
      if (gone < 1) gliding = requestAnimationFrame(glide); else { target = null; wait(60); }
    };
    gliding = requestAnimationFrame(glide);
    // In a hidden window no pictures are made.
    wait(3000);
  }

  function step(by: number) {
    const at = place(scrollY), to = by > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1;
    if (to < 0 || to > BELOW || scrollY > below() + 2) return;
    way = by;
    if (to < BELOW) goal = to;
    // Between chapters the scene stands still, so the page may jump. What lies below visibly scrolls in.
    if (to === BELOW) take(below(), true); else take(layout().spans[to].top, at > LAST);
    changed();
  }

  /** Once nothing scrolls any more: the page never stays between two sections. */
  function settle() {
    clearTimeout(idle);
    if (touching) return;
    if (panelOpen()) { wait(300); return; }
    const y = scrollY, at = place(y);
    target = null;
    thrown = false;
    if (at === BELOW) return;
    if (at < BETWEEN) { if (Math.abs(y - layout().spans[goal].top) > 1) take(layout().spans[goal].top, false); return; }
    const gone = (y - last()) / (below() - last());
    take((way < 0 ? gone > 1 - NUDGE : gone > NUDGE) ? below() : last(), true);
  }

  addEventListener('scroll', () => {
    const y = scrollY;
    if (target !== null) {
      const now = Math.abs(y - target);
      if (now <= far + 2) { far = now; return; }
      // Something else moves the page: it has the last word.
      target = null;
    }
    if (Math.abs(y - seen) > 1) way = Math.sign(y - seen);
    seen = y;
    // The scroll bar, a link or a search in the page: the building follows, from chapter to chapter.
    const to = y > last() + 2 ? LAST : thrown ? goal : Math.round(chapterAt(layout().spans, y));
    if (to !== goal) { goal = to; changed(); }
    wait(tells ? 1000 : 160);
  }, passive);
  addEventListener('scrollend', () => { if (target === null) settle(); }, passive);

  addEventListener('wheel', (e) => {
    if (e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) || panelOpen()) return;
    const by = Math.sign(e.deltaY), now = performance.now(), at = place(scrollY), moving = busy(0.02);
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
    thrown = false;
    const { clientX: x, clientY: y } = e.touches[0];
    swipe = e.touches.length === 1 && !panelOpen() && !(e.target as Element).closest('.panel') && (visualViewport?.scale ?? 1) < 1.01 ? { x, y } : null;
  }, passive);
  addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) swipe = null;
    if (!swipe) { thrown = true; return; }
    const up = swipe.y - e.touches[0].clientY, across = swipe.x - e.touches[0].clientX;
    if (Math.abs(up) < SWIPE || Math.abs(up) < Math.abs(across) * 1.2) return;
    swipe = null;
    // A finger is never mistaken for the end of an earlier movement, so it may hurry the story, or turn it back.
    if (!busy(0.3) || Math.sign(up) !== way) step(Math.sign(up));
  }, passive);
  const lift = (left: number) => { touching = left > 0; if (!touching) wait(target !== null ? 3000 : tells ? 400 : 160); };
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
    if (!busy(0.02)) step(by);
  }, { signal });

  // A link or the scroll bar takes over.
  addEventListener('pointerdown', () => { thrown = false; if (target !== null) { target = null; wait(tells ? 1000 : 160); } }, passive);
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
