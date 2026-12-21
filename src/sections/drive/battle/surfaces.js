import { Color, MeshStandardMaterial, ShaderChunk, Vector4 } from 'three';
import { AIR, PLACE, THROUGH } from './air.js';

// What the city and its ground are made of.

/** Bends the surface by a bump picture, given the place on it in the picture. */
const SURFACE = `
  mat3 surface(vec3 eye, vec3 n, vec2 at) {
    vec3 a = cross(dFdy(eye), n), b = cross(n, dFdx(eye)); vec2 s = dFdx(at), t = dFdy(at);
    vec3 x = a * s.x + b * t.x, y = a * s.y + b * t.y; float most = max(dot(x, x), dot(y, y));
    return mat3(x, y, n * (most == 0.0 ? 1.0 : sqrt(most))) * (most == 0.0 ? 0.0 : inversesqrt(most));
  }
  vec3 bent(vec3 n, mat3 frame, vec2 tilt) { vec3 b = frame * vec3(tilt, sqrt(max(0.1, 1.0 - dot(tilt, tilt)))); return dot(b, b) > 0.0 ? normalize(b) : n; }`;

/** The sun, only where the maps say that it shines. */
const SUNLIT = ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', '$& directLight.color *= sunHere * sunEven;');

const FINISHES = [
  { color: '#63676d', metalness: 0.75, roughness: 0.44, wear: 0.4 }, // frame
  { color: '#7d776d', metalness: 0.42, roughness: 0.48, wear: 0.7 }, // armour: the plating
  { color: '#9b968d', metalness: 0.55, roughness: 0.4, wear: 0.6 }, // accent
  { color: '#c0c4c8', metalness: 1, roughness: 0.2, wear: 0 }, // chrome
  { color: '#17181a', metalness: 0, roughness: 0.8, wear: 0 }, // rubber
  { color: '#ff8a3a', metalness: 0, roughness: 0.5, wear: 0, glow: 5 }, // glow
  { color: '#6e4128', metalness: 0.55, roughness: 0.62, wear: 0.5 }, // brass: here it is rust
  { color: '#202124', metalness: 0.5, roughness: 0.66, wear: 0.2 }, // dark
];

/**
 * For the buildings, which are drawn many at a time. skin and relief: a tile of worn metal, hull:
 * from drawHull(). Each instance has a seed, so that no two look the same.
 */
