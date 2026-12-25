// The demonstration building, described once as a list of parts.
// Units are metres; y is up; z points towards the street.

export const LEVEL_HEIGHT = 3.8;
export const SLAB = 0.45;
export const ROOF = 4;
export const floorY = (level) => 0.3 + level * LEVEL_HEIGHT;

// Slab outlines shift from level to level, which creates the terraces.
export const SLABS = [
  { x: 0, z: 0.6, w: 33, d: 23, r: 8 },
  { x: 1, z: 0.5, w: 29, d: 19, r: 6.5 },
  { x: -1.8, z: -0.2, w: 28, d: 18, r: 6.5 },
  { x: 1.2, z: 0.3, w: 26, d: 17, r: 6.5 },
  { x: -0.4, z: 0, w: 23.5, d: 16, r: 6.5 },
];
const ROOMS = [
  { x: 0, z: 0, w: 22.5, d: 13.6, r: 5 },
  { x: 0, z: 0, w: 23.6, d: 14.6, r: 5.2 },
  { x: -0.4, z: 0, w: 22, d: 13.6, r: 5 },
  { x: 0.2, z: 0, w: 20.4, d: 12.8, r: 5 },
];
// Fractions of each façade that carry timber fins.
const FINS = [[], [[0.02, 0.3], [0.52, 0.74]], [[0.17, 0.46], [0.7, 0.86]], [[0.0, 0.2], [0.42, 0.7]]];

/** Walk a rounded rectangle and return evenly spaced panels with their outward normals. */
export function ring({ x, z, w, d, r }, step, inset = 0) {
  const R = Math.max(0.4, r - inset), hw = w / 2 - r, hd = d / 2 - r;
  const out = [], sides = [[90, hw, hd], [0, hw, hd], [-90, hw, hd], [180, hw, hd]];
  const corners = [[hw, hd], [hw, -hd], [-hw, -hd], [-hw, hd]];
  sides.forEach(([deg], i) => {
    const a = (deg * Math.PI) / 180, nx = Math.cos(a), nz = Math.sin(a), tx = nz, tz = -nx;
    const half = i % 2 ? hd : hw, off = (i % 2 ? hw : hd) + R, n = Math.max(1, Math.round((2 * half) / step));
    for (let k = 0; k < n; k++) {
      const s = -half + ((k + 0.5) * 2 * half) / n;
      out.push({ x: x + nx * off + tx * s, z: z + nz * off + tz * s, nx, nz, len: (2 * half) / n });
    }
    const m = Math.max(4, Math.round((R * Math.PI) / 2 / step)), da = Math.PI / 2 / m;
    for (let k = 0; k < m; k++) {
      const b = a - (k + 0.5) * da, c = corners[i], rr = R * Math.cos(da / 2);
      out.push({ x: x + c[0] + Math.cos(b) * rr, z: z + c[1] + Math.sin(b) * rr, nx: Math.cos(b), nz: Math.sin(b), len: 2 * R * Math.sin(da / 2) });
    }
  });
  let total = 0;
  out.forEach((p) => { p.u = total; total += p.len; });
  out.forEach((p) => { p.u /= total; });
  return out;
}

