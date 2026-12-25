import { FLOORS, KEY, framesIn, type Shown } from '../../building/film.ts';
import { media } from '../../media.ts';

/** Plays the scroll story picture by picture, forwards, backwards or in jumps. */
export type Layout = 'wide' | 'tall';
export type Pick = Shown | { floor: number };
type Rgb = readonly [number, number, number];
export interface Placing {
  /** The film picture on screen, in CSS pixels. */
  left: number; top: number; width: number; height: number;
  /** Height of the line between the two background colours. */
  line: number; above: Rgb; below: Rgb;
}
interface Reel { width: number; height: number; parts: { sizes: number[]; offsets: number[]; data?: Uint8Array; asked?: boolean }[] }
type Sheet = { width: number; height: number; parts: number[][] };

/** Decoded pictures kept ready. */
const KEPT = 14, IN_FLIGHT = 10;
const name = (p: Pick) => ('rest' in p ? `rest-${p.rest}` : 'floor' in p ? `floor-${p.floor}` : `${p.part}/${p.frame}`);

const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
const FRAGMENT = `
  precision highp float;
  uniform sampler2D film, still; uniform float blend, line, ratio, tall; uniform vec4 box; uniform vec3 above, below;
  void main() {
    vec2 at = vec2(gl_FragCoord.x, tall - gl_FragCoord.y) / ratio, uv = (at - box.xy) / box.zw, edge = min(uv, 1.0 - uv);
    vec3 ground = mix(above, below, clamp((at.y - line) * ratio + 0.5, 0.0, 1.0));
    vec3 c = mix(texture2D(film, uv).rgb, texture2D(still, uv).rgb, blend), far = abs(c - ground);
    // What is nearly the background becomes exactly the background: flat fields stay flat, whatever the compression did.
    // The street dissolves over a quarter of the picture, so no edge shows behind the text. It also clears under the menu.
    float side = smoothstep(0.0, 0.26, edge.x);
    float k = smoothstep(0.010, 0.034, max(far.r, max(far.g, far.b))) * side * side * smoothstep(0.0, 0.06, edge.y) * smoothstep(24.0, 120.0, at.y);
    gl_FragColor = vec4(mix(ground, c, k), 1.0);
  }`;

