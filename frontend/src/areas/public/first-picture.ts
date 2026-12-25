import { media } from '../../media.ts';

/** Text beside the house on a wide screen, above it on an upright one, beside it on a phone held sideways. Has to agree with stage.css. */
export type Shape = 'wide' | 'tall' | 'beside';
const WIDE = 900, SHORT = 500, SIDEWAYS = 1.15;
export const shapeOf = (width: number, height: number): Shape => (width / height > SIDEWAYS && (width < WIDE || height < SHORT) ? 'beside' : width >= WIDE ? 'wide' : 'tall');
export const layoutOf = (shape: Shape) => (shape === 'wide' ? 'wide' : 'tall');

const early = new Map<string, Promise<Response>>();
/** Asks for the picture at the top of the story while the code that shows it is still on its way. */
export function askFirstPicture() {
  if (scrollY > innerHeight || location.hash) return;
  const url = media(`film/${layoutOf(shapeOf(innerWidth, innerHeight))}-rest-0.webp`), answer = fetch(url);
  answer.catch(() => early.delete(url));
  early.set(url, answer);
}
/** The answer that is already on its way, or a new request. An answer can be read once. */
export function fetchPicture(url: string) {
  const answer = early.get(url);
  early.delete(url);
  return answer ?? fetch(url);
}
