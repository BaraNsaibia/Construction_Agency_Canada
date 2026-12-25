import * as THREE from 'three';
import { createGeometries, partMatrix } from './geometry.ts';
import type { BuildingModel, Component, MaterialName } from './types.ts';

export interface ComponentInfo extends Component { size: [number, number, number]; materials: MaterialName[] }

/** Dimensions and materials of every component, worked out without needing 3D support in the browser. */
export function describeComponents(model: BuildingModel): ComponentInfo[] {
  const geometries = createGeometries(model, 0.4), m4 = new THREE.Matrix4(), box = new THREE.Box3(), size = new THREE.Vector3();
  const found = new Map<string, { bounds: THREE.Box3; materials: Set<MaterialName> }>();
  for (const part of model.parts) {
    const g = geometries[part.geometry];
    if (!g.boundingBox) g.computeBoundingBox();
    let entry = found.get(part.component);
    if (!entry) found.set(part.component, entry = { bounds: new THREE.Box3(), materials: new Set() });
    entry.bounds.union(box.copy(g.boundingBox!).applyMatrix4(partMatrix(part, m4)));
    entry.materials.add(part.material);
  }
  for (const g of Object.values(geometries)) g.dispose();
  return model.components.map((c) => {
    const { bounds, materials } = found.get(c.key)!;
    bounds.getSize(size);
    return { ...c, size: [size.x, size.y, size.z], materials: [...materials] };
  });
}
