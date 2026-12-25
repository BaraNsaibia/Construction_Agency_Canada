import * as THREE from 'three';

/** Enclosed footprints that one scene can describe. */
export const ROOMS = 4;

/** Values shared by every material of one scene. */
export function createUniforms() {
  return {
    uAO: { value: null as THREE.Texture | null }, uAOPower: { value: 0 }, uScreen: { value: new THREE.Vector2(1, 1) },
    /** Footprints of enclosed rooms (centre, half size) with their height, and how much sky light reaches them. */
    uInside: { value: Array.from({ length: ROOMS }, () => new THREE.Vector4()) }, uInsideTop: { value: new THREE.Vector4() },
    /** How fast a roof rises above each footprint: from the long sides (positive) or from the front and back (negative). */
    uInsideRise: { value: new THREE.Vector4() }, uInsideBase: { value: new THREE.Vector4() }, uIndoor: { value: 1 },
    /** Share of the even fill light that is used. The studio replaces the rest with sampled sky light. */
    uFill: { value: 1 },
    uNight: { value: 0 }, uRoom: { value: new THREE.Vector3(0.3, 3.6, 4) },
    /** Haze that hides where the street ends: colour as shown on screen, near and far radius, and the side kept clear for text. */
    uHaze: { value: new THREE.Color() }, uHazeRange: { value: new THREE.Vector2(1e4, 1e5) }, uTextSide: { value: new THREE.Vector3(0, 1, 0) }, uNear: { value: new THREE.Vector2(22, 34) },
    /** Fills the inside of solids that a cut has opened, as on a drawing. */
    uCutting: { value: 0 },
    /** Trees in front of the house sink away. */
    uSink: { value: 1 },
    /** The garden and the sky as seen from the house, for its windows, and how much of it is used. */
    uMirror: { value: null as THREE.CubeTexture | null }, uMirrored: { value: 0 },
    /** The scene upside down, as still water shows it, and where each point of the surface finds its reflection. */
    uPool: { value: null as THREE.Texture | null }, uPoolAt: { value: new THREE.Matrix4() }, uPooled: { value: 0 },
  };
}
export type SurfaceUniforms = ReturnType<typeof createUniforms>;

/** Tells the materials where the enclosed rooms are, so that daylight stays outside them. */
export function setRooms(uniforms: SurfaceUniforms, inside: readonly (readonly (number | undefined)[])[]) {
  inside.slice(0, ROOMS).forEach(([x = 0, z = 0, w = 0, d = 0, top = 0, rise = 0, base = 0.35], i) => {
    uniforms.uInside.value[i].set(x, z, w, d);
    uniforms.uInsideTop.value.setComponent(i, top); uniforms.uInsideRise.value.setComponent(i, rise); uniforms.uInsideBase.value.setComponent(i, base);
  });
}

export type Kind = 'plain' | 'room' | 'glass' | 'pane' | 'leaf' | 'blade' | 'water';
export interface Surface { kind: Kind; tile: number; second: string; bump: number; vary?: number; weather?: number; texture: THREE.Texture | null; city: boolean }

const VERTEX_HEAD = /* glsl */`
  #include <common>
  varying vec3 vP; varying vec3 vN; varying vec3 vWorld; varying vec3 vRay; varying float vSeed; varying vec2 vLeaf; varying vec3 vSize;
  uniform float uSink;
  #ifdef USE_INSTANCING
    attribute vec3 aBase;
  #endif`;
