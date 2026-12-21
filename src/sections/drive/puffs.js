import {
  CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils,
} from 'three';

// Smoke, dust, sparks and fire: many soft pictures that face the camera, drawn at once. The
// oldest make room for new ones.

const NUMBERS = 16; // for each puff: place and age, speed and life, size and its growth, turn and fade, colour and glow

/** most: how many at once. */
export function createPuffs(most = 260) {
  const data = new Float32Array(most * NUMBERS);
  const base = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.attributes.position);
  const spots = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage); // place, size
  const looks = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage); // colour, how solid
  const turns = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage); // turn, glow, way of a streak on the screen
  geometry.setAttribute('spot', spots);
  geometry.setAttribute('look', looks);
  geometry.setAttribute('turns', turns);
  const material = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog]),
    vertexShader: `
      attribute vec4 spot, look, turns; varying vec2 vAt; varying vec4 vLook; varying vec2 vKind;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vAt = position.xy * 2.0; vLook = look; vKind = vec2(turns.y, turns.x);
        vec4 mvPosition = viewMatrix * vec4(spot.xyz, 1.0);
        float c = cos(turns.x), s = sin(turns.x);
        mvPosition.xy += mat2(c, s, -s, c) * (position.xy * vec2(1.0 + turns.z, 1.0)) * spot.w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec2 vAt; varying vec4 vLook; varying vec2 vKind;
      #include <common>
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float r = length(vAt);
        float lumps = noise(vAt * 2.3 + vKind.y * 7.0) * 0.6 + noise(vAt * 5.1 - vKind.y * 5.0) * 0.4;
        float solid = smoothstep(1.0, 0.1, r + (lumps - 0.45) * 0.75 * (1.0 - vKind.x * 0.4)) * vLook.a;
        if (solid < 0.004) discard;
        vec3 colour = vLook.rgb * (0.78 + 0.44 * lumps) * (1.0 + vKind.x * 2.6 * smoothstep(0.75, 0.0, r));
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        // Glowing ones add light, the others cover what is behind them.
        gl_FragColor = vec4(gl_FragColor.rgb * solid, solid * (1.0 - vKind.x));
      }`,
    transparent: true,
    depthWrite: false,
    fog: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  geometry.instanceCount = 0;
  let next = 0;
  let used = 0;

  /**
   * at, speed: vectors. life in seconds. size in metres, grow: how much it grows each second.
   * colour: [r, g, b], glow: 0 for smoke, 1 for fire. drag: how quickly the air stops it. lift: how
   * it rises, or falls, in m/s². long: how much longer than wide.
   */
  function add({ at, speed, life = 1, size = 0.4, grow = 1, colour = [1, 1, 1], solid = 0.4, glow = 0, drag = 1.5, lift = 0.3, turn = Math.random() * 6.28, long = 0 }) {
    const i = next * NUMBERS;
    next = (next + 1) % most;
    used = Math.max(used, next || most);
    data.set([at.x, at.y, at.z, 0, speed.x, speed.y, speed.z, life, size, grow, solid, turn, drag, lift, glow, long], i);
    looks.array.set(colour, (i / NUMBERS) * 4);
  }

  function update(seconds) {
    let alive = 0;
    for (let k = 0; k < used; k++) {
      const i = k * NUMBERS;
      const life = data[i + 7];
      const age = (data[i + 3] += seconds);
      const t = age / life;
      if (!life || t >= 1) {
        spots.array[k * 4 + 3] = 0;
        looks.array[k * 4 + 3] = 0;
        continue;
      }
      alive++;
      const slow = Math.exp(-data[i + 12] * seconds);
      data[i + 4] *= slow;
      data[i + 5] = data[i + 5] * slow + data[i + 13] * seconds;
      data[i + 6] *= slow;
      for (let n = 0; n < 3; n++) spots.array[k * 4 + n] = data[i + n] += data[i + 4 + n] * seconds;
      spots.array[k * 4 + 3] = data[i + 8] * (1 + data[i + 9] * age);
      looks.array[k * 4 + 3] = data[i + 10] * Math.min(1, t * 9) * (1 - t) ** 1.4;
      turns.array.set([data[i + 11], data[i + 14], data[i + 15], 0], k * 4);
    }
    geometry.instanceCount = alive ? used : 0;
    mesh.visible = alive > 0;
    spots.needsUpdate = looks.needsUpdate = turns.needsUpdate = alive > 0;
    return alive;
  }

  /** All of them gone at once. */
  function clear() {
    data.fill(0);
    next = used = 0;
    geometry.instanceCount = 0;
    mesh.visible = false;
  }

  return { mesh, add, update, clear };
}
