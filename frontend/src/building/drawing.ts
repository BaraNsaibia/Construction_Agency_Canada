import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { partMatrix } from './geometry.ts';
import type { BuildingModel, Part } from './types.ts';

function lineStyle(part: Part): NonNullable<Part['line']> {
  if (part.line) return part.line;
  return part.geometry === 'box' || part.geometry.includes(':') ? 'edges' : 'none';
}

/** The building as a hidden-line drawing, shown on the visible side of `plane`. */
export function createDrawing(model: BuildingModel, geometries: Record<string, THREE.BufferGeometry>, plane: THREE.Plane) {
  const points: number[] = [], blockers: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const edges: Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute> = {};
  const push = (x: number, y: number, z: number) => { v.set(x, y, z).applyMatrix4(m4); points.push(v.x, v.y, v.z); };
  const segment = (a: [number, number, number], b: [number, number, number]) => { push(...a); push(...b); };

  const arc = (steps: number, at: (angle: number) => [number, number, number]) => {
    for (let i = 0; i < steps; i++) segment(at((i / steps) * Math.PI * 2), at(((i + 1) / steps) * Math.PI * 2));
  };

  for (const part of model.parts) {
    if (part.stage !== 'frame' && part.stage !== 'skin') continue;
    partMatrix(part, m4);
    if (part.material !== 'rail' && part.geometry !== 'drape') {
      const source = geometries[part.geometry], g = new THREE.BufferGeometry();
      g.setAttribute('position', source.getAttribute('position').clone());
      if (source.index) g.setIndex(source.index);
      blockers.push((g.index ? g.toNonIndexed() : g).applyMatrix4(m4));
    }
    if (part.geometry === 'cylinder') {
      if (part.line === 'none') continue;
      if (part.s[0] < 1) for (const x of [-0.5, 0.5]) segment([x, -0.5, 0], [x, 0.5, 0]);
      else {
        for (const y of [-0.5, 0.5]) arc(32, (a) => [Math.cos(a) / 2, y, Math.sin(a) / 2]);
        for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, x = Math.cos(a) / 2, z = Math.sin(a) / 2; segment([x, -0.5, z], [x, 0.5, z]); }
      }
      continue;
    }
    if (part.geometry === 'sphere') {
      for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6; arc(40, (t) => [Math.cos(t) * Math.cos(a) / 2, Math.sin(t) / 2, Math.cos(t) * Math.sin(a) / 2]); }
      for (const t of [0.35, 0.8]) arc(40, (a) => [Math.cos(t) * Math.cos(a) / 2, Math.sin(t) / 2, Math.cos(t) * Math.sin(a) / 2]);
      continue;
    }
    const style = lineStyle(part);
    if (style === 'top') segment([-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    if (style === 'axis') segment([0, -0.5, 0.5], [0, 0.5, 0.5]);
    if (style === 'edges') {
      const e = (edges[part.geometry] ??= new THREE.EdgesGeometry(geometries[part.geometry], 24).getAttribute('position'));
      for (let i = 0; i < e.count; i++) push(e.getX(i), e.getY(i), e.getZ(i));
    }
  }

  const mask = new THREE.Mesh(mergeGeometries(blockers), new THREE.MeshBasicMaterial({
    colorWrite: false, side: THREE.DoubleSide, clippingPlanes: [plane], polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4,
  }));
  mask.renderOrder = 1;
  const material = new LineMaterial({ color: '#ffffff', linewidth: 1.15, clippingPlanes: [plane], clipping: true });
  const lines = new LineSegments2(new LineSegmentsGeometry().setPositions(points), material);
  lines.renderOrder = 2;
  lines.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mask, lines);
  return {
    group,
    resolution: (w: number, h: number) => material.resolution.set(w, h),
    dispose() { mask.geometry.dispose(); mask.material.dispose(); lines.geometry.dispose(); material.dispose(); },
  };
}
