import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

// How a machine on two legs moves. Feet stay where they were put down while the body passes over
// them, and step to where the body is going to be. The rest follows from that: hips that rise and
// fall, a chest that turns against them, arms that swing or aim. Works in the world, in metres.

const TAU = Math.PI * 2;
const Y = new Vector3(0, 1, 0);
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const { lerp, clamp, smoothstep } = MathUtils;

/** Its proportions and manner. Anything left out is taken from here, which suits the robot. */
const MANNER = {
  hips: 2.34, // height when it stands
  apart: 0.5, // feet from the middle
  ankle: 0.4, // height of the ankle over the sole
  toes: 0.75, // from the ankle to the tips of the toes, for the push off the ground
  heavy: 1, // how far it sinks and sways
  swing: 0.62, // how far the arms swing at a run, radians
  elbow: 0.5, // how bent the arms hang
  out: 0.15, // how far the arms are from the body
  run: 10, // m/s
  knees: 0.16, // how far they point outwards
};

/**
 * machine: joints, legs, arms, stand(), plantFeet(), update(), as in hero.js.
 * body: what moves it: x, y, z, heading, vx, vz, vy, grounded, aiming (0 to 1), aimYaw, aimPitch, skating.
 * height(x, z): the ground under a foot. onStep(place, strength, leg): a foot came down.
 */
