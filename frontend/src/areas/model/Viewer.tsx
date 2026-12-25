import { Canvas, useFrame, useLoader, useThree, type ThreeEvent } from '@react-three/fiber';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { createContact } from '../../building/contact.ts';
import { loadTextures, type Textures } from '../../building/materials.ts';
import { DAYLIGHT, EXPLODE_GAP } from '../../building/scene.ts';
import { Restored } from '../../building/Restored.tsx';
import { createSky } from '../../building/sky.ts';
import { sharpness } from '../../building/sharpness.ts';
import { createUniforms, setRooms, type SurfaceUniforms } from '../../building/surface.ts';
import type { MaterialName } from '../../building/types.ts';
import { CameraRig, calm, type CameraRequest } from './CameraRig.tsx';
import { createPaint, dissect, skinOf, type Anatomy, type ModelPart, type Paint, type Piece } from './pieces.ts';

export interface Cut { axis: 'level' | 'across' | 'along'; at: number }
export interface Look {
  parts: ModelPart[];
  /** Whether a part is drawn, steps back, or is left out. */
  shown: (part: ModelPart) => 'full' | 'faint' | 'hidden';
  finish: 'status' | 'materials'; apart: number; cut: Cut | null; selected: ReadonlySet<string>;
}
interface Props extends Look { url: string; camera: CameraRequest; onPick: (key: string | null, more: boolean) => void; onHover: (key: string | null, x: number, y: number) => void }

const SUN = new THREE.Vector3(-0.52, 0.66, 0.54).normalize(), INK = '#10212c';
let textures: Promise<Textures> | null = null;
export const hasWebGL = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
export const forgetModel = (url: string) => useLoader.clear(GLTFLoader, url);

/** Sky, sun and contact shadow, sized to the model. */
function Lighting({ uniforms, planes, size }: { uniforms: SurfaceUniforms; planes: THREE.Plane[]; size: number }) {
  const { gl, scene, invalidate } = useThree(), contact = useRef<ReturnType<typeof createContact>>(null), sun = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    const sky = createSky(gl), shade = createContact(planes);
    scene.environment = sky.at(0, SUN); scene.environmentIntensity = 0.72;
    contact.current = shade;
    uniforms.uAO.value = shade.texture; uniforms.uAOPower.value = 1;
    gl.localClippingEnabled = true;
    // Shadows are redrawn only when a part has moved or changed, not while the view turns.
    gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true;
    invalidate();
    return () => { scene.environment = null; contact.current = null; sky.dispose(); shade.dispose(); };
  }, [gl, scene, invalidate, uniforms, planes]);
  // Taking a render priority hands the frame over to us.
  useFrame((state) => {
    const camera = state.camera as THREE.PerspectiveCamera, screen = gl.getDrawingBufferSize(uniforms.uScreen.value), shade = contact.current;
    if (shade) { shade.resize(screen.x, screen.y); shade.render(gl, scene, camera); }
    gl.render(scene, camera);
  }, 1);
  const r = size * 1.25;
  return (
    <directionalLight ref={sun} position={SUN.clone().multiplyScalar(size * 3)} intensity={3.4} color={DAYLIGHT} castShadow shadow-mapSize={[3072, 3072]} shadow-normalBias={size * 0.0012} shadow-bias={-0.0003} shadow-radius={2.2}>
      <orthographicCamera attach="shadow-camera" args={[-r, r, r, -r, size, size * 6]} />
    </directionalLight>
  );
}

