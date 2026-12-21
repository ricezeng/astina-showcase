import { AdditiveBlending, Group, MathUtils, Matrix4, Sprite, SpriteMaterial, Vector3 } from 'three';
import { canvas, texture } from './textures.js';

const SPREAD = 0.17; // metres the halo reaches past the edge of its lamp
const NEARER = 0.25; // metres it is drawn towards the eye, so the bodywork round the lamp doesn't cut into it
const APART = 0.12; // metres: pieces of glass further apart than this are different lamps

/**
 * Soft halos round lamps, for when they are lit. lenses: the meshes of the lamps, somewhere
 * inside body, which the halos move with. Add the group to the scene, not to the car.
 */
export function createGlow(body, lenses, colour) {
  const map = halo();
  const group = new Group();
  const lamps = lampsOf(body, lenses).map(({ centre, facing, size }) => {
    const sprite = new Sprite(new SpriteMaterial({ map, color: colour, blending: AdditiveBlending, depthWrite: false, fog: false }));
    group.add(sprite);
    return { sprite, centre, facing, width: size.x + 2 * SPREAD, height: size.y + 2 * SPREAD };
  });
  group.visible = false;
  const way = new Vector3();
  const front = new Vector3();

  /** level: 0 is off, 1 is fully lit. Call it once the car and the camera are in place for the frame. */
  function update(level, camera) {
    group.visible = level > 0.01;
    if (!group.visible) return;
    body.updateWorldMatrix(true, false);
    for (const { sprite, centre, facing, width, height } of lamps) {
      body.localToWorld(sprite.position.copy(centre));
      const distance = way.subVectors(camera.position, sprite.position).length();
      way.divideScalar(distance);
      const seen = MathUtils.smoothstep(way.dot(front.copy(facing).transformDirection(body.matrixWorld)), 0, 0.6);
      const nearer = Math.min(NEARER, distance / 2);
      sprite.position.addScaledVector(way, nearer);
      sprite.scale.set(width, height, 1).multiplyScalar(1 - nearer / distance);
      sprite.material.opacity = level * seen;
      sprite.visible = seen > 0;
    }
  }

  return { group, update };
}

/** One soft halo, on its own. */
export function createHalo(colour) {
  return new Sprite(new SpriteMaterial({ map: halo(), color: colour, blending: AdditiveBlending, depthWrite: false, fog: false }));
}

/** Finds the separate lamps in the glass: points close to each other belong together. */
function lampsOf(body, lenses) {
  body.updateWorldMatrix(true, true);
  const toBody = body.matrixWorld.clone().invert();
  const place = new Matrix4();
  const cells = new Map(); // the glass, sorted into boxes of APART metres
  for (const { geometry, matrixWorld } of lenses) {
    place.multiplyMatrices(toBody, matrixWorld);
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const at = new Vector3().fromBufferAttribute(position, i).applyMatrix4(place);
      const box = [at.x, at.y, at.z].map((n) => Math.floor(n / APART));
      const cell = cells.get(box.join()) ?? { box, points: [], facing: new Vector3() };
      cell.points.push(at);
      cell.facing.add(new Vector3().fromBufferAttribute(normal, i).transformDirection(place));
      cells.set(box.join(), cell);
    }
  }

  const lamps = [];
  for (const first of cells.values()) {
    if (!cells.has(first.box.join())) continue;
    const lamp = { low: new Vector3(Infinity, Infinity, Infinity), high: new Vector3(-Infinity, -Infinity, -Infinity), facing: new Vector3() };
    const waiting = [first];
    cells.delete(first.box.join());
    while (waiting.length) {
      const { box, points, facing } = waiting.pop();
      for (const point of points) {
        lamp.low.min(point);
        lamp.high.max(point);
      }
      lamp.facing.add(facing);
      for (let n = 0; n < 27; n++) {
        const key = [box[0] + (n % 3) - 1, box[1] + (Math.floor(n / 3) % 3) - 1, box[2] + Math.floor(n / 9) - 1].join();
        if (!cells.has(key)) continue;
        waiting.push(cells.get(key));
        cells.delete(key);
      }
    }
    lamps.push({ centre: lamp.low.clone().add(lamp.high).multiplyScalar(0.5), size: lamp.high.sub(lamp.low), facing: lamp.facing.normalize() });
  }
  return lamps;
}

/** Bright in the middle and gone at the edge. */
function halo() {
  const [element, g] = canvas(128, 128);
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, strength] of [[0, 0.8], [0.2, 0.46], [0.4, 0.2], [0.65, 0.06], [1, 0]]) light.addColorStop(at, `rgba(255, 255, 255, ${strength})`);
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
  return texture(element);
}
