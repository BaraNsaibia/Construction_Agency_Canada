import type { FieldName } from '../../building/colour.ts';
import { FILM_ZOOM } from '../../building/film.ts';
import type { Span, StageState } from '../../building/timeline.ts';
import type { Placing } from './film-player.ts';
import { shapeOf, type Shape } from './first-picture.ts';

/** Where everything stands. Measured when something changes size, so that scrolling itself never has to ask the page. */
export interface StageLayout {
  shape: Shape;
  width: number;
  /** Height of the screen without the browser's own bars. It stays the same while they slide in and out. */
  view: number;
  header: number;
  spans: Span[];
  panels: { top: number; bottom: number; field?: FieldName }[];
  /** Scroll position at which the first section below the story fills the screen. */
  next: number;
  /** Where the text of each chapter begins and ends, from the top of the screen. */
  texts: { top: number; bottom: number }[];
  /** Height of the building's picture, and the point it is centred on. */
  scale: number; y: number;
  soft: Placing['soft'];
}

export function measure(stage: HTMLElement, story: HTMLElement, header: HTMLElement | null): StageLayout {
  const width = innerWidth, view = stage.clientHeight || innerHeight;
  const shape = shapeOf(width, view);
  const offset = story.getBoundingClientRect().top + scrollY;
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, height: r.height }; };
  const chapters = [...story.querySelectorAll<HTMLElement>('[data-chapter]')];
  const spans = chapters.map((el): Span => { const { top, height } = box(el); return { top: top - offset, height }; });
  const panels = [...story.querySelectorAll<HTMLElement>('.panel')].map((el) => { const { top, height } = box(el); return { top, bottom: top + height, field: el.dataset.field as FieldName | undefined }; });
  const texts = [...story.querySelectorAll<HTMLElement>('.copy')].map((copy) => {
    const top = copy.getBoundingClientRect().top;
    return { top: (copy.firstElementChild ?? copy).getBoundingClientRect().top - top, bottom: (copy.lastElementChild ?? copy).getBoundingClientRect().bottom - top };
  });

  const next = Math.min(panels[0]?.top ?? Infinity, document.documentElement.scrollHeight - innerHeight);
  /** What is left of the screen while a phone shows its bars, which it does as long as the story turns its pages. */
  const seen = story.querySelector<HTMLElement>('.copy')?.offsetHeight || view;

  let scale: number, y: number, soft: StageLayout['soft'];
  if (shape === 'wide') {
    scale = view * Math.min(1, width / view / 1.62);
    y = view * 0.53;
    soft = [0.26, 0.26, 0.06, 0.06];
  } else if (shape === 'tall') {
    // The picture is wider than the screen, so the street runs out of sight on both sides.
    scale = view * Math.min(1, width / view / 1.25);
    // The roofs begin a third of the picture above its middle. They stay clear of the text.
    y = Math.min(seen - scale * 0.44, Math.max(seen * 0.72, Math.max(...texts.map((t) => t.bottom)) + scale * 0.33));
    soft = [0, 0, 0.12, 0.1];
  } else {
    scale = Math.min(seen * 1.02, width * 0.46);
    y = seen * 0.56;
    soft = [0.2, 0, 0.1, 0.06];
  }
  return { shape, width, view, header: header?.offsetHeight ?? 0, spans, panels, next, texts, scale, y, soft };
}

/** Middle of the building on screen. On a wide one it changes sides with the text. */
export const middle = ({ shape, width }: StageLayout, s: Pick<StageState, 'shift'>) => width * (shape === 'wide' ? 0.5 + s.shift : shape === 'tall' ? 0.5 : 0.745);

export function placing(l: StageLayout, s: StageState): Pick<Placing, 'left' | 'top' | 'width' | 'height' | 'soft'> {
  const height = l.scale * FILM_ZOOM, width = height * (l.shape === 'wide' ? 16 / 9 : 4 / 3);
  return { left: middle(l, s) - width / 2, top: l.y - height / 2, width, height, soft: l.soft };
}
