import { FRAMES, KEY, type Shown } from '../../building/film.ts';
import { LAST } from '../../building/timeline.ts';
import { media } from '../../media.ts';
import { fetchPicture } from './first-picture.ts';

/** Plays the scroll story picture by picture, forwards, backwards or in jumps. */
export type Layout = 'wide' | 'tall';
export type Pick = Shown;
type Rgb = readonly [number, number, number];
export interface Placing {
  /** The film picture on screen, in CSS pixels. */
  left: number; top: number; width: number; height: number;
  /** Height of the line between the two background colours. */
  line: number; above: Rgb; below: Rgb;
  /** Over which share of the picture each side dissolves into the background: left, right, top, bottom. */
  soft: readonly [number, number, number, number];
}
/** One stretch of the film. `ready` counts the pictures that have arrived: playing starts before the rest is here. */
interface Part { sizes: number[]; offsets: number[]; data?: Uint8Array; ready: number; asked?: boolean; again: number }
interface Reel { width: number; height: number; parts: Part[] }
type Sheet = { width: number; height: number; parts: number[][] };

/** A picture the film is on its way to, and how many of them pass in a sixtieth of a second. Below zero the film runs backwards. */
interface Aim { part: number; frame: number; step: number }

/** Decoded pictures kept ready. */
const KEPT = 18, IN_FLIGHT = 10;
/** A picture is decoded from the last one before it that stands alone. Backwards that means whole groups, the last picture first,
    so they are asked for long before their turn: this many groups while the film runs, and at rest. */
const GROUPS = { running: 3, resting: 2 };
/** Backwards every other picture is enough, which is still more than most screens show. Only at the end, where the building comes to rest, all are. */
const needed = (frame: number) => frame % 2 === 0 || frame < 12;
/** Pictures per sixtieth of a second beyond which only the ones that stand alone are decoded. */
const TOO_FAST = 4.5;
/** Most pixels to paint on a phone. Below it every pixel of the screen gets its own colour. */
const PIXELS = 5e6;
/** Story position in the middle of each part, for fetching the nearest one first. */
const MIDDLE = [0.67, 1.67];
/** Milliseconds without a sign of life after which a download, or a decoder with a full desk, is started again. */
const SILENCE = { download: 8000, decoder: 1200 };
/** Milliseconds everything has to stand still before a large picture is handed to the graphics chip, which holds the rest up. */
const QUIET = 150;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const late = (ms: number) => wait(ms).then(() => { throw new Error('no answer'); });
const name = (p: Pick) => ('rest' in p ? `rest-${p.rest}` : `${p.part}/${p.frame}`);

const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
const FRAGMENT = `
  precision highp float;
  uniform sampler2D film, still; uniform float blend, line, ratio, tall; uniform vec4 box, soft; uniform vec3 above, below;
  float open(float at, float over) { return over > 0.0 ? smoothstep(0.0, over, at) : 1.0; }
  void main() {
    vec2 at = vec2(gl_FragCoord.x, tall - gl_FragCoord.y) / ratio, uv = (at - box.xy) / box.zw;
    vec3 ground = mix(above, below, clamp((at.y - line) * ratio + 0.5, 0.0, 1.0));
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(ground, 1.0); return; }
    vec3 c = mix(texture2D(film, uv).rgb, texture2D(still, uv).rgb, blend), far = abs(c - ground);
    // What is nearly the background becomes exactly the background: flat fields stay flat, whatever the compression did.
    // Beside text the street dissolves over a quarter of the picture, so no edge shows behind it. It also clears under the menu.
    float side = open(uv.x, soft.x) * open(1.0 - uv.x, soft.y);
    float k = smoothstep(0.010, 0.034, max(far.r, max(far.g, far.b))) * side * side * open(uv.y, soft.z) * open(1.0 - uv.y, soft.w) * smoothstep(24.0, 120.0, at.y);
    gl_FragColor = vec4(mix(ground, c, k), 1.0);
  }`;

