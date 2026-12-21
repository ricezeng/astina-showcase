import { AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import { randomFrom } from '../../../three/random.js';
import { AIR, THROUGH } from './air.js';

// What moves over the city by itself: columns of smoke from the fires, embers and ash in the
// wind, and the flashes of fighting far away.

const WIND = new Vector3(2.6, 0.5, -1.4); // m/s
const BOX = [70, 34, 70]; // the ash is only there round the eye, metres

/** fires: where smoke rises, as [x, y, z, width, height]. */
export function createWeather(fires, { ash = 700 } = {}) {
  const group = new Group();
  const random = randomFrom(311);

  const plane = new PlaneGeometry(1, 1, 1, 6);
  const columns = new InstancedBufferGeometry();
  columns.index = plane.index;
  columns.setAttribute('position', plane.attributes.position);
  columns.instanceCount = fires.length;
  columns.setAttribute('foot', new InstancedBufferAttribute(new Float32Array(fires.flatMap(([x, y, z], i) => [x, y, z, i * 7.7])), 4));
  columns.setAttribute('size', new InstancedBufferAttribute(new Float32Array(fires.flatMap(([, , , w, h]) => [w, h])), 2));
  const smoke = new Mesh(columns, new ShaderMaterial({
    uniforms: { ...AIR },
    vertexShader: `
      attribute vec4 foot; attribute vec2 size; varying vec2 vAt; varying vec3 vPlace; varying float vSeed;
      void main() {
        vAt = position.xy + vec2(0.0, 0.5); vSeed = foot.w;
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - foot.xyz));
        vPlace = foot.xyz + side * position.x * size.x + vec3(0.0, vAt.y * size.y, 0.0) + vec3(${WIND.x.toFixed(2)}, 0.0, ${WIND.z.toFixed(2)}) * 22.0 * vAt.y * vAt.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vAt; varying vec3 vPlace; varying float vSeed; uniform float clock;
      ${THROUGH}
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float cloud(vec2 p) { return 0.5 * noise(p) + 0.27 * noise(p * 2.1 + 3.0) + 0.15 * noise(p * 4.3 + 7.0) + 0.08 * noise(p * 8.7); }
      void main() {
        float rise = clock * 0.05, y = vAt.y;
        vec2 p = vec2(vAt.x * 3.4, y * 7.5 - rise * 4.0) + vSeed;
        p += (vec2(cloud(p * 0.7 + rise), cloud(p * 0.7 - rise + 5.0)) - 0.5) * 1.3;
        float thick = cloud(p), wide = 0.1 + 0.36 * pow(y, 0.55);
        float body = smoothstep(wide, wide * 0.2, abs(vAt.x) + (thick - 0.5) * 0.3) * smoothstep(0.32, 0.62, thick + 0.25 * (1.0 - y)) * smoothstep(1.0, 0.45, y) * smoothstep(0.0, 0.02, y);
        if (body < 0.004) discard;
        // Lit from the side of the sun, and by the fire below.
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - vPlace));
        float lit = clamp(0.5 + dot(side, sunWay) * vAt.x / wide * 0.9 + (cloud(p + 0.35) - thick) * 2.4, 0.0, 1.0);
        vec3 colour = mix(vec3(0.016, 0.015, 0.016), vec3(0.34, 0.17, 0.085), lit * lit * smoothstep(0.02, 0.4, y));
        colour += vec3(1.9, 0.52, 0.1) * pow(max(0.0, 1.0 - y * 9.0), 2.0) * (0.4 + thick) * (0.8 + 0.2 * sin(clock * 7.0 + vSeed));
        gl_FragColor = vec4(through(colour, vPlace), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor *= body * 0.94;
      }`,
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  }));
  smoke.frustumCulled = false;
  smoke.renderOrder = 1;

  const spots = new Float32Array(ash * 4);
  for (let i = 0; i < spots.length; i++) spots[i] = random();
  const dots = new BufferGeometry();
  dots.setAttribute('position', new BufferAttribute(new Float32Array(ash * 3), 3));
  dots.setAttribute('spot', new BufferAttribute(spots, 4));
  const flakes = new Points(dots, new ShaderMaterial({
    uniforms: { clock: AIR.clock, pixels: { value: 900 } },
    vertexShader: `
      attribute vec4 spot; uniform float clock, pixels; varying vec4 vLook;
      void main() {
        vec3 box = vec3(${BOX.map((n) => n.toFixed(1)).join(', ')}), wind = vec3(${[WIND.x, WIND.y, WIND.z].map((n) => n.toFixed(2)).join(', ')});
        bool ember = spot.w > 0.62;
        vec3 way = spot.xyz * box + wind * clock * (0.6 + 0.8 * spot.w) + vec3(sin(clock * 1.1 + spot.w * 40.0), (ember ? 1.5 : -0.7) * clock + 0.5 * sin(clock * 1.7 + spot.x * 40.0), cos(clock * 0.9 + spot.y * 40.0));
        vec3 place = cameraPosition + mod(way - cameraPosition, box) - box * 0.5;
        vec4 seen = viewMatrix * vec4(place, 1.0);
        gl_Position = projectionMatrix * seen;
        float size = ember ? 0.022 + 0.03 * fract(spot.w * 31.0) : 0.03 + 0.04 * fract(spot.w * 17.0);
        gl_PointSize = clamp(size * pixels / -seen.z, 1.0, 14.0);
        float near = smoothstep(0.6, 2.5, -seen.z) * smoothstep(36.0, 18.0, -seen.z) * smoothstep(0.0, 1.0, size * pixels / -seen.z);
        vLook = ember ? vec4(vec3(3.2, 0.95, 0.2) * (0.6 + 0.6 * sin(clock * 9.0 + spot.x * 90.0)), near) : vec4(vec3(0.06, 0.05, 0.045), near * 0.5);
      }`,
    fragmentShader: `
      varying vec4 vLook;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.3, r) * vLook.a;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vLook.rgb * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  }));
  flakes.frustumCulled = false;
  flakes.renderOrder = 6;
  group.add(smoke, flakes);

  let next = 1.5;
  let flash = 0;
  function update(seconds, pixels) {
    AIR.clock.value = (AIR.clock.value + seconds) % 3600;
    flakes.material.uniforms.pixels.value = pixels;
    next -= seconds;
    if (next < 0) {
      flash = 0.12 + Math.random() * 0.3;
      next = Math.random() < 0.45 ? 0.08 + Math.random() * 0.2 : 2 + Math.random() * 6;
    }
    flash *= Math.exp(-seconds * 7);
    AIR.airHow.value.w = flash;
  }
  return { group, update };
}
