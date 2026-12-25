import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Layer of everything that casts contact shadow. */
export const SOLID = 1;
const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Half-resolution ambient occlusion: soft darkening where surfaces meet, worked out from depth alone. */
export function createContact(clippingPlanes: THREE.Plane[]) {
  const options = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const depth = new THREE.WebGLRenderTarget(1, 1, { ...options, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const raw = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false }), smooth = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false });
  const only = new THREE.MeshBasicMaterial({ colorWrite: false, clippingPlanes });
  const size = new THREE.Vector2(), project = new THREE.Matrix4(), unproject = new THREE.Matrix4();
  const occlusion = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader, uniforms: { tDepth: { value: depth.depthTexture }, uP: { value: project }, uI: { value: unproject }, uSize: { value: size }, uTurn: { value: 0 } },
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uP; uniform mat4 uI; uniform vec2 uSize; uniform float uTurn;
      vec3 at(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r; vec4 p = uI * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main() {
        float z = texture2D(tDepth, vUv).r;
        if (z >= 1.0) { gl_FragColor = vec4(1.0); return; }
        vec2 px = 1.0 / uSize;
        vec3 p = at(vUv), l = p - at(vUv - vec2(px.x, 0.0)), r = at(vUv + vec2(px.x, 0.0)) - p, b = p - at(vUv - vec2(0.0, px.y)), t = at(vUv + vec2(0.0, px.y)) - p;
        vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
        float turn = uTurn + fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, sum = 0.0;
        const float R = 1.1;
        float reach = R * uP[1][1] * 0.5 / -p.z;
        for (int i = 0; i < 12; i++) {
          float k = (float(i) + 0.5) / 12.0, a = turn + float(i) * 2.39996;
          vec2 uv = vUv + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * reach * k;
          vec3 v = at(uv) - p; float d = length(v);
          sum += max(dot(v / max(d, 1e-4), n) - 0.08, 0.0) * smoothstep(R * 1.6, R * 0.3, d);
        }
        gl_FragColor = vec4(vec3(pow(clamp(1.0 - sum / 12.0 * 2.4, 0.0, 1.0), 1.25)), 1.0);
      }`,
  });
  const blur = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader, uniforms: { tRaw: { value: raw.texture }, tDepth: { value: depth.depthTexture }, uSize: { value: size } },
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tRaw; uniform sampler2D tDepth; uniform vec2 uSize;
      void main() {
        float z = texture2D(tDepth, vUv).r, sum = 0.0, w = 0.0;
        for (int x = -2; x <= 1; x++) for (int y = -2; y <= 1; y++) {
          vec2 uv = vUv + (vec2(x, y) + 0.5) / uSize; float k = 1.0 / (1.0 + abs(textureLod(tDepth, uv, 0.0).r - z) * 9000.0);
          sum += textureLod(tRaw, uv, 0.0).r * k; w += k;
        }
        gl_FragColor = vec4(vec3(sum / max(w, 1e-4)), 1.0);
      }`,
  });
  const first = new FullScreenQuad(occlusion), second = new FullScreenQuad(blur);
  return {
    texture: smooth.texture,
    /** Turns the sampling pattern, so that averaged exposures cancel its noise. */
    turn(angle: number) { occlusion.uniforms.uTurn.value = angle; },
    resize(w: number, h: number) {
      size.set(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
      for (const t of [depth, raw, smooth]) t.setSize(size.x, size.y);
    },
    render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      const { overrideMaterial, environment } = scene, layers = camera.layers.mask, { autoUpdate, needsUpdate } = renderer.shadowMap;
      const side = clippingPlanes.length ? THREE.DoubleSide : THREE.FrontSide;
      if (only.side !== side) { only.side = side; only.needsUpdate = true; }
      project.copy(camera.projectionMatrix); unproject.copy(camera.projectionMatrixInverse);
      // This pass must not use up a shadow update that the picture itself is waiting for.
      Object.assign(renderer.shadowMap, { autoUpdate: false, needsUpdate: false });
      camera.layers.set(SOLID); scene.overrideMaterial = only; scene.environment = null;
      renderer.setRenderTarget(depth); renderer.clear(); renderer.render(scene, camera);
      scene.overrideMaterial = overrideMaterial; scene.environment = environment; camera.layers.mask = layers;
      renderer.setRenderTarget(raw); first.render(renderer);
      renderer.setRenderTarget(smooth); second.render(renderer);
      renderer.setRenderTarget(null);
      Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
    },
    dispose() { for (const t of [depth, raw, smooth]) t.dispose(); for (const m of [only, occlusion, blur]) m.dispose(); first.dispose(); second.dispose(); },
  };
}
