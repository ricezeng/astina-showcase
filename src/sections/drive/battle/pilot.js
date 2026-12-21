import { createGait } from '../robot/gait.js';

// The robot as its driver moves it: running, skating on its wheels, jumping and flying on its
// jets. Its place and speed are worked out here, gait.js moves its limbs to match.

const RUN = 11; // m/s
const SKATE = 32;
const FALL = 25; // m/s²
const JUMP = 11.5; // m/s
const RADIUS = 1.45;
const TALL = 5;
const FUEL = 1.25; // seconds the jets burn
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** world: { floorAt(x, z, y), keepOut(spot, radius, tall) }: see plan.js. on: { step, land, jump }, called when they happen. */
export function createPilot(hero, world, on) {
  const body = { x: 0, y: 0, z: 0, heading: 0, vx: 0, vy: 0, vz: 0, grounded: true, aiming: 0, aimYaw: 0, aimPitch: 0, skating: false };
  const pilot = { body, gait: null, world, jets: 0, fuel: 1, update, move, hop };
  pilot.gait = createGait(hero, body, { height: (x, z) => pilot.world.floorAt(x, z, body.y), onStep: (place, strength, leg) => on.step(place, strength, leg) });
  let held = false;
  const spot = { x: 0, y: 0, z: 0 };

  /**
   * want: x and z, which way to go in the world and how eagerly (0 to 1), fast, jump (held down),
   * aiming, aimYaw and aimPitch. top: the speed it goes, if not its own.
   */
  function update(seconds, want) {
    const steps = Math.ceil(seconds / 0.017);
    for (let i = 0; i < steps; i++) step(seconds / steps, want);
    pilot.gait.update(seconds);
  }

  function step(dt, want) {
    const eager = Math.min(1, Math.hypot(want.x, want.z));
    const going = eager > 0.08;
    body.skating = want.fast && going;
    body.aiming = want.aiming ? 1 : 0;
    body.aimYaw = want.aimYaw;
    body.aimPitch = want.aimPitch;
    const top = want.top ?? (body.skating ? SKATE : RUN * eager);
    const [tx, tz] = going ? [(want.x / eager) * top, (want.z / eager) * top] : [0, 0];
    const grip = !body.grounded ? 15 : body.skating ? 30 : Math.hypot(body.vx, body.vz) > RUN * 1.15 ? 24 : 48;
    const [dx, dz] = [tx - body.vx, tz - body.vz];
    const share = Math.min(1, (grip * dt) / (Math.hypot(dx, dz) || 1));
    body.vx += dx * share;
    body.vz += dz * share;

    const facing = want.aiming ? want.aimYaw : going ? Math.atan2(body.vx, body.vz) : body.heading;
    body.heading += angleTo(body.heading, facing) * (1 - Math.exp(-dt * (want.aiming ? 12 : body.skating ? 5.5 : 8)));

    // Up: a leap from the ground, then the jets for as long as they last.
    let burning = 0;
    if (want.jump && !held && body.grounded) {
      hop(JUMP);
      on.jump?.();
    } else if (want.jump && !body.grounded && pilot.fuel > 0 && body.vy < 8) {
      burning = 1;
      body.vy += (FALL + 26) * dt;
      pilot.fuel = Math.max(0, pilot.fuel - dt / FUEL);
    }
    held = want.jump;
    pilot.jets += (Math.max(burning, body.skating && body.grounded ? 0.45 : 0) - pilot.jets) * (1 - Math.exp(-dt * 14));
    body.x += body.vx * dt;
    body.z += body.vz * dt;

    Object.assign(spot, body);
    const wall = pilot.world.keepOut(spot, RADIUS, TALL);
    if (wall) {
      [body.x, body.z] = [spot.x, spot.z];
      const into = body.vx * wall.x + body.vz * wall.z;
      if (into < 0) {
        body.vx -= wall.x * into;
        body.vz -= wall.z * into;
      }
    }

    const floor = pilot.world.floorAt(body.x, body.z, body.y);
    if (body.grounded) {
      pilot.fuel = Math.min(1, pilot.fuel + dt / 1.6);
      if (body.y - floor > 1.1) body.grounded = false;
      else body.y += (floor - body.y) * (1 - Math.exp(-dt * 16));
      return;
    }
    body.vy -= FALL * dt;
    body.y += body.vy * dt;
    if (body.y > floor || body.vy > 0) return;
    const speed = -body.vy;
    Object.assign(body, { y: floor, vy: 0, grounded: true });
    pilot.gait.press(speed * 0.42);
    on.land?.(speed);
  }

  /** Off the ground, upwards at this speed. */
  function hop(speed) {
    body.vy = speed;
    body.grounded = false;
  }

  /** To another place, in the same pose. */
  function move(x, y, z, heading) {
    const turn = heading - body.heading;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const turned = (dx, dz) => [cos * dx + sin * dz, -sin * dx + cos * dz];
    pilot.gait.carry((foot) => {
      const [dx, dz] = turned(foot.x - body.x, foot.z - body.z);
      foot.set(x + dx, y + foot.y - body.y, z + dz);
    }, turn, x, z);
    [body.vx, body.vz] = turned(body.vx, body.vz);
    Object.assign(body, { x, y, z, heading, aimYaw: body.aimYaw + turn });
  }

  return pilot;
}
