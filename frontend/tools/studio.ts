import { FILM_ZOOM, FLOORS, FLOOR_CHAPTER, FOV, REACH, cutIn, lineAt, positionOf } from '../src/building/film.ts';
import { loadTextures } from '../src/building/materials.ts';
import { MODELS, type ModelId } from '../src/building/models/index.ts';
import type { BuildingModel } from '../src/building/types.ts';
import { createScene, type BuildingScene, type SceneState } from '../src/building/scene.ts';
import { HOUSE_IN, stateAt } from '../src/building/timeline.ts';

/** A photograph of one house, outside the film. */
export interface Shot {
  model: ModelId;
  look?: 'day' | 'drawing' | 'frame' | 'night' | 'site';
  /** Overrides on top of the model's own viewpoint. */
  view?: Partial<SceneState>;
  /** On a building site: the parts of the outside that are already in place. */
  clad?: string;
  x?: number; y?: number;
}
export interface Picture {
  width: number; height: number; takes: number; webp?: number;
  /** One picture of the film, or a chapter at rest. */
  layout?: 'wide' | 'tall'; part?: number; frame?: number; rest?: number;
  shot?: Shot;
}

const LOOKS: Record<NonNullable<Shot['look']>, Partial<SceneState>> = {
  day: {},
  drawing: { cut: -4, drawing: true, shadow: 0, city: 0 },
  frame: { skin: 0, life: 0, base: 1, city: 0, works: 1, shadow: 0.3 },
  site: { skin: 0, life: 0, base: 1, works: 1 },
  night: { night: 1, sunPower: 0.4, ambient: 0.6, sunHeight: 0.6 },
};

const canvas = document.createElement('canvas'), sum = document.createElement('canvas');
document.body.append(canvas, sum);
/** The lot while the house goes up: bare gravel where the terrace, the driveway and the flower beds will be. */
function onSite(house: BuildingModel, clad: string): BuildingModel {
  const done = new RegExp(clad || '^$'), later = new Set(['mulch', 'shrub', 'bloom', 'blade', 'cedar', 'walnut', 'linen']), pad = house.parts.find((p) => p.component === 'SITE' && p.material === 'gravel')!;
  const parts = house.parts.filter((p) => !(p.component === 'GARDEN' && later.has(p.material)) && p.component !== 'SITE').map((p) => (done.test(p.component) ? { ...p, stage: 'frame' as const } : p));
  // The crane leaves once the roof timbers are up. The scaffolding stays.
  const [x, , z] = house.crane ?? [0, 0, 0], scenery = house.scenery.filter((p) => !clad || p.stage !== 'works' || (!p.jib && Math.hypot(p.p[0] - x, p.p[2] - z) > 7));
  return { ...house, parts: [...parts, { ...pad, p: [-0.4, 0, 1.2], s: [25, 0.26, 18.4] }, { ...pad, p: [-7.2, 0, 13], s: [6.6, 0.27, 6] }], scenery };
}

let current: { id: string; view: BuildingScene } | null = null, size = '';
async function open(model: ModelId, shot?: Shot) {
  const id = `${model} ${shot?.look === 'site'} ${shot?.clad}`;
  if (current?.id === id) return current.view;
  current?.view.dispose();
  const house = MODELS[model]();
  current = { id, view: createScene(canvas, shot?.look === 'site' ? onSite(house, shot.clad ?? '') : house, await loadTextures(16), true) };
  size = '';
  return current.view;
}
const gl = sum.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: true, premultipliedAlpha: true })!;
gl.getExtension('EXT_color_buffer_float');
gl.getExtension('EXT_float_blend');

function program(fragment: string) {
  const p = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nout vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)!);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return p;
}
const add = program('#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D t; out vec4 c; void main() { c = texture(t, uv); }');
const finish = program(`#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D t; uniform float n, line, rows, sky, night; uniform vec3 above, below, ahead, side, up; out vec4 c;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float v(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 7; i++) { s += a * v(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return s; }
  vec3 heavens(vec3 r) {
    float high = max(r.y, 0.0);
    vec3 col = mix(mix(vec3(0.87, 0.91, 0.93), vec3(0.42, 0.61, 0.80), pow(min(high * 1.7, 1.0), 0.62)), mix(vec3(0.62, 0.50, 0.47), vec3(0.075, 0.125, 0.22), pow(min(high * 1.9, 1.0), 0.5)), night);
    // Fair-weather clouds, lit from above.
    vec2 at = r.xz / (high + 0.12) * 0.62 + 3.7; float body = fbm(at), lit = fbm(at + vec2(0.05, 0.07)), soft = smoothstep(0.50, 0.78, body) * smoothstep(0.01, 0.16, r.y);
    vec3 cloud = mix(vec3(0.80, 0.84, 0.88), vec3(1.0, 0.995, 0.985), clamp(0.62 + (body - lit) * 5.0, 0.0, 1.0));
    col = mix(col, mix(cloud, vec3(0.30, 0.28, 0.34), night), soft * mix(0.85, 0.5, night));
    // Woods on the horizon, pale with distance.
    float turn = atan(r.z, r.x), crown = 0.018 + 0.05 * v(vec2(turn * 5.0, 3.0)) + 0.016 * v(vec2(turn * 38.0, 9.0)) + 0.007 * v(vec2(turn * 190.0, r.y * 160.0));
    vec3 woods = mix(vec3(0.33, 0.42, 0.36), vec3(0.50, 0.58, 0.53), smoothstep(0.34, 0.66, fbm(vec2(turn * 75.0, r.y * 130.0))));
    // The lower the ground, the more air lies before it.
    woods = mix(woods, vec3(0.60, 0.67, 0.66), 0.35 + 0.5 * smoothstep(crown, crown - 0.16, r.y));
    return mix(mix(woods, vec3(0.10, 0.11, 0.15), night), col, smoothstep(crown - 0.004, crown + 0.004, r.y));
  }
  void main() {
    vec4 s = texture(t, uv) / n;
    vec3 back = sky > 0.5 ? heavens(normalize(ahead + side * (uv.x * 2.0 - 1.0) + up * (uv.y * 2.0 - 1.0))) : mix(below, above, clamp((uv.y - line) * rows + 0.5, 0.0, 1.0));
    c = sky < -0.5 ? s : vec4(s.rgb + back * (1.0 - s.a), 1.0);
  }`);
