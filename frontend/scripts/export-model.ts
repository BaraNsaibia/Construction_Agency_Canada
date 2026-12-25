// Writes every demonstration building to public/models as GLB.
// Each building component is one named node, so records can refer to it by key.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGeometries, partMatrix } from '../src/building/geometry.ts';
import { createMaterials, isPlant } from '../src/building/materials.ts';
import { MODELS } from '../src/building/models/index.ts';
import { hillcrestServices } from '../src/building/models/hillcrest-services.ts';
import type { BuildingModel } from '../src/building/types.ts';

// The exporter was written for browsers and reads blobs through FileReader.
class FileReaderShim {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
  }
}
Object.assign(globalThis, { FileReader: FileReaderShim });

async function save(file: string, id: string, model: BuildingModel) {
  const geometries = createGeometries(model, 0.55), materials = createMaterials();
  const root = new THREE.Group();
  root.name = id;
  root.userData = { demonstration: true, levels: model.levels, room: model.room, inside: model.inside };
  for (const component of model.components) {
    const group = new THREE.Group();
    group.name = component.key;
    group.userData = { ...component };
    // Blades of mown grass stay out of the file: the lawn below has its own picture of grass, and they would outweigh the house.
    const byMaterial = Map.groupBy(model.parts.filter((p) => p.component === component.key && p.geometry !== 'turf'), (p) => p.material);
    for (const [material, parts] of byMaterial) {
      const merged = mergeGeometries(parts.map((part) => {
        const source = geometries[part.geometry], g = new THREE.BufferGeometry();
        for (const name of isPlant(material) ? ['position', 'normal', 'uv'] : ['position', 'normal']) g.setAttribute(name, source.getAttribute(name).clone());
        if (source.index) g.setIndex(source.index);
        return (g.index ? g.toNonIndexed() : g).applyMatrix4(partMatrix(part));
      }));
      const g = mergeVertices(merged, 1e-3), normal = g.getAttribute('normal'), small = new Int16Array(normal.count * 3);
      for (let i = 0; i < normal.count; i++) for (let k = 0; k < 3; k++) small[i * 3 + k] = Math.round(normal.getComponent(i, k) * 32767);
      g.setAttribute('normal', new THREE.BufferAttribute(small, 3, true));
      const mesh = new THREE.Mesh(g, materials[material]);
      mesh.name = `${component.key}|${material}`;
      group.add(mesh);
    }
    root.add(group);
  }
  const glb = await new GLTFExporter().parseAsync(root, { binary: true });
  if (!(glb instanceof ArrayBuffer)) throw new Error('Expected a binary file');
  writeFileSync(file, Buffer.from(glb));
  console.log(file, `${Math.round(glb.byteLength / 1024)} KB`, model.components.length, 'components');
}

const folder = (path: string) => { const at = fileURLToPath(new URL(path, import.meta.url)); mkdirSync(at, { recursive: true }); return at; };
const site = folder('../public/models/');
for (const [id, create] of Object.entries(MODELS)) await save(`${site}${id}.glb`, id, create());

// The workspace also follows the work above the ceilings. The server keeps this file and sends it to the team only.
const building = MODELS.hillcrest(), services = hillcrestServices();
await save(`${folder('../../backend/app/seed_data/files/')}hillcrest.glb`, 'hillcrest', { ...building, parts: [...building.parts, ...services.parts], components: [...building.components, ...services.components] });
