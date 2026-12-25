import { FIELD, toRgb } from '../../building/colour.ts';
import { FILM_ZOOM, FLOORS, FLOOR_CHAPTER, REACH, floorFrame, lineAt, positionOf, project, shownAt } from '../../building/film.ts';
import { EXPLODE_GAP, LAKE_ROOF, SLAB, floorY } from '../../building/measures.ts';
import { REST, chapterAt, copyOpacity, stateAt, type Span, type StageState } from '../../building/timeline.ts';
import { createPlayer, type Pick } from './film-player.ts';

interface Elements { stage: HTMLElement; canvas: HTMLCanvasElement; labels: HTMLElement; story: HTMLElement; header: HTMLElement | null; onFallback: () => void }
const WIDE = 900;
/** Seconds in which the sharper picture of a chapter at rest comes in over the film. */
const SETTLE = 0.16;

/** Measure chapters and the content that covers the building between them. */
function measure(story: HTMLElement): Span[] {
  const view = innerHeight, offset = story.getBoundingClientRect().top + scrollY;
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, height: r.height }; };
  const chapters = [...story.querySelectorAll<HTMLElement>('[data-chapter]')];
  return chapters.map((el, i) => {
    const { top, height } = box(el), span: Span = { top: top - offset, height };
    const cover = el.nextElementSibling as HTMLElement | null, next = chapters[i + 1];
    if (cover?.dataset.cover && next) {
      const c = box(cover.firstElementChild ?? cover), end = c.top + c.height;
      // "before": the building waits, then changes in the open. "during": it changes while out of sight.
      span.gap = cover.dataset.cover === 'before' ? { from: end - view * 0.4, to: box(next).top } : { from: c.top, to: c.top + (c.height - view) * 0.6 };
    }
    return span;
  });
}

