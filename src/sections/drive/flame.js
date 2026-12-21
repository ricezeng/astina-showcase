import { AdditiveBlending, BoxGeometry, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';

// A jet of fire, worked out through its depth, so it looks right from the side and from straight
// behind. Its own space: it comes out at the origin and blows along +z. Metres.

const WIDE = 4.6; // half the width of the space it fills, compared with its mouth

/**
 * core and tail: colours of the hottest and the coolest part. rings: how clearly the jet shows its bright knots.
 * floor: the ground, as a plane in the flame's own space (its normal and distance), where the fire ends.
 */
export function createFlame({ core = '0.55, 0.72, 1.35', heart = '1.6, 0.95, 0.42', tail = '1.25, 0.3, 0.045', rings = 1, steps = 24, floor = new Vector4(0, 1, 0, 1000) } = {}) {
  const uniforms = {
    size: { value: new Vector3(0.05, 1, 0) }, // width at the mouth, length, strength
    time: { value: 0 },
    eye: { value: new Vector3() },
    look: { value: new Vector3(0, 0, rings) }, // seed, how torn it is, rings
    ground: { value: floor },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform vec3 size; varying vec3 vAt;
      void main() {
        vAt = vec3(position.xy * size.x * ${(2 * WIDE).toFixed(3)}, (position.z + 0.5) * size.y * 1.05);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 size, eye, look; uniform vec4 ground; uniform float time; varying vec3 vAt;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 way = normalize(vAt - eye);
        vec3 most = vec3(vec2(${WIDE.toFixed(3)}) * size.x, size.y * 1.05);
        vec3 a = (vec3(-most.xy, 0.0) - eye) / way, b = (most - eye) / way;
        vec3 near = min(a, b), far = max(a, b);
        float from = max(0.0, max(near.x, max(near.y, near.z))), to = min(far.x, min(far.y, far.z));
        float down = dot(ground.xyz, way);
        if (down < 0.0) to = min(to, -(dot(ground.xyz, eye) + ground.w) / down);
        if (to <= from) discard;
        float stride = (to - from) / ${steps.toFixed(1)};
        float at = from + stride * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 light = vec3(0.0);
        for (int i = 0; i < ${steps}; i++) {
          vec3 p = eye + way * at; at += stride;
          float s = p.z / size.y;
          // It widens a little, then thins out, torn about by the air more and more.
          float torn = look.y * s;
          vec3 q = vec3(p.xy / size.x * 0.55, p.z / size.x * 0.34 - time * 24.0) + look.x;
          vec2 off = (vec2(noise(q), noise(q + 19.7)) - 0.5) * size.x * (0.4 + 5.0 * torn);
          float wide = size.x * (0.9 + 3.4 * s * (1.0 - 0.5 * s)) * pow(max(0.0, 1.0 - s), 0.5);
          float r = length(p.xy + off) / max(wide, 0.0001);
          float ragged = noise(q * 1.9 + 7.3);
          float body = smoothstep(1.0, 0.15, r + torn * (ragged - 0.35)) * smoothstep(1.0, 0.75, s);
          float inner = smoothstep(0.6, 0.0, length(p.xy) / size.x) * smoothstep(0.62, 0.0, s);
          float knots = pow(0.5 + 0.5 * cos(p.z / size.x * 1.9), 3.0) * exp(-s * 3.2) * look.z;
          vec3 colour = mix(vec3(${tail}), vec3(${heart}), smoothstep(0.15, 0.8, body * (1.1 - s)));
          light += (colour * body * (0.5 + 0.8 * ragged) + vec3(${core}) * inner * (1.3 + 5.0 * knots)) * stride / size.x;
        }
        gl_FragColor = vec4(light * size.z * 0.8, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.frustumCulled = false; // its real size is only known in the shader
  mesh.visible = false;
  mesh.renderOrder = 5;
  mesh.onBeforeRender = (_, __, camera) => mesh.worldToLocal(uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld));

  /** width at the mouth and length in metres, strength 0 to about 1.5, torn 0 to 1. */
  function set({ width, length, strength, torn = 0.5, time }) {
    mesh.visible = strength > 0.01;
    uniforms.size.value.set(width, length, strength);
    uniforms.look.value.y = torn;
    uniforms.time.value = time;
  }
  const reseed = () => (uniforms.look.value.x = Math.random() * 50);
  reseed();
  return { mesh, set, reseed };
}
