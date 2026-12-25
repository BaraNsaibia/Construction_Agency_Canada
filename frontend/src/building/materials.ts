import { media } from '../media.ts';
import * as THREE from 'three';
import { createUniforms, dress, type Kind, type SurfaceUniforms } from './surface.ts';
import type { MaterialName } from './types.ts';

export const TEXTURE_NAMES = ['brick', 'stone', 'rubble', 'concrete', 'wood', 'paint', 'metal', 'shingle', 'paving', 'asphalt', 'gravel', 'rock', 'grass', 'water', 'bark', 'birch', 'leaves', 'needles'] as const;
export type TextureName = (typeof TEXTURE_NAMES)[number];

export interface Finish {
  color: string;
  /** Second colour the texture mixes in: mortar, shadow gaps, stains. */
  second?: string;
  rough: number;
  metal?: number;
  texture?: TextureName;
  /** Metres covered by one repeat of the texture. */
  tile?: number;
  /** Relief in metres. */
  bump?: number;
  kind?: Kind;
  opacity?: number;
  /** How much one board, stone or shingle differs in tone from the next, and how much weather shows on it. */
  vary?: number; weather?: number;
}

/** Real building finishes. The website, the explorer and the workspace all read this table. */
export const FINISHES: Record<MaterialName, Finish> = {
  brick: { color: '#d3c6b4', second: '#a08e7b', rough: 0.9, texture: 'brick', tile: 2.4, bump: 0.01, weather: 0.5 },
  redBrick: { color: '#ad6d54', second: '#83594a', rough: 0.9, texture: 'brick', tile: 2.4, bump: 0.01, weather: 0.6 },
  limestone: { color: '#d9d2c4', second: '#aea591', rough: 0.8, texture: 'stone', tile: 2.4, bump: 0.006, weather: 0.5 },
  fieldstone: { color: '#c4b9a6', second: '#5f584e', rough: 0.92, texture: 'rubble', tile: 2.6, bump: 0.05, weather: 0.6 },
  concrete: { color: '#bdbab3', second: '#86847f', rough: 0.86, texture: 'concrete', tile: 4.8, bump: 0.008, weather: 0.6 },
  siding: { color: '#ebe7dd', second: '#cfc9bb', rough: 0.72, texture: 'paint', tile: 1.5, bump: 0.0012, vary: 0.05, weather: 0.35 },
  charcoal: { color: '#4b4e4f', second: '#232526', rough: 0.8, texture: 'wood', tile: 1.6, bump: 0.004, vary: 0.3, weather: 0.3 },
  cedar: { color: '#b1845f', second: '#6b4733', rough: 0.72, texture: 'wood', tile: 1.6, bump: 0.004, vary: 0.34, weather: 0.25 },
  trim: { color: '#eeebe3', rough: 0.55, vary: 0.02, weather: 0.15 },
  zinc: { color: '#8a9296', second: '#5d666b', rough: 0.5, metal: 0.55, texture: 'metal', tile: 3.4, bump: 0.002, weather: 0.3 },
  seam: { color: '#474d51', second: '#2f3437', rough: 0.46, metal: 0.45, texture: 'metal', tile: 3.4, bump: 0.002, weather: 0.25 },
  slate: { color: '#666f78', second: '#30363d', rough: 0.68, texture: 'shingle', tile: 2, bump: 0.012, weather: 0.4 },
  shingle: { color: '#77716a', second: '#38342f', rough: 0.95, texture: 'shingle', tile: 2.2, bump: 0.012, weather: 0.35 },
  pine: { color: '#dfbb88', second: '#b98c58', rough: 0.75, texture: 'wood', tile: 1.1, bump: 0.001, vary: 0.22 },
  plywood: { color: '#d3ab76', second: '#b1844f', rough: 0.8, texture: 'wood', tile: 2.4, bump: 0, vary: 0.1 },
  bronze: { color: '#4d4037', rough: 0.42, metal: 0.65 },
  graphite: { color: '#2b2f32', rough: 0.48, metal: 0.4 },
  steel: { color: '#cfd2d4', rough: 0.3, metal: 0.85 },
  glass: { color: '#2a3331', rough: 0.03, kind: 'glass', opacity: 0.26 },
  rail: { color: '#b9c8c5', rough: 0.03, kind: 'glass', opacity: 0.05 },
  pane: { color: '#1b2226', rough: 0.03, kind: 'pane' },
  plaster: { color: '#f0ede6', rough: 0.95, kind: 'room' },
  oak: { color: '#cda578', second: '#94704a', rough: 0.5, texture: 'wood', tile: 1.6, bump: 0.001, kind: 'room' },
  tile: { color: '#dedbd3', second: '#a9a59c', rough: 0.4, texture: 'paving', tile: 2.4, bump: 0.001, kind: 'room' },
  carpet: { color: '#a9a498', second: '#8d887c', rough: 1, texture: 'grass', tile: 2, bump: 0, kind: 'room' },
  linen: { color: '#e4ded2', rough: 0.95, kind: 'room' },
  wool: { color: '#7a8587', rough: 0.95, kind: 'room' },
  walnut: { color: '#6a4a34', second: '#432c1e', rough: 0.5, texture: 'wood', tile: 1.3, bump: 0.001, kind: 'room' },
  books: { color: '#c7a577', second: '#40505c', rough: 0.8, texture: 'brick', tile: 1.1, bump: 0.01, kind: 'room' },
  lamp: { color: '#fff4e2', rough: 0.6 },
  paving: { color: '#c3bdb1', second: '#8c867b', rough: 0.88, texture: 'stone', tile: 3.1, bump: 0.003, vary: 0.2, weather: 0.3 },
  asphalt: { color: '#77797a', second: '#46494b', rough: 0.95, texture: 'asphalt', tile: 3, bump: 0.005, weather: 0.3 },
  gravel: { color: '#b9b1a2', second: '#6b645a', rough: 0.95, texture: 'gravel', tile: 1.6, bump: 0.02 },
  stone: { color: '#aba79d', second: '#55524c', rough: 0.95, texture: 'rock', tile: 1.7, bump: 0.03, vary: 0.24, weather: 0.4 },
  mulch: { color: '#6b513d', second: '#2c2019', rough: 1, texture: 'gravel', tile: 1.1, bump: 0.03 },
  grass: { color: '#8a9a56', second: '#4d6231', rough: 1, texture: 'grass', tile: 4, bump: 0.02 },
  water: { color: '#24454a', rough: 0.05, texture: 'water', tile: 7, bump: 0.05, kind: 'water' },
  leaf: { color: '#8c9f52', second: '#3f5628', rough: 0.7, texture: 'leaves', kind: 'leaf' },
  birch: { color: '#a5b062', second: '#5a6f35', rough: 0.7, texture: 'leaves', kind: 'leaf' },
  needle: { color: '#6d8459', second: '#2b3f2c', rough: 0.75, texture: 'needles', kind: 'leaf' },
  shrub: { color: '#7d9457', second: '#36502c', rough: 0.7, texture: 'leaves', kind: 'leaf' },
  blade: { color: '#98a75c', second: '#4b6030', rough: 0.8, kind: 'blade' },
  bloom: { color: '#e9e6ea', rough: 0.9, vary: 0.1 },
  bark: { color: '#8a7a68', second: '#4a3f35', rough: 0.95, texture: 'bark', tile: 0.9, bump: 0.02 },
  birchBark: { color: '#e2ded4', second: '#4a443d', rough: 0.85, texture: 'birch', tile: 0.8, bump: 0.004 },
  solar: { color: '#141d2c', rough: 0.14, metal: 0.4 },
  blue: { color: '#35505f', rough: 0.22, metal: 0.45 },
  darkGlass: { color: '#0c1114', rough: 0.04, metal: 0.2 },
  rubber: { color: '#17191b', rough: 0.85 },
  crane: { color: '#e8ad2e', rough: 0.45 },
};