const texture = () => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
const exposure = texture(), total = texture(), target = gl.createFramebuffer()!;

const halton = (i: number, base: number) => { let f = 1, r = 0; for (let n = i + 1; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };
const rgb = (css: string) => (css.startsWith('#') ? [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)) : css.match(/\d+/g)!.map(Number)).map((v) => v / 255) as [number, number, number];

/** What to show: the house, its state, and how the picture is framed. */
function plan(q: Picture): { model: ModelId; s: SceneState; shift: number; full: boolean; y: number; floor?: number } {
  if (q.shot) {
    const { model, look = 'day', view = {}, x = 0, y = 0 } = q.shot, own = MODELS[model]().view;
    const s: SceneState = { skin: 1, life: 1, base: 0, explode: 0, night: 0, shadow: 0.3, city: 1, works: 0, swing: 0.6, ...own, sunAzimuth: own.sun ?? own.azimuth - 1.15, sunHeight: 0.66, sunPower: 5.6, ambient: 0.6, cut: 90, drawing: false, ...LOOKS[look], ...view };
    return { model, s, shift: x, y, full: look !== 'drawing' && look !== 'frame' };
  }
  const floor = q.part === FLOORS, p = q.rest ?? (floor ? FLOOR_CHAPTER : positionOf(q.part!, q.frame!)), s = stateAt(p);
  return { model: HOUSE_IN(p), s: floor ? { ...s, cut: cutIn(q.frame!) } : s, shift: 0, y: 0, full: false };
}

async function shoot(q: Picture) {
  const { width, height, takes } = q, { model, s, shift, y, full } = plan(q), view = await open(model, q.shot);
  if (size !== `${width}x${height}`) {
    size = `${width}x${height}`;
    sum.width = width; sum.height = height;
    view.resize(width, height, 1, 1);
    gl.bindTexture(gl.TEXTURE_2D, total);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, total, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }
  const story = q.shot ? null : stateAt(q.rest ?? (q.part === FLOORS ? FLOOR_CHAPTER : positionOf(q.part!, q.frame!)));
  const side = story && q.layout !== 'tall' ? Math.sign(story.shift) * Math.min(1, Math.max(0, (Math.abs(story.shift) - 0.04) / 0.08)) : 0;
  const zoom = story ? FILM_ZOOM : 1, haze = story?.below ?? (s.night > 0.5 ? '#4d4a56' : '#dbe3e4');
  gl.viewport(0, 0, width, height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  for (let i = 0; i < takes; i++) {
    const turn = halton(i, 5) * Math.PI * 2, up = (i + 0.5) / takes, across = Math.sqrt(1 - up * up), round = i * 2.399963, r = 0.011 * Math.sqrt(halton(i, 7));
    view.render(s, 0, s.cut, { x: 0, y: 0, fit: story ? 0.1 : 1.25, full }, haze, {
      shift: [halton(i, 2) - 0.5 - shift * width, halton(i, 3) - 0.5 - y * height], sun: [Math.sin(turn) * r, Math.cos(turn) * r], sky: [Math.cos(round) * across, Math.max(0.06, up), Math.sin(round) * across], turn, zoom, side,
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(add);
    gl.bindTexture(gl.TEXTURE_2D, exposure);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.BLEND);
  gl.useProgram(finish);
  gl.bindTexture(gl.TEXTURE_2D, total);
  const at = (name: string) => gl.getUniformLocation(finish, name);
  gl.uniform1f(at('n'), takes);
  gl.uniform1f(at('rows'), height);
  gl.uniform1f(at('sky'), story ? 0 : full ? 1 : -1);
  gl.uniform1f(at('night'), s.night);
  if (story) {
    gl.uniform1f(at('line'), 0.5 - lineAt({ ...story, cut: s.cut }, REACH[q.layout!]) / FILM_ZOOM);
    gl.uniform3fv(at('above'), rgb(story.above));
    gl.uniform3fv(at('below'), rgb(story.below));
  } else {
    // Directions through the picture, for the sky behind the house.
    const tall = Math.tan((FOV * Math.PI) / 360), wide = (tall * width) / height, ce = Math.cos(s.elevation), se = Math.sin(s.elevation), sa = Math.sin(s.azimuth), ca = Math.cos(s.azimuth);
    const right = [ca, 0, -sa], over = [-sa * se, ce, -ca * se], ahead = [-sa * ce, -se, -ca * ce].map((v, i) => v - right[i] * shift * 2 * wide + over[i] * y * 2 * tall);
    gl.uniform3fv(at('ahead'), ahead); gl.uniform3fv(at('side'), right.map((v) => v * wide)); gl.uniform3fv(at('up'), over.map((v) => v * tall));
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const body = q.webp ? await new Promise<Blob>((done) => sum.toBlob((b) => done(b!), 'image/webp', q.webp)) : (() => { const px = new Uint8Array(width * height * 4); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; })();
  await fetch('/__film', { method: 'POST', body });
}
Object.assign(window, { shoot, ready: true });
