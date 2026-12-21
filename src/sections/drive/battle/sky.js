import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { AIR, THROUGH } from './air.js';

// The sky over the battlefield: a photographed dusk with its full range of light, darkened, with
// a broken moon behind the clouds. It also lights everything below.

const STRENGTH = 0.125; // the photo was exposed for its clouds

/** view and gain: the two pictures of the sky, range: how many stops the second one spans, low: the lowest angle in them, degrees. */
export function createSky({ view, gain }, { range, low }) {
  const uniforms = { ...AIR, view: { value: view }, gain: { value: gain }, moon: { value: new Vector3(-0.72, 0.42, 0.55).normalize() }, bare: { value: 0 } };
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vWay; void main() { vWay = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `
      uniform sampler2D view, gain; uniform vec3 moon; uniform float bare, clock; varying vec3 vWay;
      ${THROUGH}
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
      vec3 photo(vec3 way) {
        float up = degrees(asin(clamp(way.y, -1.0, 1.0)));
        vec2 at = vec2(atan(way.z, way.x) / 6.2831853 + 0.5, (90.0 - up) / ${(90 - low).toFixed(1)});
        return texture2D(view, at).rgb * exp2(texture2D(gain, at).r * ${range.toFixed(3)});
      }
      void main() {
        vec3 way = normalize(vWay);
        vec3 light = photo(vec3(way.x, max(way.y, ${Math.sin((low + 0.5) * Math.PI / 180).toFixed(4)}), way.z));
        // Heavier than it was: deeper clouds, less blue.
        float bright = dot(light, vec3(0.3, 0.6, 0.1));
        light = mix(vec3(bright), light, 1.12) * pow(bright, 0.32) * vec3(1.0, 0.87, 0.74) * ${STRENGTH.toFixed(3)};
        // The moon: lit by the same sun, and pale, as there is sky in front of it.
        vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), moon)), over = cross(moon, across);
        vec2 disc = vec2(dot(way, across), dot(way, over)) / 0.23; float r = length(disc);
        if (dot(way, moon) > 0.0 && r < 1.0) {
          vec3 n = across * disc.x + over * disc.y - moon * sqrt(1.0 - r * r);
          float rock = 0.6 * noise(n * 5.0) + 0.3 * noise(n * 13.0) + 0.15 * noise(n * 31.0);
          float crack = smoothstep(0.03, 0.0, abs(noise(n * 3.1 + 4.0) - 0.5)) * smoothstep(0.35, 0.8, rock);
          float day = smoothstep(-0.05, 0.6, dot(n, sunWay));
          light += (vec3(0.17, 0.145, 0.125) * (0.35 + rock) * day + vec3(0.5, 0.12, 0.03) * crack * 0.5) * smoothstep(1.0, 0.985, r) * smoothstep(0.02, 0.3, way.y);
        }
        float share = pow(airShare(way, 4200.0), 2.4) * (1.0 - bare);
        light = mix(light, airColour(way), share);
        if (bare > 0.5 && way.y < 0.0) light = mix(vec3(0.028, 0.025, 0.023), airColour(way) * 0.5, smoothstep(-0.12, 0.0, way.y)); // for the light it gives: dark ground
        gl_FragColor = vec4(light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 32), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  /** What the sky gives to rough and smooth surfaces. */
  function light(renderer) {
    const generator = new PMREMGenerator(renderer);
    const scene = new Scene();
    const own = new Mesh(new SphereGeometry(10, 48, 32), material);
    own.frustumCulled = false;
    scene.add(own);
    uniforms.bare.value = 1;
    const { texture } = generator.fromScene(scene, 0, 0.1, 100);
    uniforms.bare.value = 0;
    generator.dispose();
    own.geometry.dispose();
    return texture;
  }
  return { mesh, light, uniforms };
}
