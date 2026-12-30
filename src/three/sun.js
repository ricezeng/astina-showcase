import {
  AddEquation, Box3, CustomBlending, DepthTexture, DirectionalLight, DoubleSide, HalfFloatType, LessDepth, LinearMipmapLinearFilter,
  Matrix4, NearestFilter, OneFactor, OrthographicCamera, RedFormat, Scene, ShaderMaterial, Sphere, SrcColorFactor, Vector3, Vector4, WebGLRenderTarget, ZeroFactor,
} from 'three';
import { FLAT, shapeOf } from './shape.js';

// The sun as a light of its own, taken out of the photo of the place by scripts/place.mjs. What it
// reaches is looked up in a picture of the car as the sun sees it: how far its light gets, and how
// much the glass on the way lets through. Its shadow on the ground is worked out once. A model with
// parts that move, such as the engine, keeps a copy of each part that follows it: see follow().

/**
 * sun: from the place's settings. angle: how far the place is turned. sharp: pixels across the
 * pictures. aim() moves the lamp to one of several spots on the sun's disc: averaged over all of
 * them, shadows are as soft as real ones.
 */
export function createSun(renderer, { way, light, size }, angle, { sharp = 2048, shadows = 32 } = {}) {
  const up = new Vector3(0, 1, 0);
  const middle = new Vector3(...way).applyAxisAngle(up, angle);
  const across = new Vector3().crossVectors(up, middle).normalize();
  const along = new Vector3().crossVectors(middle, across);
  const towards = middle.clone();
  const lamp = new DirectionalLight();
  lamp.color.setRGB(...light);
  lamp.position.copy(middle).multiplyScalar(20);

  const seen = new WebGLRenderTarget(sharp, sharp, { minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(sharp, sharp) });
  const ground = new WebGLRenderTarget(sharp, sharp, { format: RedFormat, type: HalfFloatType, minFilter: LinearMipmapLinearFilter });
  const eye = new OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const uniforms = {
    sunAt: { value: new Matrix4() },
    sunSeen: { value: seen.texture },
    sunDepths: { value: seen.depthTexture },
    sunReach: { value: new Vector3() }, // half the width and half the depth of what the sun sees, and the size of one pixel, in metres
    sunShadow: { value: ground.texture },
    sunArea: { value: new Vector4(0, 0, 1, 0) }, // the middle and the width of the shadow's picture, and how much of the light is the sun's
  };
  let car = null; // as the sun sees it: what blocks its light, and the glass
  let spot = -1;

  function spotOf(k, count) {
    const away = size * Math.sqrt((k + 0.5) / count);
    const turn = k * 2.399963;
    return towards.copy(middle).addScaledVector(across, away * Math.cos(turn)).addScaledVector(along, away * Math.sin(turn)).normalize();
  }

  /** Points the lamp at the k-th of count spots on the sun, or at its middle. */
  function aim(k = -1, count = 1) {
    if (!car || k === spot) return;
    spot = k;
    if (k < 0) towards.copy(middle);
    else spotOf(k, count);
    lamp.position.copy(towards).multiplyScalar(20);
    lamp.updateMatrixWorld();
    // Shifted by a part of a pixel each time as well, or the edges would show the grid of the picture.
    const pixel = uniforms.sunReach.value.z;
    const [x, y] = k < 0 ? [0, 0] : [((k * 0.754878) % 1) - 0.5, ((k * 0.56984) % 1) - 0.5];
    eye.position.copy(car.ball.center).addScaledVector(across, x * pixel).addScaledVector(along, y * pixel).addScaledVector(towards, 10);
    eye.up.copy(along);
    eye.lookAt(eye.position.clone().sub(towards));
    eye.updateMatrixWorld();
    uniforms.sunAt.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    const kept = renderer.getRenderTarget();
    renderer.setRenderTarget(seen);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear();
    renderer.render(car.scene, eye);
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(kept);
  }

  /** Puts a car in the sun, or the model again once its parts have moved a long way. */
  function shade(model) {
    car?.dispose();
    car = plainCar(model);
    const { radius } = car.ball;
    Object.assign(eye, { left: -radius, right: radius, top: radius, bottom: -radius, near: 10 - radius, far: 10 + radius });
    eye.updateProjectionMatrix();
    uniforms.sunReach.value.set(radius, radius, (2 * radius) / sharp);
    castShadow();
    spot = NaN;
    aim();
  }

  /** The parts have moved, a little: their copies follow them, and the sun looks again. */
  function follow() {
    if (!car?.parts) return;
    for (const { node, copy, rest } of car.parts) copy.matrix.multiplyMatrices(node.matrixWorld, rest);
    spot = NaN;
  }

  /** The car flattened onto the ground along many ways from the sun's disc. The covered places add up. */
  function castShadow() {
    const { min, max } = car.box;
    const lean = [middle.x / middle.y, middle.z / middle.y];
    const [x, z] = ['x', 'z'].map((axis, i) => [Math.min(min[axis], min[axis] - lean[i] * max.y, min[axis] - lean[i] * min.y), Math.max(max[axis], max[axis] - lean[i] * max.y)]);
    const width = Math.max(x[1] - x[0], z[1] - z[0]) + 0.6;
    uniforms.sunArea.value.set((x[0] + x[1]) / 2, (z[0] + z[1]) / 2, width, uniforms.sunArea.value.w);
    const material = new ShaderMaterial({
      uniforms: { toLight: { value: towards }, share: { value: 1 / shadows }, area: { value: uniforms.sunArea.value } },
      vertexShader: `uniform vec3 toLight; uniform vec4 area;
        void main() {
          vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
          vec2 at = world.xz - toLight.xz * max(0.0, world.y) / toLight.y;
          gl_Position = vec4((at - area.xy) / area.z * 2.0, 0.0, 1.0);
        }`,
      fragmentShader: 'uniform float share; void main() { gl_FragColor = vec4(share); }',
      side: DoubleSide,
      depthFunc: LessDepth, // so that every spot is counted only once for each way
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      toneMapped: false,
    });
    const kept = car.block.material;
    for (const solid of car.solids) solid.material = material;
    car.glass.visible = false;
    const { autoClear } = renderer;
    renderer.setRenderTarget(ground);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.autoClear = false;
    for (let k = 0; k < shadows; k++) {
      spotOf(k, shadows);
      renderer.clearDepth();
      ground.texture.generateMipmaps = k === shadows - 1;
      renderer.render(car.scene, eye);
    }
    renderer.autoClear = autoClear;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(null);
    for (const solid of car.solids) solid.material = kept;
    car.glass.visible = car.glass.geometry.index.count > 0;
    material.dispose();
  }

  return { lamp, uniforms, shade, aim, follow };
}

