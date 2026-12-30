import {
  AddEquation, CustomBlending, DepthTexture, HalfFloatType, LinearMipmapLinearFilter, Matrix3, Matrix4, MathUtils, Mesh, NoBlending, OneMinusSrcAlphaFactor,
  OrthographicCamera, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { createRest } from '../lib/slowly.js';

const AT_ONCE = Math.max(2, Math.floor(((navigator.hardwareConcurrency || 4) - 1) / 2)); // materials prepared at the same time: about half of what the browser has threads for

/**
 * Takes pictures the way a camera does. The scene is first drawn as plain light, with its full
 * range, and then developed: a film curve, a faint glow round bright spots, darker corners and
 * a little grain.
 *
 * While things move, draw() makes one quick picture, with no more than film.pixels in it. Once
 * nothing moves, step() draws the view again and again with all the pixels there are, each time
 * shifted by a fraction of a pixel and seen from another spot on the lens, and averages the light.
 * Edges and fine lines come out smooth, and whatever is not at the sharp distance goes softly
 * out of focus. count: how many pictures are averaged. before(k, count): called ahead of the k-th.
 *
 * Extras for moving pictures. flare: bright lamps draw a long, thin line across the picture, as
 * the lenses for wide films do; look.flare is how much. spins: how many wheels may be blurred by
 * their turning, with spin(). defocus: what lies nearer or further than film.sharp is softened in
 * the quick picture too, for a lens that is open film.wide metres.
 */
export function createFilm(renderer, { count, before = null, flare = false, spins = 0, defocus = false }) {
  const quickly = { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, samples: 4, ...NO_DEPTH };
  const quick = new WebGLRenderTarget(1, 1, defocus ? { ...quickly, resolveDepthBuffer: true, depthTexture: new DepthTexture(1, 1) } : quickly);
  const sensor = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const sum = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const haze = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const size = new Vector2();
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new PlaneGeometry(2, 2);
  const common = { vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false, depthWrite: false };
  const add = new Mesh(geometry, new ShaderMaterial({
    ...common,
    uniforms: { picture: { value: sensor.texture }, share: { value: 1 } },
    fragmentShader: 'uniform sampler2D picture; uniform float share; varying vec2 at; void main() { gl_FragColor = vec4(min(textureLod(picture, at, 0.0).rgb, 6.0), share); }', // the limit keeps the edges of bright spots smooth
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    toneMapped: false,
  }));
  // The flare is worked out in two steps, both on small pictures that are sharper up and down than across.
  const streaks = flare ? [0, 1].map(() => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })) : null;
  const streak = flare && [[quick.texture, GATHER], [streaks[0].texture, STREAK]].map(([picture, fragmentShader]) => (
    new Mesh(geometry, new ShaderMaterial({ ...common, uniforms: { picture: { value: picture } }, fragmentShader, blending: NoBlending, toneMapped: false }))
  ));
  // What is out of focus is softened in two steps, on pictures half the size: how far each spot spreads, then the spreading.
  const soften = defocus ? [true, false].map((mips) => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, ...(mips && { minFilter: LinearMipmapLinearFilter, generateMipmaps: true }) })) : null;
  const lens = { depths: { value: quick.depthTexture }, lens: { value: new Vector4(0.05, 120, 5, 0) }, reach: { value: new Vector2() } };
  const softer = defocus && [[quick.texture, COARSE], [soften[0].texture, SOFTEN]].map(([picture, fragmentShader]) => (
    new Mesh(geometry, new ShaderMaterial({ ...common, uniforms: { picture: { value: picture }, ...lens }, fragmentShader, blending: NoBlending, toneMapped: false }))
  ));
  const wheels = Array.from({ length: spins }, () => ({ into: new Matrix3(), back: new Matrix3() }));
  const extras = {
    ...(flare && { streaks: { value: streaks[1].texture }, flare: { value: 1 } }),
    ...(defocus && { softened: { value: soften[1].texture }, ...lens }),
    ...(spins && { spinInto: { value: wheels.map((wheel) => wheel.into) }, spinBack: { value: wheels.map((wheel) => wheel.back) }, spinBy: { value: wheels.map(() => 0) } }),
  };
  const spread = new Mesh(geometry, new ShaderMaterial({ ...common, uniforms: { quick: { value: quick.texture } }, fragmentShader: SPREAD, blending: NoBlending, toneMapped: false }));
  const develop = new Mesh(geometry, new ShaderMaterial({
    ...common,
    uniforms: { quick: { value: quick.texture }, still: { value: sum.texture }, haze: { value: haze.texture }, sharp: { value: 0 }, exposure: { value: 1 }, glow: { value: 0.05 }, corners: { value: 0.3 }, grain: { value: 1 }, plain: { value: 0 }, pale: { value: 0 }, lift: { value: 0 }, balance: { value: new Vector3(1, 1, 1) }, ...extras },
    defines: { ...(flare && { FLARE: 1 }), ...(spins && { SPINS: spins }), ...(defocus && { DEFOCUS: 1 }) },
    fragmentShader: DEVELOP,
    blending: NoBlending,
    toneMapped: false,
  }));
  /** open: how wide the lens is open, in metres. sharp: the distance at which it is sharp. */
  const film = { open: 0, wide: 0, sharp: 5, pixels: Infinity, look: develop.material.uniforms, prepare, warm, draw, step, restart, spin, get busy() { return done < count; } };
  const own = [develop, spread, add, ...(streak || []), ...(softer || [])]; // the film's own materials, until they are compiled
  const asked = new WeakSet(); // the materials that three.js knows all about, see ask()
  const seen = new Matrix4();
  let done = count;
  let little = null;

  function fit() {
    renderer.getDrawingBufferSize(size);
    const share = Math.min(1, Math.sqrt(film.pixels / (size.x * size.y)));
    quick.setSize(Math.round(size.x * share), Math.round(size.y * share)); // does nothing if it has that size already
    haze.setSize(Math.max(1, quick.width >> 3), Math.max(1, quick.height >> 3));
    for (const target of soften ?? []) target.setSize(Math.max(1, quick.width >> 1), Math.max(1, quick.height >> 1));
    for (const target of streaks ?? []) target.setSize(Math.max(1, quick.width >> 4), Math.max(1, quick.height >> 2));
    sensor.setSize(size.x, size.y);
    sum.setSize(size.x, size.y);
  }

  function expose(target, scene, camera) {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  }

  /** sharp: how much of the still picture to show in place of the quick one, 0 to 1. */
  function print(sharp) {
    develop.material.uniforms.sharp.value = sharp;
    renderer.setRenderTarget(null);
    renderer.render(develop, flat);
  }

  /**
   * Compiles the materials ahead of the first picture. Resolves once they are ready. A few at a
   * time: all at once they would take every thread that the browser has for this, and the page
   * itself, which needs one now and then, would stand still. into: the scene that scene is to go
   * into, for its lights, when scene is a group not yet in it. onProgress(share): how far it has got.
   */
  async function prepare(scene, camera, into = scene, onProgress = null) {
    const rest = createRest();
    const [first, more] = [[], []]; // one thing of each material, and all the others, which hardly ever need anything else
    const known = new Set();
    scene.traverse((node) => {
      if (!node.material) return;
      (known.has(node.material) ? more : first).push([node, camera, into, quick]);
      known.add(node.material);
    });
    for (const mesh of own.splice(0)) first.push([mesh, flat, mesh, mesh === develop ? null : quick]);
    const jobs = [...first, ...more];
    let begun = 0;
    for (;;) {
      const going = await ask(rest);
      onProgress?.(Math.min(1, Math.max(0, begun - going) / first.length));
      if (begun < jobs.length && going < AT_ONCE) compile(...jobs[begun++]);
      else if (going) await new Promise((done) => setTimeout(done, 10));
      else break;
    }
  }

  /** Compiles what one thing in a scene is made of. target: where it will be drawn, which its material depends on. */
  function compile(node, camera, into, target) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.compile({ traverse: (visit) => visit(node), traverseVisible: (visit) => node.visible && visit(node) }, camera, into);
    renderer.setRenderTarget(before);
  }

  /**
   * How many materials are still being compiled. three.js asks the graphics chip about each one when it
   * is first drawn, and waits for every answer. All of them in one frame would be noticed, so they are
   * asked one by one here, as soon as they are ready.
   */
  async function ask(rest) {
    let going = 0;
    for (const program of [...renderer.info.programs]) {
      if (asked.has(program)) continue;
      if (!program.isReady()) {
        going++;
        continue;
      }
      asked.add(program);
      program.getUniforms();
      program.getAttributes();
      await rest();
    }
    return going;
  }

  /** A small picture that nobody sees, so that the graphics chip has set itself up for what is in
   * it. It has a target of its own, made like quick, so that quick keeps its size. */
  function warm(scene, camera) {
    little ??= new WebGLRenderTarget(64, 40, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, samples: 4, ...NO_DEPTH });
    expose(little, scene, camera);
    if (softer) for (const i of [0, 1]) expose(soften[i], softer[i], flat);
    renderer.setRenderTarget(null);
  }

  /** One picture, while things move. paint(target) draws it instead, for a picture made of several scenes. */
  function draw(scene, camera, paint = null) {
    fit();
    if (paint) paint(quick);
    else expose(quick, scene, camera);
    if (softer) defocused(camera);
    expose(haze, spread, flat);
    if (streak) for (const i of [0, 1]) expose(streaks[i], streak[i], flat);
    print(0);
  }

  /** Softens what is out of focus in the quick picture. */
  function defocused(camera) {
    const { value } = lens.lens;
    // How far a spot at no end of distance spreads, in parts of the most that is allowed
    const spreads = film.wide / 2 / film.sharp / Math.tan(MathUtils.degToRad(camera.fov / 2)) / 2 / MOST;
    value.set(camera.near, camera.far, film.sharp, spreads);
    if (spreads < 0.02) return;
    lens.reach.value.set((MOST * quick.height) / quick.width, MOST);
    for (const i of [0, 1]) expose(soften[i], softer[i], flat);
  }

  /**
   * Blurs a wheel round its axle. by: how far it turns while the shutter is open, in radians; 0 is
   * not at all. face: the middle of its outside, right and up: from there to its edge, all in the
   * world. camera: as it will be for the picture.
   */
  function spin(i, by, face, right, up, camera) {
    extras.spinBy.value[i] = by;
    if (!by) return;
    const { back, into } = wheels[i];
    const m = seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    // Across the picture, up it, and how far away: each for a step to the right, a step up, and the middle
    const row = (k, { x, y, z }, w) => m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12] * w;
    const rows = [right, up, face].map((way, j) => [0, 1, 3].map((k) => row(k, way, j === 2 ? 1 : 0)));
    if (rows[2][2] < 0.2) extras.spinBy.value[i] = 0; // beside or behind the camera
    const [a, b, c] = rows.map(([x, y, w]) => [(x + w) / 2, (y + w) / 2, w]);
    back.set(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]);
    into.copy(back).invert();
  }

  function restart() {
    done = 0;
  }

  /** One more picture of a view that stands still, averaged with the ones before. Comes after draw(). */
  function step(scene, camera) {
    before?.(done, count);
    const back = shift(camera, done);
    expose(sensor, scene, camera);
    back();
    add.material.uniforms.share.value = 1 / (done + 1);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(sum);
    renderer.render(add, flat);
    renderer.autoClear = autoClear;
    done++;
    print(Math.min(1, done / 4)); // the first ones still have rough edges
  }

  /** Moves the picture by a fraction of a pixel, and the camera across its lens. */
  function shift(camera, k) {
    const m = camera.projectionMatrix.elements;
    const kept = [m[8], m[9]];
    const place = camera.position.clone();
    const [x, y] = k ? [halton(k, 2) - 0.5, halton(k, 3) - 0.5] : [0, 0];
    m[8] += (2 * x) / size.x;
    m[9] += (2 * y) / size.y;
    // Spots spread evenly over a round lens. What is at the sharp distance stays where it is.
    const away = Math.sqrt((k + 0.5) / count) * film.open * 0.5;
    const turn = k * 2.399963;
    const [across, up] = [away * Math.cos(turn), away * Math.sin(turn)];
    camera.position.add(new Vector3(across, up, 0).applyQuaternion(camera.quaternion));
    m[8] -= (m[0] * across) / film.sharp;
    m[9] -= (m[5] * up) / film.sharp;
    camera.updateMatrixWorld();
    return () => {
      [m[8], m[9]] = kept;
      camera.position.copy(place);
      camera.updateMatrixWorld();
    };
  }

  return film;
}

