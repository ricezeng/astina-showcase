import {
  AddEquation, Box3, Color, CustomBlending, DoubleSide, FloatType, GLSL3, HalfFloatType, Matrix4, Mesh, NearestFilter, OneFactor, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Texture,
  Vector2, Vector3, WebGLRenderTarget,
} from 'three';

// Only with ?edit in the address. Draws a model as a technical drawing instead of a photo, from
// the same camera, so that the page can turn one into the other. Lines go where a surface ends,
// where it folds, where one material meets another, and along the edges of a printed picture. What is
// behind glass shows through it, fainter. A grid runs over the bodywork and the ground, as on the
// drawings a car body is made from.

const PICTURES = 16; // averaged into one, each shifted by part of a pixel, for smooth lines
const EMPTY = 1e4; // metres: how far away nothing is
const OVERLAP = 0.0004; // metres that the mirrored half of a car is moved over the other, so that nothing shows between them

const SURFACE = {
  vertexShader: `
    out vec3 vWorld, vNormal; out vec2 vPlace; out float vAway;
    uniform mat3 turned;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vNormal = mat3(modelMatrix) * normal;
      vPlace = (turned * vec3(uv, 1.0)).xy;
      vec4 seen = viewMatrix * world;
      vAway = -seen.z;
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    in vec3 vWorld, vNormal; in vec2 vPlace; in float vAway;
    layout(location = 0) out vec4 shape; // which way it faces, and 1 / how far away it is
    layout(location = 1) out vec4 thing; // which material, how bright its picture is, how squarely it is seen, the grid
    uniform float id, squares, thick, printed; uniform sampler2D map;
    void main() {
      vec3 facing = normalize(gl_FrontFacing ? vNormal : -vNormal);
      vec3 eye = normalize(cameraPosition - vWorld);
      float grid = 0.0;
      if (squares > 0.0) {
        vec3 at = vWorld / squares + vec3(0.5, 0.0, 0.0); // no line down the middle, where the two halves of a car meet
        vec3 fine = max(fwidth(at), 1e-5);
        vec3 off = abs(fract(at - 0.5) - 0.5) / fine;
        vec3 lines = (1.0 - smoothstep(thick * 0.5 - 0.5, thick * 0.5 + 0.5, off)) * (1.0 - smoothstep(0.12, 0.35, fine));
        lines *= 1.0 - smoothstep(0.8, 0.95, abs(facing)); // a surface that faces along an axis has no line across it
        grid = max(lines.x, max(lines.y, lines.z));
      }
      shape = vec4(facing, 1.0 / vAway);
      thing = vec4(id, printed > 0.5 ? dot(texture(map, vPlace).rgb, vec3(0.3, 0.6, 0.1)) : 0.0, abs(dot(facing, eye)), grid);
    }`,
};

const LINES = `
  uniform sampler2D shape, thing, shapeBehind, thingBehind; uniform vec2 texel; uniform float reach, share, folds, fades;
  uniform vec3 paper, ink, haze;
  in vec2 at; out vec4 colour;

  /** How much of a line there is at this point: 1 for where something ends, less for a fold in it. */
  float line(sampler2D shape, sampler2D thing) {
    vec4 here = texture(shape, at); vec4 what = texture(thing, at);
    float ends = 0.0, bends = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 way = (i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(0.0, 1.0) : i == 2 ? vec2(0.707, 0.707) : vec2(0.707, -0.707)) * texel * reach;
      vec4 a = texture(shape, at + way), b = texture(shape, at - way);
      vec4 p = texture(thing, at + way), q = texture(thing, at - way);
      if (max(what.x, max(p.x, q.x)) < 0.5) continue; // only ground and sky
      // On a flat surface 1 / distance changes evenly across the picture, however it is tilted
      float jump = abs(a.w + b.w - 2.0 * here.w) / max(here.w, max(a.w, b.w));
      ends = max(ends, smoothstep(0.004, 0.012, jump));
      if (p.x != what.x || q.x != what.x) ends = max(ends, 0.85);
      ends = max(ends, 0.8 * smoothstep(0.12, 0.4, abs(p.y - q.y)));
      if (min(a.w, b.w) > 2.0 / ${EMPTY.toFixed(1)}) bends = max(bends, smoothstep(0.12, 0.42, 1.0 - dot(a.xyz, b.xyz)));
    }
    return max(ends, folds * bends);
  }

  void main() {
    vec4 what = texture(thing, at); vec4 here = texture(shape, at);
    float solid = step(0.5, what.x);
    float ground = step(what.x, -0.5);
    float drawn = line(shape, thing);
    float rim = pow(1.0 - what.z, 2.0);
    float light = solid * (0.10 + 0.5 * rim) + 0.62 * what.w * solid;
    // Glass has a number and a half
    if (fract(what.x) > 0.25) {
      vec4 inner = texture(thingBehind, at);
      light = 0.55 * light + 0.5 * step(0.5, inner.x) * (0.05 + 0.4 * pow(1.0 - inner.z, 2.0));
      drawn = max(drawn, 0.5 * line(shapeBehind, thingBehind));
      ground = max(ground, step(inner.x, -0.5) * 0.7);
      if (inner.x < -0.5) what.w = inner.w;
    }
    // The ground goes away into the dark
    float far = 1.0 / max(here.w, 1e-6);
    float floorLine = ground * what.w * exp(-far * far / (fades * fades));
    if (ground > 0.0) drawn *= step(0.5, solid);
    vec3 seen = paper + haze * light * 0.3 + ink * (0.95 * drawn + 0.3 * floorLine);
    colour = vec4(min(seen, vec3(1.0)) * share, share);
  }`;