// Texture coordinates come from the part's own axes in metres, so brick courses run on from part to part.
const VERTEX_BODY = /* glsl */`
  #if defined(CITY) && defined(USE_INSTANCING) && defined(STANDS_TALL)
    // Trees sink away when they would stand between the viewer and the house.
    if (length(instanceMatrix[1].xyz) > 3.0) transformed *= 1.0 - uSink * smoothstep(17.0, 22.0, dot(instanceMatrix[3].xz, normalize(cameraPosition.xz)));
  #endif
  #include <project_vertex>
  vN = normal; vP = position; vSeed = 0.0; vLeaf = vec2(0.0); vSize = vec3(1.0);
  vec4 worldAt = vec4(position, 1.0);
  mat3 turn = mat3(1.0);
  #ifdef USE_INSTANCING
    vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vP = position * size + aBase; vSize = size;
    turn = mat3(instanceMatrix[0].xyz / max(size.x, 1e-5), instanceMatrix[1].xyz / max(size.y, 1e-5), instanceMatrix[2].xyz / max(size.z, 1e-5));
    vSeed = fract(sin(dot(aBase, vec3(12.99, 78.23, 37.72))) * 43758.55);
    worldAt = instanceMatrix * worldAt;
  #endif
  worldAt = modelMatrix * worldAt;
  vWorld = worldAt.xyz;
  vRay = (vWorld - cameraPosition) * turn;
  #if defined(KIND_LEAF) || defined(KIND_BLADE)
    vLeaf = uv;
  #endif`;

const FRAGMENT_HEAD = /* glsl */`
  #include <common>
  varying vec3 vP; varying vec3 vN; varying vec3 vWorld; varying vec3 vRay; varying float vSeed; varying vec2 vLeaf; varying vec3 vSize;
  uniform sampler2D uTex; uniform vec3 uSecond; uniform float uTile; uniform float uBump; uniform float uVary; uniform float uWeather; uniform float uCutting;
  uniform sampler2D uAO; uniform float uAOPower; uniform vec2 uScreen; uniform float uNight; uniform vec3 uRoom;
  uniform vec3 uHaze; uniform vec2 uHazeRange; uniform vec2 uNear; uniform vec3 uTextSide;
  uniform vec4 uInside[4]; uniform vec4 uInsideTop; uniform vec4 uInsideRise; uniform vec4 uInsideBase; uniform float uIndoor; uniform float uFill; uniform samplerCube uMirror; uniform float uMirrored; uniform sampler2D uPool; uniform mat4 uPoolAt; uniform float uPooled;
  float indoors(vec4 b, float top, float rise, float base) { vec2 d = b.zw - abs(vWorld.xz - b.xy); return step(base, vWorld.y) * step(vWorld.y, top + (rise > 0.0 ? d.x * rise : -d.y * rise)) * smoothstep(-0.02, 1.3, min(d.x, d.y)); }
  float indoorsAny() { return max(max(indoors(uInside[0], uInsideTop.x, uInsideRise.x, uInsideBase.x), indoors(uInside[1], uInsideTop.y, uInsideRise.y, uInsideBase.y)), max(indoors(uInside[2], uInsideTop.z, uInsideRise.z, uInsideBase.z), indoors(uInside[3], uInsideTop.w, uInsideRise.w, uInsideBase.w))); }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float grid3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float soft3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec4 a = vec4(grid3(i), grid3(i + vec3(1, 0, 0)), grid3(i + vec3(0, 1, 0)), grid3(i + vec3(1, 1, 0))), b = vec4(grid3(i + vec3(0, 0, 1)), grid3(i + vec3(1, 0, 1)), grid3(i + vec3(0, 1, 1)), grid3(i + vec3(1)));
    vec4 c = mix(a, b, f.z); vec2 d = mix(c.xy, c.zw, f.y); return mix(d.x, d.y, f.x);
  }
  vec2 flatUv() {
    vec3 a = abs(vN); vec2 at = a.y > max(a.x, a.z) ? vP.xz : a.x > a.z ? vP.zy : vP.xy;
    #ifdef GRAIN
      // The grain follows the length of a board.
      vec2 size = a.y > max(a.x, a.z) ? vSize.xz : a.x > a.z ? vSize.zy : vSize.xy;
      if (size.y < 0.5 && size.x > size.y * 3.0) at = at.yx;
    #endif
    return at / uTile;
  }
  vec3 bumped(vec3 n, vec2 uv, float h) {
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec2 d = uBump * vec2(texture2D(uTex, uv + dx).g - h, texture2D(uTex, uv + dy).g - h);
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, n), r2 = cross(n, px);
    float det = dot(px, r1);
    return normalize(abs(det) * n - sign(det) * (d.x * r1 + d.y * r2));
  }
  // Rooms switch on one after another as night falls.
  float roomLight(vec2 cell) { float t = 0.25 + hash2(cell + 3.7) * 0.6; return step(0.12, hash2(cell)) * smoothstep(t, t + 0.12, uNight); }`;

