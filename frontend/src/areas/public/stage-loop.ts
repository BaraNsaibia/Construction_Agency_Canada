import { FIELD, toRgb } from '../../building/colour.ts';
import { FLOORS, FLOOR_CHAPTER, REACH, floorFrame, lineAt, positionOf, project, shownAt } from '../../building/film.ts';
import { EXPLODE_GAP, LAKE_ROOF, SLAB, floorY } from '../../building/measures.ts';
import { REST, advance, chapterAt, copyOpacity, stateAt, type StageState } from '../../building/timeline.ts';
import { createPlayer, type Pick, type Placing } from './film-player.ts';
import { layoutOf } from './first-picture.ts';
import { measure, middle, placing } from './stage-layout.ts';

interface Elements { stage: HTMLElement; canvas: HTMLCanvasElement; labels: HTMLElement; story: HTMLElement; header: HTMLElement | null; onFallback: () => void }
/** Seconds in which the sharper picture of a chapter at rest comes in over the film. */
const SETTLE = 0.16;
/** Seconds in which one chapter dissolves into the next where there is no film. */
const DISSOLVE = 0.5;
/** So many pictures behind, and the story waits for the film. */
const BEHIND = 6;

type Rgb = Placing['above'];
interface Picked { base: Pick; over: Pick | null; mix: number; state: StageState; /** While dissolving: how much is left of this earlier state. */ before?: { state: StageState; mix: number } }
const same = (a: Pick | null, b: Pick | null) => JSON.stringify(a) === JSON.stringify(b);
const blend = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as unknown as Rgb;

/** Writes to the page only what is new. Everything else costs a phone time it needs for the picture. */
function writer() {
  const last = new Map<object, Record<string, string>>();
  return (el: HTMLElement, name: string, value: string) => {
    const known = last.get(el) ?? {};
    if (known[name] === value) return;
    known[name] = value;
    last.set(el, known);
    if (name.startsWith('data-')) el.setAttribute(name, value); else el.style.setProperty(name, value);
  };
}