// Where lines lie close together, such as on the tread of a tyre, they are fainter
const PRINT = `
  uniform sampler2D sum; uniform vec3 paper; uniform vec2 texel; in vec2 at; out vec4 colour;
  void main() {
    float dense = 0.0;
    for (int i = 0; i < 32; i++) {
      float turn = float(i) * 2.39996, far = 9.0 * sqrt((float(i) + 0.5) / 32.0);
      dense += dot(texture(sum, at + vec2(cos(turn), sin(turn)) * far * texel).rgb - paper, vec3(1.0 / 3.0)) / 32.0;
    }
    colour = vec4(paper + (texture(sum, at).rgb - paper) * mix(1.0, 0.5, smoothstep(0.16, 0.42, dense)), 1.0);
  }`;

/**
 * Draws what is visible of a model with the camera as it stands. colours: of the paper, the lines
 * and the haze over solid things. squares: metres between the lines of the grid on the materials
 * whose name fits gridOn, and on the ground if it has one. weight: how thick the lines are, in pixels. fades: metres to where the ground is gone.
 * Returns a canvas.
 */
export function takeDrawing(renderer, camera, model, { width, height, weight = 2, squares = 0.1, gridOn = /^(paint|glass)/, ground = 0.5, fades = 7, folds = 0.6, colours }) {
  const set = new Scene();
  const made = [];
  const names = [];
  const blank = new Texture();
  const surface = (id, { grid = 0, map = null } = {}) => {
    const material = new ShaderMaterial({
      ...SURFACE,
      glslVersion: GLSL3,
      side: DoubleSide,
      uniforms: { id: { value: id }, squares: { value: grid }, thick: { value: weight * 0.75 }, printed: { value: map ? 1 : 0 }, map: { value: map ?? blank }, turned: { value: (map ?? blank).matrix } },
    });
    made.push(material);
    return material;
  };
  model.updateWorldMatrix(true, true);
  model.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.name === 'ground' || mesh.userData.ghost) return;
    const { name, transparent, map } = mesh.material;
    if (!names.includes(name)) names.push(name);
    const copy = new Mesh(mesh.geometry, surface(names.indexOf(name) + 1 + (transparent ? 0.5 : 0), { grid: gridOn.test(name) ? squares : 0, map: mesh.geometry.attributes.uv && map }));
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(mesh.matrixWorld);
    if (mesh.matrixWorld.determinant() < 0) {
      const side = Math.sign(new Box3().setFromObject(mesh).getCenter(new Vector3()).x);
      copy.matrix.premultiply(new Matrix4().makeTranslation(-side * OVERLAP, 0, 0));
    }
    copy.userData.glass = transparent;
    copy.frustumCulled = false;
    set.add(copy);
  });
  if (ground) {
    const floor = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2), surface(-1, { grid: ground }));
    floor.position.y = 0.001;
    set.add(floor);
  }

  const target = () => new WebGLRenderTarget(width, height, { count: 2, type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter });
  const [front, behind] = [target(), target()];
  const sum = new WebGLRenderTarget(width, height, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sheet = (fragmentShader, uniforms, more) => {
    const material = new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, vertexShader: 'out vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, uniforms, ...more });
    made.push(material);
    const mesh = new Mesh(new PlaneGeometry(2, 2), material);
    mesh.frustumCulled = false;
    return mesh;
  };
  const colour = (text) => new Color().setStyle(text, 'srgb-linear'); // as it is written, not worked out for light
  const lines = sheet(LINES, {
    shape: { value: front.textures[0] }, thing: { value: front.textures[1] }, shapeBehind: { value: behind.textures[0] }, thingBehind: { value: behind.textures[1] },
    texel: { value: new Vector2(1 / width, 1 / height) }, reach: { value: weight * 0.5 }, share: { value: 1 / PICTURES }, folds: { value: folds }, fades: { value: fades },
    paper: { value: colour(colours.paper) }, ink: { value: colour(colours.ink) }, haze: { value: colour(colours.haze) },
  }, { transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor }); // each adds to the last
  const print = sheet(PRINT, { sum: { value: sum.texture }, paper: { value: colour(colours.paper) }, texel: { value: new Vector2(weight / width, weight / height) } });

  const { autoClear } = renderer;
  const view = camera.view?.enabled ? { ...camera.view } : { fullWidth: width, fullHeight: height, offsetX: 0, offsetY: 0, width, height };
  const cleared = renderer.getClearAlpha();
  const clearColour = renderer.getClearColor(new Color());
  renderer.autoClear = false;
  renderer.setClearColor('#000000', 0);
  renderer.setRenderTarget(sum);
  renderer.clear();
  for (let k = 0; k < PICTURES; k++) {
    const [x, y] = [halton(k + 1, 2) - 0.5, halton(k + 1, 3) - 0.5];
    camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX + (x * view.width) / width, view.offsetY + (y * view.height) / height, view.width, view.height);
    for (const [target, glass] of [[front, true], [behind, false]]) {
      for (const mesh of set.children) mesh.visible = glass || !mesh.userData.glass;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(set, camera);
    }
    renderer.setRenderTarget(sum);
    renderer.render(lines, flat);
  }
  camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);

  // Out to a canvas of its own, as the renderer's is drawn on again by the stage
  renderer.setRenderTarget(null);
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.render(print, flat);
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);

  renderer.autoClear = autoClear;
  renderer.setClearColor(clearColour, cleared);
  for (const material of made) material.dispose();
  for (const target of [front, behind, sum]) target.dispose();
  blank.dispose();
  return canvas;
}

/** Numbers between 0 and 1, spread evenly. */
function halton(i, base) {
  let [part, sum] = [1, 0];
  for (; i > 0; i = Math.floor(i / base)) {
    part /= base;
    sum += part * (i % base);
  }
  return sum;
}