const NO_DEPTH = { resolveDepthBuffer: false, storeMultisampledDepthBuffer: false }; // nobody needs it once the picture is drawn, and copying it takes time
const MOST = 0.022; // how far a spot out of focus spreads at most, in parts of the picture's height

// How far each spot spreads, from -1 to 1 in parts of the most: below 0 for what is nearer than the sharp distance.
const SPREADS = `
  uniform highp sampler2D depths; uniform vec4 lens; uniform vec2 reach;
  float spreads(vec2 at) {
    float deep = textureLod(depths, at, 0.0).r;
    float away = lens.x * lens.y / (lens.y - deep * (lens.y - lens.x));
    return clamp(lens.w * (1.0 - lens.z / away), -1.0, 1.0);
  }`;
const COARSE = `
  uniform sampler2D picture; varying vec2 at;
  ${SPREADS}
  void main() {
    gl_FragColor = vec4(clamp(textureLod(picture, at, 1.0).rgb, 0.0, 16.0), spreads(at));
  }`;
// Every spot gathers the light of the discs that reach it. Its own share says how much of this picture to show.
const SOFTEN = `
  uniform sampler2D picture; uniform vec2 reach; varying vec2 at;
  void main() {
    vec4 own = textureLod(picture, at, 0.0);
    float mine = abs(own.a), nearer = 0.0;
    vec4 sum = vec4(own.rgb, 1.0);
    // It looks no further than the discs round here are big, so that small ones come out round as well
    float far = clamp(1.3 * max(mine, abs(textureLod(picture, at, 3.0).a)), 0.12, 1.0);
    float level = max(0.0, log2(0.28 * far * reach.y * float(textureSize(picture, 0).y)));
    for (int i = 0; i < 40; i++) {
      float out0 = far * sqrt((float(i) + 0.5) / 40.0), turn = float(i) * 2.399963;
      vec4 spot = textureLod(picture, at + out0 * reach * vec2(cos(turn), sin(turn)), level);
      float size = abs(spot.a);
      if (spot.a > own.a) size = min(size, mine); // what lies behind doesn't spread over what is in front
      float here = smoothstep(out0 - 0.12 * far, out0 + 0.12 * far, size);
      sum += vec4(spot.rgb, 1.0) * here;
      if (spot.a < 0.0) nearer += here;
    }
    gl_FragColor = vec4(sum.rgb / sum.a, clamp(nearer / 12.0, 0.0, 1.0));
  }`;

