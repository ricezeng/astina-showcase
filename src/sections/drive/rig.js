import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { createGlow } from '../../three/glow.js';
import { SUN_ONLY } from '../../three/layers.js';

// The car model on the road: its place, a body on top that leans, wheels that turn, and the
// lamps at the back.

const STEERING_RATIO = 15; // turns of the steering wheel for each turn of the front wheels
const PIVOT = new Vector3(0, 0.45, 0); // the body leans about this, near the axles
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

const SHADOW_SIDE = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide }; // the side three.js casts from, unless a material says

export const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const ease = (seconds, rate) => 1 - Math.exp(-seconds * rate);

/**
 * The car's shadow, from plain copies of its shapes: one for each thing that moves on its own (the
 * body as it leans, each wheel, the steering wheel) and each side that casts, seen only by the sun.
 * A few draws instead of one for each part of the model, for the same shadow. What can't be
 * copied plainly, or is hidden at times (the stock exhaust, when the twin muffler is on), casts
 * its own. moving: the parts that turn.
 */
function castShadows(group, body, moving) {
  group.updateWorldMatrix(true, true);
  const sets = new Map();
  group.traverse((mesh) => {
    const { material } = mesh;
    if (!mesh.isMesh || !mesh.castShadow || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.morphTargetInfluences || Array.isArray(material)) return;
    if (material.alphaTest > 0 || material.alphaMap || material.displacementMap || /^(exhaust|soot)$/.test(material.name)) return;
    const { drawRange } = mesh.geometry;
    if (drawRange.start !== 0 || drawRange.count !== Infinity) return;
    let owner = mesh.parent;
    while (owner !== group && owner !== body && !moving.includes(owner)) owner = owner.parent;
    const side = material.shadowSide ?? SHADOW_SIDE[material.side];
    const key = `${owner.uuid} ${side}`;
    if (!sets.has(key)) sets.set(key, { owner, side, meshes: [] });
    sets.get(key).meshes.push(mesh);
  });
  const [inverse, relative, point] = [new Matrix4(), new Matrix4(), new Vector3()];
  for (const { owner, side, meshes } of sets.values()) {
    let [vertices, corners] = [0, 0];
    for (const { geometry } of meshes) {
      vertices += geometry.attributes.position.count;
      corners += geometry.index ? geometry.index.count : geometry.attributes.position.count;
    }
    const positions = new Float32Array(vertices * 3);
    const indices = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
    inverse.copy(owner.matrixWorld).invert();
    let [v, c] = [0, 0];
    for (const mesh of meshes) {
      const { geometry } = mesh;
      const { position } = geometry.attributes;
      relative.multiplyMatrices(inverse, mesh.matrixWorld);
      for (let i = 0; i < position.count; i++) point.fromBufferAttribute(position, i).applyMatrix4(relative).toArray(positions, (v + i) * 3);
      // A mirrored half's triangles turn the other way once copied: turned back, they cast from the same side.
      const [second, third] = relative.determinant() < 0 ? [2, 1] : [1, 2];
      const corner = geometry.index ? (i) => geometry.index.getX(i) : (i) => i;
      const count = geometry.index ? geometry.index.count : position.count;
      for (let i = 0; i < count; i += 3) {
        indices[c++] = v + corner(i);
        indices[c++] = v + corner(i + second);
        indices[c++] = v + corner(i + third);
      }
      v += position.count;
      mesh.castShadow = false;
      mesh.userData.shadowCopied = true; // its shadow is the copy's
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    const copy = new Mesh(geometry, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: side }));
    copy.name = 'shadow';
    copy.castShadow = true;
    copy.layers.set(SUN_ONLY); // never drawn for the camera
    copy.userData.apart = false; // and no part of the robot
    owner.add(copy);
  }
}