/** Ink lines along the edges of the selected parts. They shine faintly through whatever stands in front. */
function useOutline(pieces: Map<string, Piece>, selected: ReadonlySet<string>, shown: Look['shown'], parts: ModelPart[], planes: THREE.Plane[]) {
  const { size, invalidate } = useThree();
  const pens = useMemo(() => [new LineMaterial({ color: INK, linewidth: 2.6 }), new LineMaterial({ color: INK, linewidth: 1.6, transparent: true, opacity: 0.16, depthTest: false })], []);
  useEffect(() => { for (const p of pens) { p.resolution.set(size.width, size.height); p.clippingPlanes = planes; } }, [pens, size, planes]);
  useEffect(() => () => pens.forEach((p) => p.dispose()), [pens]);
  useEffect(() => {
    const lines: LineSegments2[] = [], state = new Map(parts.map((p) => [p.key, p]));
    let budget = 400_000;
    for (const key of selected) {
      const part = state.get(key);
      if (!part || shown(part) === 'hidden') continue;
      for (const mesh of pieces.get(key)?.meshes ?? []) {
        // Leaves and grass have too many edges to read as an outline.
        if (['leaf', 'blade'].includes(skinOf(mesh).role) || (budget -= mesh.geometry.getAttribute('position').count) < 0) continue;
        const edges = new THREE.EdgesGeometry(mesh.geometry, 28), geometry = new LineSegmentsGeometry().fromEdgesGeometry(edges);
        edges.dispose();
        pens.forEach((pen, i) => { const line = new LineSegments2(geometry, pen); line.raycast = () => undefined; line.renderOrder = 5 + i; mesh.add(line); lines.push(line); });
      }
    }
    invalidate();
    return () => { for (const line of lines) { line.removeFromParent(); line.geometry.dispose(); } };
  }, [pieces, selected, shown, parts, pens, invalidate]);
}

function Building({ model, paint, uniforms, planes, onPick, onHover, ...look }: Look & Pick<Props, 'onPick' | 'onHover'> & { model: Anatomy; paint: Paint; uniforms: SurfaceUniforms; planes: THREE.Plane[] }) {
  const { gl, invalidate } = useThree(), { parts, shown, finish, apart, cut, selected } = look, spread = useRef(0);
  const byKey = useMemo(() => new Map(parts.map((p) => [p.key, p])), [parts]);
  useOutline(model.pieces, selected, shown, parts, planes);

  useEffect(() => {
    const { room, inside } = model.about, real = finish === 'materials';
    if (inside) setRooms(uniforms, inside);
    if (room) uniforms.uRoom.value.set(room.base, room.height, room.width);
    const whole = parts.every((p) => shown(p) !== 'hidden');
    // Closed rooms are dim; opened up, they get the sky.
    uniforms.uIndoor.value = !real ? 1 : apart || cut ? 0.85 : whole ? 0.3 : 0.75;
    for (const [key, piece] of model.pieces) {
      const part = byKey.get(key), state = part ? shown(part) : 'hidden', back = state === 'faint' || (!real && part?.status === 'NOT_LINKED');
      piece.object.visible = state !== 'hidden';
      for (const mesh of piece.meshes) {
        const { role, own } = skinOf(mesh), first = Array.isArray(own) ? own[0] : own;
        mesh.material = back ? paint.faint : real ? (model.known ? paint.finishes[first.name as MaterialName] : own) : paint.byStatus[part!.status][role];
        mesh.castShadow = !back && role !== 'clear' && role !== 'blade'; mesh.receiveShadow = !back;
        // Something faint must not leave a contact shadow either.
        mesh.layers.mask = !back && role === 'solid' ? 3 : 1;
        mesh.renderOrder = back ? 4 : role === 'clear' ? 3 : 0;
      }
    }
    for (const mesh of model.loose) { mesh.material = real && !model.known ? skinOf(mesh).own : paint.faint; mesh.layers.mask = 1; }
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, model, paint, uniforms, byKey, parts, shown, finish, apart, cut]);

  useEffect(() => {
    if (cut) {
      const { min, max } = model.house, lift = Math.max(0, ...parts.map((p) => p.level)) * EXPLODE_GAP * apart, at = (a: number, b: number) => a + (b - a) * cut.at;
      const plane = cut.axis === 'level' ? new THREE.Plane(new THREE.Vector3(0, -1, 0), at(min.y, max.y + lift)) : cut.axis === 'across' ? new THREE.Plane(new THREE.Vector3(-1, 0, 0), at(min.x, max.x)) : new THREE.Plane(new THREE.Vector3(0, 0, -1), at(min.z, max.z));
      if (planes[0]) planes[0].copy(plane); else planes.push(plane);
    } else planes.length = 0;
    paint.cut(!!cut);
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, model, paint, planes, parts, cut, apart]);

  useFrame((_, dt) => {
    if (spread.current === apart) return;
    spread.current += (apart - spread.current) * (calm() ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 9));
    if (Math.abs(apart - spread.current) < 0.002) spread.current = apart;
    for (const [key, { object, home, up }] of model.pieces) object.position.copy(home).addScaledVector(up, Math.max(-0.6, byKey.get(key)?.level ?? 0) * EXPLODE_GAP * spread.current);
    gl.shadowMap.needsUpdate = true;
    invalidate();
  });

  /** The first part under the pointer that can be seen: not left out, not faint, not cut away. */
  const at = (e: ThreeEvent<MouseEvent>) => {
    for (const hit of e.intersections) {
      if (planes.some((p) => p.distanceToPoint(hit.point) < 0)) continue;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.piece) o = o.parent;
      const part = o && byKey.get(o.userData.piece as string);
      if (part && shown(part) === 'full') return part.key;
    }
    return null;
  };
  return (
    <primitive object={model.root} dispose={null}
      onClick={(e: ThreeEvent<MouseEvent>) => { if (e.delta > 4) return; e.stopPropagation(); onPick(at(e), e.ctrlKey || e.metaKey || e.shiftKey); }}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => { if (e.pointerType !== 'mouse') return; e.stopPropagation(); onHover(e.buttons ? null : at(e), e.nativeEvent.offsetX, e.nativeEvent.offsetY); }}
      onPointerOut={() => onHover(null, 0, 0)} />
  );
}

