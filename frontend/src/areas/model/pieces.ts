import * as THREE from 'three';
import type { Schemas } from '../../api/client.ts';
import { SOLID } from '../../building/contact.ts';
import { FINISHES, createMaterials, isClear, isLeafy, isPlant, setNight, type Textures } from '../../building/materials.ts';
import { dress, type SurfaceUniforms } from '../../building/surface.ts';
import type { MaterialName } from '../../building/types.ts';

export type Status = Schemas['ComponentRow']['status'];
export interface ModelPart { key: string; name: string; category: string; level: number; status: Status }
/** The order in which statuses are listed and drawn everywhere. */
export const STATUSES: Status[] = ['COMPLETED', 'IN_PROGRESS', 'DELAYED', 'BLOCKED', 'NOT_STARTED', 'NOT_LINKED'];
/** Lighter than in the text of the page, because the model stands partly in shade. */
const PAINT: Record<Status, string> = { COMPLETED: '#57ab7d', IN_PROGRESS: '#4c90d6', DELAYED: '#f08a2c', BLOCKED: '#d8483a', NOT_STARTED: '#a7b0b7', NOT_LINKED: '#dfe5e8' };

type Role = 'solid' | 'clear' | 'leaf' | 'blade';
interface Skin { role: Role; own: THREE.Material | THREE.Material[] }
export interface Piece {
  key: string; object: THREE.Object3D; meshes: THREE.Mesh[]; box: THREE.Box3;
  /** Where the part sits in its parent, and which way is up there. */
  home: THREE.Vector3; up: THREE.Vector3;
}
export interface Anatomy { root: THREE.Object3D; pieces: Map<string, Piece>; loose: THREE.Mesh[]; box: THREE.Box3; /** The house without its lot. */ house: THREE.Box3; ground: number; known: boolean; about: { room?: { base: number; height: number; width: number }; inside?: number[][] } }

export const skinOf = (mesh: THREE.Mesh) => mesh.userData.skin as Skin;
const materialOf = (mesh: THREE.Mesh) => (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);

function roleOf(material: THREE.Material): Role {
  const name = material.name as MaterialName;
  if (name in FINISHES) return isClear(name) ? 'clear' : isLeafy(name) ? 'leaf' : isPlant(name) ? 'blade' : 'solid';
  return material.transparent && material.opacity < 0.95 ? 'clear' : 'solid';
}

/** A lawn may be far larger than the house. Views and sections go by the house. */
const isLot = (category?: string) => category === 'site' || category === 'planting';

/** Finds each part of the file by its key. What the database does not know stays visible as surroundings. */
export function dissect(source: THREE.Object3D, parts: ModelPart[]): Anatomy {
  const root = source.clone(true), levels = new Map(parts.map((p) => [p.key, p.level])), lot = new Set(parts.filter((p) => isLot(p.category)).map((p) => p.key)), pieces = new Map<string, Piece>(), loose: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), house = new THREE.Box3(), standing = new THREE.Box3();
  let about: Anatomy['about'] = {}, known = true;
  const walk = (o: THREE.Object3D, piece: Piece | null) => {
    if (o.userData.room) about = o.userData as Anatomy['about'];
    const key = [o.userData.key, o.userData.name, o.name].find((k): k is string => typeof k === 'string' && levels.has(k) && !pieces.has(k));
    if (!piece && key !== undefined) {
      const up = new THREE.Vector3(0, 1, 0);
      if (o.parent) up.applyMatrix3(new THREE.Matrix3().setFromMatrix4(o.parent.matrixWorld).invert());
      piece = { key, object: o, meshes: [], box: new THREE.Box3().setFromObject(o), home: o.position.clone(), up };
      pieces.set(key, piece);
      box.union(piece.box);
      if (!lot.has(key)) house.union(piece.box);
      if (levels.get(key)! >= 0) standing.union(piece.box);
      o.userData.piece = key;
    }
    if (o instanceof THREE.Mesh) {
      const material = materialOf(o), role = roleOf(material);
      known &&= material.name in FINISHES;
      o.userData.skin = { role, own: o.material } satisfies Skin;
      if (role === 'clear') o.renderOrder = 3; else if (role === 'solid') o.layers.enable(SOLID);
      if (piece) piece.meshes.push(o); else loose.push(o);
    }
    for (const child of [...o.children]) walk(child, piece);
  };
  walk(root, null);
  if (box.isEmpty()) box.setFromObject(root);
  if (house.isEmpty()) house.copy(box);
  // Only the strip of ground around the house counts when a view is framed.
  const near = house.clone().expandByVector(new THREE.Vector3(2.5, 1e3, 2.5));
  for (const key of lot) pieces.get(key)?.box.intersect(near);
  return { root, pieces, loose, box, house, ground: standing.isEmpty() ? box.min.y : standing.min.y, known, about };
}

/** Everything that can cover a part: its status, its real material, or almost nothing when it steps back. */
export function createPaint(textures: Textures, uniforms: SurfaceUniforms, planes: THREE.Plane[]) {
  const all: THREE.Material[] = [];
  const keep = <T extends THREE.MeshStandardMaterial>(m: T) => {
    Object.assign(m, { clippingPlanes: planes, clipShadows: true });
    m.userData.side = m.side;
    all.push(m);
    return m;
  };
  const status = (color: string) => ({
    solid: keep(dress(new THREE.MeshStandardMaterial({ color, roughness: 0.82 }), { kind: 'plain', tile: 1, second: color, bump: 0, texture: null, city: false }, uniforms)),
    clear: keep(new THREE.MeshStandardMaterial({ color, roughness: 0.2, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide })),
    leaf: keep(dress(new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }), { kind: 'leaf', tile: 1, second: `#${new THREE.Color(color).multiplyScalar(0.55).getHexString()}`, bump: 0, texture: textures.leaves, city: false }, uniforms)),
    blade: keep(dress(new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }), { kind: 'blade', tile: 1, second: color, bump: 0, texture: null, city: false }, uniforms)),
  });
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, status(PAINT[s])])) as Record<Status, Record<Role, THREE.MeshStandardMaterial>>;
  const finishes = createMaterials(textures, uniforms);
  setNight(finishes, 0);
  for (const m of Object.values(finishes)) keep(m);
  const faint = keep(new THREE.MeshStandardMaterial({ color: '#8fa1ac', roughness: 1, transparent: true, opacity: 0.1, depthWrite: false }));
  return {
    byStatus, finishes, faint,
    /** Shows the inside of solids while a section is open, filled with a darker tone as on a drawing. */
    cut(on: boolean) {
      if ((uniforms.uCutting.value > 0) === on) return;
      uniforms.uCutting.value = on ? 1 : 0;
      for (const m of all) { m.side = on ? THREE.DoubleSide : m.userData.side as THREE.Side; m.needsUpdate = true; }
    },
    dispose() { for (const m of all) m.dispose(); },
  };
}
export type Paint = ReturnType<typeof createPaint>;