/** Runs the scroll story. Returns the controls the page needs. */
export function startStage({ stage, canvas, labels, story, header, onFallback }: Elements) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const copies = [...story.querySelectorAll<HTMLElement>('.copy')], panels = [...story.querySelectorAll<HTMLElement>('.panel')];
  let dirty = true, previous = 0, running = 0;
  const player = createPlayer(canvas, () => { dirty = true; });
  if (!player) { stage.dataset.fallback = ''; onFallback(); }

  let spans = measure(story), goal = chapterAt(spans, scrollY, innerHeight), p = goal;
  let level = LAKE_ROOF, floorAt = 0;
  /** The film picture shown last, its place on the reel, and how far the still has come in over it. */
  let film: { part: number; frame: number } | null = null, spot = -1, settled = 1;
  const abort = new AbortController(), { signal } = abort;

  function resize() {
    spans = measure(story);
    player?.resize(innerWidth, innerHeight);
    player?.use(innerWidth >= WIDE ? 'wide' : 'tall', Math.round(p - 0.2));
    dirty = true;
  }
  addEventListener('scroll', () => { dirty = true; }, { signal, passive: true });
  addEventListener('resize', resize, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(story);

  /** Which picture to show, and which one to lay over it once things are still. */
  function choose(dt: number): { base: Pick; over: Pick | null; state: StageState } | null {
    if (!player) return null;
    const exploring = p > FLOOR_CHAPTER - 0.1 && p < FLOOR_CHAPTER + 0.5, chapter = Math.round(p - 0.2);
    let want = shownAt(p), rest: Pick = 'rest' in want ? want : { rest: chapter };
    if (exploring && (floorAt > 0 || level < LAKE_ROOF)) {
      want = { part: FLOORS, frame: Math.round(floorAt) };
      if (floorAt === floorFrame(level)) rest = level < LAKE_ROOF ? { floor: level } : { rest: FLOOR_CHAPTER };
      player.wantStill(rest);
    }
    const settle = 'rest' in want || (want.part === FLOORS && floorAt === floorFrame(level));
    if ('part' in want && !calm.matches && player.has(want.part)) {
      const place = want.part * 1000 + want.frame, step = spot < 0 || Math.abs(place - spot) > 500 ? 1 : place - spot;
      spot = place;
      const found = player.nearest(want.part, want.frame, step);
      if (found) film = found;
      if (found && found.frame !== want.frame) dirty = true;
    } else if ('part' in want) film = null;
    else {
      // At rest, get the first pictures of the next move ready.
      const next = chapter >= FLOOR_CHAPTER ? 3 : Math.min(2, chapter);
      if (player.has(next) && Math.abs(goal - p) < 0.01) player.nearest(next, 1, 1);
      spot = -1;
    }
    const sharp = settle && player.stillReady(rest);
    settled = sharp && film ? Math.min(1, settled + dt / SETTLE) : sharp ? 1 : 0;
    if (settled === 1) film = null;
    if (film) return { base: film, over: sharp ? rest : null, state: stateAt(positionOf(film.part, film.frame)) };
    if (!player.stillReady(rest)) { player.wantStill(rest); rest = { rest: chapter }; }
    return player.stillReady(rest) ? { base: rest, over: null, state: stateAt(chapter) } : null;
  }

  function frame(now: number) {
    running = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - previous) / 1000 || 0.016);
    previous = now;
    if (!dirty) return;
    dirty = false;
    stage.dataset.moving = '';
    goal = chapterAt(spans, scrollY, innerHeight);
    const follow = calm.matches ? 1 : 1 - Math.exp(-dt * 8), quick = calm.matches ? 1 : 1 - Math.exp(-dt * 9);
    // An opened floor closes before the building goes on.
    const inside = goal > FLOOR_CHAPTER - 0.1 && goal < FLOOR_CHAPTER + 0.5, floorGoal = inside ? floorFrame(level) : 0;
    const target = floorAt > 0.5 ? Math.min(FLOOR_CHAPTER + REST, Math.max(FLOOR_CHAPTER, goal)) : goal;
    p += (target - p) * follow;
    if (Math.abs(target - p) < 0.0008) p = target;
    floorAt += (floorGoal - floorAt) * quick;
    if (Math.abs(floorGoal - floorAt) < 0.3) floorAt = floorGoal;

    const covered = panels.some((el) => { const r = el.getBoundingClientRect(); return r.top <= 0 && r.bottom >= innerHeight; });
    const wide = innerWidth >= WIDE, picked = choose(dt), s = picked?.state ?? stateAt(Math.round(p - 0.2));
    const scale = innerHeight * Math.min(1, innerWidth / innerHeight / (wide ? 1.62 : 1.25)), x = innerWidth * (0.5 + (wide ? s.shift : 0)), y = innerHeight * (wide ? 0.53 : 0.74);
    const line = y + lineAt(s, wide ? REACH.wide : REACH.tall) * scale;
    if (player && picked && !covered) {
      const height = scale * FILM_ZOOM, width = height * (wide ? 16 / 9 : 4 / 3);
      if (player.paint(picked.base, picked.over, settled, { left: x - width / 2, top: y - height / 2, width, height, line, above: toRgb(s.above), below: toRgb(s.below) })) stage.dataset.ready = '';
    }
    copies.forEach((copy, i) => {
      // Text also clears as its section scrolls away, but only once it comes close to the header.
      const { top, height } = spans[i], gone = scrollY - (top + height - innerHeight), leaving = gone / (innerHeight * 0.06);
      const room = leaving > 0 && leaving < 6 ? ((copy.firstElementChild ?? copy).getBoundingClientRect().top - (header?.offsetHeight ?? 0)) / (innerHeight * 0.12) : 0;
      // Nothing moves behind the closing text any more. It scrolls away like any text and only dissolves under the header.
      const closing = i === copies.length - 1, under = (header?.offsetHeight ?? 0) + gone;
      if (closing) copy.style.maskImage = gone > 0 ? `linear-gradient(transparent ${under.toFixed(0)}px, #000 ${(under + 20).toFixed(0)}px)` : '';
      const o = Math.min(copyOpacity(goal, i), closing ? 1 : Math.min(1, Math.max(0, 1 - Math.max(0, leaving), room)));
      copy.style.opacity = o.toFixed(3);
      copy.inert = o < 0.4;
    });
    placeLabels(s, x, y, scale);
    // The page paints the same two flat colours, for the moment before the first picture arrives.
    stage.style.setProperty('--above', s.above);
    stage.style.setProperty('--below', s.below);
    stage.style.setProperty('--edge', `${line.toFixed(1)}px`);
    const dark = s.dark || (line > innerHeight / 2 ? s.above : s.below) === FIELD.blueprint;
    // The page behind the stage follows it, so overscrolling never shows another colour.
    document.body.style.backgroundColor = line > innerHeight / 2 ? s.above : s.below;
    story.classList.toggle('on-dark', dark);
    labels.classList.toggle('on-dark', dark);
    paintHeader(s.dark || (line > 40 ? s.above : s.below) === FIELD.blueprint);
    if (p !== target || floorAt !== floorGoal || goal !== target || (film && settled > 0 && settled < 1)) dirty = true;
    if (!dirty) delete stage.dataset.moving;
  }

  /** The header is clear over the building and solid over ordinary content. */
  function paintHeader(stageDark: boolean) {
    if (!header) return;
    const middle = header.offsetHeight / 2;
    const under = panels.find((el) => { const r = el.getBoundingClientRect(); return r.top <= middle && r.bottom > middle; });
    const field = under?.dataset.field;
    header.style.setProperty('--head', field ? FIELD[field as keyof typeof FIELD] : 'transparent');
    header.dataset.tone = (field ? field === 'blueprint' || field === 'ink' : stageDark) ? 'light' : 'dark';
  }

  function placeLabels(s: StageState, x: number, y: number, scale: number) {
    const heights = Math.max(0, 1 - Math.abs(p - 1.17) / 0.33), layers = Math.max(0, 1 - Math.abs(p - 3.17) / 0.32);
    labels.style.opacity = String(Math.min(1, Math.max(heights, layers) * 2.2));
    if (!heights && !layers) return;
    labels.dataset.mode = heights ? 'heights' : 'uses';
    for (const el of labels.children as HTMLCollectionOf<HTMLElement>) {
      const l = Number(el.dataset.level), up = l < 0 ? -2.2 - 2 * s.explode : floorY(l) - SLAB / 2 + l * EXPLODE_GAP * s.explode;
      const [dx, dy] = project(s, up, 11.3);
      el.style.transform = `translate(${Math.round(x + dx * scale + 14)}px, ${Math.round(y + dy * scale)}px)`;
    }
  }

  resize();
  running = requestAnimationFrame(frame);
  return {
    showFloor(next: number) { level = next; dirty = true; },
    stop() { cancelAnimationFrame(running); abort.abort(); observer.disconnect(); player?.stop(); document.body.style.backgroundColor = ''; },
  };
}
export type StageControls = ReturnType<typeof startStage>;
