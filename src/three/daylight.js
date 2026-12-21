import {
  AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DepthTexture, DoubleSide, GLSL3, HalfFloatType, Matrix4, Mesh,
  NearestFilter, OneFactor, OrthographicCamera, Points, Scene, ShaderMaterial, Sphere, SrcColorFactor, Vector2, Vector3, WebGLRenderTarget, ZeroFactor,
} from 'three';

// Daylight in the cabin. It only comes in through the windows, so it is worked out once, when the
// car is put in its place: the car is drawn as each of many lights all round sees it, and every
// corner of the cabin's surfaces that a light sees gets its share, dimmed by the tint of the glass.

const SEEN = 1024; // pixels across the cabin as a light sees it
const ROW = 512; // corners in one row of the pictures that keep their light
const SOFT = 0.06; // metres: how far the edges of a light's shadows are softened
const SIDE = 0.05; // metres. Longer triangles are divided, so that the light can change along them

/**
 * Lights the cabin of a car. daylight: from the place's settings, see scripts/place.mjs.
 * angle: how far the place is turned. Returns the light on each corner, and where it comes from.
 * Each cabin mesh gets the attribute spot: which corner of the pictures belongs to a point.
 */
export function lightCabin(renderer, car, { all, ways }, angle) {
  car.updateMatrixWorld(true);
  const solid = [];
  const panes = [];
  const cabin = [];
  car.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.visible) return;
    (mesh.material.transparent ? panes : solid).push(mesh);
    if (mesh.userData.cabin) cabin.push(mesh);
  });
  const count = numberCorners(cabin);

  const seen = new WebGLRenderTarget(SEEN, SEEN, { minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(SEEN, SEEN) });
  const day = new WebGLRenderTarget(ROW, Math.ceil(count / ROW), { count: 2, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const uniforms = {
    toLight: { value: new Matrix4() },
    way: { value: new Vector3() },
    light: { value: new Vector3() },
    seen: { value: seen.texture },
    depths: { value: seen.depthTexture },
    size: { value: new Vector2(day.width, day.height) },
    reach: { value: new Vector2() }, // half the width and half the depth that a light sees, in metres
  };
  const block = shapeOf(solid, new ShaderMaterial({ ...FLAT, side: DoubleSide }));
  const tint = shapeOf(panes, new ShaderMaterial({ ...FLAT, side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: SrcColorFactor }));
  const geometry = shapeOf(cabin, tint.material).geometry.setIndex(null); // every corner once
  const corners = new Points(geometry, new ShaderMaterial({ ...CORNERS, uniforms, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, depthTest: false, transparent: true }));
  corners.frustumCulled = false;
  geometry.computeBoundingBox();

  const ball = geometry.boundingBox.getBoundingSphere(new Sphere());
  const eye = new OrthographicCamera(-ball.radius, ball.radius, ball.radius, -ball.radius, 0.1, 8 + ball.radius);
  uniforms.reach.value.set(ball.radius, (eye.far - eye.near) / 2);
  const car3d = new Scene().add(block, tint);
  const list = new Scene().add(corners);
  const { autoClear } = renderer;
  renderer.autoClear = false;
  renderer.setRenderTarget(day);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setClearColor(0xffffff, 1);
  for (const [x, y, z, red, green, blue] of ways) {
    uniforms.way.value.set(x, y, z).applyAxisAngle(eye.up, angle);
    uniforms.light.value.set(red, green, blue).multiplyScalar(all / ways.length);
    eye.position.copy(ball.center).addScaledVector(uniforms.way.value, 8);
    eye.lookAt(ball.center);
    eye.updateMatrixWorld();
    uniforms.toLight.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    renderer.setRenderTarget(seen);
    renderer.clear();
    renderer.render(car3d, eye);
    renderer.setRenderTarget(day);
    renderer.render(list, eye);
  }
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
  renderer.autoClear = autoClear;
  for (const thing of [seen, block.geometry, tint.geometry, geometry, block.material, tint.material, corners.material]) thing.dispose();
  return day;
}

/** Numbers all corners of the cabin, after dividing what is too large. Halves that share a shape each get numbers of their own. */
function numberCorners(meshes) {
  const divided = new Map();
  let count = 0;
  for (const mesh of meshes) {
    if (!mesh.geometry.attributes.spot) {
      if (!divided.has(mesh.geometry)) divided.set(mesh.geometry, divide(mesh.geometry, SIDE / mesh.matrixWorld.getMaxScaleOnAxis()));
      const { index, attributes } = divided.get(mesh.geometry);
      mesh.geometry = new BufferGeometry().setIndex(index);
      for (const [name, attribute] of Object.entries(attributes)) mesh.geometry.setAttribute(name, attribute);
      const first = count;
      mesh.geometry.setAttribute('spot', new BufferAttribute(Float32Array.from({ length: attributes.position.count }, (_, i) => first + i), 1));
    }
    count += mesh.geometry.attributes.position.count;
  }
  return count;
}

/** Halves the longest side of each triangle until none is longer than most. Neighbours halve the side they share in the same place. */
function divide({ index, attributes }, most) {
  const names = Object.keys(attributes);
  const values = names.map((name) => Array.from({ length: attributes[name].count * attributes[name].itemSize }, (_, i) => attributes[name].getComponent(Math.floor(i / attributes[name].itemSize), i % attributes[name].itemSize)));
  const position = values[names.indexOf('position')];
  const length = (a, b) => Math.hypot(position[a * 3] - position[b * 3], position[a * 3 + 1] - position[b * 3 + 1], position[a * 3 + 2] - position[b * 3 + 2]);
  const middles = new Map();
  const middle = (a, b) => {
    const side = Math.min(a, b) * 4e6 + Math.max(a, b);
    if (!middles.has(side)) {
      middles.set(side, position.length / 3);
      values.forEach((list, k) => {
        const { itemSize } = attributes[names[k]];
        for (let i = 0; i < itemSize; i++) list.push((list[a * itemSize + i] + list[b * itemSize + i]) / 2);
      });
    }
    return middles.get(side);
  };
  const done = [];
  const waiting = Array.from(index.array);
  while (waiting.length) {
    const [a, b, c] = waiting.splice(-3);
    const sides = [length(a, b), length(b, c), length(c, a)];
    const longest = Math.max(...sides);
    if (longest <= most) done.push(a, b, c);
    else {
      const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][sides.indexOf(longest)];
      const m = middle(p, q);
      waiting.push(p, m, r, m, q, r);
    }
  }
  const shape = new BufferGeometry().setIndex(done);
  names.forEach((name, k) => shape.setAttribute(name, new BufferAttribute(new Float32Array(values[k]), attributes[name].itemSize)));
  return shape;
}

