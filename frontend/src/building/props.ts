import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merge } from './plants.ts';

/** Things that stand in and around a house: cushions, curtains and gutters. */
export function createProps(detail = 1): Record<string, THREE.BufferGeometry> {
  const out: Record<string, THREE.BufferGeometry> = {};
  out.soft = new RoundedBoxGeometry(1, 1, 1, detail < 1 ? 1 : 4, 0.14);
  // Half round channel along z, flat side up.
  const half = new THREE.Shape();
  half.absarc(0, 0.5, 0.5, Math.PI, Math.PI * 2);
  half.lineTo(0.42, 0.5); half.absarc(0, 0.5, 0.42, Math.PI * 2, Math.PI, true);
  out.gutter = new THREE.ExtrudeGeometry(half, { depth: 1, bevelEnabled: false, curveSegments: detail < 1 ? 5 : 10 }).translate(0, -0.25, -0.5).scale(1, 2, 1);
  // Curtain in soft folds.
  const drape = new THREE.PlaneGeometry(1, 1, detail < 1 ? 24 : 72, 1), p = drape.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.5) * Math.PI * 12) * 0.42);
  drape.computeVertexNormals();
  out.drape = merge([drape, drape.clone().rotateY(Math.PI)]);

  return out;
}