// A small picture, smooth between its pixels.
const SOFT = `
  vec3 soft(sampler2D map, int level) {
    vec2 size = vec2(textureSize(map, level));
    vec2 place = at * size - 0.5;
    vec2 f = fract(place), g = 1.0 - f;
    vec2 a = g * g * g / 6.0, d = f * f * f / 6.0;
    vec2 b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), c = 1.0 - a - b - d;
    vec2 low = a + b, high = c + d;
    vec4 spots = (floor(place).xyxy + vec4(b / low - 0.5, d / high + 1.5)) / size.xyxy;
    float l = float(level);
    return low.y * (low.x * textureLod(map, spots.xy, l).rgb + high.x * textureLod(map, spots.zy, l).rgb)
      + high.y * (low.x * textureLod(map, spots.xw, l).rgb + high.x * textureLod(map, spots.zw, l).rgb);
  }`;

// The light that spreads round everything, an eighth of the size of the quick picture.
const SPREAD = `
  uniform sampler2D quick; varying vec2 at;
  ${SOFT}
  void main() {
    gl_FragColor = vec4(0.3 * textureLod(quick, at, 3.0).rgb + 0.3 * soft(quick, 5) + 0.4 * soft(quick, 7), 1.0);
  }`;

// The flare: first what is brighter than white, gathered over 16 pixels across and 4 down...
const GATHER = `
  uniform sampler2D picture; varying vec2 at;
  void main() {
    vec2 one = 1.0 / vec2(textureSize(picture, 0));
    vec3 light = vec3(0.0);
    for (int i = 0; i < 4; i++) light += clamp(textureLod(picture, at + vec2((float(i) - 1.5) * 4.0 * one.x, 0.0), 2.0).rgb - 1.6, 0.0, 24.0);
    gl_FragColor = vec4(light / 4.0, 1.0);
  }`;

