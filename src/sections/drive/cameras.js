import { MathUtils, Vector3 } from 'three';
import { angleTo, ease } from './rig.js';

// Where the drive is seen from: behind the car, or the driver's seat.

/** Angles of view, in degrees from top to bottom of the picture. The stills are taken with the first two. */
const LENS = { wide: 50, tall: 68, seat: 58, seatTall: 76 };
const STILL = { wide: 16 / 9, tall: 4 / 5 }; // the shapes of the stills
const LOOK = new Vector3(0, -0.07, 1); // from the driver's eyes, a little down the road
const UP = new Vector3(0, 1, 0);

/**
 * The angle of view for a screen of this shape. The still covers the screen, cut to fit, so
 * a screen wider than the still sees less of its height; the live picture does the same.
 */
export function lens(aspect, inside = false) {
  const tall = aspect < 1;
  const angle = inside ? (tall ? LENS.seatTall : LENS.seat) : tall ? LENS.tall : LENS.wide;
  const shape = tall ? STILL.tall : STILL.wide;
  if (aspect <= shape) return angle;
  return MathUtils.radToDeg(2 * Math.atan((Math.tan(MathUtils.degToRad(angle / 2)) * shape) / aspect));
}

/**
 * eye: the driver's eyes, in the car. around: what the camera must not get into: land(x, z), the height
 * of the ground, and flight(x, y, z, wx, wy, wz, most), how far one gets before a wall, if there are any.
 */
export function createCameras(camera, { rig, state, eye, around }) {
  const view = { inside: false, yaw: 0, height: 0 };
  const target = new Vector3();
  const way = new Vector3();
  let kick = 0; // the boost: a wider view, and some shaking
  let jolt = 0; // a blast close by: 0 to 1
  let time = 0;

  /** Behind the car, swinging round the way it travels when it slides; or the driver's view. */
  function update(seconds) {
    const speed = Math.hypot(state.vx, state.vy);
    const angle = lens(camera.aspect, view.inside);
    time += seconds;
    kick += (state.burn - kick) * ease(seconds, state.burn > kick ? 7 : 2.5);
    if (view.inside) fromSeat(angle, speed);
    else fromBehind(angle, speed, seconds);
    camera.lookAt(target);
    jolt *= Math.exp(-seconds * 3.5);
    if (kick > 0.01 || jolt > 0.004) {
      const shake = kick * (view.inside ? 0.0022 : 0.0035) + jolt * jolt * 0.03 + jolt * 0.004;
      camera.rotateX(shake * (Math.sin(time * 71) + Math.sin(time * 113)));
      camera.rotateY(shake * (Math.sin(time * 83) + Math.sin(time * 97)));
    }
    camera.updateProjectionMatrix();
  }

  function fromSeat(angle, speed) {
    rig.body.updateWorldMatrix(true, false);
    camera.position.copy(eye);
    rig.body.localToWorld(camera.position);
    target.copy(eye).add(LOOK);
    rig.body.localToWorld(target);
    camera.up.copy(UP).transformDirection(rig.body.matrixWorld);
    camera.near = 0.04;
    camera.fov = angle + 6 * MathUtils.smoothstep(speed, 8, 55) + 7 * kick;
  }

  function fromBehind(angle, speed, seconds) {
    const { position } = rig.group;
    const sliding = state.vx > 2 ? Math.atan2(state.vy, state.vx) * 0.55 : 0;
    view.yaw += angleTo(view.yaw, state.heading + sliding) * ease(seconds, 3.2);
    view.height += (position.y - view.height) * ease(seconds, 9);
    const distance = 5.6 + speed * 0.028 + kick * 0.5;
    camera.position.set(position.x - Math.sin(view.yaw) * distance, view.height + 1.75 + speed * 0.006, position.z - Math.cos(view.yaw) * distance);
    if (around.flight) inFront(position.x, view.height + 1.3, position.z);
    camera.position.y = Math.max(camera.position.y, around.land(camera.position.x, camera.position.z) + 0.6);
    target.set(position.x + Math.sin(view.yaw) * 3, view.height + 1.05, position.z + Math.cos(view.yaw) * 3);
    camera.up.copy(UP);
    camera.near = 0.1;
    camera.fov = angle + 9 * MathUtils.smoothstep(speed, 8, 55) + 12 * kick;
  }

  /** Brings the camera in front of any wall between it and the car. */
  function inFront(x, y, z) {
    way.set(camera.position.x - x, camera.position.y - y, camera.position.z - z);
    const length = way.length();
    way.divideScalar(length);
    const free = around.flight(x, y, z, way.x, way.y, way.z, length + 0.5) - 0.5;
    if (free < length) camera.position.set(x, y, z).addScaledVector(way, Math.max(1, free));
  }

  /** Straight behind the car, without any easing. */
  function settle() {
    view.yaw = state.heading;
    view.height = state.y;
    kick = 0;
    update(0);
  }

  /** Shaking after something heavy: strength 0 to 1. */
  const knock = (strength) => (jolt = Math.min(1, Math.max(jolt, strength)));

  return { view, update, settle, knock, use: (next) => (around = next) };
}
