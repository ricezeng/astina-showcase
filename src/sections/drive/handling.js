import { createDrivetrain } from './drivetrain.js';

// How a front-drive car moves. The car is treated as one front and one rear wheel (a "bicycle
// model") with tyres that lose grip gradually past their limit. Engine, clutch and gearbox are in
// drivetrain.js, the ground and its walls in ground.js. Plain numbers only, so it runs and is
// tested in Node.

const G = 9.81;
const AIR = 1.2; // kg per m³
const HEIGHT = 0.45; // centre of mass above the road, m
const LOCK = 0.6; // most the front wheels turn, radians
const STEER_RATE = 2.6; // radians a second the front wheels can turn
const THRUST_TOP = 105; // m/s: where the boost has nothing more to give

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

/** ground: see ground.js. figures: the car's own, as in content.json. */
export function createHandling(ground, figures = {}) {
  const car = { ...CAR, ...figures };
  const { mass, wheelbase: L, wheelRadius: R } = car;
  const a = L * (1 - car.frontWeight); // centre of mass to the front axle
  const b = L * car.frontWeight; // and to the rear axle
  const inertia = mass * a * b * 1.05;
  const near = {};
  let tyres = 1; // grip of the tyres fitted

  const state = {
    x: 0, y: 0, z: 0, heading: 0, // heading 0 faces +z; turning left adds to it
    vx: 0, vy: 0, yawRate: 0, // forward and leftward speed in m/s, turning rate in radians a second
    steer: 0, // front wheel angle, radians, left is +
    throttle: 0, brake: 0, handbrake: false,
    ax: 0, ay: 0, // what the driver feels, m/s², forward and to the left
    slip: 0, slipFront: 0, slipRear: 0, // 0 to 1: how much the tyres slide, and squeal
    loose: false, // whether it is on grass or gravel
    scrape: 0, // how hard the car is rubbing on a barrier, m/s
    knock: 0, // the hardest hit since the last frame, m/s
    s: 0, d: 0, kind: 0, // where on the road
    verge: 0, sea: 0, surface: 0, sunk: false, // how much the wheels are on loose ground, how near the sea is, what the ground is, and whether the car is in deep water
    grade: 0, bank: 0, // how steep the ground is, forward and to the left
    spinFront: 0, spinRear: 0, // how far the wheels have turned, radians
    kmh: 0,
    reversing: 0, // seconds the brake has been held at a stop
    events: [], // what has happened since the last frame: { type: 'shift' }, 'grind', 'pop', 'blowoff' …
  };
  const drivetrain = createDrivetrain(car, state);

  /** Puts the car at a place to begin (see ground.js), stopped: by default on the road nearest to where it is. */
  function reset(where = { x: state.x, z: state.z, heading: state.heading }) {
    ground.start(where, near);
    ground.moved?.();
    drivetrain.reset();
    Object.assign(state, {
      x: near.x, y: near.y, z: near.z, heading: near.heading, s: near.s, d: near.d, kind: near.kind,
      vx: 0, vy: 0, yawRate: 0, steer: 0, ax: 0, ay: 0, slip: 0, scrape: 0, knock: 0, reversing: 0, kmh: 0, throttle: 0, brake: 0,
    });
    slope();
  }

  /** Puts it anywhere. */
  function place(at) {
    Object.assign(state, at);
    ground.moved?.();
    if (ground.at(state.x, state.z, near)) {
      state.y = near.y;
      slope();
    }
  }

  /** Puts it anywhere, rolling at this speed. */
  function roll(at, speed) {
    place({ ...at, vx: speed, vy: 0, yawRate: 0, steer: 0, ax: 0, ay: 0, slip: 0, slipFront: 0, slipRear: 0, scrape: 0, knock: 0, reversing: 0 });
    drivetrain.roll(Math.max(0, speed));
  }

  function slope() {
    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    state.grade = near.slopeX * fx + near.slopeZ * fz;
    state.bank = near.slopeX * fz - near.slopeZ * fx;
  }

  /**
   * Moves the car on by dt seconds. input: throttle and brake 0 to 1, steer -1 (left) to 1 (right),
   * handbrake, and for those who want it clutch and boost.
   */
  function step(dt, input) {
    if (!ground.at(state.x, state.z, near, state.y)) return reset(); // lost: should never happen, as the walls keep it in
    slope();
    state.y = near.y;
    const GRIP = near.grip * tyres;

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
    const braking = state.brake * mass * G * Math.max(1, tyres);
    const sign = Math.sign(speed) || 1;
    const drive = drivetrain.step(dt, input, { speed, grip: GRIP * frontLoad, braking: braking * 0.75 });
    let front = clamp(drive - sign * braking * 0.75, -GRIP * frontLoad, GRIP * frontLoad);
    const thrust = drivetrain.thrust() * mass * Math.max(0, 1 - (speed / THRUST_TOP) ** 2);
    let rear = -sign * Math.min(braking * 0.25, 0.55 * GRIP * rearLoad); // ABS keeps the rear wheels rolling
    let rearGrip = GRIP;
    if (state.handbrake && Math.abs(speed) > 0.5) {
      rear = -sign * GRIP * rearLoad * 0.7;
      rearGrip = GRIP * 0.5; // locked wheels slide
    }

    // Tyres sideways: a slip angle makes a force that grows, then falls off a little.
    const u = Math.max(Math.abs(speed), 1);
    const slipFront = Math.atan2(state.vy + a * state.yawRate, u) - delta * sign;
    const slipRear = Math.atan2(state.vy - b * state.yawRate, u);
    const leftFront = Math.sqrt(Math.max((0.15 * GRIP * frontLoad) ** 2, (GRIP * frontLoad) ** 2 - front * front));
    const leftRear = Math.sqrt(Math.max((0.15 * rearGrip * rearLoad) ** 2, (rearGrip * rearLoad) ** 2 - rear * rear));
    const sideFront = -leftFront * Math.sin(1.4 * Math.atan(14 * slipFront));
    const sideRear = -leftRear * Math.sin(1.4 * Math.atan(16 * slipRear));

    const forceX = front * Math.cos(delta) - sideFront * Math.sin(delta) + rear + thrust
      - 0.5 * AIR * car.drag * speed * Math.abs(speed)
      - 0.013 * mass * G * Math.tanh(speed / 0.4)
      - mass * G * Math.sin(Math.atan(state.grade));
    const forceY = front * Math.sin(delta) + sideFront * Math.cos(delta) + sideRear;
    const turning = a * (front * Math.sin(delta) + sideFront * Math.cos(delta)) - b * sideRear;

    state.ax = forceX / (mass * 1.03); // the wheels have to be spun up too
    state.ay = forceY / mass;
    let vx = state.vx + (state.ax + state.vy * state.yawRate) * dt;
    let vy = state.vy + (state.ay - state.vx * state.yawRate) * dt;
    let yawRate = state.yawRate + (turning / inertia) * dt;

    // Brakes and rolling resistance stop the car; they never push it backwards.
    if (Math.sign(vx) !== Math.sign(speed) && speed !== 0 && (drive + thrust) * sign <= 0) vx = 0;
    // Slow down to a stop and stay there, even on a hill, until the pedal says otherwise.
    if (Math.abs(vx) < 0.25 && state.throttle < 0.05 && !thrust && Math.abs(drive) < 400) {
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

    ground.keep(state, dt);
    const moving = smoothstep(2, 6, Math.hypot(vx, vy));
    state.slipFront = Math.max(clamp((Math.abs(slipFront) - 0.12) * 4, 0, 1) * moving, smoothstep(0.8, 6, Math.abs(state.wheelspin)));
    state.slipRear = clamp((Math.abs(slipRear) - 0.08) * 4 + (state.handbrake && Math.abs(vx) > 2 ? 0.6 : 0), 0, 1) * moving;
    state.slip = Math.max(state.slipFront, state.slipRear);
    state.loose = near.grip < 0.9;
    state.spinFront += ((vx + state.wheelspin) / R) * dt;
    if (!(state.handbrake && Math.abs(vx) > 0.5)) state.spinRear += (vx / R) * dt;
    state.kmh = Math.abs(vx) * 3.6;
  }

  /** Pedals as the driver means them. With the automatic, the brake pedal reverses once the car has stopped. */
  function pedals(dt, { throttle = 0, brake = 0, handbrake = false }) {
    const stopped = Math.abs(state.vx) < 0.6;
    const { gear } = state;
    if (state.gearbox === 'automatic') {
      state.reversing = gear > 0 && stopped && brake > 0.5 && throttle < 0.1 ? state.reversing + dt : 0;
      if (state.reversing > 0.3) drivetrain.change(-1, 0);
      else if (gear < 0 && stopped && throttle > 0.5 && brake < 0.1) drivetrain.change(1, 0);
    }
    const swapped = state.gearbox === 'automatic' && state.gear < 0;
    state.throttle = swapped ? brake : throttle;
    state.brake = swapped ? throttle : brake;
    state.handbrake = handbrake;
  }

  /** Fits mods: see drivetrain.js, and tyres: how much grip they have, 1 for the car's own. */
  function fit({ grip = 1, ...rest }) {
    tyres = grip;
    drivetrain.fit(rest);
  }

  return { state, step, reset, place, roll, car, fit, use: drivetrain.use, shift: drivetrain.shift, select: drivetrain.select };
}
