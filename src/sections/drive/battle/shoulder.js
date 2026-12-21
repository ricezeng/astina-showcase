import { MathUtils, Vector3 } from 'three';

// The camera in the battlefield: over the robot's shoulder, turned with the mouse or a finger.
// And the one that circles the car while it changes.

const UP = new Vector3(0, 1, 0);
const HIGH = 3.7; // metres over the robot's feet that the camera looks past
const { clamp, lerp, smoothstep } = MathUtils;
export const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** lens(aspect): the angle of view for a screen of this shape. */
export function createShoulder(camera, lens) {
  const look = { yaw: 0, pitch: -0.1 }; // which way it looks: up is +
  const focus = new Vector3();
  const [way, right, at, shaken, side] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  let near = 0; // closer in while aiming
  let far = 1; // how far it can go back before it hits something
  let wide = 0;
  let shake = 0;
  let time = 0;

  /** The view it wants, without putting the camera there. body: the robot. plan: what is in the way. */
  function place(seconds, body, plan, { aiming = false } = {}) {
    const ease = (rate) => 1 - Math.exp(-seconds * rate);
    time += seconds;
    near += ((aiming ? 1 : 0) - near) * ease(9);
    wide += (smoothstep(Math.hypot(body.vx, body.vz), 13, 32) - wide) * ease(4);
    focus.x = body.x;
    focus.z = body.z;
    focus.y += (body.y + HIGH - focus.y) * ease(body.grounded ? 12 : 9);
    if (Math.abs(focus.y - body.y - HIGH) > 7) focus.y = body.y + HIGH;
    way.set(Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), Math.cos(look.yaw) * Math.cos(look.pitch));
    right.crossVectors(way, UP).normalize();
    const tall = camera.aspect < 0.8 ? 0.35 : 1; // on a phone held upright there is no room beside it
    // Beside its head, as far as there is room (aiming, the sight is clear of its shoulder), then back
    // from there, in front of walls, not behind them. With a wall close behind, the camera stays
    // beside the head, not in it.
    const aside = lerp(1.6, 2.5, near) * tall;
    const room = plan.flight(focus.x, focus.y, focus.z, right.x, 0, right.z, aside + 0.5) - 0.5;
    side.copy(focus).addScaledVector(right, clamp(room, 0, aside));
    at.copy(side).addScaledVector(way, -lerp(9.6, 6.3, near) - 1.7 * wide);
    at.y += lerp(0.9, 0.75, near) - look.pitch * 1.5;
    const back = shaken.subVectors(at, side);
    const length = back.length();
    back.divideScalar(length);
    const free = plan.flight(side.x, side.y, side.z, back.x, back.y, back.z, length + 0.6) - 0.6;
    const share = clamp(free / length, 0.05, 1);
    far = share < far ? share : far + (share - far) * ease(4);
    at.copy(side).addScaledVector(back, length * far);
    at.y = Math.max(at.y, plan.ground(at.x, at.z) + 0.55);
    return { at, way };
  }

  function update(seconds, body, plan, options) {
    place(seconds, body, plan, options);
    camera.up.copy(UP);
    camera.position.copy(at);
    camera.lookAt(shaken.copy(at).addScaledVector(way, 60));
    camera.near = 0.15;
    camera.fov = lens(camera.aspect) + 5 + 9 * wide - 7 * near;
    shudder(seconds);
    camera.updateProjectionMatrix();
  }

  /** Shaking after something heavy: strength 0 to 1. */
  const knock = (strength) => (shake = Math.min(1, Math.max(shake, strength)));
  function shudder(seconds) {
    shake *= Math.exp(-seconds * 4.2);
    if (shake < 0.004) return;
    const s = shake * shake * 0.05 + shake * 0.006;
    camera.rotateX(s * (Math.sin(time * 47) + Math.sin(time * 73 + 1)));
    camera.rotateY(s * 0.7 * (Math.sin(time * 53) + Math.sin(time * 89 + 2)));
    camera.rotateZ(s * 0.6 * Math.sin(time * 61));
  }

  /** Turns by this much, radians. */
  function turn(across, up) {
    look.yaw -= across;
    look.pitch = clamp(look.pitch + up, -0.62, 0.95);
  }
  /** Straight to where the robot looks. */
  function settle(body) {
    look.yaw = body.heading;
    look.pitch = -0.1;
    focus.set(body.x, body.y + HIGH, body.z);
    far = 1;
  }

  // ---------------------------------------------------------------- round the car while it changes
  const round = { angle: 0, away: 6, high: 1.7, look: 1, from: null };
  /** Where the camera is now, seen from the car: so that the circle starts there. */
  function notice(centre, heading) {
    const [dx, dz] = [camera.position.x - centre.x, camera.position.z - centre.z];
    Object.assign(round, { angle: angleTo(heading, Math.atan2(dx, dz)), away: Math.hypot(dx, dz), high: camera.position.y - centre.y, look: 1.05, fov: camera.fov });
    round.from = { ...round };
  }
  /** t: 0 to 1 on the way from where it was to these: angle about the car (0 is in front of it), distance, height, height it looks at, angle of view. */
  function circle(seconds, centre, heading, t, to, land = () => -Infinity) {
    time += seconds;
    for (const key of ['angle', 'away', 'high', 'look', 'fov']) round[key] = lerp(round.from[key], to[key], t);
    const angle = heading + round.angle;
    camera.up.copy(UP);
    camera.position.set(centre.x + Math.sin(angle) * round.away, centre.y + round.high, centre.z + Math.cos(angle) * round.away);
    camera.position.y = Math.max(camera.position.y, land(camera.position.x, camera.position.z) + 0.5);
    camera.lookAt(centre.x, centre.y + round.look, centre.z);
    camera.near = 0.1;
    camera.fov = round.fov;
    shudder(seconds);
    camera.updateProjectionMatrix();
  }
  const next = () => (round.from = { ...round });

  return { look, update, place, turn, settle, knock, notice, circle, next, round };
}
