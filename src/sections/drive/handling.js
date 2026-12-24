import { createDrivetrain } from './drivetrain.js';

// How a front-drive car moves. Across the ground the car is treated as one front and one rear wheel
// (a "bicycle model") with tyres that lose grip gradually past their limit. Up and down, each of
// its four wheels follows the ground on its own spring and damper, so the body pitches, rolls and
// bumps, and how hard each pair of wheels presses on the ground is what their tyres can grip
// with: in the air, nothing. Engine, clutch and gearbox are in drivetrain.js, the ground and its
// walls in ground.js. Plain numbers only, so it runs and is tested in Node.

const G = 9.81;
const AIR = 1.2; // kg per m³
const HEIGHT = 0.45; // centre of mass above the road, m
const ROLL_HEIGHT = 0.4; // centre of mass above the line the body rolls about, m
const LOCK = 0.6; // most the front wheels turn, radians
const STEER_RATE = 2.6; // radians a second the front wheels can turn
const THRUST_TOP = 105; // m/s: where the boost has nothing more to give

// The springs and dampers.
const RIDE = [1.45, 1.6]; // how many times a second the body bobs on the front springs, and on the rear
const DAMPING = { bump: 0.34, rebound: 0.58 }; // shares of the damping that would stop a bob dead, as a spring is squeezed and as it stretches
const KNEE = 0.25; // m/s: squeezed or stretched faster than this, the dampers firm up less
const TRAVEL = 0.085; // m a wheel can rise from where it rests before it meets its bump stop
const STOP = 0.04; // m of rubber in the bump stop; past it, the ground lifts the body
const GYRATION = { pitch: 1.15, roll: 0.58 }; // m: how far the body's mass is spread along it, and across it
const WHEEL_MASS = [32, 26]; // kg of each front wheel, with its tyre, brake and hub, and of each rear one
const TYRE = { stiffness: 190000, damping: 300, most: 0.09 }; // N/m, N for each m/s, and m it can be squashed before the rim hits
const HANG = 0.075; // m a wheel can drop from where it rests before its strut is stretched all the way
const DROOP = 10; // how much stiffer than the spring the strut is then
const SUBSTEPS = 4; // the wheels bounce quickly, so the springs are worked out this many times a step
const TYRE_LAG = 0.02; // seconds the tyres take to feel a change of load
const MOST_TILT = 0.6; // radians the body can pitch or roll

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
  track: 1.62, // m between the left and right wheels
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

  // The four wheels: front left, front right, rear left and rear right. Each has its own mass, on
  // a tyre that gives a little, and holds up the body on a spring and damper.
  const T = car.track / 2;
  const wheels = [0, 1, 2, 3].map((i) => {
    const front = i < 2;
    const own = WHEEL_MASS[front ? 0 : 1];
    const corner = (mass * G * (front ? car.frontWeight : 1 - car.frontWeight)) / 2; // N on the ground under this wheel, standing
    const weight = corner - own * G; // N on its spring
    const bob = 2 * Math.PI * RIDE[front ? 0 : 1];
    const stiffness = (weight / G) * bob * bob; // N/m
    const critical = 2 * (weight / G) * bob; // N for each m/s
    return {
      mass: own,
      weight,
      stiffness,
      rest: weight / stiffness, // m its spring is squeezed, standing
      squashed: corner / TYRE.stiffness, // m its tyre is squashed, standing
      bump: critical * DAMPING.bump,
      rebound: critical * DAMPING.rebound,
      height: 0, // where the bottom of its tyre would be, squashed as it is standing
      speed: 0, // m/s up
      ground: 0, // the height of the ground under it
      rate: 0, // how fast that rises, m/s
      before: 0, // and a step ago
      squeeze: 0, // m its spring is squeezed
      load: 0, // N its tyre presses on the ground with: 0 in the air
      grip: 1,
      found: {}, // what ground.at() says
    };
  });
  // The body: its mass is what the springs hold up, and its centre is where they balance. Where
  // each wheel is along the car from its middle, where it is drawn; from the body's centre of
  // mass, a little ahead of that; and to the left.
  const sprung = mass - 2 * (WHEEL_MASS[0] + WHEEL_MASS[1]);
  const bodyFront = (L * wheels[2].weight) / (wheels[0].weight + wheels[2].weight); // its centre of mass to the front axle
  const ahead = L / 2 - bodyFront; // the centre of mass is this far ahead of the middle
  const ALONG = [L / 2, L / 2, -L / 2, -L / 2];
  const LEVER = [bodyFront, bodyFront, bodyFront - L, bodyFront - L];
  const ACROSS = [T, -T, T, -T];
  const body = { lift: 0, rise: 0, pitchRate: 0, rollRate: 0 }; // lift: the height of the ground under its centre of mass, as it sits; rise: m/s up
  const load = { front: 0, rear: 0 }; // N, as the tyres feel it
  const pitchInertia = sprung * GYRATION.pitch ** 2;
  const rollInertia = sprung * GYRATION.roll ** 2;

  const state = {
    x: 0, y: 0, z: 0, heading: 0, // heading 0 faces +z; turning left adds to it. y: the height of the middle of the car's underside, as it rests on its wheels
    vx: 0, vy: 0, yawRate: 0, // forward and leftward speed in m/s, turning rate in radians a second
    pitch: 0, roll: 0, // how far the body is turned nose up, and left side up, radians
    steer: 0, // front wheel angle, radians, left is +
    throttle: 0, brake: 0, handbrake: false,
    ax: 0, ay: 0, // what the driver feels, m/s², forward and to the left
    slip: 0, slipFront: 0, slipRear: 0, // 0 to 1: how much the tyres slide, and squeal
    loose: false, // whether it is on grass or gravel
    scrape: 0, // how hard the car is rubbing on a barrier, m/s
    knock: 0, // the hardest hit since the last frame, m/s
    bump: 0, // the fastest a wheel was pushed up since the last frame, m/s
    s: 0, d: 0, kind: 0, // where on the road
    verge: 0, sea: 0, surface: 0, sunk: false, // how much the wheels are on loose ground, how near the sea is, what the ground is, and whether the car is in deep water
    grade: 0, bank: 0, floor: 0, // how steep the ground under the car is, forward and to the left, and its height under the middle
    travel: [0, 0, 0, 0], // m each wheel is up from where it rests: front left, front right, rear left, rear right
    contact: 1, // the share of the car's weight on the ground: 0 in the air
    loads: [0.3, 0.3, 0.2, 0.2], // the share of it on each tyre, in the same order as travel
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
    sit();
  }

  /** Puts it anywhere. */
  function place(at) {
    Object.assign(state, at);
    ground.moved?.();
    sit();
  }

  /** Puts it anywhere, rolling at this speed. */
  function roll(at, speed) {
    place({ ...at, vx: speed, vy: 0, yawRate: 0, steer: 0, ax: 0, ay: 0, slip: 0, slipFront: 0, slipRear: 0, scrape: 0, knock: 0, reversing: 0 });
    drivetrain.roll(Math.max(0, speed));
  }

  /** Where wheel i would touch the ground if it rested, as the body is now. */
  const height = (i) => body.lift + LEVER[i] * Math.sin(state.pitch) + ACROSS[i] * Math.sin(state.roll);

  /**
   * Finds the ground under each wheel, and the slopes and height of the ground under the car.
   * known: whether the body's height is known, which tells the top of a bridge from what is
   * under it; if not, the car is on top. How many wheels found ground.
   */
  function feel(known = true) {
    const sin = Math.sin(state.heading);
    const cos = Math.cos(state.heading);
    let found = 0;
    for (let i = 0; i < 4; i++) {
      const wheel = wheels[i];
      const x = state.x + sin * ALONG[i] + cos * ACROSS[i];
      const z = state.z + cos * ALONG[i] - sin * ACROSS[i];
      if (!ground.at(x, z, wheel.found, known ? height(i) : undefined)) continue;
      wheel.ground = wheel.found.y;
      wheel.grip = wheel.found.grip;
      found++;
    }
    const fl = wheels[0].ground;
    const fr = wheels[1].ground;
    const rl = wheels[2].ground;
    const rr = wheels[3].ground;
    state.grade = (fl + fr - rl - rr) / (2 * L);
    state.bank = (fl - fr + rl - rr) / (4 * T);
    state.floor = (fl + fr + rl + rr) / 4;
    return found;
  }

  /** The body at rest on its springs, on the ground where the car is now, moving with it. */
  function sit() {
    if (!feel(false)) return;
    state.pitch = Math.atan(state.grade);
    state.roll = Math.atan(state.bank);
    body.lift = state.floor + ahead * state.grade;
    body.rise = state.vx * state.grade;
    body.pitchRate = 0;
    body.rollRate = 0;
    for (let i = 0; i < 4; i++) {
      const wheel = wheels[i];
      wheel.before = wheel.ground;
      wheel.height = wheel.ground;
      wheel.speed = body.rise;
      wheel.squeeze = wheel.rest + wheel.ground - height(i);
      wheel.load = wheel.weight + wheel.mass * G;
    }
    load.front = wheels[0].load + wheels[1].load;
    load.rear = wheels[2].load + wheels[3].load;
    pose();
  }

  /** What follows from where the body is: its height where the car is drawn, how far up each wheel is, and how much weight is on the ground. */
  function pose() {
    state.y = body.lift - ahead * Math.sin(state.pitch);
    let down = 0;
    for (let i = 0; i < 4; i++) {
      const wheel = wheels[i];
      state.travel[i] = clamp(wheel.squeeze - wheel.rest, -HANG, TRAVEL + STOP);
      state.loads[i] = wheel.load / (mass * G);
      down += wheel.load;
    }
    state.contact = down / (mass * G);
  }

  /**
   * The wheels and the body on their springs, for dt seconds. The ground under each wheel goes
   * from where it was a step ago to where it is now. Each tyre pushes its wheel up, as much as it
   * is squashed; each strut, its spring, bump stop and damper, pushes the wheel down and the body
   * up. The body pitches and rolls too, and the tyres' push at the ground, below its centre of
   * mass, makes it dip under braking, squat under power and lean out of bends.
   */
  function suspend(dt) {
    const h = dt / SUBSTEPS;
    let fastest = 0;
    for (const wheel of wheels) {
      wheel.rate = (wheel.ground - wheel.before) / dt; // how fast the ground under it rises
      wheel.load = 0;
    }
    for (let k = 1; k <= SUBSTEPS; k++) {
      const sinP = Math.sin(state.pitch);
      const sinR = Math.sin(state.roll);
      const pitching = Math.cos(state.pitch) * body.pitchRate;
      const rolling = Math.cos(state.roll) * body.rollRate;
      let up = 0;
      let pitch = sprung * state.ax * HEIGHT;
      let roll = sprung * state.ay * ROLL_HEIGHT;
      for (let i = 0; i < 4; i++) {
        const wheel = wheels[i];
        const ground = wheel.before + (wheel.ground - wheel.before) * (k / SUBSTEPS);
        // The tyre: it can push, but not pull.
        const squashed = ground - wheel.height + wheel.squashed;
        const tyre = squashed > 0 ? Math.max(0, TYRE.stiffness * squashed + TYRE.damping * (wheel.rate - wheel.speed)) : 0;
        // The strut, between the wheel and the body above it.
        const over = body.lift + LEVER[i] * sinP + ACROSS[i] * sinR;
        const squeeze = wheel.rest + wheel.height - over;
        const rate = wheel.speed - (body.rise + LEVER[i] * pitching + ACROSS[i] * rolling); // how fast it is being squeezed
        const out = wheel.rest - HANG; // how squeezed it is when the strut is stretched all the way
        let strut = wheel.stiffness * (squeeze > out ? squeeze : out + (squeeze - out) * DROOP);
        const beyond = squeeze - wheel.rest - TRAVEL;
        if (beyond > 0) strut += wheel.stiffness * 12 * beyond * (1 + beyond / STOP) * (rate > 0 ? 1 : 0.35); // the bump stop: firmer the more it is squeezed, and rubber, which gives back less than it takes
        const fast = Math.abs(rate);
        strut += (rate > 0 ? wheel.bump : wheel.rebound) * Math.sign(rate) * (fast < KNEE ? fast : KNEE + (fast - KNEE) * 0.35);
        wheel.speed += ((tyre - strut) / wheel.mass - G) * h;
        wheel.height += wheel.speed * h;
        if (wheel.height < ground + wheel.squashed - TYRE.most) { // the rim
          wheel.height = ground + wheel.squashed - TYRE.most;
          wheel.speed = Math.max(wheel.speed, wheel.rate);
        }
        wheel.squeeze = squeeze;
        wheel.load += tyre / SUBSTEPS;
        up += strut;
        pitch += strut * LEVER[i];
        roll += strut * ACROSS[i];
        if (rate > fastest) fastest = rate;
      }
      body.rise += (up / sprung - G) * h;
      body.pitchRate += (pitch / pitchInertia) * h;
      body.rollRate += (roll / rollInertia) * h;
      body.lift += body.rise * h;
      state.pitch += body.pitchRate * h;
      state.roll += body.rollRate * h;
    }
    if (Math.abs(state.pitch) > MOST_TILT) [state.pitch, body.pitchRate] = [Math.sign(state.pitch) * MOST_TILT, 0];
    if (Math.abs(state.roll) > MOST_TILT) [state.roll, body.rollRate] = [Math.sign(state.roll) * MOST_TILT, 0];
    // Past the bump stops, the wheels lift the body.
    let deepest = 0;
    for (let i = 0; i < 4; i++) deepest = Math.max(deepest, wheels[i].squeeze - wheels[i].rest - TRAVEL - STOP);
    if (deepest > 0) {
      body.lift += deepest;
      body.rise = Math.max(body.rise, 0);
    }
    for (const wheel of wheels) wheel.before = wheel.ground;
    state.bump = Math.max(state.bump, fastest);
    const lag = 1 - Math.exp(-dt / TYRE_LAG);
    load.front += (wheels[0].load + wheels[1].load - load.front) * lag;
    load.rear += (wheels[2].load + wheels[3].load - load.rear) * lag;
    pose();
  }

  /**
   * Moves the car on by dt seconds. input: throttle and brake 0 to 1, steer -1 (left) to 1 (right),
   * handbrake, and for those who want it clutch and boost.
   */
  function step(dt, input) {
    if (!feel()) return reset(); // lost: should never happen, as the walls keep it in
    suspend(dt);
    const { front: frontLoad, rear: rearLoad } = load;
    const weight = frontLoad + rearLoad; // what the car presses on the ground with, N
    const gripFront = ((wheels[0].grip + wheels[1].grip) / 2) * tyres;
    const gripRear = ((wheels[2].grip + wheels[3].grip) / 2) * tyres;

    pedals(dt, input);
    const speed = state.vx;

    // Steering: less lock at speed, about as much as the tyres can use.
    const most = Math.min(LOCK, (L * gripFront * G * 0.95) / Math.max(speed * speed, 1) + 0.075);
    state.steer = toward(state.steer, -clamp(input.steer, -1, 1) * most, STEER_RATE * dt);
    const delta = state.steer;

    // Engine and brakes, at the tyres, each pair as hard as it presses on the ground.
    const braking = state.brake * mass * G * Math.max(1, tyres);
    const sign = Math.sign(speed) || 1;
    const drive = drivetrain.step(dt, input, { speed, grip: gripFront * frontLoad, braking: braking * 0.75 });
    let front = clamp(drive - sign * braking * 0.75, -gripFront * frontLoad, gripFront * frontLoad);
    const thrust = drivetrain.thrust() * mass * Math.max(0, 1 - (speed / THRUST_TOP) ** 2);
    let rear = -sign * Math.min(braking * 0.25, 0.55 * gripRear * rearLoad); // ABS keeps the rear wheels rolling
    let rearGrip = gripRear;
    if (state.handbrake && Math.abs(speed) > 0.5) {
      rear = -sign * gripRear * rearLoad * 0.7;
      rearGrip = gripRear * 0.5; // locked wheels slide
    }

    // Tyres sideways: a slip angle makes a force that grows, then falls off a little.
    const u = Math.max(Math.abs(speed), 1);
    const slipFront = Math.atan2(state.vy + a * state.yawRate, u) - delta * sign;
    const slipRear = Math.atan2(state.vy - b * state.yawRate, u);
    const leftFront = Math.sqrt(Math.max((0.15 * gripFront * frontLoad) ** 2, (gripFront * frontLoad) ** 2 - front * front));
    const leftRear = Math.sqrt(Math.max((0.15 * rearGrip * rearLoad) ** 2, (rearGrip * rearLoad) ** 2 - rear * rear));
    const sideFront = -leftFront * Math.sin(1.4 * Math.atan(14 * slipFront));
    const sideRear = -leftRear * Math.sin(1.4 * Math.atan(16 * slipRear));

    // On a slope the ground pushes the car downhill, as hard as it presses on it.
    const forceX = front * Math.cos(delta) - sideFront * Math.sin(delta) + rear + thrust
      - 0.5 * AIR * car.drag * speed * Math.abs(speed)
      - 0.013 * weight * Math.tanh(speed / 0.4)
      - weight * Math.sin(Math.atan(state.grade));
    const forceY = front * Math.sin(delta) + sideFront * Math.cos(delta) + sideRear - weight * Math.sin(Math.atan(state.bank));
    const turning = a * (front * Math.sin(delta) + sideFront * Math.cos(delta)) - b * sideRear;

    state.ax = forceX / (mass * 1.03); // the wheels have to be spun up too
    state.ay = forceY / mass;
    let vx = state.vx + (state.ax + state.vy * state.yawRate) * dt;
    let vy = state.vy + (state.ay - state.vx * state.yawRate) * dt;
    let yawRate = state.yawRate + (turning / inertia) * dt;

    // Brakes and rolling resistance stop the car; they never push it backwards.
    if (Math.sign(vx) !== Math.sign(speed) && speed !== 0 && (drive + thrust) * sign <= 0) vx = 0;
    // Slow down to a stop and stay there, even on a hill, until the pedal says otherwise.
    if (Math.abs(vx) < 0.25 && state.throttle < 0.05 && !thrust && Math.abs(drive) < 400 && weight > 0.5 * mass * G) {
      vx = 0;
      vy *= 0.8;
    }

    // A gentle stability aid: if the tail steps out without the handbrake, it is caught.
    if (!state.handbrake && vx > 5 && Math.abs(slipRear) > 0.06 && weight > 0.3 * mass * G) {
      const most = (Math.min(gripFront, gripRear) * G) / vx;
      const expected = clamp((vx * Math.tan(delta)) / L, -most, most);
      yawRate -= (yawRate - expected) * (1 - Math.exp(-dt * 4));
    }

    // At walking pace the tyres can't slip much: the car simply goes where the wheels point.
    const kinematic = (1 - smoothstep(2, 5, vx)) * smoothstep(0.1, 0.5, weight / (mass * G));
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
    state.loose = (wheels[0].grip + wheels[1].grip + wheels[2].grip + wheels[3].grip) / 4 < 0.9;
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
