import { Vector4 } from 'three';
import { FAR, FAR_SHADE, farLights } from './shade.js';
import { LIGHT } from './sky.js';

// The air over the coast: a haze, thickest down by the sea and thinner higher up, the colour of
// the sky behind whatever it veils, and brighter towards the sun. Far land fades into the sky
// as it does on a clear day. Every material of the world looks through it.

export const AIR = {
  airMap: { value: null }, // the sky round about, blurred: see skyAround in sky.js
  airHow: { value: new Vector4(0.00018, 0.0025, 0.95, 0.3) }, // how thick at sea level (each metre), how it thins with height, the most, the glow towards the sun
  airSun: { value: LIGHT.direction },
  airSunColour: { value: LIGHT.sun },
};

/** GLSL: through(colour, place) puts the air between a place and the eye. Needs cameraPosition. */
export const THROUGH = /* glsl */ `
  uniform sampler2D airMap; uniform vec4 airHow; uniform vec3 airSun, airSunColour;
  vec3 airColour(vec3 way) {
    vec2 at = vec2(atan(way.z, way.x) / 6.2831853 + 0.5, 0.5 - asin(clamp(way.y, -1.0, 1.0)) / 3.1415927);
    float toward = max(0.0, dot(way, airSun));
    return textureLod(airMap, at, 1.0).rgb + airSunColour * airHow.w * (0.25 * pow(toward, 6.0) + 0.6 * pow(toward, 40.0));
  }
  float airShare(vec3 way, float far) {
    float drop = airHow.y * way.y * far;
    float thick = airHow.x * exp(-airHow.y * max(cameraPosition.y, 0.0)) * far * (abs(drop) < 0.001 ? 1.0 : (1.0 - exp(-drop)) / drop);
    return airHow.z * (1.0 - exp(-thick));
  }
  vec3 through(vec3 colour, vec3 place) {
    vec3 way = place - cameraPosition; float far = length(way); way /= far;
    return mix(colour, airColour(way), airShare(way, far));
  }`;

/**
 * Puts the air between a material of three.js and the eye, in place of its fog, and the sun's far
 * shadows on it. Keeps whatever the material already does to its shaders.
 */
export function breathe(material) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, AIR, FAR);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAirPlace;').replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
      vec4 airPlace = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        airPlace = instanceMatrix * airPlace;
      #endif
      vAirPlace = (modelMatrix * airPlace).xyz;`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAirPlace;\n${THROUGH}\n${FAR_SHADE}`)
      .replace('#include <lights_fragment_begin>', farLights('vAirPlace', 'receiveShadow'))
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = through(gl_FragColor.rgb, vAirPlace);');
  };
  material.customProgramCacheKey = () => `air ${key}`;
  return material;
}
