import {
  AddEquation, CustomBlending, HalfFloatType, LinearMipmapLinearFilter, Mesh, NoBlending, OneMinusSrcAlphaFactor,
  OrthographicCamera, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, WebGLRenderTarget,
} from 'three';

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
 */
export function createFilm(renderer, { count, before = null }) {
  const quick = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, samples: 4 });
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
  const spread = new Mesh(geometry, new ShaderMaterial({ ...common, uniforms: { quick: { value: quick.texture } }, fragmentShader: SPREAD, blending: NoBlending, toneMapped: false }));
  const develop = new Mesh(geometry, new ShaderMaterial({
    ...common,
    uniforms: { quick: { value: quick.texture }, still: { value: sum.texture }, haze: { value: haze.texture }, sharp: { value: 0 }, exposure: { value: 1 }, glow: { value: 0.05 }, corners: { value: 0.3 }, grain: { value: 1 }, plain: { value: 0 }, lift: { value: 0 }, balance: { value: new Vector3(1, 1, 1) } },
    fragmentShader: DEVELOP,
    blending: NoBlending,
    toneMapped: false,
  }));
  /** open: how wide the lens is open, in metres. sharp: the distance at which it is sharp. */
  const film = { open: 0, sharp: 5, pixels: Infinity, look: develop.material.uniforms, prepare, draw, step, restart, get busy() { return done < count; } };
  let done = count;

  function fit() {
    renderer.getDrawingBufferSize(size);
    const share = Math.min(1, Math.sqrt(film.pixels / (size.x * size.y)));
    quick.setSize(Math.round(size.x * share), Math.round(size.y * share)); // does nothing if it has that size already
    haze.setSize(Math.max(1, quick.width >> 3), Math.max(1, quick.height >> 3));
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

  /** Compiles the materials ahead of the first picture. Resolves once they are ready. */
  function prepare(scene, camera) {
    renderer.setRenderTarget(quick);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    return ready;
  }

  /** One picture, while things move. */
  function draw(scene, camera) {
    fit();
    expose(quick, scene, camera);
    expose(haze, spread, flat);
    print(0);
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

const DEVELOP = `
  uniform sampler2D quick, still, haze; uniform float sharp, exposure, glow, corners, grain, plain, lift; uniform vec3 balance; varying vec2 at;
  // The film: true in the middle, a little darker in the shadows, and rolling off gently towards
  // white. This is the curve that the makers of Gran Turismo published for their cars.
  // lift brings up the shadows, as a phone does in a dark room with bright windows.
  vec3 film(vec3 x) {
    vec3 shadows = 0.22 * pow(x / 0.22, vec3(mix(1.33, 0.88, lift)));
    vec3 lights = 1.0 - 0.468 * exp((0.532 - x) / 0.468);
    return mix(mix(shadows, x, smoothstep(0.0, 0.22, x)), lights, step(0.532, x));
  }
  ${SOFT}
  void main() {
    vec3 light = mix(textureLod(quick, at, 0.0).rgb, textureLod(still, at, 0.0).rgb, sharp);
    vec3 print = light; // plain: something that has been developed already, such as a photo, shown as it is
    light = mix(light, soft(haze, 0), glow);
    vec2 size = vec2(textureSize(quick, 0));
    vec2 off = (at - 0.5) * size / length(size) * 2.0;
    light *= 1.0 - corners * dot(off, off);
    gl_FragColor = vec4(mix(film(light * exposure * balance), print, plain), 1.0);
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