/** Runs the scroll story. Returns the controls the page needs. */
export function startStage({ stage, canvas, labels, story, header, onFallback }: Elements) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), write = writer(), theme = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  const copies = [...story.querySelectorAll<HTMLElement>('.copy')], levels = [...labels.children] as HTMLElement[];
  let dirty = true, previous = 0, running = 0, painted = false, moving = false;
  const player = createPlayer(canvas, () => { dirty = true; });
  if (!player) { stage.dataset.fallback = ''; onFallback(); }

  let l = measure(stage, story, header), goal = chapterAt(l.spans, scrollY, l.view), p = goal;
  let level = LAKE_ROOF, floorAt = 0;
  /** The film picture shown last, its place on the reel, how far it is from the wanted one, and how far the still has come in over it. */
  let film: { part: number; frame: number } | null = null, spot = -1, lag = 0, settled = 1;
  /** The still shown last, the one before it, and how far the change between them has come. */
  let still: Pick | null = null, earlier: Pick | null = null, dissolved = 1;
  const abort = new AbortController(), { signal } = abort;

  function resize() {
    l = measure(stage, story, header);
    player?.resize(l.width, l.view, l.shape !== 'wide');
    player?.use(layoutOf(l.shape), Math.round(p - 0.2));
    dirty = true;
  }
  addEventListener('scroll', () => { dirty = true; }, { signal, passive: true });
  addEventListener('resize', resize, { signal });
  const observer = new ResizeObserver(resize);
  for (const el of [story, ...story.querySelectorAll('.panel')]) observer.observe(el);
  void document.fonts.ready.then(() => { if (!signal.aborted) resize(); });

  const chapterOf = (pick: Pick) => ('rest' in pick ? pick.rest : FLOOR_CHAPTER);

  /** Which picture to show, and which one to lay over it once things are still. */
  function choose(dt: number): Picked | null {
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
      const place = want.part * 1000 + want.frame, step = spot < 0 || Math.abs(place - spot) > 500 ? 1 : (place - spot) / (dt * 60);
      spot = place;
      const found = player.nearest(want.part, want.frame, step);
      if (found) film = found;
      lag = found ? Math.abs(found.frame - want.frame) : 0;
      if (lag) dirty = true;
    } else if ('part' in want) { film = null; lag = 0; } else {
      // At rest, get the first pictures of the next move ready.
      const next = chapter >= FLOOR_CHAPTER ? 3 : Math.min(2, chapter);
      if (player.has(next) && Math.abs(goal - p) < 0.01) player.nearest(next, 1, 1);
      spot = -1;
      lag = 0;
    }
    const sharp = settle && player.stillReady(rest);
    settled = sharp && film ? Math.min(1, settled + dt / SETTLE) : sharp ? 1 : 0;
    if (settled === 1) film = null;
    if (film) {
      still = sharp ? rest : null;
      dissolved = 1;
      return { base: film, over: sharp ? rest : null, mix: settled, state: stateAt(positionOf(film.part, film.frame)) };
    }
    if (!player.stillReady(rest)) { player.wantStill(rest, true); rest = { rest: chapter }; if (!player.stillReady(rest)) player.wantStill(rest, true); }
    if (!player.stillReady(rest)) return null;
    if (!same(rest, still)) { earlier = still; still = rest; dissolved = earlier && !calm.matches && player.stillReady(earlier) ? 0 : 1; }
    dissolved = Math.min(1, dissolved + dt / DISSOLVE);
    const state = stateAt(chapterOf(rest));
    if (dissolved === 1 || !earlier) return { base: rest, over: null, mix: 0, state };
    return { base: earlier, over: rest, mix: dissolved, state, before: { state: stateAt(chapterOf(earlier)), mix: 1 - dissolved } };
  }

  function frame(now: number) {
    running = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - previous) / 1000 || 0.016);
    previous = now;
    if (!dirty) return;
    dirty = false;
    if (!moving) { moving = true; stage.dataset.moving = ''; }
    const at = scrollY, { view } = l;
    goal = chapterAt(l.spans, at, view);
    const covered = l.panels.some((x) => x.top <= at && x.bottom >= at + view);
    const quick = calm.matches ? 1 : 1 - Math.exp(-dt * 9);
    // An opened floor closes before the building goes on.
    const inside = goal > FLOOR_CHAPTER - 0.1 && goal < FLOOR_CHAPTER + 0.5, floorGoal = inside ? floorFrame(level) : 0;
    const target = floorAt > 0.5 ? Math.min(FLOOR_CHAPTER + REST, Math.max(FLOOR_CHAPTER, goal)) : goal;
    // Out of sight there is nothing to watch.
    p = calm.matches || (covered && floorAt <= 0.5) ? target : advance(p, target, dt, lag > BEHIND);
    floorAt += (floorGoal - floorAt) * quick;
    if (Math.abs(floorGoal - floorAt) < 0.3) floorAt = floorGoal;
    player?.follow(p, at > 40);

    const picked = choose(dt), s = picked?.state ?? stateAt(Math.round(p - 0.2)), reach = l.shape === 'wide' ? REACH.wide : REACH.tall;
    const lineOf = (state: StageState) => l.y + lineAt(state, reach) * l.scale, line = lineOf(s);
    if (player && picked && !covered) {
      let above: Rgb = toRgb(s.above), below: Rgb = toRgb(s.below);
      if (picked.before) {
        const { state, mix } = picked.before, old = toRgb(lineOf(state) > view / 2 ? state.above : state.below);
        above = below = blend(line > view / 2 ? above : below, old, mix);
      }
      if (player.paint(picked.base, picked.over, picked.mix, { ...placing(l, s), line, above, below }) && !painted) { painted = true; stage.dataset.ready = ''; }
    }
    copies.forEach((copy, i) => {
      // Text also clears as its section scrolls away, but only once it comes close to the header.
      const { top, height } = l.spans[i], gone = at - (top + height - view), leaving = gone / (view * 0.06);
      const room = leaving > 0 && leaving < 6 ? (l.texts[i].top - gone - l.header) / (view * 0.12) : 0;
      // Nothing moves behind the closing text any more. It scrolls away like any text and only dissolves under the header.
      const closing = i === copies.length - 1, under = l.header + gone;
      if (closing) write(copy, 'mask-image', gone > 0 && gone < view ? `linear-gradient(transparent ${under.toFixed(0)}px, #000 ${(under + 20).toFixed(0)}px)` : 'none');
      const o = Math.min(copyOpacity(goal, i), closing ? 1 : Math.min(1, Math.max(0, 1 - Math.max(0, leaving), room)));
      write(copy, 'opacity', o.toFixed(2));
      if (copy.inert !== o < 0.4) copy.inert = o < 0.4;
    });
    if (l.shape === 'wide') placeLabels(s, middle(l, s), l.y, l.scale);
    const dark = s.dark || (line > view / 2 ? s.above : s.below) === FIELD.blueprint;
    story.classList.toggle('on-dark', dark);
    labels.classList.toggle('on-dark', dark);
    paintHeader(at, s.dark || (line > 40 ? s.above : s.below) === FIELD.blueprint);
    if (p !== target || floorAt !== floorGoal || goal !== target || (film && settled > 0 && settled < 1) || dissolved < 1) dirty = true;
    if (!painted || !dirty) behind(s, line);
    if (!dirty) { moving = false; delete stage.dataset.moving; }
  }

  /** The page behind the picture has the same flat colours: before the first picture arrives, when overscrolling, and in the bars of the browser. */
  function behind(s: StageState, line: number) {
    write(stage, '--above', s.above);
    write(stage, '--below', s.below);
    write(stage, '--edge', `${line.toFixed(1)}px`);
    const main = line > l.view / 2 ? s.above : s.below;
    write(document.body, 'background-color', main);
    const under = l.panels.find((x) => x.top <= scrollY + 1 && x.bottom > scrollY + 1)?.field, bar = (under && FIELD[under]) ?? main;
    if (theme && theme.content !== bar) theme.content = bar;
  }

  /** The header is clear over the building and solid over ordinary content. */
  function paintHeader(at: number, stageDark: boolean) {
    if (!header) return;
    const line = at + l.header / 2, field = l.panels.find((x) => x.top <= line && x.bottom > line)?.field;
    write(header, '--head', field ? FIELD[field] : 'transparent');
    write(header, 'data-tone', (field ? field === 'blueprint' || field === 'ink' : stageDark) ? 'light' : 'dark');
  }

  function placeLabels(s: StageState, x: number, y: number, scale: number) {
    const heights = Math.max(0, 1 - Math.abs(p - 1.17) / 0.33), layers = Math.max(0, 1 - Math.abs(p - 3.17) / 0.32);
    write(labels, 'opacity', Math.min(1, Math.max(heights, layers) * 2.2).toFixed(3));
    if (!heights && !layers) return;
    write(labels, 'data-mode', heights ? 'heights' : 'uses');
    for (const el of levels) {
      const n = Number(el.dataset.level), up = n < 0 ? -2.2 - 2 * s.explode : floorY(n) - SLAB / 2 + n * EXPLODE_GAP * s.explode;
      const [dx, dy] = project(s, up, 11.3);
      write(el, 'transform', `translate(${Math.round(x + dx * scale + 14)}px, ${Math.round(y + dy * scale)}px)`);
    }
  }

  resize();
  running = requestAnimationFrame(frame);
  return {
    showFloor(next: number) { level = next; dirty = true; },
    stop() {
      cancelAnimationFrame(running); abort.abort(); observer.disconnect(); player?.stop();
      document.body.style.backgroundColor = '';
      if (theme) theme.content = FIELD.mist;
    },
  };
}
export type StageControls = ReturnType<typeof startStage>;
