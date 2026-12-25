import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as Controls } from 'three-stdlib';

export type ViewName = 'overview' | 'plan' | 'front' | 'right' | 'back' | 'left' | 'frame';
export interface CameraRequest { name: ViewName; id: number }
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const WIDE = 26;
/** So narrow that parallel lines stay parallel, as on an elevation. */
const FLAT = 3;
const VIEWS: Record<Exclude<ViewName, 'frame'>, [azimuth: number, elevation: number, fov: number]> = {
  overview: [0.62, 0.36, WIDE], plan: [0, Math.PI / 2 - 1e-3, FLAT], front: [0, 0, FLAT], right: [Math.PI / 2, 0, FLAT], back: [Math.PI, 0, FLAT], left: [-Math.PI / 2, 0, FLAT],
};
const rad = THREE.MathUtils.degToRad;

/** Where to look and how much height to show, so that the box fills the free part of the picture from this direction. */
function fit(box: THREE.Box3, theta: number, phi: number, width: number, height: number, fov: number, left: number, margin: number) {
  const away = new THREE.Vector3().setFromSphericalCoords(1, phi, theta), right = new THREE.Vector3(Math.cos(theta), 0, -Math.sin(theta)), up = away.clone().cross(right);
  const target = box.getCenter(new THREE.Vector3()), slope = Math.tan(rad(fov / 2)), free = Math.max(1, width - left) / height, to = new THREE.Vector3();
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  let tall = box.getSize(to).length() || 1;
  // The near corners look larger than the far ones, so the frame is measured, corrected and measured again.
  for (let round = 0; round < 6; round++) {
    const distance = tall / 2 / slope, x: number[] = [], y: number[] = [];
    for (const corner of corners) { to.copy(corner).sub(target); const size = distance / Math.max(distance * 0.05, distance - to.dot(away)); x.push(to.dot(right) * size); y.push(to.dot(up) * size); }
    const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    target.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
    tall = Math.max(y1 - y0, (x1 - x0) / free) * margin;
  }
  return { target: target.addScaledVector(right, (-left / height / 2) * tall), tall };
}

export function CameraRig({ request, box, selection, reach, apart }: { request: CameraRequest; box: THREE.Box3; selection: THREE.Box3 | null; /** Radius of everything that is drawn. */ reach: number; apart: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera, { size, invalidate } = useThree();
  const controls = useRef<Controls>(null), goal = useRef<{ target: THREE.Vector3; theta: number; phi: number; tall: number; fov: number }>(null), first = useRef(true);
  const now = useRef({ size, box, selection }), radius = Math.max(1, box.getSize(new THREE.Vector3()).length() / 2);
  now.current = { size, box, selection };
  // Until somebody turns the model by hand, the view keeps the whole building in the picture.
  const answered = useRef<CameraRequest>(null), untouched = useRef(true);

  useEffect(() => {
    if (answered.current === request && (!untouched.current || request.name === 'frame')) return;
    answered.current = request; untouched.current = true;
    const { size: { width, height }, box: whole, selection: chosen } = now.current, c = controls.current;
    const pose = new THREE.Spherical().setFromVector3(camera.position.clone().sub(c?.target ?? new THREE.Vector3()));
    const [azimuth, elevation, fov] = request.name === 'frame' ? [pose.theta, Math.PI / 2 - pose.phi, camera.fov] : VIEWS[request.name];
    const around = request.name === 'frame' ? chosen ?? whole : whole, phi = Math.PI / 2 - elevation;
    // On wide screens the list of levels lies over the left side of the picture.
    const { target, tall } = fit(around, azimuth, phi, width, Math.max(1, height), fov, width > 700 ? 190 : 0, request.name === 'frame' ? 1.9 : 1.12);
    goal.current = { target, theta: azimuth, phi, tall: Math.max(tall, 4), fov };
    invalidate();
  }, [request, camera, invalidate, apart, size.width, size.height]);

  useFrame((_, dt) => {
    const to = goal.current, c = controls.current;
    if (!c) return;
    if (to) {
      const k = first.current || calm() ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 6.5), from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(c.target));
      const tallNow = first.current ? to.tall : 2 * from.radius * Math.tan(rad(camera.fov / 2)), turn = THREE.MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
      const tall = tallNow * (to.tall / tallNow) ** k, theta = first.current ? to.theta : from.theta + turn * k, phi = first.current ? to.phi : from.phi + (to.phi - from.phi) * k;
      camera.fov = camera.fov * (to.fov / camera.fov) ** k;
      const near = Math.abs(turn) + Math.abs(to.phi - phi) + Math.abs(Math.log(to.fov / camera.fov)) + Math.abs(Math.log(to.tall / tall)) < 1e-3 && c.target.distanceTo(to.target) < radius * 1e-3;
      c.target.lerp(to.target, k);
      camera.position.setFromSphericalCoords(tall / 2 / Math.tan(rad(camera.fov / 2)), phi, theta).add(c.target);
      if (near || k === 1) goal.current = null;
      first.current = false;
      c.update();
      invalidate();
    }
    const distance = camera.position.distanceTo(box.getCenter(new THREE.Vector3()));
    camera.near = Math.max(0.2, distance - reach * 1.8); camera.far = distance + reach * 6;
    camera.updateProjectionMatrix();
  }, -1);

  const far = radius / Math.tan(rad(camera.fov / 2));
  return <OrbitControls ref={controls} makeDefault enableDamping={!calm()} dampingFactor={0.14} minDistance={radius * 0.05} maxDistance={Math.max(far * 40, 1000)} maxPolarAngle={Math.PI * 0.62} onStart={() => { goal.current = null; untouched.current = false; }} />;
}