export function createPlayer(canvas: HTMLCanvasElement, changed: () => void) {
  const context = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!context) return null;
  const gl = context, program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(['film', 'still', 'blend', 'line', 'ratio', 'tall', 'box', 'above', 'below'].map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.uniform1i(at.still, 1);

  const stills = new Map<string, WebGLTexture>(), asked = new Set<string>();
  const frames = new Map<string, { texture: WebGLTexture; part: number; frame: number }>(), spare: WebGLTexture[] = [];
  let layout: Layout | null = null, reel: Reel | null = null, sheets: Promise<Record<Layout, Sheet>> | null = null, round = 0, stopped = false, ratio = 1;
  let decoder: VideoDecoder | null = null, fed: { part: number; frame: number } | null = null, stamp = 0;
  const flying = new Map<number, { part: number; frame: number }>();
  let aim = { part: -1, frame: 0, step: 1 };

  function load(source: TexImageSource | VideoFrame, texture: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source as TexImageSource);
  }
  function texture() {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  async function fetchStill(which: string) {
    if (asked.has(which)) return;
    asked.add(which);
    const mine = round;
    try {
      const response = await fetch(media(`film/${layout}-${which}.webp`));
      if (!response.ok) throw new Error(response.statusText);
      const picture = await createImageBitmap(await response.blob());
      if (mine !== round || stopped) return;
      const t = texture();
      load(picture, t);
      picture.close();
      stills.set(which, t);
      changed();
    } catch { if (mine === round) asked.delete(which); }
  }

  /** Slow or metered connections get the chapter pictures only. */
  function wantsFilm() {
    const link = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return 'VideoDecoder' in window && !link?.saveData && !/2g|3g/.test(link?.effectiveType ?? '');
  }

  const near = (part: number, frame: number) => (part !== aim.part ? 1e6 : (frame - aim.frame) * aim.step >= 0 ? Math.abs(frame - aim.frame) : 2 * Math.abs(frame - aim.frame) + 1);

  function received(picture: VideoFrame) {
    const which = flying.get(picture.timestamp);
    flying.delete(picture.timestamp);
    if (which && !stopped && !frames.has(name(which))) {
      let place = spare.pop() ?? (frames.size < KEPT ? texture() : undefined);
      if (!place) {
        const [key, last] = [...frames].reduce((a, b) => (near(b[1].part, b[1].frame) > near(a[1].part, a[1].frame) ? b : a));
        if (near(last.part, last.frame) > near(which.part, which.frame)) { frames.delete(key); place = last.texture; }
      }
      if (place) { load(picture, place); frames.set(name(which), { ...which, texture: place }); changed(); }
    }
    picture.close();
    decode();
  }

  function ready() {
    if (decoder && decoder.state !== 'closed') return decoder;
    if (!reel) return null;
    fed = null;
    flying.clear();
    decoder = new VideoDecoder({ output: received, error: () => { decoder = null; reel = null; changed(); } });
    decoder.configure({ codec: 'vp09.00.50.08', codedWidth: reel.width, codedHeight: reel.height, optimizeForLatency: true });
    return decoder;
  }

  /** Keep the decoder a few pictures ahead of the scroll, in the direction of travel. */
  function decode() {
    const part = reel?.parts[aim.part];
    if (!part?.data || flying.size >= IN_FLIGHT) return;
    const last = part.sizes.length - 1, way = Math.sign(aim.step) || 1, busy = new Set([...flying.values()].map(name));
    const has = (frame: number) => frames.has(`${aim.part}/${frame}`) || busy.has(`${aim.part}/${frame}`);
    let next = -1;
    if (Math.abs(aim.step) > 3) {
      // Too fast to show every picture: the ones that stand alone are enough.
      const key = Math.min(last, Math.max(0, Math.round((aim.frame + aim.step * 2) / KEY) * KEY));
      if (key % KEY === 0 && !has(key)) next = key;
    } else for (let i = 0; i <= KEY && next < 0; i++) { const frame = aim.frame + i * way; if (frame >= 0 && frame <= last && !has(frame)) next = frame; }
    if (next < 0) return;
    const key = next - (next % KEY), from = fed?.part === aim.part && fed.frame < next && fed.frame >= key ? fed.frame + 1 : key, machine = ready();
    if (!machine) return;
    for (let frame = from; frame <= next; frame++) {
      const timestamp = (stamp += 1000);
      flying.set(timestamp, { part: aim.part, frame });
      machine.decode(new EncodedVideoChunk({ type: frame % KEY ? 'delta' : 'key', timestamp, data: part.data.subarray(part.offsets[frame], part.offsets[frame] + part.sizes[frame]) }));
      fed = { part: aim.part, frame };
    }
    if (flying.size < IN_FLIGHT) decode();
  }

  async function fetchPart(index: number) {
    const mine = round, part = reel?.parts[index];
    if (!part || part.asked) return;
    part.asked = true;
    try {
      const response = await fetch(media(`film/${layout}-${index}.bin`));
      if (!response.ok) throw new Error(response.statusText);
      const data = new Uint8Array(await response.arrayBuffer());
      if (mine === round && !stopped) { part.data = data; changed(); }
    } catch { part.asked = false; }
  }

  async function open(chapter: number) {
    const mine = round;
    await fetchStill(`rest-${chapter}`);
    if (mine !== round || stopped) return;
    const others = [chapter + 1, chapter - 1, chapter + 2, 0, 1, 2, 3, 4, 5].filter((c) => c >= 0 && c <= 5);
    void (async () => { for (const c of others) if (mine === round) await fetchStill(`rest-${c}`); })();
    if (!wantsFilm()) return;
    try {
      const config = { codec: 'vp09.00.50.08', codedWidth: 2048, codedHeight: 1152 };
      if (!(await VideoDecoder.isConfigSupported(config)).supported) return;
      const sheet = (await (sheets ??= fetch(media('film/film.json')).then((r) => r.json() as Promise<Record<Layout, Sheet>>)))[layout!];
      if (mine !== round || stopped) return;
      reel = { width: sheet.width, height: sheet.height, parts: sheet.parts.map((sizes) => { let sum = 0; return { sizes, offsets: sizes.map((s) => (sum += s) - s) }; }) };
    } catch { sheets = null; return; }
    // The part that comes next on the way down goes first.
    const start = chapter >= 4 ? 3 : Math.min(chapter, 2);
    for (const index of [...new Set([start, 0, 1, 2, 3, FLOORS])].sort((a, b) => Number(a < start) - Number(b < start))) if (mine === round) await fetchPart(index);
  }

  function forget() {
    round++;
    for (const t of stills.values()) gl.deleteTexture(t);
    for (const f of frames.values()) gl.deleteTexture(f.texture);
    for (const t of spare) gl.deleteTexture(t);
    stills.clear(); frames.clear(); asked.clear(); flying.clear(); spare.length = 0;
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = null; reel = null; fed = null;
  }

  return {
    use(next: Layout, chapter: number) {
      if (next === layout) return;
      forget();
      layout = next;
      void open(chapter);
    },
    resize(width: number, height: number) {
      ratio = Math.min(devicePixelRatio || 1, 2.5);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    },
    /** Is this part of the film here? */
    has: (part: number) => !!reel?.parts[part]?.data,
    stillReady: (which: Pick) => stills.has(name(which)),
    wantStill: (which: Pick) => { void fetchStill(name(which)); },
    /** The picture closest to the wanted one. `step` is the number of pictures per screen refresh, signed. */
    nearest(part: number, frame: number, step: number): { part: number; frame: number } | null {
      aim = { part, frame: Math.min(framesIn(part) - 1, Math.max(0, frame)), step: Math.abs(step) < 0.01 ? Math.sign(aim.step) || 1 : step };
      decode();
      let best: { part: number; frame: number } | null = null;
      for (const f of frames.values()) if (f.part === part && (!best || Math.abs(f.frame - frame) < Math.abs(best.frame - frame))) best = f;
      return best;
    },
    /** Paint one picture, with a still laid over it by `blend`. */
    paint(base: Pick, over: Pick | null, blend: number, box: Placing) {
      const find = (p: Pick) => ('part' in p ? frames.get(name(p))?.texture : stills.get(name(p)));
      const first = find(base), second = over ? find(over) : undefined;
      if (!first && !second) return false;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, second ?? first!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, first ?? second!);
      gl.uniform1i(at.film, 0);
      gl.uniform1f(at.blend, first ? (second ? blend : 0) : 1);
      gl.uniform1f(at.line, box.line);
      gl.uniform1f(at.ratio, ratio);
      gl.uniform1f(at.tall, canvas.height);
      gl.uniform4f(at.box, box.left, box.top, box.width, box.height);
      gl.uniform3f(at.above, ...box.above);
      gl.uniform3f(at.below, ...box.below);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    stop() { stopped = true; forget(); },
  };
}
export type Player = NonNullable<ReturnType<typeof createPlayer>>;
