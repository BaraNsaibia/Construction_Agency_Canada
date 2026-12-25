import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildParts, ring, SLABS, SLAB, ROOF, floorY } from './building.js';

const EXPLODE_GAP = 3.1;
const ease = (t) => 1 - (1 - t) ** 3;
const clamp = (v) => Math.min(1, Math.max(0, v));

function slabGeometry({ x, z, w, d, r }) {
  const s = new THREE.Shape(), a = w / 2, b = d / 2, H = Math.PI / 2;
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -H, 0);
  s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, H);
  s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, H, Math.PI);
  s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, 3 * H);
  const bevel = 0.07;
  const g = new THREE.ExtrudeGeometry(s, { depth: SLAB - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 28 });
  return g.rotateX(-H).translate(x, bevel, z);
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  const camera = new THREE.PerspectiveCamera(24, 1, 5, 400);

  const below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const solid = { clippingPlanes: [below], clipShadows: true, side: THREE.DoubleSide };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...solid, ...o });
  const materials = {
    white: std('#fdfdfb', { roughness: 0.72 }), concrete: std('#d3dae0'), core: std('#ff6a48'), stair: std('#ffc833'),
    ink: std('#16245c', { roughness: 0.5 }), timber: std('#d8965a'), sun: std('#ffc833'), sky: std('#6db7dd'),
    leaf: std('#2f8f68', { roughness: 1 }), leafLight: std('#62b877', { roughness: 1 }), solar: std('#1a45d8', { roughness: 0.25, metalness: 0.3 }),
    lamp: std('#fff6e0', { emissive: '#ffc46b', emissiveIntensity: 0 }),
    glass: std('#8fcdec', { transparent: true, opacity: 0.3, roughness: 0.04, metalness: 0.1, depthWrite: false, envMapIntensity: 1.6, emissive: '#ffb347', emissiveIntensity: 0 }),
    rail: std('#cfeaf6', { transparent: true, opacity: 0.24, roughness: 0.05, depthWrite: false }),
  };
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1), cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
    sphere: new THREE.SphereGeometry(0.5, 24, 16), capsule: new THREE.CapsuleGeometry(0.5, 1, 6, 14).scale(1, 0.75, 1),
  };
  SLABS.forEach((s, i) => { geometries[`slab${i}`] = slabGeometry(s); });

  // One instanced mesh per shape and material keeps this to a few dozen draw calls.
  const building = new THREE.Group(), batches = new Map(), parts = buildParts();
  for (const part of parts) {
    const key = `${part.geometry}|${part.material}`;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(part);
  }
  const meshes = [...batches].map(([key, list]) => {
    const [g, m] = key.split('|');
    const mesh = new THREE.InstancedMesh(geometries[g], materials[m], list.length);
    const clear = m === 'glass' || m === 'rail';
    mesh.castShadow = !clear && m !== 'lamp';
    mesh.receiveShadow = !clear;
    mesh.frustumCulled = false;
    mesh.userData.parts = list;
    building.add(mesh);
    return mesh;
  });
  scene.add(building);

  const drawing = createDrawing(parts, geometries, above);
  scene.add(drawing.group);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ color: '#0a1442', opacity: 0.2, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.renderOrder = -1;
  scene.add(ground);

  const sun = new THREE.DirectionalLight('#fffaf1', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 10, far: 200 });
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3.5;
  scene.add(sun, sun.target);
  const lamps = [0, 1, 2, 3].flatMap((l) => [-6, 6].map((x) => {
    const lamp = new THREE.PointLight('#ffb65c', 0, 17, 1.6);
    lamp.position.set(x, floorY(l) + 2.6, 2.4);
    scene.add(lamp);
    return lamp;
  }));

  // Place every part for the current stage of construction.
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let placed = '';
  function place(s) {
    const signature = [s.skin, s.life, s.base, s.explode].map((v) => v.toFixed(4)).join();
    if (signature === placed) return;
    placed = signature;
    for (const mesh of meshes) {
      mesh.userData.parts.forEach((part, i) => {
        const delay = part.stage === 'skin' ? (part.level / ROOF) * 0.45 + part.order * 0.25 : (Math.max(part.level, 0) / ROOF) * 0.5;
        const amount = part.stage === 'frame' ? 1 : ease(clamp((s[part.stage] * 1.7 - delay) / (1.7 - 0.7)));
        if (amount < 0.001) { mesh.setMatrixAt(i, zero); return; }
        // Furniture and trees grow from their own floor.
        const base = part.stage === 'life' && part.p[1] > floorY(part.level) ? floorY(part.level) : 0;
        const y = part.stage === 'life' ? base + (part.p[1] - base) * amount : part.p[1];
        const slide = part.stage === 'skin' ? (1 - amount) * 5 : 0;
        const lift = part.level < 0 ? -1.6 * s.explode : part.level * EXPLODE_GAP * s.explode;
        pos.set(part.p[0] + part.nx * slide, y + lift, part.p[2] + part.nz * slide);
        q.setFromEuler(e.set(part.rx, part.ry, 0));
        const k = part.stage === 'frame' ? 1 : amount;
        mesh.setMatrixAt(i, m4.compose(pos, q, scl.set(part.s[0] * k, part.s[1] * k, part.s[2] * k)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  let width = 1, height = 1;
  function resize(w, h) {
    width = w; height = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 800 ? 2 : 1.75));
    renderer.setSize(w, h, false);
    drawing.resolution(w, h);
  }

  const look = new THREE.Vector3(), moonlight = new THREE.Color('#9db8ff');
  function render(s, { yaw, cut, wide }) {
    place(s);
    below.constant = cut;
    above.constant = -cut;
    drawing.group.visible = s.drawing;
    building.visible = cut > -3.9;
    ground.material.opacity = s.shadow;
    ground.visible = s.shadow > 0.002;
    sun.position.setFromSphericalCoords(100, Math.PI / 2 - s.sunHeight, s.sunAzimuth);
    sun.intensity = s.sunPower;
    sun.color.set('#fffaf1').lerp(moonlight, s.night);
    scene.environmentIntensity = s.ambient;
    materials.lamp.emissiveIntensity = s.night * 3.2;
    materials.glass.emissiveIntensity = s.night * 0.5;
    lamps.forEach((l) => { l.intensity = s.night * 42; });

    const aspect = width / height;
    const distance = s.distance * (wide ? Math.max(1, 1.72 / aspect) : Math.max(1.5, 1 / aspect));
    const az = s.azimuth + yaw;
    look.set(0, s.height, 0);
    camera.position.set(Math.sin(az) * Math.cos(s.elevation), Math.sin(s.elevation), Math.cos(az) * Math.cos(s.elevation)).multiplyScalar(distance).add(look);
    camera.lookAt(look);
    camera.aspect = aspect;
    camera.setViewOffset(width, height, wide ? -s.shift * width : 0, wide ? -0.02 * height : -0.25 * height, width, height);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  // Screen position beside a level, a fixed distance to the right of the building.
  const v = new THREE.Vector3(), right = new THREE.Vector3();
  function levelEdge(level, explode, column) {
    right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
        const y = level < 0 ? -1.9 - 1.6 * explode : floorY(level) - SLAB / 2 + level * EXPLODE_GAP * explode;
    v.copy(right).multiplyScalar(column).setY(y).project(camera);
    return [(v.x * 0.5 + 0.5) * width, (-v.y * 0.5 + 0.5) * height];
  }

  function heightOnScreen(y) {
    v.set(0, y, 0).project(camera);
    return (-v.y * 0.5 + 0.5) * height;
  }

  return { render, resize, levelEdge, heightOnScreen };
}

/** The same building as a hidden-line drawing, revealed above the moving boundary. */
function createDrawing(parts, geometries, plane) {
  const points = [], blockers = [], group = new THREE.Group();
  const seg = (a, b) => points.push(...a, ...b);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  const unit = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]];
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (const part of parts) {
    if (part.stage !== 'frame' && part.stage !== 'skin') continue;
    m4.compose(v.set(...part.p), q.setFromEuler(e.set(part.rx, part.ry, 0)), new THREE.Vector3(...part.s));
    const at = (u) => new THREE.Vector3(...u).applyMatrix4(m4).toArray();
    if (part.material !== 'rail') {
      const g = geometries[part.geometry].clone().applyMatrix4(m4);
      blockers.push(g.index ? g.toNonIndexed() : g);
    }
    if (part.geometry.startsWith('slab')) {
      const slab = SLABS[part.level], loop = ring(slab, 0.6);
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length];
        for (const y of [part.p[1], part.p[1] + SLAB]) seg([a.x, y, a.z], [b.x, y, b.z]);
      });
    } else if (part.material === 'glass' || part.material === 'rail') seg(at([-0.5, 0.5, 0.5]), at([0.5, 0.5, 0.5]));
    else if (part.material === 'timber' || (part.material === 'ink' && part.stage === 'skin')) { if (part.s[1] > 1) seg(at([0, -0.5, 0.5]), at([0, 0.5, 0.5])); }
    else if (part.geometry === 'box' && part.stage === 'frame') edges.forEach(([a, b]) => seg(at(unit[a]), at(unit[b])));
    else if (part.material === 'solar') edges.slice(0, 4).forEach(([a, b]) => seg(at(unit[a]), at(unit[b])));
    else if (part.geometry === 'cylinder') for (const x of [-0.5, 0.5]) seg(at([x, -0.5, 0]), at([x, 0.5, 0]));
  }
  for (const g of blockers) for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  const mask = new THREE.Mesh(mergeGeometries(blockers), new THREE.MeshBasicMaterial({
    colorWrite: false, side: THREE.DoubleSide, clippingPlanes: [plane], polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));
  mask.renderOrder = 1;
  const material = new LineMaterial({ color: '#ffffff', linewidth: 1.25, clippingPlanes: [plane], clipping: true });
  const lines = new LineSegments2(new LineSegmentsGeometry().setPositions(points), material);
  lines.renderOrder = 2;
  lines.frustumCulled = false;
  group.add(mask, lines);
  return { group, resolution: (w, h) => material.resolution.set(w, h) };
}
