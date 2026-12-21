import { LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType, WebGLRenderTarget } from 'three';

// The plating that covers every building: panels, vents, ribs, hatches, pipes and rows of windows,
// drawn once by the graphics chip as a tile that repeats without a seam.
// Red and green: which way the surface faces. Blue: how deep in a corner it is. Alpha: windows.

const SIZE = 1024;

const HEIGHTS = `
  varying vec2 at;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    // Cuts the square in two again and again, until the piece that this point is on is small enough.
    vec2 low = vec2(0.0), high = vec2(1.0); float id = 1.0, deep = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 size = high - low;
      float draw = hash(vec2(id * 1.37, float(i) * 7.1 + 0.3));
      if (max(size.x, size.y) < 0.045 || (i > 3 && draw < 0.27)) break;
      bool across = size.x * (0.75 + 0.5 * hash(vec2(id, 3.7))) > size.y;
      float cut = 0.3 + 0.4 * floor(hash(vec2(id, 9.1)) * 5.0) / 4.0;
      float line = across ? low.x + size.x * cut : low.y + size.y * cut;
      bool second = across ? at.x > line : at.y > line;
      if (across) { if (second) low.x = line; else high.x = line; } else { if (second) low.y = line; else high.y = line; }
      id = id * 2.0 + (second ? 1.0 : 0.0) + 0.17;
      if (i == 2) deep = hash(vec2(id, 5.3)) * 0.3;
    }
    vec2 size = high - low, p = (at - low) / size, m = (at - low) * 16.0, whole = size * 16.0; // metres on a tile of 16 m
    float rim = min(min(m.x, whole.x - m.x), min(m.y, whole.y - m.y));
    float a = hash(vec2(id, 21.0)), b = hash(vec2(id, 22.0)), c = hash(vec2(id, 23.0));
    bool wide = whole.x > whole.y;
    float along = wide ? m.x : m.y, aside = wide ? p.y : p.x, narrow = min(whole.x, whole.y);
    float height = 0.35 + 0.3 * b + deep, window = 0.0;
    if (a < 0.16) { // ribs in a recess
      height = 0.12 + deep + 0.34 * smoothstep(0.32, 0.4, abs(fract(along / 0.55) - 0.5)) * smoothstep(0.02, 0.1, aside) * smoothstep(0.98, 0.9, aside);
    } else if (a < 0.28 && narrow < 3.0) { // slats
      float s = fract((wide ? m.y : m.x) / 0.26); height = 0.1 + deep + 0.34 * s;
    } else if (a < 0.42 && narrow > 0.7) { // windows, in rows
      vec2 grid = vec2(0.85, 0.62), cell = fract((m - 0.2) / grid);
      vec2 inner = smoothstep(vec2(0.16, 0.22), vec2(0.2, 0.28), cell) * smoothstep(vec2(0.84, 0.78), vec2(0.8, 0.72), cell);
      float in2 = step(0.2, rim) * inner.x * inner.y; height -= 0.16 * in2; window = in2;
    } else if (a < 0.52) { // pipes side by side
      float n = max(2.0, floor(narrow / 0.42)); float u = fract(aside * n) * 2.0 - 1.0;
      height = 0.14 + deep + 0.42 * sqrt(max(0.0, 1.0 - u * u)) * (0.86 + 0.14 * step(0.08, abs(fract(along / 1.7) - 0.5)));
    } else if (a < 0.62 && narrow > 1.0) { // a round hatch
      float r = length(m - whole * 0.5) / (narrow * 0.36);
      height += 0.1 * smoothstep(1.0, 0.96, r) - 0.12 * smoothstep(0.86, 0.82, r) + 0.14 * smoothstep(0.5, 0.46, r);
    } else if (a < 0.8 && narrow > 0.8) { // a plate with a smaller one on it
      height += 0.13 * smoothstep(0.24, 0.27, rim) * step(0.4, c);
      vec2 bolt = abs(fract(m / 0.62) - 0.5) * 0.62; height += 0.05 * smoothstep(0.05, 0.035, length(bolt)) * step(rim, 0.2) * step(0.06, rim);
    }
    height *= smoothstep(0.0, 0.055, rim);
    gl_FragColor = vec4(height, window, 0.0, 1.0);
  }`;

const FACING = `
  uniform sampler2D heights; varying vec2 at;
  void main() {
    float t = 1.0 / ${SIZE.toFixed(1)}, own = texture2D(heights, at).r;
    vec2 slope = vec2(texture2D(heights, at + vec2(t, 0)).r - texture2D(heights, at - vec2(t, 0)).r, texture2D(heights, at + vec2(0, t)).r - texture2D(heights, at - vec2(0, t)).r);
    float around = 0.0;
    for (int i = 0; i < 12; i++) { float w = float(i) * 0.5236, r = (i % 2 == 0 ? 5.0 : 11.0) * t; around += texture2D(heights, at + vec2(cos(w), sin(w)) * r).r / 12.0; }
    vec3 n = normalize(vec3(-slope * 3.2, 1.0));
    gl_FragColor = vec4(n.xy * 0.5 + 0.5, clamp(0.72 + (own - around) * 1.7, 0.0, 1.0), texture2D(heights, at).g);
  }`;

export function drawHull(renderer) {
  const options = { format: RGBAFormat, type: UnsignedByteType, colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, depthBuffer: false };
  const rough = new WebGLRenderTarget(SIZE, SIZE, { ...options, minFilter: LinearFilter });
  const target = new WebGLRenderTarget(SIZE, SIZE, { ...options, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new PlaneGeometry(2, 2);
  const vertexShader = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const kept = renderer.getRenderTarget();
  for (const [into, fragmentShader] of [[rough, HEIGHTS], [target, FACING]]) {
    const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms: { heights: { value: rough.texture } }, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });
    if (into === rough) material.uniforms.heights.value = null;
    renderer.setRenderTarget(into);
    renderer.render(new Mesh(plane, material), camera);
    material.dispose();
  }
  renderer.setRenderTarget(kept);
  rough.dispose();
  plane.dispose();
  return target.texture;
}
