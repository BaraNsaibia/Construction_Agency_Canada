import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useLoader, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, use, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { OrbitControls as Controls } from 'three-stdlib';
import { FIELD } from '../../../building/colour.ts';
import { SOLID, createContact } from '../../../building/contact.ts';
import { createMaterials, isClear, isLeafy, isPlant, setNight, type Textures } from '../../../building/materials.ts';
import { DAYLIGHT, EXPLODE_GAP, FOV } from '../../../building/scene.ts';
import { createSky } from '../../../building/sky.ts';
import { createUniforms, setRooms, type SurfaceUniforms } from '../../../building/surface.ts';
import { Restored } from '../../../building/Restored.tsx';
import { sharpness } from '../../../building/sharpness.ts';
import type { BuildingModel, MaterialName, View } from '../../../building/types.ts';

export type ViewName = 'axonometric' | 'front' | 'side' | 'back' | 'top';
export interface CameraRequest { name: ViewName; id: number }
interface Props {
  url: string; textures: Promise<Textures>; model: BuildingModel; view: View; camera: CameraRequest; maxLevel: number; separate: boolean;
  selected: string | null; onSelect: (key: string | null) => void;
}

const SUN = new THREE.Vector3(-56, 70, 62);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function direction(name: ViewName, home: View): [azimuth: number, elevation: number] {
  switch (name) {
    case 'front': return [0, 0.06];
    case 'side': return [Math.PI / 2, 0.06];
    case 'back': return [Math.PI, 0.06];
    case 'top': return [0, Math.PI / 2 - 0.001];
    default: return [home.azimuth, 0.34];
  }
}

/** The same sky, sun and contact shadow as on the home page. */
function Lighting({ uniforms }: { uniforms: SurfaceUniforms }) {
  const { gl, scene, invalidate } = useThree(), contact = useRef<ReturnType<typeof createContact>>(null);
  useEffect(() => {
    const sky = createSky(gl), shade = createContact([]);
    scene.environment = sky.at(0, SUN);
    scene.environmentIntensity = 0.62;
    contact.current = shade;
    uniforms.uAO.value = shade.texture;
    uniforms.uAOPower.value = 1;
    // Shadows are redrawn only when a part has moved or changed, not while the view turns.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
    return () => { scene.environment = null; contact.current = null; sky.dispose(); shade.dispose(); };
  }, [gl, scene, invalidate, uniforms]);
  // Taking a render priority hands the frame over to us.
  useFrame((state) => {
    const camera = state.camera as THREE.PerspectiveCamera, size = gl.getDrawingBufferSize(uniforms.uScreen.value), shade = contact.current;
    if (shade) { shade.resize(size.x, size.y); shade.render(gl, scene, camera); }
    gl.render(scene, camera);
  }, 1);
  return (
    <>
      <directionalLight position={SUN} intensity={4.6} color={DAYLIGHT} castShadow shadow-mapSize={[3072, 3072]} shadow-normalBias={0.05} shadow-bias={-0.0003} shadow-radius={2.2}>
        <orthographicCamera attach="shadow-camera" args={[-32, 32, 32, -32, 20, 220]} />
      </directionalLight>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.32} receiveShadow renderOrder={-1} raycast={() => null}><planeGeometry args={[400, 400]} /><shadowMaterial color="#0d1c26" opacity={0.26} depthWrite={false} /></mesh>
    </>
  );
}

function CameraRig({ view, camera: request, separate }: { view: View; camera: CameraRequest; separate: boolean }) {
  const { camera, size, invalidate } = useThree();
  const controls = useRef<Controls>(null), goal = useRef<{ position: THREE.Vector3; target: THREE.Vector3 }>(null), first = useRef(true);
  const aspect = size.width / size.height;
  const latest = useRef(aspect);
  latest.current = aspect;

  useEffect(() => {
    const [azimuth, elevation] = direction(request.name, view), height = view.height + (separate ? 4 : 0);
    const distance = view.distance * (latest.current < 1 ? 0.94 : 1.12) * Math.max(1, 1.45 / latest.current) * (separate ? 1.25 : 1) * (request.name === 'top' ? 1.1 : 1);
    const target = new THREE.Vector3(0, height, 0);
    const position = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(distance).add(target);
    goal.current = { position, target };
    if (first.current || calm()) {
      camera.position.copy(position);
      controls.current?.target.copy(target);
      controls.current?.update();
      goal.current = null;
      first.current = false;
    }
    invalidate();
  }, [request, view, separate, camera, invalidate]);

  useFrame((_, dt) => {
    const to = goal.current, c = controls.current;
    if (!to || !c) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 6);
    // Travel around the building rather than through it.
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(c.target)), end = new THREE.Spherical().setFromVector3(to.position.clone().sub(to.target));
    const turn = THREE.MathUtils.euclideanModulo(end.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
    from.set(from.radius + (end.radius - from.radius) * k, from.phi + (end.phi - from.phi) * k, from.theta + turn * k);
    c.target.lerp(to.target, k);
    camera.position.setFromSpherical(from).add(c.target);
    if (camera.position.distanceTo(to.position) < 0.05) goal.current = null;
    c.update();
    invalidate();
  });

  return <OrbitControls ref={controls} makeDefault enableDamping={!calm()} dampingFactor={0.12} minDistance={5} maxDistance={220} maxPolarAngle={Math.PI / 2 - 0.02} onStart={() => { goal.current = null; }} />;
}