function Scene({ url, camera, ...props }: Props) {
  const images = use(textures ??= loadTextures()), source = useLoader(GLTFLoader, url).scene;
  const [uniforms] = useState(createUniforms), [planes] = useState<THREE.Plane[]>([]);
  const paint = useMemo(() => createPaint(images, uniforms, planes), [images, uniforms, planes]);
  useEffect(() => () => paint.dispose(), [paint]);
  // The keys decide how the file is taken apart. A change of status does not take it apart again.
  const keys = props.parts.map((p) => p.key).join('\n'), latest = useRef(props.parts);
  latest.current = props.parts;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => dissect(source, latest.current), [source, keys]);

  const box = useMemo(() => {
    const around = new THREE.Box3(), under = props.cut || props.apart > 0;
    for (const p of props.parts) {
      const piece = model.pieces.get(p.key);
      if (!piece || props.shown(p) === 'hidden' || (p.level < 0 && !under)) continue;
      around.union(piece.box.clone().translate(new THREE.Vector3(0, Math.max(-0.6, p.level) * EXPLODE_GAP * props.apart, 0)));
    }
    return around.isEmpty() ? model.house.clone() : around;
  }, [model, props.parts, props.shown, props.cut, props.apart]);
  const selection = useMemo(() => {
    const around = new THREE.Box3();
    for (const p of props.parts) if (props.selected.has(p.key)) { const piece = model.pieces.get(p.key); if (piece) around.union(piece.box.clone().translate(new THREE.Vector3(0, Math.max(-0.6, p.level) * EXPLODE_GAP * props.apart, 0))); }
    return around.isEmpty() ? null : around;
  }, [model, props.parts, props.selected, props.apart]);
  const size = model.box.getSize(new THREE.Vector3()).length() / 2, middle = model.box.getCenter(new THREE.Vector3());
  return (
    <>
      <group position={[middle.x, model.ground, middle.z]}>
        <Lighting uniforms={uniforms} planes={planes} size={size} />
        <mesh rotation-x={-Math.PI / 2} position-y={-0.04} receiveShadow renderOrder={-1} raycast={() => null}><planeGeometry args={[size * 12, size * 12]} /><shadowMaterial color="#0d1c26" opacity={0.2} depthWrite={false} /></mesh>
      </group>
      <CameraRig request={camera} box={box} selection={selection} reach={size} apart={props.apart} />
      <Building {...props} model={model} paint={paint} uniforms={uniforms} planes={planes} />
    </>
  );
}

export function Viewer(props: Props) {
  const [round, setRound] = useState(0), renew = useCallback(() => setRound((n) => n + 1), []);
  return <Drawn key={round} {...props} renew={renew} />;
}

function Drawn({ renew, ...props }: Props & { renew: () => void }) {
  const [ratio] = useState(sharpness);
  return (
    <Canvas frameloop="demand" dpr={ratio} shadows={{ type: THREE.PCFShadowMap }} camera={{ fov: 26, near: 1, far: 800, position: [40, 30, 60] }} onPointerMissed={(e) => { if (e.button === 0) props.onPick(null, false); }}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }} aria-hidden="true">
      <Restored renew={renew} />
      <Scene {...props} />
    </Canvas>
  );
}