// Small repeatable random source, so the building is identical on every visit.
function random(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

export function buildParts() {
  const parts = [], rnd = random(41);
  const add = (geometry, material, stage, level, p, s, extra = {}) =>
    parts.push({ geometry, material, stage, level, p, s, ry: 0, rx: 0, nx: 0, nz: 0, order: 0, ...extra });
  const facing = (q) => ({ ry: Math.atan2(q.nx, q.nz), nx: q.nx, nz: q.nz, order: q.u });

  const columns = [];
  for (const x of [-8.2, -2.9, 2.9, 8.2]) for (const z of [-4.4, 4.4]) columns.push([x, z]);

  // Foundations and frame
  for (const [x, z] of columns) {
    add('box', 'concrete', 'base', -1, [x, -1.9, z], [2.6, 0.7, 2.6]);
    add('cylinder', 'concrete', 'base', -1, [x, -0.85, z], [0.7, 1.4, 0.7]);
  }
  add('box', 'concrete', 'base', -1, [-0.2, -1.6, -1.2], [7.4, 1.2, 5.4]);
  for (let l = 0; l <= ROOF; l++) add(`slab${l}`, 'white', 'frame', l, [0, floorY(l) - SLAB, 0], [1, 1, 1]);

  const clear = LEVEL_HEIGHT - SLAB;
  for (let l = 0; l < ROOF; l++) {
    const y = floorY(l), mid = y + clear / 2;
    for (const [x, z] of columns) add('cylinder', 'white', 'frame', l, [x, mid, z], [0.5, clear, 0.5]);
    // Lift and service core, with its door openings
    add('box', 'core', 'frame', l, [-0.2, mid, -1.4], [4.6, clear, 3.4]);
    for (const dx of [-1.1, 0.7]) add('box', 'ink', 'frame', l, [dx, y + 1.15, 0.32], [1.2, 2.3, 0.06]);
    // Open stair beside the core
    for (let k = 0; k < 14; k++)
      add('box', 'stair', 'frame', l, [3 + k * 0.3, y + ((k + 0.5) * LEVEL_HEIGHT) / 14 - 0.1, -2.4], [0.34, 0.12, 1.5]);

    // Glazing, frames and fins
    const panels = ring(ROOMS[l], 1.65);
    for (const q of panels) {
      const f = facing(q), hx = q.nz * q.len * 0.5, hz = -q.nx * q.len * 0.5;
      add('box', 'glass', 'skin', l, [q.x, mid, q.z], [q.len, clear, 0.05], f);
      add('box', 'ink', 'skin', l, [q.x + hx, mid, q.z + hz], [0.07, clear, 0.14], f);
      add('box', 'ink', 'skin', l, [q.x, y + 0.05, q.z], [q.len, 0.1, 0.14], f);
    }
    for (const q of ring(ROOMS[l], 0.52, -0.45))
      if (FINS[l].some(([a, b]) => q.u >= a && q.u <= b))
        add('box', 'timber', 'skin', l, [q.x, mid, q.z], [0.09, clear, 0.3], facing(q));

    // Ceiling lights, visible after dark
    for (const x of [-7, -4.6, 5.2, 7.6]) add('box', 'lamp', 'life', l, [x, y + clear - 0.06, 0.8], [0.12, 0.06, 7]);
  }

  // Balustrades on the terraces and roof
  for (let l = 1; l <= ROOF; l++)
    for (const q of ring(SLABS[l], 1.9, 0.3)) {
      add('box', 'rail', 'skin', l, [q.x, floorY(l) + 0.52, q.z], [q.len * 0.97, 1, 0.03], facing(q));
      add('box', 'white', 'skin', l, [q.x, floorY(l) + 1.06, q.z], [q.len + 0.02, 0.06, 0.09], facing(q));
    }

  furnish(add, rnd);
  landscape(add, rnd);
  roofscape(add, rnd);
  return parts;
}

function furnish(add, rnd) {
  const table = (l, x, z) => {
    const y = floorY(l);
    add('box', 'timber', 'life', l, [x, y + 0.74, z], [2.2, 0.07, 1]);
    add('box', 'white', 'life', l, [x, y + 0.37, z], [0.9, 0.7, 0.3]);
    for (const dx of [-0.65, 0.65]) for (const dz of [-0.85, 0.85]) add('cylinder', 'sun', 'life', l, [x + dx, y + 0.24, z + dz], [0.42, 0.48, 0.42]);
  };
  const sofa = (l, x, z) => {
    const y = floorY(l);
    add('box', 'sky', 'life', l, [x, y + 0.24, z], [2.4, 0.42, 0.95]);
    add('box', 'sky', 'life', l, [x, y + 0.6, z - 0.38], [2.4, 0.5, 0.22]);
    add('cylinder', 'white', 'life', l, [x, y + 0.2, z + 1.4], [0.9, 0.36, 0.9]);
  };
  add('box', 'timber', 'life', 0, [-0.2, floorY(0) + 0.55, 3.2], [4.2, 1.1, 0.7]);
  for (const x of [-7.2, 6.4]) table(0, x, 1.6);
  for (const x of [-8, -5, 5.2, 8.2]) table(1, x, x > 6 ? 1.2 : 3);
  for (const l of [2, 3]) { sofa(l, -6.2, 1.2); table(l, 6.2, 2.8); add('box', 'white', 'life', l, [-3.6, floorY(l) + 1.4, 3.1], [0.12, 2.8, 4.4]); add('box', 'white', 'life', l, [3.5, floorY(l) + 1.4, 3.4], [0.12, 2.8, 4]); }
  const person = (l, x, z) => {
    const y = l === 'street' ? 0 : floorY(l), h = 1.5 + rnd() * 0.15, lv = l === 'street' ? 0 : l, tone = ['ink', 'core', 'sun'][Math.floor(rnd() * 3)];
    add('capsule', tone, 'life', lv, [x, y + h / 2 - 0.05, z], [0.44, h * 0.6, 0.32]);
    add('sphere', tone, 'life', lv, [x, y + h + 0.13, z], [0.27, 0.31, 0.27]);
  };
  [[0, 5, 8.6], [0, 6, 8.9], [0, -9, 9.4], [1, -9.6, 8.6], [1, 11, 7.6], [2, -12.6, 5], [3, 9, 7], [3, 10.2, 6.6], ['street', -4, 16], ['street', 13, 15.4]]
    .forEach((q) => person(...q));
}

function tree(add, rnd, level, x, z, y, size) {
  add('cylinder', 'timber', 'life', level, [x, y + size * 0.5, z], [0.16 * size, size, 0.16 * size]);
  for (const [dx, dy, dz, s] of [[0, 1.35, 0, 1.5], [0.42, 1.05, 0.2, 1.05], [-0.4, 1.12, -0.18, 1.1]])
    add('sphere', rnd() > 0.45 ? 'leaf' : 'leafLight', 'life', level, [x + dx * size, y + dy * size, z + dz * size], [s * size, s * size * 1.06, s * size]);
}

function landscape(add, rnd) {
  for (const [x, z, s] of [[-17, 9.4, 2], [-18.6, -1.5, 2.5], [18.4, 7.4, 1.8], [18.8, -5, 2.3], [-12, -14, 2.1], [8.5, -14.4, 2.4]])
    tree(add, rnd, 0, x, z, 0, s);
  // Planted terrace edges
  for (const l of [1, 2, 3])
    ring(SLABS[l], 0.85, 1).forEach((q) => {
      const planted = [[0.05, 0.17], [0.55, 0.64], [0.84, 0.93]].some(([a, b]) => (q.u + l * 0.13) % 1 > a && (q.u + l * 0.13) % 1 < b);
      if (!planted) return;
      add('box', 'white', 'life', l, [q.x, floorY(l) + 0.22, q.z], [q.len, 0.44, 0.6], { ry: Math.atan2(q.nx, q.nz) });
      const s = 0.7 + rnd() * 0.45;
      add('sphere', rnd() > 0.5 ? 'leaf' : 'leafLight', 'life', l, [q.x, floorY(l) + 0.5 + s * 0.3, q.z], [s, s, s]);
    });
}

function roofscape(add, rnd) {
  const y = floorY(ROOF);
  add('box', 'core', 'frame', ROOF, [-0.2, y + 1.3, -1.4], [4.6, 2.6, 3.4]);
  add('box', 'white', 'frame', ROOF, [-0.2, y + 2.7, -1.4], [5.4, 0.22, 4.2]);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    add('box', 'solar', 'skin', ROOF, [4.3 + i * 1.75, y + 0.6, -3.6 + j * 2], [1.6, 0.07, 1.35], { rx: 0.36, order: (i + j) / 5 });
  add('box', 'timber', 'life', ROOF, [-6.6, y + 0.06, 0], [5, 0.12, 7]);
  for (const [x, z, s] of [[-8.6, 4.4, 1.2], [-5, 5, 1], [-8.8, -4.2, 1.3]]) tree(add, rnd, ROOF, x, z, y, s);
  add('box', 'sky', 'life', ROOF, [-6.6, y + 0.36, -1.6], [2.4, 0.44, 0.95]);
}