// ...then drawn out to both sides, bluer the further it goes.
const STREAK = `
  uniform sampler2D picture; varying vec2 at;
  void main() {
    float one = 1.0 / float(textureSize(picture, 0).x);
    vec3 light = vec3(0.0);
    for (int i = -20; i <= 20; i++) {
      float out0 = abs(float(i)) / 20.0;
      light += textureLod(picture, at + vec2(float(i) * 1.5 * one, 0.0), 0.0).rgb * pow(max(0.0, 1.0 - out0), 2.5) * mix(vec3(0.8, 0.9, 1.0), vec3(0.25, 0.5, 1.0), sqrt(out0));
    }
    gl_FragColor = vec4(light / 20.0, 1.0);
  }`;

const DEVELOP = `
  uniform sampler2D quick, still, haze; uniform float sharp, exposure, glow, corners, grain, plain, pale, lift; uniform vec3 balance; varying vec2 at;
  // The film: true in the middle, a little darker in the shadows, and rolling off gently towards
  // white. This is the curve that the makers of Gran Turismo published for their cars.
  // lift brings up the shadows, as a phone does in a dark room with bright windows.
  vec3 film(vec3 x) {
    vec3 shadows = 0.22 * pow(x / 0.22, vec3(mix(1.33, 0.88, lift)));
    vec3 lights = 1.0 - 0.468 * exp((0.532 - x) / 0.468);
    return mix(mix(shadows, x, smoothstep(0.0, 0.22, x)), lights, step(0.532, x));
  }
  // A softer curve with paler lights, the one that three.js calls ACES.
  vec3 paler(vec3 x) {
    x = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * x / 0.6;
    x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
    return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * x, 0.0, 1.0);
  }
  ${SOFT}
  #ifdef FLARE
    uniform sampler2D streaks; uniform float flare;
  #endif
  #ifdef DEFOCUS
    uniform sampler2D softened;
    ${SPREADS}
  #endif
  #ifdef SPINS
    uniform mat3 spinInto[SPINS], spinBack[SPINS]; uniform float spinBy[SPINS];
    // Inside a turning wheel, the picture is averaged round its axle.
    vec3 spun(vec3 light) {
      for (int i = 0; i < SPINS; i++) {
        if (spinBy[i] <= 0.0) continue;
        vec3 place = spinInto[i] * vec3(at, 1.0);
        vec2 on = place.xy / place.z;
        float edge = dot(on, on);
        if (edge >= 1.0) continue;
        float offset = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0);
        for (int k = 0; k < 20; k++) {
          float turn = ((float(k) + offset) / 20.0 - 0.5) * spinBy[i];
          vec3 from = spinBack[i] * vec3(mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * on, 1.0);
          sum += textureLod(quick, from.xy / from.z, 0.0).rgb;
        }
        light = mix(sum / 20.0, light, smoothstep(0.9, 1.0, edge));
      }
      return light;
    }
  #endif
  void main() {
    vec3 light = mix(textureLod(quick, at, 0.0).rgb, textureLod(still, at, 0.0).rgb, sharp);
    #ifdef SPINS
      light = spun(light);
    #endif
    #ifdef DEFOCUS
      if (lens.w >= 0.02) {
        vec4 softer = textureLod(softened, at, 0.0);
        light = mix(light, softer.rgb, max(softer.a, smoothstep(0.03, 0.13, abs(spreads(at)))));
      }
    #endif
    vec3 print = light; // plain: something that has been developed already, such as a photo, shown as it is
    light = mix(light, soft(haze, 0), glow);
    #ifdef FLARE
      light += flare * textureLod(streaks, at, 0.0).rgb;
    #endif
    vec2 size = vec2(textureSize(quick, 0));
    vec2 off = (at - 0.5) * size / length(size) * 2.0;
    light *= 1.0 - corners * dot(off, off);
    gl_FragColor = vec4(mix(mix(film(light * exposure * balance), paler(light * exposure * balance), pale), print, plain), 1.0);
    #include <colorspace_fragment>
    vec3 p = fract(gl_FragCoord.xyx * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    float noise = fract((p.x + p.y) * p.z) + fract((p.x + p.z) * p.y) - 1.0;
    float middle = dot(gl_FragColor.rgb, vec3(0.333));
    gl_FragColor.rgb += noise * grain * (0.008 + 0.02 * middle * (1.0 - middle));
  }`;

/** The k-th number of the Halton sequence in a base: points spread evenly over 0 to 1, in any number. */
function halton(k, base) {
  let result = 0;
  for (let f = 1 / base, n = k; n > 0; n = Math.floor(n / base), f /= base) result += f * (n % base);
  return result;
}
