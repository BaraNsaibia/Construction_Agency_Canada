import * as THREE from 'three';

/** Sky, clouds and a line of trees, used only for lighting and reflections. */
export function createSky(renderer: THREE.WebGLRenderer) {
  const uniforms = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uDim: { value: 1 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 d; uniform vec3 uSun; uniform float uNight; uniform float uDim;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main() {
        vec3 r = normalize(d); float up = max(r.y, 0.0), angle = atan(r.z, r.x);
        vec3 day = mix(vec3(0.86, 0.91, 0.95), vec3(0.20, 0.40, 0.72), pow(up, 0.55)) * 1.15;
        vec3 dusk = mix(vec3(0.30, 0.23, 0.23), vec3(0.06, 0.12, 0.26), pow(up, 0.28)) * 0.8;
        vec3 c = mix(day, dusk, uNight);
        float cloud = smoothstep(0.46, 0.75, fbm(r.xz / (up + 0.16) * 1.5)) * smoothstep(0.0, 0.18, r.y);
        c = mix(c, mix(vec3(1.35), vec3(0.16, 0.11, 0.12), uNight), cloud * 0.75);
        c += mix(vec3(1.0, 0.9, 0.7), vec3(0.8, 0.35, 0.12), uNight) * pow(max(dot(r, uSun), 0.0), 24.0) * 1.6 * (1.0 - uNight * 0.6);
        // Trees across the garden, mostly seen mirrored in the windows.
        float crown = 0.06 + 0.17 * n(vec2(angle * 3.2, 4.0)) + 0.07 * n(vec2(angle * 11.0, 8.0)) + 0.03 * n(vec2(angle * 42.0, r.y * 40.0));
        vec3 wood = mix(vec3(0.05, 0.065, 0.04), vec3(0.17, 0.2, 0.115), n(vec2(angle * 26.0, r.y * 34.0)) * 0.6 + n(vec2(angle * 90.0, r.y * 110.0)) * 0.4) * (0.45 + r.y * 3.0);
        c = mix(mix(wood, vec3(0.012, 0.016, 0.02), uNight), c, smoothstep(crown - 0.012, crown + 0.012, r.y));
        c = mix(mix(vec3(0.24, 0.26, 0.17), vec3(0.03, 0.03, 0.035), uNight), c, smoothstep(-0.03, 0.0, r.y));
        gl_FragColor = vec4(c * uDim, 1.0);
      }`,
  }));
  const scene = new THREE.Scene().add(dome), generator = new THREE.PMREMGenerator(renderer);
  let target: THREE.WebGLRenderTarget | null = null, made = '';
  return {
    dome,
    /** Lighting for this hour. Rebuilt only when it has changed enough to see. */
    at(night: number, sun: THREE.Vector3, steps = 10) {
      const key = `${Math.round(night * steps)}|${Math.round(Math.atan2(sun.z, sun.x) * steps * 0.3)}`;
      if (key === made && target) return target.texture;
      made = key;
      uniforms.uNight.value = night;
      uniforms.uSun.value.copy(sun).normalize();
      const next = generator.fromScene(scene, 0, 0.1, 100);
      target?.dispose();
      target = next as unknown as THREE.WebGLRenderTarget;
      return target.texture;
    },
    dispose() { target?.dispose(); generator.dispose(); dome.geometry.dispose(); dome.material.dispose(); },
  };
}
