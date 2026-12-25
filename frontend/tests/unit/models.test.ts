import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describeComponents } from '../../src/building/info.ts';
import { MODELS } from '../../src/building/models/index.ts';
import { SAMPLES } from '../../src/content/site.ts';

interface GltfNode { name?: string; extras?: { key?: string; level?: number } }
function readGlb(id: string) {
  const file = readFileSync(`public/models/${id}.glb`);
  expect(file.toString('ascii', 0, 4)).toBe('glTF');
  return JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as { nodes: GltfNode[] };
}

describe.each(Object.entries(MODELS))('%s', (id, create) => {
  const model = create();
  it('has uniquely named components, each with at least one part', () => {
    const keys = model.components.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(model.parts.map((p) => p.component))).toEqual(new Set(keys));
  });
  it('is identical every time it is built', () => { expect(create().parts).toEqual(model.parts); });
  it('has a GLB file that carries the same component keys and levels', () => {
    const inFile = readGlb(id).nodes.filter((n) => n.extras?.key).map((n) => `${n.extras!.key}:${n.extras!.level}`);
    expect(inFile.sort()).toEqual(model.components.map((c) => `${c.key}:${c.level}`).sort());
  });
  it('reports real dimensions and materials for every component', () => {
    for (const c of describeComponents(model)) {
      expect(c.size.every((v) => v > 0 && v < (['site', 'planting'].includes(c.category) ? 100 : 60)), `${c.key} ${c.size.join()}`).toBe(true);
      expect(c.materials.length).toBeGreaterThan(0);
    }
  });
  it('has a project and all its images', () => {
    expect(SAMPLES.some((p) => p.slug === id)).toBe(true);
    for (const kind of ['main', 'detail', 'drawing', 'night']) expect(readFileSync(`public/renders/${id}-${kind}.webp`).length).toBeGreaterThan(5000);
  });
});

it('gives the upper floor of Hillcrest its designed size', () => {
  const floor = describeComponents(MODELS.hillcrest()).find((c) => c.key === 'J-HOUSE-1')!;
  expect(floor.size.map((v) => Number(v.toFixed(2)))).toEqual([8.52, 0.31, 12.12]);
});