function Building({ url, textures, uniforms, model, maxLevel, separate, selected, onSelect }: Omit<Props, 'view' | 'camera'> & { uniforms: SurfaceUniforms }) {
  const images = use(textures), finishes = useMemo(() => { const m = createMaterials(images, uniforms); setNight(m, 0); return m; }, [images, uniforms]);
  useEffect(() => () => { for (const m of Object.values(finishes)) m.dispose(); }, [finishes]);
  const source = useLoader(GLTFLoader, url).scene, { gl, invalidate } = useThree();
  const spread = useRef(0);
  const marked = useMemo(() => new THREE.MeshStandardMaterial({ color: FIELD.amber, emissive: FIELD.amber, emissiveIntensity: 0.3, roughness: 0.6 }), []);
  // Each part is one named group in the file. The clone keeps the cached original untouched.
  const { root, groups } = useMemo(() => {
    const root = source.clone(true), groups = new Map<string, THREE.Object3D>();
    root.traverse((o) => {
      if (typeof o.userData.key === 'string') groups.set(o.userData.key, o);
      if (o instanceof THREE.Mesh) {
        const name = (o.material as THREE.Material).name as MaterialName, clear = isClear(name);
        o.castShadow = !clear && name !== 'lamp' && (!isPlant(name) || isLeafy(name));
        o.receiveShadow = !clear;
        if (clear) o.renderOrder = 3;
        else if (!isPlant(name)) o.layers.enable(SOLID);
        o.userData.own = finishes[name];
      }
    });
    return { root, groups };
  }, [source, finishes]);
  useEffect(() => () => marked.dispose(), [marked]);

  useEffect(() => {
    // Closed rooms are dim; opened up, they get the sky.
    setRooms(uniforms, model.inside);
    uniforms.uRoom.value.set(model.room.base, model.room.height, model.room.width);
    uniforms.uIndoor.value = separate ? 0.8 : maxLevel < model.levels ? 0.7 : 0.25;
    for (const [key, group] of groups) {
      const level = Number(group.userData.level);
      // Foundations are underground, so they show only when asked for.
      group.visible = level <= maxLevel && (level >= 0 || separate || key === selected);
      group.traverse((o) => { if (o instanceof THREE.Mesh) o.material = key === selected ? marked : o.userData.own; });
    }
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, groups, model, uniforms, maxLevel, separate, selected, marked, invalidate]);

  useFrame((_, dt) => {
    const goal = separate ? 1 : 0;
    if (spread.current === goal) return;
    spread.current += (goal - spread.current) * (calm() ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 7));
    if (Math.abs(goal - spread.current) < 0.002) spread.current = goal;
    for (const group of groups.values()) group.position.y = Math.max(-0.6, Number(group.userData.level)) * EXPLODE_GAP * spread.current;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return;
    e.stopPropagation();
    // Hidden levels still answer to the ray, so take the first part that can be seen.
    for (const hit of e.intersections) {
      let o: THREE.Object3D | null = hit.object;
      while (o && typeof o.userData.key !== 'string') o = o.parent;
      if (o?.visible) { onSelect(o.userData.key === selected ? null : o.userData.key as string); return; }
    }
  };
  return <primitive object={root} onClick={pick} />;
}

export function Viewer(props: Props) {
  const [round, setRound] = useState(0), renew = useCallback(() => setRound((n) => n + 1), []);
  return <Drawn key={round} {...props} renew={renew} />;
}

function Drawn({ renew, ...props }: Props & { renew: () => void }) {
  const [ratio] = useState(sharpness), [uniforms] = useState(createUniforms);
  return (
    <Canvas frameloop="demand" dpr={ratio} shadows={{ type: THREE.PCFShadowMap }} camera={{ fov: FOV, near: 0.6, far: 400 }}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.92 }} aria-hidden="true">
      <Restored renew={renew} />
      <Lighting uniforms={uniforms} />
      <CameraRig view={props.view} camera={props.camera} separate={props.separate} />
      <Building {...props} uniforms={uniforms} />
    </Canvas>
  );
}
