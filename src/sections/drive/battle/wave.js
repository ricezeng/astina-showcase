import { DepthTexture, HalfFloatType, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, ShaderMaterial, UnsignedIntType, Vector3, WebGLRenderTarget } from 'three';

// One world gives way to another: a wall of light spreads from a place, and behind it everything
// is different. Both worlds are drawn, and each point of the picture shows the one it is in.

const WAVE = `
  uniform sampler2D oldLight, newLight, oldDepth, newDepth; uniform mat4 oldBack, newBack; uniform vec3 oldEye, newEye, oldMiddle, newMiddle, tint;
  uniform float reach, clock; varying vec2 at;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  /** Where a point of the picture is, seen from the middle of the wave, and in w how far the wave has to get for it. */
  vec4 placed(sampler2D depth, mat4 back, vec3 eye, vec3 middle) {
    float d = textureLod(depth, at, 0.0).r;
    vec4 p = back * vec4(at * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); p.xyz /= p.w;
    vec3 off = p.xyz - middle;
    if (d < 1.0 && length(off) < 1500.0) return vec4(off, length(off.xz));
    // The sky opens from above.
    vec3 way = normalize(p.xyz - eye);
    return vec4(way * 1500.0, mix(1500.0, 40.0, pow(clamp(way.y, 0.0, 1.0), 0.4)));
  }
  void main() {
    vec4 a = placed(oldDepth, oldBack, oldEye, oldMiddle), b = placed(newDepth, newBack, newEye, newMiddle);
    float rough = (noise(b.xyz * 0.35 + clock) - 0.5) * (0.6 + reach * 0.05);
    bool fresh = b.w + rough < reach || a.w + rough < reach;
    vec4 here = b.w + rough < reach ? b : a;
    vec3 light = fresh ? textureLod(newLight, at, 0.0).rgb : textureLod(oldLight, at, 0.0).rgb;
    float off = reach - here.w - rough, wide = 0.35 + reach * 0.022;
    // The edge, and what it leaves behind: lines of light on every surface that fade away.
    vec3 lines = abs(fract(here.xyz / 2.4 + 0.5) - 0.5) * 2.4;
    float web = exp(-min(lines.x, min(lines.y, lines.z)) * 26.0) * step(length(here.xyz), 1400.0) * smoothstep(3.0, 6.0, here.w); // not on the robot itself
    float after = step(0.0, off) * exp(-off / (3.0 + reach * 0.16));
    light *= 1.0 - 0.6 * after;
    light += tint * (3.4 * exp(-abs(off) / wide) + web * 2.4 * after * (0.4 + 0.6 * noise(here.xyz * 1.7 - clock * 3.0)));
    gl_FragColor = vec4(light, 1.0);
  }`;

export function createWave(renderer) {
  let worlds = null;
  const uniforms = Object.fromEntries(['oldLight', 'newLight', 'oldDepth', 'newDepth'].map((name) => [name, { value: null }]));
  Object.assign(uniforms, {
    oldBack: { value: null }, newBack: { value: null }, oldEye: { value: new Vector3() }, newEye: { value: new Vector3() },
    oldMiddle: { value: new Vector3() }, newMiddle: { value: new Vector3() }, reach: { value: 0 }, clock: { value: 0 }, tint: { value: new Vector3(0.62, 1.25, 0.5) },
  });
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sheet = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: WAVE, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
  }));

  function fit({ width, height }) {
    worlds ??= ['old', 'new'].map((name) => {
      const target = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(width, height, UnsignedIntType) });
      uniforms[`${name}Light`].value = target.texture;
      uniforms[`${name}Depth`].value = target.depthTexture;
      return target;
    });
    for (const target of worlds) target.setSize(width, height);
  }

  /**
   * Draws both worlds into target. before and after: { scene, camera, middle }, where middle is the place
   * that the wave spreads from. reach: how far it has got, metres.
   */
  function paint(target, before, after, reach, clock) {
    fit(target);
    [before, after].forEach(({ scene, camera, middle }, i) => {
      renderer.setRenderTarget(worlds[i]);
      renderer.render(scene, camera);
      const name = i ? 'new' : 'old';
      uniforms[`${name}Back`].value = camera.projectionMatrixInverse.clone().premultiply(camera.matrixWorld);
      uniforms[`${name}Eye`].value.copy(camera.position);
      uniforms[`${name}Middle`].value.copy(middle);
    });
    uniforms.reach.value = reach;
    uniforms.clock.value = clock;
    renderer.setRenderTarget(target);
    renderer.render(sheet, flat);
  }

  /** Everything ready ahead of the first time, so that it doesn't stall. */
  function prepare(target, before, after) {
    paint(target, before, after, 0, 0);
  }

  /** Gives the memory back once it is over. */
  function dispose() {
    for (const target of worlds ?? []) {
      target.depthTexture.dispose();
      target.dispose();
    }
    worlds = null;
  }
  return { paint, prepare, dispose };
}