/** car: the loaded model. state: the handling's. */
export function createRig(car, state) {
  const group = new Group();
  group.name = 'car';
  group.rotation.order = 'YXZ';
  const body = new Group();
  body.name = 'bodywork';
  group.add(body);
  const lenses = { red: [], revlens: [] }; // the lamps that light up at the back, by the name of their glass
  for (const part of [...car.children]) {
    const inside = /^(cabin|dash|steering)/.test(part.name);
    part.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.castShadow = part.name !== 'ground' && !mesh.material.transparent;
      mesh.receiveShadow = inside; // no sun through the roof
      if (!inside) lenses[mesh.material.name]?.push(mesh);
    });
    (/^(wheel|brake|ground)/.test(part.name) ? group : body).add(part);
  }

  const turning = (name, front, spins) => {
    const part = group.getObjectByName(name);
    return part && { part, base: part.quaternion.clone(), front, spins };
  };
  const wheels = [
    turning('wheelF', true, true), turning('wheelFL', true, true), turning('wheelR', false, true), turning('wheelRL', false, true),
    turning('brakeF', true, false), turning('brakeFL', true, false),
  ].filter(Boolean);
  const steering = body.getObjectByName('steering');
  const steeringBase = steering?.quaternion.clone();
  castShadows(group, body, [...wheels.map(({ part }) => part), steering].filter(Boolean));
  const glows = new Group(); // belongs in the scene, not on the car
  const lamps = [
    lamp(lenses.red, '#ff2014', 2.2, () => state.brake > 0.05),
    lamp(lenses.revlens, '#ffe9c4', 0.9, () => state.gear < 0),
  ];

  /** Lamps that come on together. They take a moment to light up and to go out, as bulbs do. */
  function lamp(glass, colour, brightness, lit) {
    const materials = new Set(glass.map((lens) => lens.material));
    for (const material of materials) material.emissive.set(colour);
    const glow = createGlow(body, glass, colour);
    glows.add(glow.group);
    let level = 0;
    return (seconds, camera) => {
      level += (Number(lit()) - level) * ease(seconds, 22);
      for (const material of materials) material.emissiveIntensity = level * brightness;
      glow.update(level, camera);
    };
  }

  const last = { x: 0, y: 0, z: 0, heading: 0, grade: 0, bank: 0 };
  const sway = { pitch: 0, roll: 0, pitchSpeed: 0, rollSpeed: 0 };
  const spin = new Quaternion();
  const turn = new Quaternion();
  const middle = new Vector3();

  /** Remembers where the car is, before the next step of the handling moves it on. */
  function remember() {
    for (const key in last) last[key] = state[key];
  }

  /** The car between its last two steps, so it moves smoothly at any frame rate. */
  function place(blend) {
    const between = (key) => MathUtils.lerp(last[key], state[key], blend);
    group.position.set(between('x'), between('y'), between('z'));
    group.rotation.set(-Math.atan(between('grade')), last.heading + angleTo(last.heading, state.heading) * blend, Math.atan(between('bank')));
  }

  /** The body dips under braking, squats under power and leans out of bends, on soft springs. */
  function lean(seconds) {
    const pitch = MathUtils.clamp(-state.ax * 0.0045, -0.05, 0.045);
    const roll = MathUtils.clamp(state.ay * 0.0065, -0.06, 0.06);
    const steps = Math.ceil(seconds / 0.008);
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      sway.pitchSpeed += (140 * (pitch - sway.pitch) - 14 * sway.pitchSpeed) * dt;
      sway.rollSpeed += (110 * (roll - sway.roll) - 12 * sway.rollSpeed) * dt;
      sway.pitch += sway.pitchSpeed * dt;
      sway.roll += sway.rollSpeed * dt;
    }
    body.rotation.set(sway.pitch, 0, sway.roll);
    body.position.copy(PIVOT).sub(middle.copy(PIVOT).applyEuler(body.rotation));
  }

  function turnWheels() {
    for (const { part, base, front, spins } of wheels) {
      turn.setFromAxisAngle(Y, front ? state.steer : 0);
      spin.setFromAxisAngle(X, spins ? (front ? state.spinFront : state.spinRear) : 0);
      part.quaternion.copy(turn).multiply(spin).multiply(base);
    }
    // The steering wheel turns clockwise, as the driver sees it, to go right.
    steering?.quaternion.copy(steeringBase).multiply(spin.setFromAxisAngle(Z, -state.steer * STEERING_RATIO));
  }

  /** Once for each frame, after the handling: blend is how far the car is between its last two steps. */
  function update(seconds, blend) {
    place(blend);
    if (seconds) lean(seconds);
    turnWheels();
  }

  /** Straight to where the car is now, without any easing. */
  function settle() {
    remember();
    Object.assign(sway, { pitch: 0, roll: 0, pitchSpeed: 0, rollSpeed: 0 });
    body.rotation.set(0, 0, 0);
    body.position.set(0, 0, 0);
    update(0, 1);
  }

  /** Runs fn while the car stands straight, wheels too, as in its model. */
  function straight(fn) {
    const kept = [body, ...wheels.map(({ part }) => part)].map((part) => [part, part.position.clone(), part.quaternion.clone()]);
    body.position.set(0, 0, 0);
    body.quaternion.identity();
    for (const { part, base } of wheels) part.quaternion.copy(base);
    const result = fn();
    for (const [part, position, quaternion] of kept) {
      part.position.copy(position);
      part.quaternion.copy(quaternion);
    }
    return result;
  }

  /** Shows or hides the car, but not what else is in its group. */
  const model = [...group.children];
  function show(visible) {
    for (const part of model) part.visible = visible;
    glows.visible = visible;
  }

  /** Once the camera is in place. */
  function light(seconds, camera) {
    for (const each of lamps) each(seconds, camera);
  }

  return { group, body, glows, remember, update, settle, light, straight, show };
}