export function createPlayer(canvas: HTMLCanvasElement, changed: () => void) {
  const context = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!context) return null;
  const gl = context;
  let at: Record<string, WebGLUniformLocation | null> = {};
  function prepare() {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    at = Object.fromEntries(['film', 'still', 'blend', 'line', 'ratio', 'tall', 'box', 'soft', 'above', 'below'].map((n) => [n, gl.getUniformLocation(program, n)]));
    gl.uniform1i(at.still, 1);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  prepare();

  const stills = new Map<string, WebGLTexture>(), asked = new Set<string>(), urgent = new Set<string>();
  const frames = new Map<string, { texture: WebGLTexture; part: number; frame: number }>(), spare: WebGLTexture[] = [];
  let layout: Layout | null = null, reel: Reel | null = null, sheets: Promise<Record<Layout, Sheet>> | null = null, round = 0, stopped = false, ratio = 1;
  let decoder: VideoDecoder | null = null, fed: { part: number; frame: number } | null = null, stamp = 0, place = 0, moved = false, supplying = false, broken = 0, silent = 0, software = false, heard = 0, moving = 0;
  const flying = new Map<number, { part: number; frame: number }>();
  /** Where the film is heading. At rest there may be two ways to go on: forwards and back. */
  let aim: Aim = { part: -1, frame: 0, step: 1 }, other: Aim | null = null;

  function load(source: TexImageSource | VideoFrame, texture: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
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
      const blob = await Promise.race([late(20_000), fetchPicture(media(`film/${layout}-${which}.webp`)).then((r) => { if (!r.ok) throw new Error(r.statusText); return r.blob(); })]);
      const picture = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      while (performance.now() - moving < QUIET && !urgent.has(which) && !stopped) await wait(50);
      if (mine !== round || stopped) { picture.close(); return; }
      const t = texture();
      load(picture, t);
      picture.close();
      stills.set(which, t);
      changed();
    } catch {
      // Whoever still wants the picture asks for it again.
      await wait(3000);
      if (mine === round && !stopped) { asked.delete(which); changed(); }
    }
  }

  /** Visitors who save data get the chapter pictures only. */
  const wantsFilm = () => 'VideoDecoder' in window && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  /** Did a picture come in at less than 50 kB a second? What the browser says of the connection also counts a server that had to wake up. */
  function crawled(which: string) {
    const known = performance.getEntriesByName(new URL(media(`film/${layout}-${which}.webp`), location.href).href).at(-1) as PerformanceResourceTiming | undefined;
    return !!known?.transferSize && known.encodedBodySize / Math.max(1, known.responseEnd - known.responseStart) < 50;
  }

  const startOf = (part: number, back: boolean): Aim => (back ? { part, frame: FRAMES - 2, step: -1 } : { part, frame: 1, step: 1 });
  const from = (a: Aim | null, part: number, frame: number) => (part !== a?.part ? 1e6 : (frame - a.frame) * a.step >= 0 ? Math.abs(frame - a.frame) : 2 * Math.abs(frame - a.frame) + 1);
  const near = (part: number, frame: number) => Math.min(from(aim, part, frame), from(other, part, frame));

  function received(picture: VideoFrame) {
    const which = flying.get(picture.timestamp);
    flying.delete(picture.timestamp);
    heard = performance.now();
    silent = 0;
    if (which && !stopped && !frames.has(name(which))) {
      const wanted = near(which.part, which.frame), way = other?.part === which.part ? other : aim;
      // On the way to the wanted picture, one that is further off than what is already here is not worth copying.
      const late = (way.step < 0 && !needed(which.frame)) || ((which.frame - way.frame) * way.step < 0 && [...frames.values()].some((f) => near(f.part, f.frame) < wanted));
      let to = late ? undefined : spare.pop() ?? (frames.size < KEPT ? texture() : undefined);
      if (!to && !late) {
        const [key, last] = [...frames].reduce((a, b) => (near(b[1].part, b[1].frame) > near(a[1].part, a[1].frame) ? b : a));
        if (near(last.part, last.frame) > wanted) { frames.delete(key); to = last.texture; }
      }
      if (to) {
        try { load(picture, to); } catch { picture.close(); giveUp(); return; }
        frames.set(name(which), { ...which, texture: to });
        changed();
      }
    }
    picture.close();
    decode();
  }

  /** This browser cannot show film pictures after all. The chapters dissolve into each other instead. */
  function giveUp() {
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = null; reel = null;
    changed();
  }

  function ready() {
    if (decoder && decoder.state !== 'closed') return decoder;
    if (!reel) return null;
    fed = null;
    flying.clear();
    decoder = new VideoDecoder({
      output: received,
      error: (e) => {
        // A phone takes an idle decoder back. The next move starts another. Anything else three times over, and there is no film.
        decoder = null; fed = null; flying.clear();
        if (e.name !== 'QuotaExceededError' && ++broken > 2) reel = null;
        changed();
      },
    });
    decoder.configure({ codec: 'vp09.00.50.08', codedWidth: reel.width, codedHeight: reel.height, optimizeForLatency: true, hardwareAcceleration: software ? 'prefer-software' : 'no-preference' });
    return decoder;
  }

  /** The next picture to decode on the way to where the film is heading. -1: all are here or on their way. */
  function missing({ part, frame, step }: Aim, last: number, has: (part: number, frame: number) => boolean) {
    if (Math.abs(step) > TOO_FAST) {
      // Too fast to show every picture: the ones that stand alone are enough.
      const key = Math.min(last, Math.max(0, Math.round((frame + step * 2) / KEY) * KEY));
      return key % KEY === 0 && !has(part, key) ? key : -1;
    }
    if (step >= 0) {
      for (let next = frame; next <= Math.min(last, frame + KEY); next++) if (!has(part, next)) return next;
      return -1;
    }
    const first = frame - (frame % KEY), groups = other ? GROUPS.resting : GROUPS.running;
    for (let key = first; key >= 0 && key > first - groups * KEY; key -= KEY) {
      for (let next = Math.min(frame, key + KEY - 1, last); next >= key; next--) if (needed(next) && !has(part, next)) return next;
    }
    return -1;
  }

  /** Keep the decoder a few pictures ahead of the story, in the direction of travel. */
  function decode() {
    // Some phones have decoders that fall silent without an error. A new one, in software, takes over.
    if (decoder && flying.size >= IN_FLIGHT && performance.now() - heard > SILENCE.decoder) {
      if (decoder.state !== 'closed') decoder.close();
      decoder = null; fed = null; flying.clear();
      software = true;
      if (++silent > 2) { giveUp(); return; }
    }
    if (flying.size >= IN_FLIGHT) return;
    const busy = new Set([...flying.values()].map(name)), has = (part: number, frame: number) => frames.has(`${part}/${frame}`) || busy.has(`${part}/${frame}`);
    for (const a of other ? [aim, other] : [aim]) {
      const part = reel?.parts[a.part];
      if (!part?.data || !part.ready) continue;
      const next = missing(a, part.ready - 1, has);
      if (next < 0) continue;
      const key = next - (next % KEY), first = fed?.part === a.part && fed.frame < next && fed.frame >= key ? fed.frame + 1 : key, machine = ready();
      if (!machine) return;
      if (!flying.size) heard = performance.now();
      for (let frame = first; frame <= next; frame++) {
        const timestamp = (stamp += 1000);
        flying.set(timestamp, { part: a.part, frame });
        machine.decode(new EncodedVideoChunk({ type: frame % KEY ? 'delta' : 'key', timestamp, data: part.data.subarray(part.offsets[frame], part.offsets[frame] + part.sizes[frame]) }));
        fed = { part: a.part, frame };
      }
      if (flying.size < IN_FLIGHT) decode();
      return;
    }
  }

  async function fetchPart(index: number) {
    const mine = round, part = reel?.parts[index];
    if (!part) return;
    part.asked = true;
    // A download can hang for good when a phone changes from one network to another.
    const hung = new AbortController();
    let sign = performance.now();
    const watch = setInterval(() => { if (performance.now() - sign > SILENCE.download) hung.abort(); }, 1000);
    try {
      const response = await fetch(media(`film/${layout}-${index}.bin`), { signal: hung.signal });
      if (!response.ok || !response.body) throw new Error(response.statusText);
      const last = part.sizes.length - 1, data = (part.data ??= new Uint8Array(part.offsets[last] + part.sizes[last])), reader = response.body.getReader();
      for (let got = 0; ;) {
        const { done, value } = await reader.read();
        sign = performance.now();
        if (mine !== round || stopped) { void reader.cancel(); return; }
        if (done) { if (part.ready <= last) throw new Error('cut short'); break; }
        data.set(value, got);
        got += value.length;
        while (part.ready <= last && part.offsets[part.ready] + part.sizes[part.ready] <= got) part.ready++;
        if (index === aim.part || part.ready > last) changed();
      }
    } catch {
      // The pictures that did arrive stay in use.
      Object.assign(part, { asked: false, again: performance.now() + 4000 });
      void wait(4100).then(() => { if (mine === round && !stopped) void supply(); });
    } finally { clearInterval(watch); }
  }

  /** Fetches one part after another, the nearest first. Only what comes next, until the visitor starts to scroll. `then` runs after the first. */
  async function supply(then = () => {}) {
    if (supplying) { then(); return; }
    supplying = true;
    for (;;) {
      const away = (i: number) => (MIDDLE[i] >= place ? MIDDLE[i] - place : 2.5 * (place - MIDDLE[i]));
      const next = (reel?.parts ?? []).map((part, i) => ({ part, i })).filter(({ part, i }) => !part.asked && part.again < performance.now() && (moved || away(i) < 1.8)).sort((a, b) => away(a.i) - away(b.i))[0];
      if (!next || stopped) break;
      await fetchPart(next.i);
      then();
      then = () => {};
    }
    supplying = false;
    then();
  }

  /** Learns where the pictures of the film lie. False where this browser or connection has no use for them. */
  async function findReel(gone: () => boolean) {
    for (let tries = 0; wantsFilm() && tries < 6 && !gone(); tries++) {
      try {
        sheets ??= fetch(media('film/film.json')).then((r) => r.json() as Promise<Record<Layout, Sheet>>);
        const { width, height, parts } = (await Promise.race([late(10_000), sheets]))[layout!];
        if (gone() || !(await VideoDecoder.isConfigSupported({ codec: 'vp09.00.50.08', codedWidth: width, codedHeight: height })).supported || gone()) return false;
        reel = { width, height, parts: parts.map((sizes) => { let sum = 0; return { sizes, offsets: sizes.map((s) => (sum += s) - s), ready: 0, again: 0 }; }) };
        return true;
      } catch { sheets = null; await wait(3000); }
    }
    return false;
  }

  async function open(chapter: number) {
    const mine = round, gone = () => mine !== round || stopped;
    place = chapter;
    // The list of pictures is small and travels beside the first picture.
    const found = findReel(gone);
    await fetchStill(`rest-${chapter}`);
    const others = [chapter + 1, chapter - 1, 0, 1, 2].filter((c) => c >= 0 && c <= LAST);
    const rest = async () => { for (const c of others) if (!gone()) await fetchStill(`rest-${c}`); };
    // The first move matters most: its film comes before the pictures of later chapters.
    if (crawled(`rest-${chapter}`)) void rest();
    else if (await Promise.race([found, wait(1500)])) void supply(() => void rest());
    else { void rest(); if (await found) void supply(); }
  }

  function forget() {
    round++;
    for (const t of stills.values()) gl.deleteTexture(t);
    for (const f of frames.values()) gl.deleteTexture(f.texture);
    for (const t of spare) gl.deleteTexture(t);
    stills.clear(); frames.clear(); asked.clear(); urgent.clear(); flying.clear(); spare.length = 0;
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = null; reel = null; fed = null;
  }

  // A phone also takes the memory of the pictures back while another app is in front. Until they are here again, the flat colours show.
  function lost(e: Event) { e.preventDefault(); canvas.style.visibility = 'hidden'; forget(); changed(); }
  function back() { if (stopped) return; prepare(); forget(); if (layout) void open(Math.round(place - 0.2)); }
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', back);

  return {
    use(next: Layout, chapter: number) {
      if (next === layout) return;
      forget();
      layout = next;
      void open(chapter);
    },
    resize(width: number, height: number, phone: boolean) {
      ratio = Math.min(devicePixelRatio || 1, phone ? Math.max(1, Math.sqrt(PIXELS / (width * height))) : 2.5);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    },
    /** Tells where in the story the visitor is, so that what comes next is fetched next. */
    follow(position: number, scrolled: boolean) {
      place = position; moved ||= scrolled; moving = performance.now();
      if (reel) void supply();
    },
    /** Has this part of the film begun to arrive? */
    has: (part: number) => !!reel?.parts[part]?.ready,
    stillReady: (which: Pick) => stills.has(name(which)),
    /** `now`: there is no film to show meanwhile. */
    wantStill: (which: Pick, now = false) => { if (now) urgent.add(name(which)); void fetchStill(name(which)); },
    /** The picture closest to the wanted one. `step` is the number of pictures per sixtieth of a second, signed; `on`: the film runs on into the next part. */
    nearest(part: number, frame: number, step: number, on: boolean): { part: number; frame: number } | null {
      aim = { part, frame: Math.min(FRAMES - 1, Math.max(0, frame)), step: Math.abs(step) < 0.01 ? Math.sign(aim.step) || 1 : step };
      other = !on ? null : aim.step < 0 ? startOf(part - 1, true) : startOf(part + 1, false);
      decode();
      let best: { part: number; frame: number } | null = null;
      for (const f of frames.values()) if (f.part === part && (!best || Math.abs(f.frame - frame) < Math.abs(best.frame - frame))) best = f;
      return best;
    },
    /** While a chapter rests: gets the beginning of both moves ready that may follow, first the one in the direction of the last. */
    prepare(chapter: number) {
      const on = startOf(chapter, false), back = startOf(chapter - 1, true);
      if (chapter === LAST || (chapter > 0 && aim.step < 0)) { aim = back; other = chapter < LAST ? on : null; } else { aim = on; other = chapter > 0 ? back : null; }
      decode();
    },
    /** How many pictures are ready from the wanted one on, where the film runs backwards. */
    ahead() {
      let { frame } = aim;
      // What has not been downloaded yet is not worth waiting for.
      if (frame >= (reel?.parts[aim.part]?.ready ?? 0)) return FRAMES;
      while (frame >= 0 && (!needed(frame) || frames.has(`${aim.part}/${frame}`))) frame--;
      return frame < 0 ? FRAMES : aim.frame - frame;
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
      gl.uniform4f(at.soft, ...box.soft);
      gl.uniform3f(at.above, ...box.above);
      gl.uniform3f(at.below, ...box.below);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (canvas.style.visibility) canvas.style.visibility = '';
      return true;
    },
    stop() {
      stopped = true; forget();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', back);
    },
  };
}
export type Player = NonNullable<ReturnType<typeof createPlayer>>;