export function createCityMaterial({ skin, relief, hull }, { glow = {} } = {}) {
  const uniforms = {
    ...AIR,
    skin: { value: skin }, relief: { value: relief }, hull: { value: hull },
    tints: { value: FINISHES.map(({ color, metalness }) => new Vector4(...new Color(color).toArray(), metalness)) },
    feels: { value: FINISHES.map(({ roughness, wear, glow: own = 0 }) => new Vector4(roughness, wear, own, 0)) },
    front: { value: new Vector4(0, 0, 1e5, 0) }, // where the city rises from the ground: the middle (x, z) and how far it has got
    ...glow,
  };
  const material = new MeshStandardMaterial({ metalness: 1, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 look; attribute float seed; uniform vec4 front; varying vec4 vLook; varying vec3 vAt; varying vec3 vPlace; varying vec3 vUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLook = look; vAt = vec3(uv + seed * vec2(17.3, 5.9), seed);
        mat4 stands = modelMatrix;
        #ifdef USE_INSTANCING
          stands = modelMatrix * instanceMatrix;
        #endif
        float risen = smoothstep(0.0, 1.0, (front.z - distance(stands[3].xz, front.xy)) / 110.0);
        transformed.y *= risen; transformed.y -= 4.0 * (1.0 - risen);
        vPlace = (stands * vec4(transformed, 1.0)).xyz;
        vUp = normalize(mat3(stands) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D skin, relief, hull; uniform vec4 tints[8]; uniform vec4 feels[8]; varying vec4 vLook; varying vec3 vAt; varying vec3 vPlace; varying vec3 vUp;
        ${THROUGH} ${PLACE} ${SURFACE}
        float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <map_fragment>', `
        int kind = int(vLook.x + 0.5); vec4 tint = tints[kind], feel = feels[kind];
        vec4 land = landAt(vPlace.xz); float sunHere = sunAt(land, vPlace.y), skyHere = skyAt(land, vPlace.y);
        vec2 place = vAt.xy;
        vec4 plates = texture2D(hull, place / 16.0);
        vec3 grain = texture2D(skin, place / 4.3).rgb; vec4 bumps = texture2D(relief, place / 4.3);
        float patches = texture2D(relief, place / 41.0 + 0.3).b, streaks = texture2D(relief, vec2(place.x / 5.0, place.y / 90.0)).b;
        float corner = plates.b * (vLook.y / 255.0);
        float worn = feel.y * smoothstep(0.45, 0.72, patches * 0.6 + bumps.b * 0.5 + (plates.b - 0.72) * 0.9);
        float grime = smoothstep(0.35, 0.8, streaks) * (1.0 - vUp.y * vUp.y);
        vec3 base = mix(tint.rgb, vec3(0.23, 0.16, 0.115), worn * 0.6);
        base *= (0.42 + 1.25 * grain) * (0.7 + 0.6 * vLook.w / 255.0) * mix(1.0, 0.55, grime);
        base *= mix(1.0, 0.45, smoothstep(9.0, 0.0, vPlace.y - 1.0)); // soot near the ground
        float dust = smoothstep(0.55, 0.9, vUp.y) * smoothstep(0.25, 0.6, patches + 0.2 * bumps.b);
        base = mix(base, vec3(0.2, 0.175, 0.15) * (0.6 + 0.7 * grain.g), dust * 0.85);
        diffuseColor.rgb = base * mix(0.35, 1.0, smoothstep(0.35, 0.75, plates.b));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(feel.x * (0.72 + 0.6 * bumps.b) + 0.22 * grime + 0.3 * dust + 0.18 * worn, 0.1, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = tint.a * (1.0 - 0.85 * dust) * (1.0 - 0.5 * worn);')
      .replace('#include <normal_fragment_maps>', `if (kind != 5) {
          normal = bent(normal, surface(-vViewPosition, normal, place), (plates.xy * 2.0 - 1.0) * 0.95 + (bumps.xy * 2.0 - 1.0) * 0.5);
        }`)
      .replace('#include <emissivemap_fragment>', `
        // Most of the city is dead. A few windows still have light, and some of it flickers.
        vec2 room = floor(place / vec2(1.7, 1.24)); float lot = dice(room + floor(vAt.z * 97.0)), block = dice(floor(place / vec2(16.0, 9.0)) + vAt.z * 31.0);
        float lit = plates.a * step(0.93, lot) * step(0.45, block) * step(vUp.y, 0.5) * step(3.0, vPlace.y);
        vec3 lamp = mix(vec3(1.0, 0.5, 0.2), vec3(0.75, 0.85, 1.0), step(0.985, lot));
        float alive = kind == 5 ? step(0.42, vAt.z) * (0.78 + 0.22 * step(0.3, dice(vec2(floor(clock * 9.0), vAt.z * 51.0)))) : 0.0;
        totalEmissiveRadiance += lamp * lit * 1.9 + tint.rgb * feel.z * alive;`)
      .replace('#include <lights_fragment_begin>', SUNLIT)
      .replace('#include <aomap_fragment>', `
        float shut = corner * skyHere;
        reflectedLight.indirectDiffuse *= shut * skyEven; reflectedLight.indirectSpecular *= mix(shut, 1.0, 0.1) * skyHere * skyEven;
        reflectedLight.directDiffuse *= 0.3 + 0.7 * corner; reflectedLight.directSpecular *= smoothstep(0.2, 0.8, corner);`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = through(gl_FragColor.rgb, vPlace);');
  };
  material.customProgramCacheKey = () => 'city';
  return Object.assign(material, { uniforms });
}

/** The ground: roads of steel plates, rubble beside them, ash, burnt craters and puddles. */
export function createGroundMaterial({ plates, platesRelief, rubble, rubbleRelief, hull }, { blobs }) {
  const uniforms = {
    ...AIR,
    plates: { value: plates }, platesRelief: { value: platesRelief }, rubble: { value: rubble }, rubbleRelief: { value: rubbleRelief }, hull: { value: hull },
    middle: { value: new Vector4(0, 0, 0, 0) }, // where the finest part of the mesh is
    blobs, // soft shadows under machines: x, z, radius, how dark
  };
  const material = new MeshStandardMaterial({ metalness: 1, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 middle; uniform sampler2D heightMap; varying vec3 vPlace;
        const float HALF = 32.0, FINEST = 0.7;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        // Squares round the eye, each twice as coarse as the one inside it. They move in whole steps.
        float level = position.y, step2 = FINEST * exp2(level) * 2.0, step1 = step2 * 0.5;
        vec2 spot = floor(middle.xy / step2 + 0.5) * step2 + position.xz * step1;
        float rim = max(abs(position.x), abs(position.z)) / HALF;
        spot = mix(spot, floor(spot / step2 + 0.5) * step2, smoothstep(0.75, 0.97, rim)); // meets the next square without a gap
        vec3 transformed = vec3(spot.x, textureLod(heightMap, spot / 1200.0 + 0.5, 0.0).r, spot.y);
        if (level > 0.0) {
          vec2 off = abs(spot - floor(middle.xy / step1 + 0.5) * step1);
          if (max(off.x, off.y) < HALF * step1 * 0.5 - step1 * 0.6) transformed.y -= 0.7 * step1;
        }
        vPlace = transformed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D plates, platesRelief, rubble, rubbleRelief, hull; uniform vec4 blobs[16]; varying vec3 vPlace;
        ${THROUGH} ${PLACE} ${SURFACE}
        float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float drift(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 w = vPlace.xz; vec4 land = landAt(w); float sunHere = sunAt(land, vPlace.y + 0.4), skyHere = skyAt(land, 0.0);
        float high = groundAt(w), e = 1.2;
        vec3 up = normalize(vec3(groundAt(w - vec2(e, 0)) - groundAt(w + vec2(e, 0)), 2.0 * e, groundAt(w - vec2(0, e)) - groundAt(w + vec2(0, e))));
        float slow = drift(w / 27.0), mid = 0.6 * drift(w / 7.3 + 9.0) + 0.4 * drift(w / 2.6);
        vec2 turned = mat2(0.819, 0.574, -0.574, 0.819) * w;
        vec4 seams = texture2D(hull, w / 26.0); vec3 steel = texture2D(plates, w / 3.1).rgb; vec4 steelBumps = texture2D(platesRelief, w / 3.1);
        vec3 stones = mix(texture2D(rubble, turned / 3.7).rgb, texture2D(rubble, w / 9.3).rgb, 0.35); vec4 stoneBumps = texture2D(rubbleRelief, turned / 3.7);
        float steep = 1.0 - up.y;
        // Rubble lies beside the roads, on heaps and round craters, and drifts over the plates in tongues.
        float pebbles = dot(stones, vec3(0.6)) + 0.3 * mid;
        float loose = clamp(smoothstep(-7.0, 2.5, land.b + (mid - 0.5) * 16.0) + smoothstep(0.012, 0.05, steep) + smoothstep(0.62, 0.86, slow * 0.55 + mid * 0.5), 0.0, 1.0);
        loose = smoothstep(0.0, 0.3, loose * 1.3 - 0.75 + pebbles * 0.75);
        float ash = smoothstep(0.4, 0.75, mid * 0.55 + slow * 0.45) * 0.6;
        float burnt = smoothstep(0.035, 0.1, steep) * step(high, 1.5) * 0.75;
        float wet = (1.0 - loose) * smoothstep(0.4, 0.33, mid * 0.5 + drift(w / 15.0 + 4.0) * 0.5) * smoothstep(0.02, 0.006, steep);
        vec3 road = steel * vec3(0.5, 0.49, 0.48) * mix(0.3, 1.0, smoothstep(0.35, 0.72, seams.b)) * (0.75 + 0.5 * slow);
        road = mix(road, vec3(0.17, 0.15, 0.13) * (0.5 + stones.g), ash);
        vec3 base = mix(road, stones * vec3(0.46, 0.42, 0.385) * (0.7 + 0.6 * mid), loose);
        base *= mix(1.0, 0.16, burnt); base *= mix(1.0, 0.35, wet);
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(mix(0.2 + 0.36 * steelBumps.b, 0.9, max(loose, ash)), 0.16, 1.0), 0.04, wet);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.8 * (1.0 - loose) * (1.0 - ash) * (1.0 - wet);')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(up, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <normal_fragment_maps>', `{
          vec2 tilt = mix((steelBumps.xy * 2.0 - 1.0) * 0.7 + (seams.xy * 2.0 - 1.0) * 0.8, (stoneBumps.xy * 2.0 - 1.0) * 1.2, loose) * (1.0 - wet * 0.97);
          normal = bent(normal, surface(-vViewPosition, normal, w), tilt);
        }`)
      .replace('#include <lights_fragment_begin>', SUNLIT)
      .replace('#include <aomap_fragment>', `
        float shut = skyHere * mix(1.0, smoothstep(0.2, 0.75, seams.b), 1.0 - loose);
        for (int i = 0; i < 16; i++) { vec4 b = blobs[i]; if (b.w > 0.0) shut *= 1.0 - b.w * exp(-dot(w - b.xy, w - b.xy) / (b.z * b.z)); }
        reflectedLight.indirectDiffuse *= shut * skyEven; reflectedLight.indirectSpecular *= mix(shut, 1.0, 0.25 * wet) * skyEven;`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = through(gl_FragColor.rgb, vPlace);');
  };
  material.customProgramCacheKey = () => 'battleground';
  return Object.assign(material, { uniforms });
}