const PANE = /* glsl */`
  // Trace the view ray into a room behind the pane, so windows have real depth.
  {
    bool side = abs(vN.x) > abs(vN.z);
    vec3 r = normalize(side ? vec3(vRay.z, vRay.y, -vRay.x * sign(vN.x)) : vec3(vRay.x, vRay.y, -vRay.z * sign(vN.z)));
    vec2 at = vec2(side ? vP.z : vP.x, vP.y - uRoom.x) / vec2(uRoom.z, uRoom.y), cell = floor(at);
    cell += side ? vec2(sign(vN.x) * 37.0 + 100.0, 0.0) : vec2(sign(vN.z) * 71.0, 0.0);
    vec3 room = vec3(uRoom.z, uRoom.y, 5.0), p = vec3(fract(at) * room.xy, 0.0);
    r.z = max(r.z, 0.02);
    vec3 t3 = vec3((r.x > 0.0 ? room.x - p.x : -p.x) / r.x, (r.y > 0.0 ? room.y - p.y : -p.y) / r.y, room.z / r.z);
    float t = min(min(t3.x, t3.y), t3.z), pick1 = hash2(cell + 1.3), pick2 = hash2(cell + 8.1);
    vec3 hit = p + r * t, wall = mix(vec3(0.62, 0.59, 0.54), vec3(0.42, 0.45, 0.46), pick1), c = wall;
    if (t == t3.y) c = r.y > 0.0 ? vec3(0.8) : vec3(0.36, 0.26, 0.17);
    else if (t == t3.z) { c = wall * 0.85; float w = hit.x / room.x; if (hit.y < 0.9 + pick2 * 0.5 && w > pick2 * 0.4 && w < 0.5 + pick2 * 0.4) c *= 0.4; if (hit.y > 1.3 && hit.y < 2.2 && abs(w - 0.7 + pick1 * 0.3) < 0.1) c *= 0.55; }
    c *= mix(1.0, 0.38, hit.z / room.z);
    vec2 g = fract(at);
    float blind = step(1.0 - step(0.55, pick1) * pick2 * 0.55, g.y), edge = step(0.68, pick2) * step(0.36, abs(g.x - 0.5));
    vec3 cloth = vec3(0.72, 0.69, 0.63) * (0.85 + 0.15 * sin(g.x * room.x * 38.0));
    c = mix(c, blind > 0.5 ? vec3(0.7) : cloth, max(blind, edge) * 0.9);
    totalEmissiveRadiance += c * (0.2 * (1.0 - uNight) + 0.012 + roomLight(cell) * vec3(1.55, 1.0, 0.55) * (blind > 0.5 ? 0.55 : 1.0));
  }`;

