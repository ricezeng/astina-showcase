import { Color, MeshStandardMaterial, ShaderChunk, Vector4 } from 'three';

// What machines are made of: painted armour with bare metal at the edges, dark steel, rubber and
// lights. One material for a whole machine: each vertex says which of the eight finishes it has.

/** Machines and the car's panels move as stiff pieces, so each vertex follows exactly one. */
Object.assign(ShaderChunk, {
  skinbase_vertex: '#ifdef USE_SKINNING\n mat4 boneMatX = getBoneMatrix( skinIndex.x );\n#endif',
  skinnormal_vertex: '#ifdef USE_SKINNING\n objectNormal = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( objectNormal, 0.0 ) ) ) ).xyz;\n#endif',
  skinning_vertex: '#ifdef USE_SKINNING\n transformed = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( transformed, 1.0 ) ) ) ).xyz;\n#endif',
});

const PALETTE = [
  { color: '#5b5f64', metalness: 0.95, roughness: 0.42 }, // frame
  { color: '#2a3038', metalness: 0.7, roughness: 0.38, wear: 0.55 }, // armour
  { color: '#a9adb1', metalness: 0.85, roughness: 0.34, wear: 0.3 }, // accent
  { color: '#d5d9dc', metalness: 1, roughness: 0.14 }, // chrome
  { color: '#121315', metalness: 0, roughness: 0.75 }, // rubber
  { color: '#b9ffa0', metalness: 0, roughness: 0.4, glow: 3 }, // glow
  { color: '#8f6a3a', metalness: 1, roughness: 0.36 }, // brass
  { color: '#17181a', metalness: 0.6, roughness: 0.62 }, // dark
];

/**
 * skin and relief: a tile of worn metal, its colour, and its bumps with the roughness in blue.
 * palette: finishes that differ, by number.
 */
export function createMachineMaterial({ skin, relief, palette = {} }) {
  const finishes = PALETTE.map((finish, i) => ({ wear: 0, glow: 0, ...finish, ...palette[i] }));
  const uniforms = {
    skin: { value: skin },
    relief: { value: relief },
    tints: { value: finishes.map(({ color, metalness }) => new Vector4(...new Color(color).toArray(), metalness)) },
    feels: { value: finishes.map(({ roughness, wear, glow }) => new Vector4(roughness, wear, glow, 0)) },
    power: { value: 1 }, // how bright its lights are
    flash: { value: 0 }, // lights up for a moment when it is hit
  };
  const material = new MeshStandardMaterial({ metalness: 1, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 look; varying vec4 vLook; varying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = look; vAt = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D skin, relief; uniform vec4 tints[8]; uniform vec4 feels[8]; uniform float power, flash; varying vec4 vLook; varying vec2 vAt;
        mat3 surface(vec3 eye, vec3 n, vec2 at) {
          vec3 a = cross(dFdy(eye), n), b = cross(n, dFdx(eye)); vec2 s = dFdx(at), t = dFdy(at);
          vec3 x = a * s.x + b * t.x, y = a * s.y + b * t.y; float most = max(dot(x, x), dot(y, y));
          return mat3(x, y, n * (most == 0.0 ? 1.0 : sqrt(most))) * (most == 0.0 ? 0.0 : inversesqrt(most));
        }`)
      .replace('#include <map_fragment>', `
        int kind = int(vLook.x + 0.5); vec4 tint = tints[kind], feel = feels[kind];
        vec3 grain = texture2D(skin, vAt).rgb; vec4 bumps = texture2D(relief, vAt); vec3 rough = texture2D(relief, vAt * 0.31 + 0.4).rgb;
        float open = vLook.y / 255.0;
        // Paint comes off at the edges first, in patches.
        float bare = feel.y * smoothstep(0.35, 0.62, vLook.z / 255.0 * 0.62 + (rough.b - 0.5) * 0.9 + (bumps.b - 0.5) * 0.5);
        vec3 worn = mix(tint.rgb, vec3(0.42, 0.41, 0.4), bare);
        diffuseColor.rgb = worn * mix(vec3(1.0), 0.45 + 1.4 * grain, 0.55) * (0.86 + 0.28 * vLook.w / 255.0);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(feel.x, 0.34, bare) * (0.62 + 0.76 * bumps.b), 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(tint.a, 1.0, bare);')
      .replace('#include <normal_fragment_maps>', `{
          vec3 bump = vec3((bumps.xy * 2.0 - 1.0) * 0.8, 0.0); bump.z = sqrt(max(0.1, 1.0 - dot(bump.xy, bump.xy)));
          vec3 bent = surface(-vViewPosition, normal, vAt) * bump; if (dot(bent, bent) > 0.0) normal = normalize(bent);
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += tint.rgb * feel.z * power + vec3(1.0, 0.55, 0.3) * flash * (0.25 + 0.75 * bumps.b);')
      .replace('#include <aomap_fragment>', `
        float shut = open * open; reflectedLight.indirectDiffuse *= shut; reflectedLight.indirectSpecular *= mix(shut, 1.0, 0.15);
        reflectedLight.directDiffuse *= 0.35 + 0.65 * open; reflectedLight.directSpecular *= smoothstep(0.1, 0.55, open);`);
  };
  material.customProgramCacheKey = () => 'machine';
  return Object.assign(material, { uniforms });
}
