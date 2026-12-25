import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Trees, shrubs and grasses. A tree is one unit tall, so parts scale it in metres. Wood really branches, and every
// leaf card sits on a twig, which is what makes a crown look open at its edge and dense in its middle.
type V3 = THREE.Vector3;
export const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
type Random = ReturnType<typeof random>;
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = vec(0, 1, 0);

export function merge(list: THREE.BufferGeometry[]) {
  const out = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  list.forEach((g) => g.dispose());
  return out;
}
/** Tapered round member between two points. */
export function limb(a: V3, b: V3, r0: number, r1: number, sides = 6) {
  const d = b.clone().sub(a);
  return new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** Collects flat cards with their own place, direction and size. */
class Cards {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  /** `right` and `up` span the card. The normal leans from the card itself towards `outward`. */
  add(at: V3, right: V3, up: V3, outward: V3, lean = 0.6) {
    const n = vec(0, 0, 0).crossVectors(right, up).normalize();
    if (n.dot(outward) < 0) n.negate();
    n.lerp(outward, lean).normalize();
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      this.position.push(at.x + right.x * x + up.x * y, at.y + right.y * x + up.y * y, at.z + right.z * x + up.z * y);
      this.normal.push(n.x, n.y, n.z);
      this.uv.push(x / 2 + 0.5, y / 2 + 0.5);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
const anyDirection = (next: Random) => { const z = next() * 2 - 1, a = next() * Math.PI * 2, s = Math.sqrt(1 - z * z); return vec(Math.cos(a) * s, z, Math.sin(a) * s); };

interface Habit { seed: number; /** Height at which the crown starts, its half width, and how steeply limbs rise. */ base: number; wide: number; rise: number; limbs: number; cards: number; size: number; girth: number }

/** Broad-leaved tree: a trunk, limbs, branches and twigs, with leaves at the ends. */
function broadleaf({ seed, base, wide, rise, limbs, cards, size, girth }: Habit) {
  const next = random(seed), wood: THREE.BufferGeometry[] = [], tips: { at: V3; from: V3 }[] = [], jitter = (s: number) => anyDirection(next).multiplyScalar(s);
  // The trunk wanders a little on its way up.
  const trunk = [vec(0, 0, 0)];
  for (let i = 1; i <= 7; i++) trunk.push(vec(0, (i / 7) * 0.9, 0).add(jitter(0.012 * i * 0.5).setY(0)));
  const along = (h: number) => { const t = Math.min(6.999, (h / 0.9) * 7), i = Math.floor(t); return trunk[i].clone().lerp(trunk[i + 1], t - i); };
  trunk.slice(1).forEach((p, i) => wood.push(limb(trunk[i], p, girth * (1.08 - i / 8.4), girth * (1.08 - (i + 1) / 8.4), 9)));
  wood.push(limb(vec(0, -0.01, 0), vec(0, 0.035, 0), girth * 1.6, girth * 1.05, 9));
  const grow = (from: V3, heading: V3, length: number, r: number, depth: number) => {
    let at = from, dir = heading.clone().normalize();
    const steps = depth === 0 ? 4 : 3;
    for (let i = 0; i < steps; i++) {
      dir = dir.add(jitter(0.22)).add(vec(0, depth === 0 ? 0.1 : 0.04, 0)).normalize();
      const to = at.clone().addScaledVector(dir, length / steps), r0 = r * (1 - (i / steps) * 0.55), r1 = r * (1 - ((i + 1) / steps) * 0.55);
      wood.push(limb(at, to, r0, r1, depth === 0 ? 6 : 4));
      if (depth < 2 && i > 0) for (let b = 0; b < 2; b++) {
        const side = dir.clone().cross(anyDirection(next)).normalize();
        grow(to, dir.clone().multiplyScalar(0.75).add(side).normalize(), length * (0.42 + next() * 0.16), r1 * 0.62, depth + 1);
      }
      if (depth === 2 || i === steps - 1) tips.push({ at: to, from: at });
      at = to;
    }
  };
  for (let i = 0; i < limbs; i++) {
    const t = i / (limbs - 1), h = base + (0.86 - base) * t, a = i * 2.39996 + next() * 0.5, reach = wide * (0.62 + 0.5 * Math.sin(Math.PI * (0.18 + t * 0.78))) * (0.85 + next() * 0.3);
    grow(along(h), vec(Math.cos(a), rise + t * 0.9, Math.sin(a)), reach, girth * 0.42 * (1.1 - t * 0.6), 0);
  }
  const crown = new Cards(), middle = vec(0, base + (0.95 - base) * 0.45, 0), each = cards / tips.length;
  for (const tip of tips) for (let c = 0; c < Math.floor(each + next()); c++) {
    const at = tip.from.clone().lerp(tip.at, 0.4 + next() * 0.8).add(jitter(size * 0.9)), k = size * (0.7 + next() * 0.6), outward = at.clone().sub(middle).normalize();
    const right = anyDirection(next), up = right.clone().cross(anyDirection(next)).normalize();
    // Leaves lie rather flat, turned to the light.
    right.y *= 0.55; right.normalize();
    crown.add(at, right.multiplyScalar(k), up.multiplyScalar(k), outward.add(vec(0, 0.35, 0)).normalize(), 0.62);
  }
  return { wood: merge(wood), crown: crown.geometry() };
}

/** Spruce: whorls of hanging branches that shorten towards the tip. */
function spruce(seed: number, wide: number, dense: number) {
  const next = random(seed), wood = [limb(vec(0, 0, 0), vec(0, 0.97, 0), 0.016, 0.0015, 8)], sprays = new Cards(), whorls = Math.round(38 * dense);
  for (let w = 0; w < whorls; w++) {
    const t = 1 - (1 - w / whorls) ** 1.35, h = 0.07 + t * 0.9, reach = wide * (1 - t) ** 0.85 * (0.86 + next() * 0.28) + 0.02, count = Math.round((6 + 5 * (1 - t)) * (0.7 + 0.3 * dense)), spin = next() * 6.28;
    for (let i = 0; i < count; i++) {
      const a = spin + (i / count) * Math.PI * 2 + (next() - 0.5) * 0.4, out = vec(Math.cos(a), 0, Math.sin(a)), side = vec(-out.z, 0, out.x), droop = -0.1 - 0.35 * (1 - t) + next() * 0.12;
      const from = vec(0, h + (next() - 0.5) * 0.02, 0), dir = out.clone().add(vec(0, droop, 0)).normalize(), lift = side.clone().cross(dir).normalize();
      if (t < 0.8) wood.push(limb(from, from.clone().addScaledVector(dir, reach * 0.75), 0.0035 * (1.1 - t), 0.0008, 3));
      // Short sprays along the branch, spreading to both sides and hanging a little.
      for (const at of reach > 0.05 && dense >= 1 ? [0.22, 0.4, 0.56, 0.72, 0.9] : reach > 0.05 ? [0.3, 0.6, 0.86] : [0.6]) for (const turn of at > 0.8 || reach <= 0.05 ? [0] : [-0.75, 0.75]) {
        const way = dir.clone().multiplyScalar(Math.cos(turn)).addScaledVector(side, Math.sin(turn)).add(vec(0, (next() - 0.6) * 0.2, 0)).normalize(), wide_ = way.clone().cross(lift).normalize(), roll = (next() - 0.5) * 0.7, size = reach * (dense >= 1 ? 0.27 - at * 0.09 : 0.3) + 0.015;
        const across = wide_.multiplyScalar(Math.cos(roll)).addScaledVector(lift, Math.sin(roll)), mid = from.clone().addScaledVector(dir, reach * at).addScaledVector(way, size * 0.6);
        sprays.add(mid, across.multiplyScalar(size * 0.72), way.multiplyScalar(size), out.clone().add(vec(0, 0.7, 0)).normalize(), 0.55);
      }
    }
  }
  sprays.add(vec(0, 0.97, 0), vec(0.012, 0, 0), vec(0, 0.032, 0), vec(0, 0.4, 1).normalize());
  return { wood: merge(wood), crown: sprays.geometry() };
}

/** Rounded shrub that fills a unit box standing on the ground. */
function shrub(seed: number, cards: number, size: number, square = false) {
  const next = random(seed), out = new Cards();
  for (let i = 0; i < cards; i++) {
    const d = anyDirection(next), r = 0.72 + 0.28 * Math.sqrt(next());
    const at = square ? vec((next() - 0.5) * 0.94, next() * 0.94, (next() - 0.5) * 0.94) : vec(d.x * 0.42 * r, 0.46 + d.y * 0.44 * r, d.z * 0.42 * r);
    if (square) { const face = Math.floor(next() * 5), s = 0.44 + next() * 0.05; if (face === 0) at.x = s; if (face === 1) at.x = -s; if (face === 2) at.z = s; if (face === 3) at.z = -s; if (face === 4) at.y = s + 0.5; }
    const outward = square ? vec(Math.abs(at.x) > 0.43 ? at.x * 2 : at.x * 0.4, at.y > 0.9 ? 1 : 0.25, Math.abs(at.z) > 0.43 ? at.z * 2 : at.z * 0.4).normalize() : d.clone().add(vec(0, 0.3, 0)).normalize();
    const right = d.clone().cross(anyDirection(next)).normalize(), up = right.clone().cross(anyDirection(next)).normalize(), k = size * (0.7 + next() * 0.6);
    out.add(at, right.multiplyScalar(k), up.multiplyScalar(k), outward, 0.66);
  }
  return out.geometry();
}

/** Bent blades of grass, each a thin strip that narrows to its tip. */
function blades(seed: number, count: number, spread: number, tall: [number, number], width: number, bend: number, joints: number) {
  const next = random(seed), position: number[] = [], normal: number[] = [], uv: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = (next() - 0.5) * spread, z = (next() - 0.5) * spread, a = spread < 0.6 ? Math.atan2(z, x) + (next() - 0.5) : next() * 6.28, h = tall[0] + next() * (tall[1] - tall[0]), lean = bend * (0.3 + next()), dx = Math.cos(a), dz = Math.sin(a), tone = next();
    const at = (t: number): [number, number, number, number] => [x + dx * lean * h * t * t, h * t * (1 - 0.25 * lean * t), z + dz * lean * h * t * t, width * (1 - t * 0.92)];
    for (let j = 0; j < joints; j++) {
      const [ax, ay, az, aw] = at(j / joints), [bx, by, bz, bw] = at((j + 1) / joints), sx = -dz, sz = dx;
      const quad = [[ax - sx * aw, ay, az - sz * aw, j], [ax + sx * aw, ay, az + sz * aw, j], [bx + sx * bw, by, bz + sz * bw, j + 1], [bx - sx * bw, by, bz - sz * bw, j + 1]];
      for (const q of j === joints - 1 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { position.push(quad[q][0], quad[q][1], quad[q][2]); normal.push(dx * 0.25, 0.94, dz * 0.25); uv.push(tone, quad[q][3] / joints); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Heads of small flowers: a round one for hydrangeas and a tall one for lavender. */
function flowers(seed: number, heads: number, tall: boolean, light = false) {
  const next = random(seed), list: THREE.BufferGeometry[] = [], ball = (r: number) => (light ? new THREE.OctahedronGeometry(r * 1.5) : new THREE.IcosahedronGeometry(r, 0));
  for (let i = 0; i < heads; i++) {
    const a = next() * 6.28, r = Math.sqrt(next()) * 0.44;
    if (tall) { const h = 0.6 + next() * 0.4; for (let j = 0; j < (light ? 2 : 4); j++) list.push(ball((0.02 - j * 0.003) * (light ? 1.5 : 1)).scale(1, 1.7, 1).translate(Math.cos(a) * r * (1 + j * 0.04), h + j * 0.045, Math.sin(a) * r * (1 + j * 0.04))); }
    else { const y = 0.62 + Math.sqrt(Math.max(0, 0.24 - r * r)) * 0.8, size = 0.085 + next() * 0.04; for (let j = 0; j < (light ? 6 : 16); j++) { const d = anyDirection(next); list.push(ball(size * 0.36).translate(Math.cos(a) * r + d.x * size, y + Math.abs(d.y) * size * 0.8, Math.sin(a) * r + d.z * size)); } }
  }
  return merge(list.map((g) => { g.deleteAttribute('uv'); return g; }));
}

/** Weathered boulder, one unit across. */
function boulder(seed: number, faces: number) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(0.5, faces).deleteAttribute('uv').deleteAttribute('normal')), p = g.getAttribute('position'), next = random(seed);
  const cuts = Array.from({ length: 22 }, () => ({ n: vec(next() - 0.5, next() - 0.4, next() - 0.5).normalize(), d: 0.27 + next() * 0.13 })), v = vec(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Flatten the faces a stone breaks along.
    for (const { n, d } of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.94); }
    v.multiplyScalar(1 + 0.018 * Math.sin(v.x * 31 + seed) * Math.sin(v.y * 27) * Math.sin(v.z * 29));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/** `detail` below one makes lighter plants for files that visitors download. */
export function createPlants(detail = 1): Record<string, THREE.BufferGeometry> {
  const n = (count: number) => Math.round(count * (detail < 1 ? 0.22 : 1)), grown = detail < 1 ? 1.7 : 1, out: Record<string, THREE.BufferGeometry> = {};
  const trees = {
    mapleA: broadleaf({ seed: 11, base: 0.26, wide: 0.3, rise: 0.55, limbs: 13, cards: n(3400), size: 0.036 * grown, girth: 0.019 }),
    mapleB: broadleaf({ seed: 29, base: 0.3, wide: 0.25, rise: 0.75, limbs: 12, cards: n(3000), size: 0.036 * grown, girth: 0.017 }),
    mapleC: broadleaf({ seed: 47, base: 0.24, wide: 0.35, rise: 0.42, limbs: 14, cards: n(3800), size: 0.037 * grown, girth: 0.022 }),
    birchA: broadleaf({ seed: 73, base: 0.3, wide: 0.17, rise: 1.15, limbs: 13, cards: n(1700), size: 0.03 * grown, girth: 0.011 }),
    birchB: broadleaf({ seed: 101, base: 0.26, wide: 0.19, rise: 1, limbs: 12, cards: n(1600), size: 0.03 * grown, girth: 0.012 }),
    spruceA: spruce(17, 0.21, detail < 1 ? 0.6 : 1), spruceB: spruce(59, 0.165, detail < 1 ? 0.6 : 1.1),
  };
  for (const [name, { wood, crown }] of Object.entries(trees)) { out[`wood-${name}`] = wood; out[`crown-${name}`] = crown; }
  out.shrubA = shrub(5, n(420), 0.115 * grown);
  out.shrubB = shrub(37, n(360), 0.13 * grown);
  out.hedge = shrub(83, n(2600), 0.085 * grown, true);
  out.turf = blades(3, detail < 1 ? 60 : 620, 1.06, [0.03, 0.075], 0.0042, 0.8, 1);
  out.tuft = blades(19, detail < 1 ? 40 : 170, 0.3, [0.5, 1], 0.008, 1.25, 4);
  out.meadow = blades(41, detail < 1 ? 34 : 260, 1.05, [0.12, 0.42], detail < 1 ? 0.012 : 0.0055, 0.9, 2);
  out.hydrangea = flowers(7, 13, false, detail < 1);
  out.lavender = flowers(13, detail < 1 ? 24 : 60, true, detail < 1);
  for (const [i, seed] of [71, 97, 131].entries()) out[`rock${i}`] = boulder(seed, detail < 1 ? 2 : 5);
  return out;
}
