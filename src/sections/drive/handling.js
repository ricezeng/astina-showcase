// Simple arcade handling for a front-drive car. The car is treated as one front and one
// rear wheel (a "bicycle model") with tyres that lose grip gradually past their limit.
// An automatic gearbox shifts for you. Plain numbers only, so it runs and is tested in Node.

const G = 9.81;
const AIR = 1.2; // kg per m³
const HEIGHT = 0.45; // centre of mass above the road, m
const GRIP = 1; // dry asphalt
const LOCK = 0.6; // most the front wheels turn, radians
const STEER_RATE = 2.6; // radians a second the front wheels can turn
const SHIFT_TIME = 0.24; // seconds without drive while changing gear
const REVERSE_TOP = 6; // m/s
const HALF_CAR = 0.9; // from the middle of the car to its side, mirrors included

/** A car's figures, as in content.json. Anything left out is taken from here. */
export const CAR = {
  mass: 1150, // kg
  power: 92, // kW
  powerRpm: 6000,
  torque: 160, // Nm
  torqueRpm: 4000,
  redline: 7000,
  idle: 850,
  gears: [3.307, 1.833, 1.31, 1.03, 0.795],
  reverse: 3.25,
  final: 4.105,
  wheelbase: 2.602, // m
  frontWeight: 0.62, // share of the weight on the front wheels
  wheelRadius: 0.29, // m
  drag: 0.63, // drag coefficient times frontal area, m²
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (from, to, x) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const toward = (value, target, most) => value + clamp(target - value, -most, most);

/**
 * road: from createRoad(). edges(s): how far the barriers or the edge of the verge are to the
 * left and right of the road's centre line at s, as [left, right] in metres.
 */
export function createHandling(road, edges, figures = {}) {
  const car = { ...CAR, ...figures };
  const { mass, wheelbase: L, wheelRadius: R } = car;
  const a = L * (1 - car.frontWeight); // centre of mass to the front axle
  const b = L * car.frontWeight; // and to the rear axle
  const inertia = mass * a * b * 1.05;
  const torqueAt = torqueCurve(car);
  const ratio = (gear) => (gear < 0 ? -car.reverse : car.gears[gear - 1]) * car.final;
  const wheelRpm = (speed, gear) => (speed / R) * ratio(gear) * (60 / (2 * Math.PI));
  const near = {};

  const state = {
    x: 0, y: 0, z: 0, heading: 0, // heading 0 faces +z; turning left adds to it
    vx: 0, vy: 0, yawRate: 0, // forward and leftward speed in m/s, turning rate in radians a second
    steer: 0, // front wheel angle, radians, left is +
    gear: 1, rpm: car.idle, shifting: 0, nextGear: 1, sinceShift: 1,
    throttle: 0, brake: 0, handbrake: false,
    ax: 0, ay: 0, // what the driver feels, m/s², forward and to the left
    slip: 0, // 0 to 1: how much the tyres squeal
    scrape: 0, // how hard the car is rubbing on a barrier, m/s
    knock: 0, // the hardest hit since the last frame, m/s
    s: 0, d: 0, grade: 0, kind: 0, // where on the road
    spinFront: 0, spinRear: 0, // how far the wheels have turned, radians
    kmh: 0,
    reversing: 0, // seconds the brake has been held at a stop
    lost: 0,
  };

  /** Puts the car back on the road at s, in the left lane, facing along it, stopped. */
  function reset(s = state.s, lane = road.half / 2) {
    road.at(((s % road.length) + road.length) % road.length, near);
    Object.assign(state, {
      x: near.x + near.tz * lane, z: near.z - near.tx * lane, y: near.y,
      heading: Math.atan2(near.tx, near.tz),
      vx: 0, vy: 0, yawRate: 0, steer: 0, gear: 1, nextGear: 1, shifting: 0, rpm: car.idle,
      ax: 0, ay: 0, slip: 0, scrape: 0, knock: 0, s: near.s, d: lane, grade: near.grade, kind: near.kind, reversing: 0, kmh: 0, throttle: 0, brake: 0,
    });
  }

  /** Moves the car on by dt seconds. input: throttle and brake 0 to 1, steer -1 (left) to 1 (right), handbrake. */
  function step(dt, input) {
    const where = road.nearest(state.x, state.z, 30, near);
    if (!where) return reset(state.s); // lost: should never happen, as the barriers keep it on the road
    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    const along = fx * near.tx + fz * near.tz; // 1 when facing along the road, -1 when facing back
    state.grade = near.grade * along;
    state.y = near.y;

    pedals(dt, input);
    const speed = state.vx;

    // Steering: less lock at speed, about as much as the tyres can use.
    const most = Math.min(LOCK, (L * GRIP * G * 0.95) / Math.max(speed * speed, 1) + 0.075);
    state.steer = toward(state.steer, -clamp(input.steer, -1, 1) * most, STEER_RATE * dt);
    const delta = state.steer;

    // Weight moves forward under braking and back under power.
    const frontLoad = Math.max(0.15, (mass * (G * b - state.ax * HEIGHT)) / L);
    const rearLoad = Math.max(0.15, (mass * (G * a + state.ax * HEIGHT)) / L);

    // Engine and brakes, at the tyres.
    const drive = engine(dt, speed);
    const braking = state.brake * mass * G;
    const sign = Math.sign(speed) || 1;
    let front = clamp(drive - sign * braking * 0.75, -GRIP * frontLoad, GRIP * frontLoad);
    let rear = -sign * Math.min(braking * 0.25, 0.55 * GRIP * rearLoad); // ABS keeps the rear wheels rolling
    let rearGrip = GRIP;
    if (state.handbrake && Math.abs(speed) > 0.5) {
      rear = -sign * GRIP * rearLoad * 0.7;
      rearGrip = GRIP * 0.5; // locked wheels slide
    }
    const wheelspin = Math.max(0, drive - GRIP * frontLoad) / (GRIP * frontLoad);

    // Tyres sideways: a slip angle makes a force that grows, then falls off a little.
    const u = Math.max(Math.abs(speed), 1);
    const slipFront = Math.atan2(state.vy + a * state.yawRate, u) - delta * sign;
    const slipRear = Math.atan2(state.vy - b * state.yawRate, u);
    const leftFront = Math.sqrt(Math.max((0.15 * GRIP * frontLoad) ** 2, (GRIP * frontLoad) ** 2 - front * front));
    const leftRear = Math.sqrt(Math.max((0.15 * rearGrip * rearLoad) ** 2, (rearGrip * rearLoad) ** 2 - rear * rear));
    const sideFront = -leftFront * Math.sin(1.4 * Math.atan(14 * slipFront));
    const sideRear = -leftRear * Math.sin(1.4 * Math.atan(16 * slipRear));

    const forceX = front * Math.cos(delta) - sideFront * Math.sin(delta) + rear
      - 0.5 * AIR * car.drag * speed * Math.abs(speed)
      - 0.013 * mass * G * Math.tanh(speed / 0.4)
      - mass * G * Math.sin(Math.atan(state.grade));
    const forceY = front * Math.sin(delta) + sideFront * Math.cos(delta) + sideRear;
    const turning = a * (front * Math.sin(delta) + sideFront * Math.cos(delta)) - b * sideRear;

    // The engine and gears spin up too, so the car gathers speed slower in the low gears.
    const spinning = state.shifting > 0 ? 0 : ratio(state.gear) ** 2;
    state.ax = forceX / (mass * (1.04 + 0.0025 * spinning));
    state.ay = forceY / mass;
    let vx = state.vx + (state.ax + state.vy * state.yawRate) * dt;
    let vy = state.vy + (state.ay - state.vx * state.yawRate) * dt;
    let yawRate = state.yawRate + (turning / inertia) * dt;

    // Brakes and rolling resistance stop the car; they never push it backwards.
    if (Math.sign(vx) !== Math.sign(speed) && speed !== 0 && drive * sign <= 0) vx = 0;
    // Slow down to a stop and stay there, even on a hill, until the pedal says otherwise.
    if (Math.abs(vx) < 0.25 && state.throttle < 0.05 && (state.gear > 0 ? true : state.brake < 0.05)) {
      vx = 0;
      vy *= 0.8;
    }

    // A gentle stability aid: if the tail steps out without the handbrake, it is caught.
    if (!state.handbrake && vx > 5 && Math.abs(slipRear) > 0.06) {
      const most = (GRIP * G) / vx;
      const expected = clamp((vx * Math.tan(delta)) / L, -most, most);
      yawRate -= (yawRate - expected) * (1 - Math.exp(-dt * 4));
    }

    // At walking pace the tyres can't slip much: the car simply goes where the wheels point.
    const kinematic = 1 - smoothstep(2, 5, vx);
    if (kinematic > 0) {
      const turn = (vx * Math.tan(delta)) / L;
      yawRate = lerp(yawRate, turn, kinematic);
      vy = lerp(vy, b * turn, kinematic);
    }

    state.vx = vx;
    state.vy = vy;
    state.yawRate = yawRate;
    state.heading += yawRate * dt;
    const sin = Math.sin(state.heading);
    const cos = Math.cos(state.heading);
    state.x += (sin * vx + cos * vy) * dt;
    state.z += (cos * vx - sin * vy) * dt;

    barriers(dt);
    const sliding = Math.max(Math.abs(slipRear) - 0.08, Math.abs(slipFront) - 0.12, 0) * 4 + wheelspin * 0.8 + (state.handbrake && Math.abs(vx) > 2 ? 0.6 : 0);
    state.slip = clamp(sliding, 0, 1) * smoothstep(2, 6, Math.hypot(vx, vy));
    state.spinFront += (vx / R) * (1 + wheelspin * 0.6) * dt;
    if (!(state.handbrake && Math.abs(vx) > 0.5)) state.spinRear += (vx / R) * dt;
    state.kmh = Math.abs(vx) * 3.6;
  }

  /** Pedals as the driver means them: the brake pedal reverses once the car has stopped. */
  function pedals(dt, { throttle = 0, brake = 0, handbrake = false }) {
    const stopped = Math.abs(state.vx) < 0.6;
    if (state.gear > 0) {
      state.reversing = stopped && brake > 0.5 && throttle < 0.1 ? state.reversing + dt : 0;
      if (state.reversing > 0.3) changeGear(-1);
    } else if (stopped && throttle > 0.5 && brake < 0.1) changeGear(1);
    const backwards = state.gear < 0;
    state.throttle = backwards ? brake : throttle;
    state.brake = backwards ? throttle : brake;
    state.handbrake = handbrake;
  }

  function changeGear(gear, time = 0) {
    state.nextGear = gear;
    state.shifting = time;
    state.sinceShift = 0;
    if (!time) state.gear = gear;
  }

  /** The engine's force at the front tyres, and its revs. Changes gear like an automatic. */
  function engine(dt, speed) {
    state.sinceShift += dt;
    if (state.shifting > 0) {
      state.shifting -= dt;
      const target = Math.max(car.idle, Math.abs(wheelRpm(speed, state.nextGear)));
      state.rpm = lerp(state.rpm, target, 1 - Math.exp(-dt * 25));
      if (state.shifting <= 0) state.gear = state.nextGear;
      return engineBraking(speed) * 0.3;
    }
    const { gear, throttle } = state;
    const turning = Math.abs(wheelRpm(speed, gear));
    // Pulling away, the clutch slips so the engine keeps its revs.
    const clutch = (gear === 1 || gear < 0) && turning < car.idle + 900;
    const target = clutch ? Math.max(turning, car.idle + throttle * 1900) : Math.max(turning, car.idle);
    state.rpm = clutch ? lerp(state.rpm, target, 1 - Math.exp(-dt * 8)) : target;
    if (state.rpm > car.redline + 150) state.rpm = car.redline + 150;

    if (gear > 0) automatic(speed);
    const limited = state.rpm >= car.redline + 100 || (gear < 0 && -speed > REVERSE_TOP);
    if (throttle < 0.02 || limited) return clutch ? 0 : engineBraking(speed);
    return (torqueAt(state.rpm) * throttle * ratio(gear) * 0.88) / R;
  }

  function engineBraking(speed) {
    if (Math.abs(speed) < 1) return 0;
    return (-(18 + 0.006 * state.rpm) * Math.abs(ratio(state.gear)) * Math.sign(speed)) / R;
  }

  function automatic(speed) {
    const { gear, throttle, rpm, sinceShift } = state;
    if (sinceShift < 0.7) return;
    const up = lerp(2800, car.redline - 250, throttle ** 1.3);
    const down = lerp(1300, car.redline * 0.58, throttle ** 2);
    const lower = wheelRpm(speed, gear - 1);
    if (gear < car.gears.length && rpm > up) changeGear(gear + 1, SHIFT_TIME);
    else if (gear > 1 && rpm < down && lower < up - 400) changeGear(gear - 1, SHIFT_TIME * 0.7);
    else if (gear > 1 && throttle > 0.9 && lower < car.redline - 1300 && speed > 5) changeGear(gear - 1, SHIFT_TIME * 0.7); // kickdown
  }

  /** Keeps the car between the barriers, losing speed as it scrapes along them. */
  function barriers(dt) {
    state.scrape = 0;
    const where = road.nearest(state.x, state.z, 30, near);
    if (!where) return;
    state.s = near.s;
    state.d = near.d;
    state.kind = near.kind;
    const [leftWall, rightWall] = edges(near.s);
    const left = leftWall - HALF_CAR;
    const right = rightWall - HALF_CAR;
    const over = near.d > left ? near.d - left : near.d < -right ? near.d + right : 0;
    if (!over) return;
    // The wall faces back towards the road: n points into it.
    const side = Math.sign(over);
    const nx = near.tz * side;
    const nz = -near.tx * side;
    state.x -= nx * Math.abs(over);
    state.z -= nz * Math.abs(over);
    state.d -= over;
    const sin = Math.sin(state.heading);
    const cos = Math.cos(state.heading);
    let wx = sin * state.vx + cos * state.vy;
    let wz = cos * state.vx - sin * state.vy;
    const into = wx * nx + wz * nz;
    if (into > 0) {
      wx -= nx * into * 1.15;
      wz -= nz * into * 1.15;
      // Rubbing along the wall slows the car.
      const tangent = wx * near.tx + wz * near.tz;
      const kept = Math.max(0, Math.abs(tangent) - into * 0.35 - 2.5 * dt) / (Math.abs(tangent) || 1);
      wx *= kept;
      wz *= kept;
      state.knock = Math.max(state.knock, into);
    }
    state.scrape = Math.hypot(wx, wz);
    state.vx = sin * wx + cos * wz;
    state.vy = cos * wx - sin * wz;
    // Nose into the wall: the car is turned to run along it.
    const facing = Math.atan2(near.tx, near.tz) + (Math.cos(state.heading - Math.atan2(near.tx, near.tz)) < 0 ? Math.PI : 0);
    let turn = Math.atan2(Math.sin(facing - state.heading), Math.cos(facing - state.heading));
    if (Math.sign(turn) === side * Math.sign(state.vx || 1)) turn = 0; // already turning away from it
    state.heading += turn * (1 - Math.exp(-dt * Math.min(8, Math.abs(state.vx) * 0.6)));
    state.yawRate *= Math.exp(-dt * 10);
  }

  return { state, step, reset, car, halfWidth: HALF_CAR };
}

/** Torque in Nm at any engine speed, through the figures given for the car. */
export function torqueCurve({ power, powerRpm, torque, torqueRpm, redline, idle }) {
  const atPower = (power * 1000) / ((powerRpm * 2 * Math.PI) / 60);
  const points = [
    [0, torque * 0.5],
    [idle, torque * 0.66],
    [torqueRpm * 0.5, torque * 0.86],
    [torqueRpm, torque],
    [powerRpm, atPower],
    [redline, atPower * 0.87],
    [redline + 600, atPower * 0.4],
  ];
  return (rpm) => {
    for (let i = 1; i < points.length; i++) {
      const [r1, t1] = points[i];
      if (rpm <= r1) {
        const [r0, t0] = points[i - 1];
        return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
      }
    }
    return points.at(-1)[1];
  };
}