export function createGait(machine, body, { manner = {}, height, onStep = () => {} }) {
  const m = { ...MANNER, ...manner };
  const { joints, legs, arms } = machine;
  const feet = legs.map((leg) => ({ leg, at: new Vector3(), from: new Vector3(), yaw: 0, fromYaw: 0, pitch: 0, swing: 1, busy: false }));
  let cycle = 0;
  let striding = 0; // 0 standing, 1 walking or running
  let speed = 0;
  let sink = 0; // the springs in its legs
  let sinking = 0;
  let air = 0; // 0 on the ground, 1 in the air
  let skate = 0;
  let aim = 0;
  let [leanX, leanZ, turning, breath] = [0, 0, 0, 0];
  let [lastX, lastZ, lastHeading] = [0, 0, 0];
  const last = { x: 0, z: 0 };
  const [v, w] = [new Vector3(), new Vector3()];
  const [q, r] = [new Quaternion(), new Quaternion()];
  const e = new Euler(0, 0, 0, 'YXZ');
  const down = new Vector3(0, -1, 0);

  const home = (foot, out, ahead = 0) => {
    const [sin, cos] = [Math.sin(body.heading), Math.cos(body.heading)];
    const side = foot.leg.way * m.apart;
    return out.set(body.x + cos * side + sin * ahead, 0, body.z - sin * side + cos * ahead);
  };

  /** Both feet under the body, at once. */
  function settle() {
    for (const foot of feet) {
      home(foot, foot.at, 0.05 * foot.leg.way);
      foot.at.y = height(foot.at.x, foot.at.z);
      foot.from.copy(foot.at);
      Object.assign(foot, { yaw: body.heading + foot.leg.way * 0.1, swing: 1, busy: false, pitch: 0 });
    }
    [last.x, last.z, lastHeading] = [body.x, body.z, body.heading];
    [lastX, lastZ] = [body.vx, body.vz];
    [cycle, striding, sink, sinking, air, skate, leanX, leanZ, turning, speed] = [0, 0, 0, 0, body.grounded ? 0 : 1, 0, 0, 0, 0, 0];
  }

  /** To another place without a step: put(place) moves each foot. turn: how far the body turns, x and z: where it goes. */
  function carry(put, turn, x, z) {
    for (const foot of feet) {
      put(foot.at);
      put(foot.from);
      foot.yaw += turn;
      foot.fromYaw += turn;
    }
    lastHeading += turn;
    [last.x, last.z] = [x, z];
  }

  /** Lifts a foot high and brings it down hard, standing. onStep then gets a strength of 3. */
  function stomp(way = -1) {
    const foot = feet.find(({ leg }) => leg.way === way);
    foot.from.copy(foot.at);
    Object.assign(foot, { busy: true, own: true, stomps: true, swing: 0, fromYaw: foot.yaw });
  }

  /** A push from above, as when it lands or is hit: metres a second. */
  const press = (push) => (sinking = Math.min(sinking, -push));

  function update(dt) {
    const wanted = Math.hypot(body.vx, body.vz);
    const ease = (rate) => 1 - Math.exp(-dt * rate);
    speed += (wanted - speed) * ease(14);
    const fast = clamp(speed / m.run, 0, 1.25);
    air += ((body.grounded ? 0 : 1) - air) * ease(body.grounded ? 22 : 9);
    skate += ((body.skating && body.grounded ? 1 : 0) - skate) * ease(9);
    aim += (body.aiming - aim) * ease(body.aiming > aim ? 16 : 5);
    breath += dt;
    // A jump to another place, or a hold-up: start afresh.
    if (Math.hypot(body.x - last.x, body.z - last.z) > 6) settle();
    [last.x, last.z] = [body.x, body.z];

    // ---- steps
    const strides = speed > 0.45 && body.grounded && !body.skating;
    striding += ((strides ? 1 : 0) - striding) * ease(8);
    const swinging = lerp(0.4, 0.62, smoothstep(speed, 2, m.run)); // share of each cycle that a foot is in the air
    const rate = lerp(0.62, 1.42, clamp(speed / m.run, 0, 1.15) ** 0.62) * Math.sqrt(2.34 / m.hips); // cycles a second
    if (strides) cycle = (cycle + dt * rate) % 1;
    for (const foot of feet) {
      const { leg } = foot;
      if (body.skating || !body.grounded) {
        // Carried along with the body: skating on its wheels, or in the air.
        const ahead = body.skating && body.grounded ? 0.42 * leg.way + 0.1 : 0.16 * leg.way - 0.12 * clamp(-body.vy / 10, -1, 1);
        home(foot, v, ahead);
        const floor = height(v.x, v.z);
        const up = body.grounded ? floor : Math.max(floor, body.y + 0.1 + 0.42 * clamp(1 - Math.abs(body.vy) / 14, 0, 1) + (leg.way > 0 ? 0.18 : 0));
        const k = foot.busy ? ease(18) : 1 - Math.exp(-dt * 26);
        foot.at.lerp(v.setY(up), foot.carried ? 1 : k);
        foot.yaw += angleTo(foot.yaw, body.heading + leg.way * 0.12) * ease(16);
        foot.pitch += ((body.grounded ? 0 : 0.5) - foot.pitch) * ease(8);
        if (foot.at.distanceToSquared(v) < 0.01) foot.carried = true;
        if (foot.carried) foot.at.copy(v);
        foot.busy = false;
        foot.swing = 1;
        continue;
      }
      if (foot.carried) {
        foot.carried = false;
        foot.at.y = height(foot.at.x, foot.at.z);
        foot.pitch = 0;
        onStep(foot.at, 0.6, leg);
      }
      if (strides) {
        const at = (cycle + (leg.way > 0 ? 0 : 0.5)) % 1;
        const rising = at < swinging;
        if (rising && !foot.busy && at < swinging * 0.7) {
          foot.busy = true;
          foot.own = false;
          foot.from.copy(foot.at);
          foot.fromYaw = foot.yaw;
        }
        if (foot.busy && !foot.own) {
          foot.swing = rising ? at / swinging : 1;
          // It comes down where the body will be halfway through its time on the ground.
          const time = ((swinging - Math.min(at, swinging)) + (1 - swinging) * 0.5) / rate;
          home(foot, v);
          v.x += body.vx * time;
          v.z += body.vz * time;
          land(foot, v, dt, 0.16 + 0.3 * fast);
          if (!rising) arrive(foot, 0.45 + 0.55 * fast);
        }
        if (!foot.busy) foot.pitch = 0.62 * smoothstep(at, 1 - (1 - swinging) * 0.42, 1) * (0.55 + 0.45 * fast); // the heel lifts first
      } else {
        // Standing: a foot that is no longer under the body takes a step of its own.
        const other = feet[0] === foot ? feet[1] : feet[0];
        home(foot, v, 0.05 * leg.way);
        const off = Math.hypot(foot.at.x - v.x, foot.at.z - v.z);
        const twisted = Math.abs(angleTo(foot.yaw, body.heading + leg.way * 0.1));
        if (!foot.busy && !(other.busy && other.swing < 0.75) && (off > 0.3 || twisted > 0.42)) {
          Object.assign(foot, { busy: true, own: true, swing: 0, fromYaw: foot.yaw });
          foot.from.copy(foot.at);
        }
        if (foot.busy) {
          foot.own = true;
          foot.swing = Math.min(1, foot.swing + dt / (foot.stomps ? 0.72 : 0.36));
          land(foot, v, dt, foot.stomps ? 1.05 : 0.14);
          if (foot.swing >= 1) arrive(foot, foot.stomps ? 3 : 0.4);
        } else foot.pitch *= 1 - ease(14);
      }
    }

    // ---- hips
    const two = cycle * TAU * 2;
    const bounce = striding * (1 - skate) * (0.035 + 0.075 * fast) * m.heavy;
    const running = smoothstep(speed, m.run * 0.45, m.run * 0.9);
    const bob = bounce * lerp(-Math.cos(two + 0.5), Math.cos(two - 0.9), running);
    sinking += (-150 * sink - 17 * sinking) * dt;
    sink = clamp(sink + sinking * dt, -0.95, 0.12);
    const [ax, az] = [(body.vx - lastX) / Math.max(dt, 1e-3), (body.vz - lastZ) / Math.max(dt, 1e-3)];
    [lastX, lastZ] = [body.vx, body.vz];
    const [sin, cos] = [Math.sin(body.heading), Math.cos(body.heading)];
    const [forward, sideways] = [sin * body.vx + cos * body.vz, cos * body.vx - sin * body.vz];
    const [pushF, pushS] = [sin * ax + cos * az, cos * ax - sin * az];
    leanX += (clamp(forward * 0.016 + pushF * 0.006, -0.2, 0.3) + skate * 0.2 - leanX) * ease(6);
    leanZ += (clamp(-sideways * 0.012 - pushS * 0.005, -0.18, 0.18) - leanZ) * ease(6);
    turning += (clamp(angleTo(lastHeading, body.heading) / Math.max(dt, 1e-3), -4, 4) - turning) * ease(7);
    lastHeading = body.heading;
    const rolling = Math.sin(cycle * TAU) * striding * (1 - skate);
    const crouch = 0.05 + 0.12 * fast * striding + 0.34 * skate + 0.1 * aim * (1 - fast);
    machine.stand();
    const { pelvis, waist, chest, neck, head } = joints;
    // Between the two feet when it stands, so that a machine on a slope or a step stays level.
    const under = body.grounded ? Math.min(0, Math.min(...feet.map((foot) => foot.at.y)) - body.y + 0.05) * 0.8 : 0;
    pelvis.position.set(rolling * -0.07 * m.heavy, m.hips - crouch + bob + sink * m.heavy + under - 0.12 * air, 0.02 - leanX * 0.25);
    pelvis.turn.setFromEuler(e.set(leanX * 0.55, -rolling * 0.14 + turning * 0.05, leanZ * 0.6 + rolling * 0.045 - turning * speed * 0.004));

    // ---- chest and head look where it aims
    const facing = clamp(angleTo(body.heading, body.aimYaw), -1.25, 1.25);
    const level = clamp(body.aimPitch, -0.7, 0.9);
    const breathe = Math.sin(breath * 1.6) * 0.012 * (1 - striding);
    const twist = lerp(rolling * 0.2, facing, Math.max(aim, 0.35 * (1 - striding)));
    waist.turn.setFromEuler(e.set(leanX * 0.3 + breathe - level * 0.12 * aim, twist * 0.42, -rolling * 0.03));
    chest.turn.setFromEuler(e.set(leanX * 0.1 - breathe - level * 0.2 * aim + 0.1 * skate, twist * 0.5, leanZ * 0.2 - rolling * 0.03));
    neck.turn.setFromEuler(e.set(-leanX * 0.5 - level * 0.22, (facing - twist) * 0.4, 0));
    head.turn.setFromEuler(e.set(-leanX * 0.35 - level * 0.3, (facing - twist) * 0.5, -leanZ * 0.4));

    // ---- arms
    for (const { way, upper, lower, end } of arms) {
      const swing = Math.sin(cycle * TAU + (way > 0 ? Math.PI : 0) - 0.5) * striding * (1 - skate) * m.swing * (0.35 + 0.65 * fast);
      const flex = m.elbow + 0.75 * fast * striding + 0.35 * skate + 0.4 * air;
      upper.turn.setFromEuler(e.set(-swing + 0.12 + 0.3 * skate - 0.1 * air, 0, way * (m.out + 0.12 * fast + 0.3 * air + 0.14 * skate) + breathe));
      lower.turn.setFromEuler(e.set(-flex - Math.max(0, swing) * 0.5, 0, way * -0.08));
      end.turn.setFromEuler(e.set(-0.1, way * 0.2, way * -0.12));
    }

    // ---- into the machine's own space
    for (const foot of feet) {
      const { leg } = foot;
      const [dx, dz] = [foot.at.x - body.x, foot.at.z - body.z];
      leg.target.set(cos * dx - sin * dz, foot.at.y - body.y + m.ankle, sin * dx + cos * dz);
      const yaw = angleTo(body.heading, foot.yaw);
      // The foot tips over its toes, so that lifts and moves the ankle too.
      const lift = Math.max(0, foot.pitch);
      leg.target.y += Math.sin(lift) * m.toes * 0.75;
      leg.target.x += Math.sin(yaw) * (1 - Math.cos(lift)) * m.toes;
      leg.target.z += Math.cos(yaw) * (1 - Math.cos(lift)) * m.toes;
      leg.level.setFromEuler(e.set(foot.pitch, yaw, 0));
      leg.bend.set(Math.sin(yaw) + leg.way * m.knees, 0.12, Math.cos(yaw));
    }
    machine.plantFeet();
    machine.update();
    if (aim > 0.01) point(level);
  }

  function land(foot, place, dt, high) {
    const s = foot.swing;
    const t = s * s * (3 - 2 * s);
    foot.at.lerpVectors(foot.from, place, t);
    const floor = height(foot.at.x, foot.at.z);
    foot.at.y = Math.max(lerp(foot.from.y, height(place.x, place.z), t), floor) + Math.sin(Math.PI * s ** (foot.stomps ? 1.9 : 0.85)) * high;
    foot.yaw = foot.fromYaw + angleTo(foot.fromYaw, body.heading + foot.leg.way * 0.1) * t;
    foot.pitch = lerp(0.62, 0, smoothstep(s, 0, 0.45)) * (0.4 + high) - 0.3 * smoothstep(s, 0.45, 0.8) * smoothstep(1 - s, 0, 0.12);
  }
  function arrive(foot, strength) {
    foot.busy = foot.stomps = false;
    foot.swing = 1;
    foot.pitch = 0;
    foot.at.y = height(foot.at.x, foot.at.z);
    sinking = Math.min(sinking, -0.35 * strength * m.heavy);
    onStep(foot.at, strength, foot.leg);
  }

  /** Turns the forearms so that they point where it aims. */
  function point(level) {
    const yaw = clamp(angleTo(body.heading, body.aimYaw), -1.7, 1.7);
    v.set(Math.sin(yaw) * Math.cos(level), Math.sin(level), Math.cos(yaw) * Math.cos(level));
    for (const { way, upper, lower, kick = 0 } of arms) {
      const share = aim * (upper.busy ?? 1);
      // The upper arm goes back a little and out, in the chest's space.
      q.setFromEuler(e.set(0.34 - level * 0.5 + kick * 0.25, 0, way * 0.3));
      upper.turn.slerp(q, share);
      machine.update();
      r.setFromRotationMatrix(upper.matrix).invert();
      w.copy(v).applyAxisAngle(Y, way * -0.02);
      q.setFromUnitVectors(down, w);
      q.premultiply(r);
      lower.turn.slerp(q, share);
      lower.position.y += kick * 0.14;
    }
    machine.update();
  }

  settle();
  return { update, settle, press, stomp, carry, feet, get aim() { return aim; }, get speed() { return speed; } };
}
