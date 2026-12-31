import { FIELD, toRgb } from '../../building/colour.ts';
import { REACH, lineAt, positionOf, project, shownAt } from '../../building/film.ts';
import { SLAB, floorY } from '../../building/measures.ts';
import { LAST, copyOpacity, leftOf, stateAt, travel, type StageState } from '../../building/timeline.ts';
import { createPlayer, type Pick, type Placing } from './film-player.ts';
import { layoutOf } from './first-picture.ts';
import { measure, middle, placing } from './stage-layout.ts';
import { createSteps } from './stage-steps.ts';

interface Elements { stage: HTMLElement; canvas: HTMLCanvasElement; labels: HTMLElement; story: HTMLElement; header: HTMLElement | null; onFallback: () => void }
/** Seconds in which the sharper picture of a chapter at rest comes in over the film. */
const SETTLE = 0.16;
/** Seconds in which one chapter dissolves into the next where there is no film. */
const DISSOLVE = 0.5;
/** Seconds in which a text fades at the most. */
const FADE = 0.2;
/** So many pictures behind, and the story waits for the film. */
const BEHIND = 6;
/** Backwards the film arrives in groups. With fewer than so many pictures ready the story slows down, before anything is missing. */
const AHEAD = 10;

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

/** Runs the scroll story. Returns what ends it. */
export function startStage({ stage, canvas, labels, story, header, onFallback }: Elements) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), write = writer(), theme = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  const copies = [...story.querySelectorAll<HTMLElement>('.copy')], levels = [...labels.children] as HTMLElement[];
  let dirty = true, previous = 0, running = 0, painted = false, moving = false;
  const player = createPlayer(canvas, () => { dirty = true; });
  if (!player) { stage.dataset.fallback = ''; onFallback(); }

  let l = measure(stage, story, header), p = 0;
  const steps = createSteps({ layout: () => l, left: () => leftOf(p, steps.goal()), changed: () => { dirty = true; }, pages: [...story.querySelectorAll<HTMLElement>('.scene, .reel + .panel')] });
  let goal = p = steps.goal();
  const shown = copies.map((_, i) => copyOpacity(p, i));
  /** The film picture shown last, its place on the reel, how far it is from the wanted one, and how far the still has come in over it. */
  let film: { part: number; frame: number } | null = null, spot = -1, lag = 0, flow = 1, settled = 1;
  /** The still shown last, the one before it, and how far the change between them has come. */
  let still: { rest: number } | null = null, earlier: { rest: number } | null = null, dissolved = 1;
  const abort = new AbortController(), { signal } = abort;

  function resize() {
    const before = l;
    l = measure(stage, story, header);
    steps.resized(before);
    player?.resize(l.width, l.view, l.shape !== 'wide');
    player?.use(layoutOf(l.shape), Math.round(p - 0.2));
    dirty = true;
  }
  addEventListener('scroll', () => { dirty = true; }, { signal, passive: true });
  addEventListener('resize', resize, { signal });
  const observer = new ResizeObserver(resize);
  for (const el of [story, ...story.querySelectorAll('.panel')]) observer.observe(el);
  void document.fonts.ready.then(() => { if (!signal.aborted) resize(); });

  /** Which picture to show, and which one to lay over it once things are still. */
  function choose(dt: number): Picked | null {
    if (!player) return null;
    const chapter = Math.round(p - 0.2), want = shownAt(p), settle = 'rest' in want, rest = 'rest' in want ? want : { rest: chapter };
    if ('part' in want && !calm.matches && player.has(want.part)) {
      const place = want.part * 1000 + want.frame, way = goal < p ? -1 : 1, step = spot < 0 || Math.abs(place - spot) > 500 ? way : (place - spot) / (dt * 60);
      spot = place;
      const found = player.nearest(want.part, want.frame, step, way < 0 ? goal < want.part : goal > want.part + 1);
      if (found) film = found;
      lag = found ? Math.abs(found.frame - want.frame) : 0;
      if (lag) dirty = true;
      // Passing a whole chapter, the film shows only some pictures, and those are quickly here.
      const back = way < 0 && !!found && leftOf(p, goal) < 1, able = back ? Math.min(1, Math.max(0.1, player.ahead() / AHEAD)) : lag > BEHIND ? 0.4 : 1;
      flow = back ? flow + (able - flow) * Math.min(1, dt * 12) : able;
    } else if ('part' in want) { film = null; lag = 0; flow = 1; } else {
      if (Math.abs(goal - p) < 0.01) player.prepare(chapter);
      spot = -1;
      lag = 0;
      flow = 1;
    }
    const sharp = settle && player.stillReady(rest);
    settled = sharp && film ? Math.min(1, settled + dt / SETTLE) : sharp ? 1 : 0;
    if (settled === 1) film = null;
    if (film) {
      still = sharp ? rest : null;
      dissolved = 1;
      return { base: film, over: sharp ? rest : null, mix: settled, state: stateAt(positionOf(film.part, film.frame)) };
    }
    if (!player.stillReady(rest)) { player.wantStill(rest, true); return null; }
    if (!same(rest, still)) { earlier = still; still = rest; dissolved = earlier && !calm.matches && player.stillReady(earlier) ? 0 : 1; }
    dissolved = Math.min(1, dissolved + dt / DISSOLVE);
    const state = stateAt(rest.rest);
    if (dissolved === 1 || !earlier) return { base: rest, over: null, mix: 0, state };
    return { base: earlier, over: rest, mix: dissolved, state, before: { state: stateAt(earlier.rest), mix: 1 - dissolved } };
  }

  function frame(now: number) {
    running = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - previous) / 1000 || 0.016);
    previous = now;
    if (!dirty) return;
    dirty = false;
    if (!moving) { moving = true; stage.dataset.moving = ''; }
    const at = scrollY, { view } = l;
    goal = steps.goal();
    /** The scene has begun to scroll away with the page. */
    const leaving = at > l.spans[LAST].top + 2;
    const covered = l.panels.some((x) => x.top <= at && x.bottom >= at + view);
    // Out of sight there is nothing to watch.
    p = calm.matches || covered ? goal : travel(p, goal, dt, flow);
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
      // A text leaves at once and comes with the building. One that is only passed on the way stays away.
      const wanted = i === goal ? copyOpacity(p, i) : 0, most = calm.matches ? 1 : dt / FADE;
      const far = wanted - shown[i], o = shown[i] = Math.abs(far) <= most ? wanted : shown[i] + Math.sign(far) * most;
      if (o !== wanted) dirty = true;
      write(copy, 'opacity', o.toFixed(2));
      if (copy.inert !== o < 0.4) copy.inert = o < 0.4;
    });
    if (l.shape === 'wide') placeLabels(s, middle(l, s), l.y, l.scale);
    const dark = (line > view / 2 ? s.above : s.below) === FIELD.blueprint;
    story.classList.toggle('on-dark', dark);
    labels.classList.toggle('on-dark', dark);
    paintHeader(at, (line > 40 ? s.above : s.below) === FIELD.blueprint, leaving ? s.below : 'transparent');
    if (p !== goal || (film && settled > 0 && settled < 1) || dissolved < 1) dirty = true;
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

  /** The header is clear over the building at rest and solid over whatever scrolls beneath it. */
  function paintHeader(at: number, stageDark: boolean, over: string) {
    if (!header) return;
    const line = at + l.header / 2, field = l.panels.find((x) => x.top <= line && x.bottom > line)?.field;
    write(header, '--head', field ? FIELD[field] : over);
    write(header, 'data-tone', (field ? field === 'ink' : stageDark) ? 'light' : 'dark');
  }

  function placeLabels(s: StageState, x: number, y: number, scale: number) {
    const heights = Math.max(0, 1 - Math.abs(p - 1.17) / 0.33);
    write(labels, 'opacity', Math.min(1, heights * 2.2).toFixed(3));
    if (!heights) return;
    for (const [level, el] of levels.entries()) {
      const [dx, dy] = project(s, floorY(level) - SLAB / 2, 11.3);
      write(el, 'transform', `translate(${Math.round(x + dx * scale + 14)}px, ${Math.round(y + dy * scale)}px)`);
    }
  }

  resize();
  running = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(running); abort.abort(); steps.stop(); observer.disconnect(); player?.stop();
    document.body.style.backgroundColor = '';
    if (theme) theme.content = FIELD.mist;
  };
}