/** Many meshes as one, in metres: where each corner is, how it faces, how much light passes it, and its number. */
function shapeOf(meshes, material) {
  const total = meshes.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0);
  const lists = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), pass: new Float32Array(total), spot: new Float32Array(total) };
  const index = new Uint32Array(meshes.reduce((sum, { geometry }) => sum + geometry.index.count, 0));
  let corner = 0;
  let next = 0;
  for (const { geometry, matrixWorld: { elements: m }, material: { transparent, opacity } } of meshes) {
    const { position, normal, spot } = geometry.attributes;
    const corners = geometry.index.array;
    for (let i = 0; i < corners.length; i++) index[next++] = corner + corners[i];
    for (let i = 0; i < position.count; i++, corner++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const [u, v, w] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      for (let k = 0; k < 3; k++) {
        lists.position[corner * 3 + k] = m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12];
        lists.normal[corner * 3 + k] = m[k] * u + m[k + 4] * v + m[k + 8] * w;
      }
      lists.pass[corner] = transparent ? 1 - opacity : 1;
      if (spot) lists.spot[corner] = spot.getX(i);
    }
  }
  const geometry = new BufferGeometry().setIndex(new BufferAttribute(index, 1));
  for (const [name, list] of Object.entries(lists)) geometry.setAttribute(name, new BufferAttribute(list, list.length / total));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

const FLAT = {
  vertexShader: 'attribute float pass; varying float vPass; void main() { vPass = pass; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying float vPass; void main() { gl_FragColor = vec4(vPass); }',
  toneMapped: false,
};

// Each corner is one pixel of the pictures. The second one adds up the ways the light comes from.
// A light stands for a piece of the sky, so its shadows are soft: each corner looks for it from
// twelve spots in a circle round itself, on the plane of its own surface.
const CORNERS = {
  glslVersion: GLSL3,
  vertexShader: `in float spot; uniform mat4 toLight; uniform vec3 way; uniform vec2 size, reach; uniform sampler2D seen, depths; out float vLit;
    void main() {
      vec3 facing = normalize(normal);
      vec3 at = (toLight * vec4(position + facing * 0.012, 1.0)).xyz * 0.5 + 0.5;
      vec3 plane = mat3(toLight) * facing * reach.xxy; // how it faces, seen from the light
      vec2 slope = clamp(-plane.xy / min(plane.z, -0.12), -3.0, 3.0) * reach.x / reach.y;
      float lit = 0.0;
      for (int i = 0; i < 12; i++) {
        float turn = float(i) * 2.399963 + float(gl_VertexID % 7);
        vec2 off = ${SOFT.toFixed(3)} / reach.x * 0.5 * sqrt((float(i) + 0.5) / 12.0) * vec2(cos(turn), sin(turn));
        vec2 from = at.xy + off;
        if (at.z + dot(slope, off) - 0.0006 < texture(depths, from).r) lit += texture(seen, from).r / 12.0;
      }
      vLit = lit * max(0.0, dot(facing, way));
      gl_Position = vec4((vec2(mod(spot, size.x), floor(spot / size.x)) + 0.5) / size * 2.0 - 1.0, 0.0, 1.0);
      gl_PointSize = 1.0;
    }`,
  fragmentShader: `uniform vec3 light, way; in float vLit; layout(location = 0) out vec4 sum; layout(location = 1) out vec4 from;
    void main() {
      sum = vec4(light * vLit, 0.0);
      from = vec4(way * dot(light, vec3(0.2126, 0.7152, 0.0722)) * vLit, 0.0);
    }`,
  toneMapped: false,
};