/**
 * A car as one shape for everything that blocks light and one for its glass. A model whose parts
 * move (userData.moves) gets a shape for each part instead: each node marked userData.part.
 */
function plainCar(car) {
  car.updateMatrixWorld(true);
  // Only what is drawn: nothing hidden, nor inside anything hidden, such as the engine while its model in pieces stands in for it.
  const showing = (node) => {
    for (; node && node !== car; node = node.parent) if (!node.visible) return false;
    return true;
  };
  const seen = (mesh) => mesh.isMesh && showing(mesh);
  const solid = [];
  const panes = [];
  car.traverse((mesh) => seen(mesh) && (mesh.material.transparent ? panes : solid).push(mesh));
  const flat = new ShaderMaterial({ ...FLAT, side: DoubleSide });
  const glass = shapeOf(panes, ['pass'], new ShaderMaterial({ ...FLAT, side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: SrcColorFactor }));
  const parts = [];
  if (car.userData.moves) {
    car.traverse((node) => {
      if (!node.userData.part || !showing(node)) return;
      const meshes = [];
      node.traverse((mesh) => seen(mesh) && !mesh.material.transparent && meshes.push(mesh));
      if (!meshes.length) return;
      const copy = shapeOf(meshes, ['pass'], flat);
      copy.matrixAutoUpdate = false;
      parts.push({ node, copy, rest: node.matrixWorld.clone().invert() });
    });
  }
  const solids = parts.length ? parts.map(({ copy }) => copy) : [shapeOf(solid, ['pass'], flat)];
  const box = new Box3();
  for (const mesh of solids) {
    mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox);
  }
  const ball = box.getBoundingSphere(new Sphere());
  const scene = new Scene().add(...solids, glass);
  return {
    scene,
    block: solids[0],
    solids,
    parts: parts.length ? parts : null,
    box,
    glass,
    ball,
    dispose() {
      for (const mesh of [...solids, glass]) mesh.geometry.dispose();
      flat.dispose();
      glass.material.dispose();
    },
  };
}

/** For materials: how much of the sun's light gets to a point that faces outward. */
export const SUN_SEEN = `
  uniform mat4 sunAt; uniform sampler2D sunSeen, sunDepths; uniform vec3 sunReach;
  float sunlight(vec3 world, vec3 outward, vec3 toSun, bool behindGlass) {
    float turned = dot(outward, toSun);
    if (turned <= 0.0) return 0.0;
    vec3 at = (sunAt * vec4(world + outward * 0.004, 1.0)).xyz * 0.5 + 0.5;
    if (clamp(at, 0.0, 1.0) != at) return 1.0;
    // How much nearer the surface itself is beside this point, as the sun sees it.
    vec3 plane = mat3(sunAt) * outward * sunReach.xxy;
    vec2 slope = clamp(plane.xy / max(-plane.z, 0.1), -6.0, 6.0) * sunReach.x / sunReach.y;
    float pixel = sunReach.z / sunReach.x * 0.5;
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float lit = 0.0;
    for (int i = 0; i < 6; i++) {
      float turn = float(i) * 2.399963 + noise;
      vec2 off = 1.6 * pixel * sqrt((float(i) + 0.5) / 6.0) * vec2(cos(turn), sin(turn));
      if (at.z + dot(slope, off) - 0.0008 < textureLod(sunDepths, at.xy + off, 0.0).r) lit += behindGlass ? textureLod(sunSeen, at.xy + off, 0.0).r : 1.0;
    }
    return lit / 6.0;
  }`;
