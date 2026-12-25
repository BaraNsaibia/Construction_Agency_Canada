import * as THREE from 'three';
import { createPlants } from './plants.ts';
import { createProps } from './props.ts';
import type { BuildingModel, Panel, Part } from './types.ts';

/** Board of any shape, standing on its first axis and thick towards +z. */
function board({ points, holes, depth }: Panel) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes.push(...holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

/** `detail` scales the smoothness of round shapes; exported files use less. */
export function createGeometries(model: BuildingModel, detail = 1): Record<string, THREE.BufferGeometry> {
  const n = (v: number) => Math.max(6, Math.round(v * detail));
  const out: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, n(24)),
    sphere: new THREE.SphereGeometry(0.5, n(24), n(16)),
    ...createProps(detail),
  };
  // Plants are costly to grow, so only the kinds this model uses are made.
  if ([...model.parts, ...model.scenery].some((p) => !(p.geometry in out) && !p.geometry.includes(':'))) Object.assign(out, createPlants(detail));
  for (const [name, panel] of Object.entries(model.panels)) out[`panel:${name}`] = board(panel);
  return out;
}

const euler = new THREE.Euler();
export function partRotation(part: Part, target: THREE.Quaternion) {
  return part.quaternion ? target.set(...part.quaternion) : target.setFromEuler(euler.set(part.rx, part.ry, 0));
}

const q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
export function partMatrix(part: Part, target = new THREE.Matrix4()) {
  return target.compose(v.set(...part.p), partRotation(part, q), s.set(...part.s));
}

/** Where each part starts in its material's texture, measured along the part's own axes. */
export function textureOrigins(parts: Part[]) {
  const out = new Float32Array(parts.length * 3);
  parts.forEach((part, i) => {
    v.set(...part.p).applyQuaternion(partRotation(part, q).invert());
    v.toArray(out, i * 3);
  });
  return out;
}
