import * as THREE from 'three';
import { SOLID, createContact } from './contact.ts';
import { createDrawing } from './drawing.ts';
import { FOV } from './film.ts';
import { createGeometries, partMatrix, partRotation, textureOrigins } from './geometry.ts';
import { createMaterials, isClear, isLeafy, isPlant, setNight, type Materials, type Textures } from './materials.ts';
import { EXPLODE_GAP } from './measures.ts';
import { createSky } from './sky.ts';
import { createUniforms, setRooms } from './surface.ts';
import type { BuildingModel, MaterialName, Part } from './types.ts';

export { EXPLODE_GAP, FOV };
export const DAYLIGHT = '#fff3e2';
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export interface SceneState {
  /** How far each construction stage has come, 0 to 1. */
  skin: number; life: number; base: number;
  explode: number; night: number; shadow: number;
  /** Garden and street, the building site, and the angle of its crane. */
  city: number; works: number; swing: number;
  azimuth: number; elevation: number; distance: number; height: number;
  sunAzimuth: number; sunHeight: number; sunPower: number; ambient: number;
  /** Solid below this height, line drawing above it. */
  cut: number;
  drawing: boolean;
}

/** Where the building sits in the picture: shift as a share of width and height, and the narrowest aspect it must fit. */
export interface Framing { x: number; y: number; fit: number; /** Fill the frame edge to edge, as in a photograph. */ full?: boolean }

/**
 * One of many slightly different exposures that are averaged into a single picture: the camera moves by less than
 * a pixel, the sun by its own width, and the sky lights the scene from one direction at a time. Together they give
 * clean edges, soft shadows and true daylight in corners, which no single exposure can.
 */
export interface Take {
  shift: [number, number]; sun: [number, number];
  /** Direction the sky light comes from. */
  sky: [number, number, number];
  turn: number; zoom: number;
  /** Fade the street out on the side where the text stands: which side, and how strongly. */
  side: number;
}
/** Share of daylight that comes from the sampled sky instead of the even fill light. */
const SKY_SHARE = 0.68;

/** Colour of the sky in a direction, averaged over its clouds. */
function skyColour(target: THREE.Color, up: number, night: number) {
  const day = [0.92 - 0.55 * up ** 0.55, 0.96 - 0.38 * up ** 0.55, 1.02 - 0.12 * up ** 0.55], dusk = [0.5 - 0.42 * up ** 0.28, 0.32 - 0.2 * up ** 0.28, 0.25];
  return target.setRGB(...(day.map((d, i) => d + (dusk[i] - d) * night) as [number, number, number]));
}