/** Loads the surface textures. Missing files leave plain colours, never a broken building. */
export async function loadTextures(anisotropy = 8) {
  const loader = new THREE.TextureLoader();
  const list = await Promise.all(TEXTURE_NAMES.map(async (name) => {
    const texture = await loader.loadAsync(media(`textures/${name}.webp`)).catch(() => null);
    if (texture) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = anisotropy; }
    return [name, texture] as const;
  }));
  return Object.fromEntries(list) as Record<TextureName, THREE.Texture | null>;
}
export type Textures = Awaited<ReturnType<typeof loadTextures>>;

export function createMaterials(textures: Textures | null = null, uniforms: SurfaceUniforms = createUniforms(), params: THREE.MeshStandardMaterialParameters = {}, city = false) {
  const out = {} as Record<MaterialName, THREE.MeshStandardMaterial>;
  for (const [name, f] of Object.entries(FINISHES) as [MaterialName, Finish][]) {
    const texture = f.texture ? textures?.[f.texture] ?? null : null, kind = f.kind ?? 'plain';
    const m = new THREE.MeshStandardMaterial({ color: f.color, roughness: f.rough, metalness: f.metal ?? 0, side: kind === 'leaf' || kind === 'blade' ? THREE.DoubleSide : THREE.FrontSide, ...params });
    m.name = name;
    if (kind === 'glass') Object.assign(m, { transparent: true, opacity: f.opacity, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    if (name === 'lamp') { m.emissive.set('#ffd29a'); m.emissiveIntensity = 0; }
    if (textures) dress(m, { kind, texture, second: f.second ?? f.color, tile: f.tile ?? 1, bump: f.bump ?? 0, vary: f.vary ?? 0, weather: f.weather ?? 0, city }, uniforms);
    out[name] = m;
  }
  return out;
}
export type Materials = ReturnType<typeof createMaterials>;

/** Lights that belong to the materials themselves. */
export function setNight(materials: Materials, night: number) {
  materials.lamp.emissiveIntensity = 0.15 + night * 3;
}
export const isClear = (m: MaterialName) => m === 'glass' || m === 'rail';
/** Leaves are cut out of a picture, so they need its transparency for their shadows too. */
export const isLeafy = (m: MaterialName) => FINISHES[m].kind === 'leaf';
export const isPlant = (m: MaterialName) => isLeafy(m) || m === 'blade';
