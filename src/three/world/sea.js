import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { AIR, THROUGH } from './air.js';
import { LIGHT, SKY_COLOUR, skyUniforms } from './sky.js';

// The sea: flat, with small waves drawn in its shading only. It mirrors the sky, more so
// at a glancing angle, and catches the sun. Far out it fades into the haze, as the land does.

export function createSea() {
  const material = new ShaderMaterial({
    uniforms: { ...skyUniforms(), ...AIR, time: { value: 0 }, deep: { value: LIGHT.sea } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorld;
      uniform float time;
      uniform vec3 deep;
      ${SKY_COLOUR}
      ${THROUGH}
      // How one train of waves tilts the surface.
      vec2 wave(vec2 place, vec2 heading, float frequency, float speed, float height) {
        return normalize(heading) * cos(dot(place, normalize(heading)) * frequency + time * speed) * frequency * height;
      }
      void main() {
        vec3 toEye = cameraPosition - vWorld;
        float distance = length(toEye);
        vec3 view = toEye / distance;
        vec2 p = vWorld.xz;
        vec2 tilt = wave(p, vec2(-0.8, 0.35), 0.31, 1.1, 0.22)
          + wave(p, vec2(-0.55, -0.7), 0.53, 1.5, 0.12)
          + wave(p, vec2(-0.97, -0.24), 0.89, 1.9, 0.06)
          + wave(p, vec2(-0.6, 0.8), 1.37, 2.5, 0.04)
          + wave(p, vec2(0.3, -0.9), 2.17, 3.1, 0.024)
          + wave(p, vec2(-0.95, 0.31), 3.31, 3.9, 0.014)
          + wave(p, vec2(-0.2, 0.95), 5.03, 4.7, 0.008);
        // Rougher and calmer patches drift across the water.
        float patches = 0.6 + 0.4 * sin(p.x * 0.011 + p.y * 0.019 + time * 0.07) * sin(p.x * 0.017 - p.y * 0.013 - time * 0.05);
        tilt *= patches / (1.0 + distance * 0.006); // smoother far away, where waves would only shimmer
        vec3 normal = normalize(vec3(-tilt.x, 1.0, -tilt.y));
        float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(normal, view), 0.0), 5.0);
        vec3 mirrored = reflect(-view, normal);
        mirrored.y = abs(mirrored.y);
        vec3 body = deep * (0.7 + 0.6 * max(dot(normal, sunDirection), 0.0));
        // The sun itself is left out of the mirrored sky (it would be thousands of times too bright
        // for the picture) and comes back as a glint whose spread the waves set.
        // Far off, the waves are too small to see but still blur what the sea mirrors: the blurred
        // sky that the air is made from (see air.js) takes over.
        vec3 sky = mix(min(skyColour(mirrored, 0.0), vec3(6.0)), airColour(mirrored), smoothstep(40.0, 700.0, distance));
        vec3 colour = mix(body, sky, fresnel);
        colour += sunColour * pow(max(dot(mirrored, sunDirection), 0.0), 700.0) * 12.0;
        colour = through(colour, vWorld);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), material);
  mesh.name = 'sea';
  mesh.renderOrder = -5;
  return { mesh, update: (seconds) => (material.uniforms.time.value = seconds) };
}
