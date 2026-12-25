// Everything that changes with scroll. Position p is measured in chapters:
// whole numbers are where a chapter settles, and each holds until about +0.5.

export const COLORS = {
  sky: '#c9e7f5', cobalt: '#1a45d8', sun: '#ffc833', porcelain: '#edf4f2', coral: '#ff7a5c', night: '#0a1442',
};

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Piecewise track: hold each value, ease between neighbours. */
export function sample(keys, p) {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [b, vb] = keys[i], [a, va] = keys[i - 1];
    if (p <= b) return va + (vb - va) * smooth((p - a) / (b - a || 1));
  }
  return keys[keys.length - 1][1];
}

/** Six settled values, eased across the gap between chapters. */
const chapters = (...v) => v.flatMap((x, i) => (i === 0 ? [[0.42, x]] : i === v.length - 1 ? [[i, x]] : [[i, x], [i + 0.42, x]]));

export const TOP = 40; // clear of the building even when its levels are separated
const TRACKS = {
  // Height of the drawing/solid boundary: solid below, line work above.
  cut: [[0.4, TOP], [0.401, 20], [0.95, -4], [1.45, -4], [2.1, 20], [2.101, TOP]],
  skin: [[1.2, 1], [1.21, 0], [2.4, 0], [2.82, 1]],
  life: [[1.2, 1], [1.21, 0], [2.62, 0], [2.95, 1]],
  base: [[1.2, 0], [1.21, 1], [3.42, 1], [3.7, 0]],
  explode: [[2.7, 0], [3.08, 1], [3.42, 1], [3.9, 0]],
  night: [[4.45, 0], [4.95, 1]],
  shadow: [[0.42, 0.32], [0.8, 0], [1.6, 0], [2, 0.3], [2.7, 0.3], [3, 0.2], [3.5, 0.2], [4, 0.36], [4.5, 0.36], [5, 0.3]],
  // Camera
  azimuth: chapters(-0.62, 0.35, 0.78, 1.95, 2.62, 3.75 + Math.PI * 0.5),
  elevation: chapters(0.17, 0.1, 0.13, 0.22, 0.34, 0.12),
  distance: chapters(92, 98, 90, 122, 90, 94),
  height: chapters(7.2, 7.8, 6.2, 11.5, 6.8, 7),
  // Horizontal place of the building on wide screens, as a share of the width
  shift: chapters(0.19, -0.2, 0.2, 0.12, -0.19, 0.2),
  // Sunlight
  sunAzimuth: chapters(-1.2, -0.3, 1.7, 2.7, 3.55, 4.6),
  sunHeight: chapters(0.72, 0.8, 0.7, 0.85, 0.48, 0.6),
  sunPower: chapters(3.1, 2.8, 3.1, 2.9, 3.4, 0.5),
  ambient: chapters(0.4, 0.4, 0.38, 0.42, 0.34, 0.12),
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
// Colours blend in OKLab, so the space between two of them stays clean instead of turning gray.
function toLab(h) {
  const [r, g, b] = hex(h).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toCss([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `rgb(${rgb.map((c) => Math.round(255 * clamp(toSrgb(clamp(c))))).join(' ')})`;
}
// The later chapters blend. Dusk goes through rose, so coral never fades to a dull brown.
const BLENDS = [[2.42, COLORS.sun], [3, COLORS.porcelain], [3.42, COLORS.porcelain], [3.95, COLORS.coral], [4.42, COLORS.coral], [4.68, '#c73a62'], [5, COLORS.night]].map(([at, c]) => [at, toLab(c)]);
const background = [0, 1, 2].map((k) => BLENDS.map(([at, c]) => [at, c[k]]));

/** Field colours above and below the travelling line between drawing and building. */
function fields(p) {
  if (p < 1) return { above: p > 0.401 ? COLORS.cobalt : COLORS.sky, below: COLORS.sky };
  if (p < 2.1) return { above: COLORS.cobalt, below: p < 1.45 ? COLORS.cobalt : COLORS.sun };
  const color = toCss(background.map((t) => sample(t, p)));
  return { above: color, below: color };
}

/** Screen height of that line. It tracks the cut through the building, then runs on to the screen edges. */
export function fieldEdge(cut, screenY, height) {
  const f = clamp((cut + 4) / 24), up = smooth(clamp((f - 0.72) / 0.28)), down = smooth(clamp((0.24 - f) / 0.24));
  const y = screenY(cut);
  return y + (-0.02 * height - y) * up + (1.02 * height - y) * down;
}

export function stateAt(p) {
  const s = {};
  for (const name in TRACKS) s[name] = sample(TRACKS[name], p);
  Object.assign(s, fields(p));
  s.dark = p > 4.62;
  return s;
}

/** Copy is clear while a chapter holds and gone while the building moves. */
export function copyOpacity(p, i, last) {
  const d = p - i;
  if (d < 0) return clamp(1 + d / 0.16);
  if (i === last) return 1;
  return clamp(1 - (d - 0.42) / 0.12);
}