export function createScene(canvas: HTMLCanvasElement, model: BuildingModel, textures: Textures, studio = false) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !studio, alpha: true, preserveDrawingBuffer: studio, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene(), sky = createSky(renderer);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 2, 420);
  const below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const uniforms = createUniforms(), clip = { clippingPlanes: [below], clipShadows: true },
    // The garden is only cut away together with the house when both turn into a drawing.
    around = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), clipAround = { clippingPlanes: [around], clipShadows: true }, contact = createContact([below]);
  uniforms.uRoom.value.set(model.room.base, model.room.height, model.room.width);
  setRooms(uniforms, model.inside);
  uniforms.uAO.value = contact.texture;
  uniforms.uAOPower.value = 1;
  const materials = createMaterials(textures, uniforms, clip), outdoors = createMaterials(textures, uniforms, clipAround, true);
  const geometries = createGeometries(model);
  const cutOut = (name: 'leaves' | 'needles') => new THREE.MeshDepthMaterial({ alphaMap: textures[name], alphaTest: 0.5, side: THREE.DoubleSide, ...clipAround });
  const leafShadow = cutOut('leaves'), needleShadow = cutOut('needles');

  // One instanced mesh per shape and material keeps this to a few dozen draw calls.
  function batch(list: Part[], set: Materials) {
    const group = new THREE.Group();
    const meshes = [...Map.groupBy(list, (p) => `${p.geometry}|${p.material}|${p.faint}`).values()].map((parts) => {
      const { geometry, material } = parts[0], source = geometries[geometry], clear = isClear(material), g = new THREE.BufferGeometry();
      for (const name of Object.keys(source.attributes)) if (name !== 'uv' || isPlant(material)) g.setAttribute(name, source.getAttribute(name));
      g.setIndex(source.index);
      g.setAttribute('aBase', new THREE.InstancedBufferAttribute(textureOrigins(parts), 3));
      const mesh = new THREE.InstancedMesh(g, set[material], parts.length);
      mesh.castShadow = !clear && (!parts[0].faint || studio) && material !== 'lamp';
      mesh.userData.casts = mesh.castShadow;
      mesh.receiveShadow = !clear;
      mesh.frustumCulled = false;
      if (isLeafy(material)) mesh.customDepthMaterial = material === 'needle' ? needleShadow : leafShadow;
      else if (!clear && material !== 'blade') mesh.layers.enable(SOLID);
      if (clear) mesh.renderOrder = 3;
      group.add(mesh);
      return { mesh, parts };
    });
    return { group, meshes };
  }
  const all = [...model.parts, ...model.scenery];
  const building = batch(model.parts.filter((p) => p.stage !== 'city'), materials);
  const city = batch(all.filter((p) => p.stage === 'city'), outdoors);
  const mast = batch(model.scenery.filter((p) => p.stage === 'works' && !p.jib), materials);
  const jib = batch(model.scenery.filter((p) => p.jib), materials);
  const works = new THREE.Group().add(mast.group, jib.group);
  if (model.crane) jib.group.position.set(...model.crane);
  scene.add(building.group, city.group, works);

  // The line drawing is made on first use, or ahead of time with prepareDrawing.
  let drawing: ReturnType<typeof createDrawing> | null = null;
  function prepareDrawing() {
    if (drawing) return;
    drawing = createDrawing(model, geometries, above);
    drawing.resolution(width, height);
    scene.add(drawing.group);
    void renderer.compileAsync(scene, camera);
  }

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ color: '#0d1c26', opacity: 0.2, depthWrite: false }));
  // Away from the building the ground is exactly the page colour, so no edge of the picture can show.
  // Lamps indoors must not darken it: the ground answers to the sun and the sky alone.
  ground.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAway;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAway = position.xy;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAway;').replace('#include <shadowmask_pars_fragment>', THREE.ShaderChunk.shadowmask_pars_fragment.replace('#if NUM_POINT_LIGHT_SHADOWS > 0', '#if 0')).replace('#include <tonemapping_fragment>', 'gl_FragColor.a = max(0.0, gl_FragColor.a - 0.012) * (1.0 - smoothstep(15.0, 28.0, length(vAway)));\n#include <tonemapping_fragment>');
  };
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.renderOrder = -1;
  scene.add(ground);

  const sun = new THREE.DirectionalLight(DAYLIGHT, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(studio ? 8192 : 3072);
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 10, far: 240 });
  sun.shadow.normalBias = 0.022;
  sun.shadow.bias = -0.0003;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const heaven = new THREE.DirectionalLight('#ffffff', 0);
  if (studio) {
    heaven.castShadow = true;
    heaven.shadow.mapSize.setScalar(4096);
    Object.assign(heaven.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 10, far: 260 });
    heaven.shadow.normalBias = 0.035;
    heaven.shadow.bias = -0.0004;
    scene.add(heaven, heaven.target);
  }
  // What the windows mirror: the garden and the sky, seen from the middle of the house.
  const mirror = studio ? new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null, eye = mirror && new THREE.CubeCamera(9, 400, mirror), dome = sky.dome.clone();
  dome.scale.setScalar(6);
  let mirrored = '';
  function reflect(s: SceneState) {
    const now = [s.night, s.sunAzimuth, s.sunHeight, s.sunPower, city.group.visible].join();
    if (!mirror || !eye || now === mirrored) return;
    mirrored = now;
    const seen = [building.group, works, ground, ...(drawing ? [drawing.group] : [])].map((o) => [o, o.visible] as const), { uAOPower, uNear, uHazeRange, uTextSide, uSink } = uniforms, near = uNear.value.clone(), haze = uHazeRange.value.clone(), text = uTextSide.value.clone();
    for (const [o] of seen) o.visible = false;
    uAOPower.value = 0; uSink.value = 0; uniforms.uPooled.value = 0; uNear.value.set(400, 500); uHazeRange.value.set(300, 400); uTextSide.value.set(0, 1, 0);
    scene.add(dome);
    eye.position.set(0.01, 2.4, 0.01);
    renderer.shadowMap.needsUpdate = true;
    eye.update(renderer, scene);
    scene.remove(dome);
    for (const [o, was] of seen) o.visible = was;
    uAOPower.value = 1; uSink.value = 1; uNear.value.copy(near); uHazeRange.value.copy(haze); uTextSide.value.copy(text);
    uniforms.uMirror.value = mirror.texture;
  }
  // Open water shows the scene from below its surface: the same view, mirrored.
  const pool = studio && model.water !== undefined ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null, diver = new THREE.PerspectiveCamera(), surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function dive() {
    const { uAOPower, uPooled, uPool, uPoolAt } = uniforms;
    uPooled.value = 0;
    if (!pool || !city.group.visible) return;
    const level = model.water!, size = renderer.getDrawingBufferSize(new THREE.Vector2()), seen = [ground, ...(drawing ? [drawing.group] : [])].map((o) => [o, o.visible] as const);
    if (pool.width !== size.x || pool.height !== size.y) pool.setSize(size.x, size.y);
    diver.position.set(camera.position.x, 2 * level - camera.position.y, camera.position.z);
    diver.up.set(0, -1, 0);
    diver.lookAt(look.x, 2 * level - look.y, look.z);
    diver.up.set(0, 1, 0);
    diver.projectionMatrix.copy(camera.projectionMatrix); diver.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    diver.updateMatrixWorld();
    uPoolAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(diver.projectionMatrix).multiply(diver.matrixWorldInverse);
    for (const [o] of seen) o.visible = false;
    surface.constant = -level + 0.02;
    uAOPower.value = 0;
    renderer.clippingPlanes = [surface];
    // The page is darker than a real evening sky, and the water has to agree with it.
    dome.material.uniforms.uDim.value = 1 - 0.6 * uniforms.uNight.value;
    scene.add(dome);
    renderer.setRenderTarget(pool); renderer.clear(); renderer.render(scene, diver); renderer.setRenderTarget(null);
    scene.remove(dome);
    dome.material.uniforms.uDim.value = 1;
    renderer.clippingPlanes = [];
    uAOPower.value = 1;
    for (const [o, was] of seen) o.visible = was;
    uPool.value = pool.texture; uPooled.value = 1;
  }
  const lamps = model.lamps.map((p) => {
    const lamp = new THREE.PointLight('#ffa552', 0, 13, 1.9);
    lamp.position.set(...p);
    // In the studio, lamplight falls through the windows and stops at the walls.
    if (studio) { lamp.castShadow = true; lamp.shadow.mapSize.setScalar(1024); lamp.shadow.camera.near = 0.08; lamp.shadow.bias = -0.004; lamp.shadow.normalBias = 0.03; lamp.shadow.radius = 3; lamp.shadow.autoUpdate = false; }
    scene.add(lamp);
    return lamp;
  });

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), levels = Math.max(1, model.levels);
  for (const { mesh, parts } of [...city.meshes, ...mast.meshes, ...jib.meshes]) parts.forEach((part, i) => mesh.setMatrixAt(i, partMatrix(part, m4)));
  let placed = '';

  /** Put every part where it belongs at this stage of construction. */
  function place(s: SceneState) {
    const signature = [s.skin, s.life, s.base, s.explode].map((v) => v.toFixed(4)).join();
    if (signature === placed) return;
    placed = signature;
    for (const { mesh, parts } of building.meshes) {
      parts.forEach((part, i) => {
        const lift = part.level < 0 ? -2 * s.explode : part.level * EXPLODE_GAP * s.explode;
        if (part.stage === 'frame') {
          pos.set(part.p[0], part.p[1] + lift, part.p[2]);
          mesh.setMatrixAt(i, m4.compose(pos, partRotation(part, q), scl.set(...part.s)));
          return;
        }
        const skin = part.stage === 'skin', delay = skin ? (Math.max(part.level, 0) / levels) * 0.42 + part.order * 0.3 : (Math.max(part.level, 0) / levels) * 0.5;
        const amount = ease(clamp(s[part.stage as 'skin' | 'life' | 'base'] * 1.72 - delay));
        if (amount < 0.001) { mesh.setMatrixAt(i, zero); return; }
        partRotation(part, q);
        if (skin) {
          // Boards and windows rise from their own floor just outside the frame, then close against it.
          const up = Math.min(1, amount * 1.5), far = 1 - amount, floor = part.floor;
          pos.set(part.p[0] + part.nx * far * 1.4, floor + (part.p[1] - floor) * up + lift, part.p[2] + part.nz * far * 1.4);
          mesh.setMatrixAt(i, m4.compose(pos, q, scl.set(part.s[0], part.s[1] * up, part.s[2])));
        } else {
          // Furniture and trees grow from their own floor.
          pos.set(part.p[0], part.floor + (part.p[1] - part.floor) * amount + lift, part.p[2]);
          mesh.setMatrixAt(i, m4.compose(pos, q, scl.set(...part.s).multiplyScalar(amount)));
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  let open = false;
  /** Solids are drawn from both sides while a cut opens them, so that walls show as filled. */
  function section(on: boolean) {
    if (on === open) return;
    open = on;
    uniforms.uCutting.value = on ? 1 : 0;
    for (const [name, m] of Object.entries(materials) as [MaterialName, THREE.MeshStandardMaterial][]) if (!isClear(name) && !isPlant(name)) { m.side = on ? THREE.DoubleSide : THREE.FrontSide; m.shadowSide = THREE.BackSide; m.needsUpdate = true; }
  }

  let width = 1, height = 1;
  /** `quality` lowers the resolution, for slower machines while the scene moves. */
  function resize(w: number, h: number, quality = 1, ratio = Math.min(window.devicePixelRatio || 1, w < 800 ? 2 : 1.75) * quality) {
    width = w; height = h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    drawing?.resolution(w, h);
    renderer.getDrawingBufferSize(uniforms.uScreen.value);
    contact.resize(uniforms.uScreen.value.x, uniforms.uScreen.value.y);
  }

  const look = new THREE.Vector3(), moonlight = new THREE.Color('#8fa9d8'), evening = new THREE.Color('#ffb07a'), day = new THREE.Color(DAYLIGHT);
  let cast = '';
  /** `haze` is the background colour behind the street, as a CSS hex or rgb value. */
  function render(s: SceneState, yaw: number, cut: number, framing: Framing, haze: string, take?: Take) {
    place(s);
    below.constant = cut;
    around.constant = s.drawing ? cut : 90;
    above.constant = -cut;
    if (s.drawing) prepareDrawing();
    if (drawing) drawing.group.visible = s.drawing;
    building.group.visible = cut > -2.9;
    city.group.visible = s.city > 0.004 && cut > -2.9;
    works.visible = s.works > 0.004 && cut > -2.9;
    // The crane drives off the way it came.
    works.position.x = (1 - s.works) * -46;
    section(cut < model.top);
    jib.group.rotation.y = s.swing;
    // Shadows of the street leave with the street, before the plain ground shows its own.
    ground.material.opacity = s.shadow * clamp(1 - s.city * 4);
    for (const { mesh } of city.meshes) mesh.castShadow = mesh.userData.casts && s.city > 0.25;
    ground.visible = ground.material.opacity > 0.002;

    // The sun moves in small steps, so its shadows need not be redrawn on every frame.
    if (take) sun.position.setFromSphericalCoords(110, Math.PI / 2 - s.sunHeight + take.sun[0], s.sunAzimuth + take.sun[1] / Math.max(0.2, Math.cos(s.sunHeight)));
    else sun.position.setFromSphericalCoords(110, Math.PI / 2 - Math.round(s.sunHeight * 80) / 80, Math.round(s.sunAzimuth * 80) / 80);
    sun.intensity = s.sunPower;
    // Low sun is warm; after dark the same light stands in for the moon.
    sun.color.copy(day).lerp(evening, clamp(1 - s.sunHeight / 0.5) * 0.9).lerp(moonlight, clamp(s.night * 2 - 1));
    scene.environment = sky.at(s.night, sun.position, take ? 200 : undefined);
    scene.environmentIntensity = s.ambient;
    uniforms.uFill.value = take ? 1 - SKY_SHARE : 1;
    if (take) {
      heaven.position.set(...take.sky).multiplyScalar(130);
      heaven.intensity = 2 * Math.PI * SKY_SHARE * s.ambient * (1 - 0.35 * s.night);
      skyColour(heaven.color, take.sky[1], s.night);
      contact.turn(take.turn);
    }
    uniforms.uNight.value = s.night;
    // Closed rooms are dim by day. Opened up or bare, they get the full sky.
    uniforms.uIndoor.value = 1 - 0.86 * s.skin * (1 - s.explode) * (cut > model.top ? 1 : 0.25);
    setNight(materials, s.night);
    setNight(outdoors, s.night);
    for (const lamp of lamps) lamp.intensity = s.night * (studio ? 46 : 40);
    uniforms.uHaze.value.setStyle(haze, THREE.LinearSRGBColorSpace);
    uniforms.uHazeRange.value.set(4 + 13 * s.city, 6 + 36 * s.city);
    if (framing.full) { uniforms.uHazeRange.value.set(55, 190); uniforms.uNear.value.set(400, 500); }
    // Keep the street from running behind the text beside the building.
    if (take) uniforms.uTextSide.value.set(0.5 - Math.sign(take.side) * 0.2, 0.5 - Math.sign(take.side) * 0.36, Math.abs(take.side));
    else if (Math.abs(framing.x) > 0.02 && !framing.full) uniforms.uTextSide.value.set(0.5 + framing.x * 0.05, 0.5 - framing.x * 0.5, 1);
    else uniforms.uTextSide.value.set(0, 1, 0);

    uniforms.uMirrored.value = studio ? clamp(s.city * 1.5) : 0;
    if (studio && s.skin > 0) reflect(s);

    const aspect = width / height, distance = s.distance * Math.max(1, framing.fit / aspect), az = s.azimuth + yaw;
    look.set(0, s.height, 0);
    camera.position.set(Math.sin(az) * Math.cos(s.elevation), Math.sin(s.elevation), Math.cos(az) * Math.cos(s.elevation)).multiplyScalar(distance).add(look);
    camera.lookAt(look);
    camera.aspect = aspect;
    if (take) { const { zoom, shift: [dx, dy] } = take; camera.setViewOffset(width, height, (width * (1 - zoom)) / 2 + dx * zoom, (height * (1 - zoom)) / 2 + dy * zoom, width * zoom, height * zoom); }
    else camera.setViewOffset(width, height, -framing.x * width, -framing.y * height, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // Shadows are redrawn only when something that casts them has moved.
    const now = [placed, cut.toFixed(2), Math.round(s.sunAzimuth * 80), Math.round(s.sunHeight * 80), works.visible && `${s.swing.toFixed(3)}${s.works.toFixed(3)}`, city.group.visible].join();
    renderer.shadowMap.needsUpdate = !!take || now !== cast;
    if (studio && now !== cast) for (const lamp of lamps) lamp.shadow.needsUpdate = true;
    cast = now;
    if (pool) dive();
    if (building.group.visible || city.group.visible) contact.render(renderer, scene, camera);
    renderer.render(scene, camera);
  }

  const v = new THREE.Vector3(), right = new THREE.Vector3();
  /** Screen position beside the building, `column` metres to the right of its centre. */
  function beside(y: number, column: number): [number, number] {
    right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    v.copy(right).multiplyScalar(column).setY(y).project(camera);
    return [(v.x * 0.5 + 0.5) * width, (-v.y * 0.5 + 0.5) * height];
  }
  const heightOnScreen = (y: number) => beside(y, 0)[1];

  function dispose() {
    for (const { mesh } of [building, city, mast, jib].flatMap((b) => b.meshes)) { mesh.dispose(); mesh.geometry.dispose(); }
    for (const g of Object.values(geometries)) g.dispose();
    for (const m of [...Object.values(materials), ...Object.values(outdoors), ...Object.values(textures), leafShadow, needleShadow]) m?.dispose();
    contact.dispose();
    mirror?.dispose();
    pool?.dispose();
    sky.dispose();
    drawing?.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    renderer.dispose();
  }

  return { render, resize, prepareDrawing, beside, heightOnScreen, dispose };
}
export type BuildingScene = ReturnType<typeof createScene>;