/** Adds texture, contact shadow, rooms, glass and haze to a standard material. */
export function dress(material: THREE.MeshStandardMaterial, surface: Surface, shared: SurfaceUniforms) {
  const { kind, texture, city } = surface, own = { uTex: { value: texture }, uSecond: { value: new THREE.Color(surface.second) }, uTile: { value: surface.tile }, uBump: { value: surface.bump }, uVary: { value: surface.vary ?? 0 }, uWeather: { value: surface.weather ?? 0 } };
  const grain = ['cedar', 'charcoal', 'pine', 'plywood', 'walnut'].includes(material.name), tall = kind === 'leaf' || material.name === 'bark' || material.name === 'birchBark';
  material.defines = { ...material.defines, [`KIND_${kind.toUpperCase()}`]: '', ...(texture ? { HAS_TEX: '' } : {}), ...(city ? { CITY: '' } : {}), ...(tall ? { STANDS_TALL: '' } : {}), ...(grain ? { GRAIN: '' } : {}) };
  material.customProgramCacheKey = () => `${kind}|${!!texture}|${city}|${tall}|${grain}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERTEX_HEAD).replace('#include <project_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', FRAGMENT_HEAD)
      .replace('#include <map_fragment>', /* glsl */`
        #ifdef CITY
          float haze = smoothstep(uHazeRange.x, uHazeRange.y, length(vWorld.xz));
          float before = dot(vWorld.xz, normalize(cameraPosition.xz));
          haze = max(haze, smoothstep(uNear.x, uNear.y, before));
          float sx = gl_FragCoord.x / uScreen.x;
          sx = clamp((sx - uTextSide.x) / (uTextSide.y - uTextSide.x), 0.0, 1.0);
          haze = max(haze, uTextSide.z * sx * sx * (3.0 - 2.0 * sx));
          if (haze > 0.998) discard;
        #endif
        vec2 tuv = flatUv(); vec3 tx = vec3(1.0, 1.0, 0.5);
        #ifdef KIND_LEAF
          tx = texture2D(uTex, vLeaf).rgb;
          if (tx.g < 0.5) discard;
          tx.r = clamp(tx.r + (vSeed - 0.5) * 0.25 + (soft3(vWorld * 0.9) - 0.5) * 0.5, 0.0, 1.0);
          diffuseColor.rgb = mix(uSecond, diffuseColor.rgb, tx.r) * mix(vec3(1.0), vec3(1.12, 1.0, 0.82), (fract(vSeed * 5.3) - 0.35) * 0.5);
        #elif defined(KIND_BLADE)
          diffuseColor.rgb = mix(uSecond, diffuseColor.rgb, clamp(vLeaf.y * 0.75 + vLeaf.x * 0.5 - 0.1 + (soft3(vWorld * vec3(0.5, 0.0, 0.5)) - 0.5) * 0.7, 0.0, 1.0)) * mix(vec3(1.0), vec3(1.16, 1.02, 0.76), step(0.86, vLeaf.x) * 0.7);
        #elif defined(HAS_TEX)
          tx = texture2D(uTex, tuv).rgb;
          #ifndef KIND_WATER
            diffuseColor.rgb = mix(uSecond, diffuseColor.rgb, tx.r);
          #endif
        #endif
        #if !defined(KIND_LEAF) && !defined(KIND_BLADE) && !defined(KIND_GLASS) && !defined(KIND_PANE) && !defined(KIND_WATER)
          // No two boards are alike, and weather leaves its mark: broad unevenness, and splashes near the ground.
          diffuseColor.rgb *= 1.0 + (vSeed - 0.5) * uVary;
          if (uWeather > 0.0) {
            float broad = soft3(vWorld * 0.55 + 3.0) * 0.6 + soft3(vWorld * vec3(3.1, 0.7, 3.1)) * 0.4;
            diffuseColor.rgb *= mix(1.0, 0.86 + 0.26 * broad, uWeather) * mix(vec3(1.0), vec3(0.8, 0.77, 0.72), uWeather * smoothstep(0.9, 0.1, vWorld.y + (broad - 0.5) * 0.6) * step(abs(vN.y), 0.5));
          }
        #endif`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        float roughnessFactor = roughness;
        #if defined(HAS_TEX) && !defined(KIND_LEAF)
          roughnessFactor = clamp(roughness + (tx.b - 0.75) * 0.6, 0.04, 1.0);
        #endif
`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        #if defined(HAS_TEX) && !defined(KIND_LEAF)
          normal = bumped(normal, tuv, tx.g);
        #endif
        #if defined(KIND_GLASS) || defined(KIND_PANE)
          // No two panes hang perfectly parallel, which breaks up reflections as on a real façade.
          normal = normalize(normal + (vec3(fract(vSeed * 7.1), fract(vSeed * 13.7), 0.5) - 0.5) * 0.02 + (vec3(soft3(vWorld * 1.3), soft3(vWorld * 1.3 + 5.0), 0.5) - 0.5) * 0.007);
        #endif
        #if defined(KIND_LEAF) || defined(KIND_BLADE)
          normal = normalize(vNormal);
        #endif`)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #ifdef KIND_PANE
          diffuseColor.rgb = vec3(0.0);
          ${PANE}
        #endif
        #if !defined(CITY) && (defined(KIND_ROOM) || defined(KIND_PLAIN))
          float within = indoorsAny();
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.30) * 1.9 * within * smoothstep(0.2, 0.75, uNight) * (0.55 + 0.45 * soft3(vWorld * 0.7 + 9.0));
        #endif`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */`
        #include <lights_physical_pars_fragment>
        #if defined(KIND_LEAF) || defined(KIND_BLADE)
          // A leaf is lit from either side: what does not bounce off it shines through, warmer and greener.
          void leafLight(const in IncidentLight light, const in vec3 at, const in vec3 n, const in vec3 view, const in vec3 coat, const in PhysicalMaterial material, inout ReflectedLight reflected) {
            float d = dot(n, light.direction), through = max(-d, 0.0);
            reflected.directDiffuse += light.color * BRDF_Lambert(material.diffuseColor) * (max(d, 0.0) * 0.86 + 0.1);
            reflected.directDiffuse += light.color * BRDF_Lambert(material.diffuseColor * vec3(1.25, 1.2, 0.55)) * (through * 0.55 + 0.05);
            reflected.directSpecular += light.color * pow(max(dot(n, normalize(light.direction + view)), 0.0), 18.0) * 0.022;
          }
          #undef RE_Direct
          #define RE_Direct leafLight
        #endif`)
      .replace('#include <lights_physical_fragment>', /* glsl */`
        #include <lights_physical_fragment>
        #if defined(KIND_GLASS) || defined(KIND_PANE)
          material.specularColor = vec3(0.17); material.specularColorBlended = vec3(0.17); material.specularF90 = 1.0;
        #endif`)
      .replace('#include <aomap_fragment>', /* glsl */`
        #if !defined(KIND_GLASS) && !defined(KIND_LEAF)
          float ao = mix(1.0, texture2D(uAO, gl_FragCoord.xy / uScreen).r, uAOPower);
          reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix(1.0, ao, 0.35);
        #endif
        reflectedLight.indirectDiffuse *= uFill;
        #ifndef CITY
          float shade = mix(1.0, uIndoor, indoorsAny());
          reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= shade;
        #endif
`)
      .replace('#include <opaque_fragment>', /* glsl */`
        #ifdef KIND_GLASS
          float facing = saturate(dot(normalize(vViewPosition), normal)), base = opacity < 0.1 ? 0.05 : 0.14, sheen = base + (1.0 - base) * pow(1.0 - facing, 5.0);
          // After dark the lit rooms outshine what the glass reflects.
          float dim = opacity * (1.0 - 0.75 * uNight);
          vec3 mirrored = totalSpecular;
          if (uMirrored > 0.0) {
            vec3 garden = textureLod(uMirror, inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix), 0.6).rgb;
            mirrored = reflectedLight.directSpecular + mix(reflectedLight.indirectSpecular, mix(garden, vec3(dot(garden, vec3(0.3, 0.55, 0.15))) * vec3(0.94, 1.0, 1.05), 0.5) * sheen, uMirrored);
          }
          outgoingLight = totalDiffuse * dim + mirrored + totalEmissiveRadiance;
          diffuseColor.a = dim + (1.0 - dim) * sheen;
        #endif
        #ifdef KIND_WATER
          if (uPooled > 0.5) {
            vec3 wave = inverseTransformDirection(normal, viewMatrix);
            vec4 seen = uPoolAt * vec4(vWorld + vec3(wave.x, 0.0, wave.z) * 5.0, 1.0);
            float grazing = 1.0 - saturate(dot(normalize(vViewPosition), normal)), share = 0.03 + 0.97 * pow(grazing, 4.0);
            outgoingLight = mix(diffuseColor.rgb * (0.35 + 0.4 * (1.0 - uNight)), texture2D(uPool, seen.xy / seen.w).rgb, min(share * 1.15, 1.0)) + reflectedLight.directSpecular * 0.6;
          }
        #endif
        #if !defined(KIND_GLASS) && !defined(KIND_LEAF) && !defined(KIND_BLADE)
          if (uCutting > 0.5 && !gl_FrontFacing) outgoingLight = diffuseColor.rgb * 0.2 + vec3(0.012, 0.016, 0.02);
        #endif
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', /* glsl */`
        #ifdef CITY
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, haze);
        #endif`);
  };
  return material;
}
