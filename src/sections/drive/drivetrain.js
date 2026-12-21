// Engine, turbo, clutch, gearbox and driven wheels. The engine and the wheels turn separately,
// and the clutch carries only so much between them: that gives pulling away, gear changes,
// spinning wheels, the rev limiter and stalling by itself. Plain numbers, tested in Node.

const TURN = (2 * Math.PI) / 60; // radians a second for each rev a minute
const FLYWHEEL = 0.15; // inertia of the engine, kg m²
const WHEELS = 1.9; // inertia of the two driven wheels, kg m²
const SHIFT = { automatic: 0.26, manual: 0.2, clutch: 0.12 }; // seconds for a gear change
const OVERREV = 750; // revs above the redline to which a wheel can drag the engine. Beyond, the clutch lets go
const MARGIN = 120; // revs above the redline where the limiter cuts the fuel
const STALL = 380; // revs
const CRANK = 0.75; // seconds to start the engine again
const REVERSE_TOP = 6; // m/s
// How much faster than the road the wheels may turn before the engine is held back, in m/s.
const SPIN = { automatic: 0.9, manual: 2.6, clutch: Infinity };

export const GEARBOXES = ['automatic', 'manual', 'clutch'];

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (from, to, x) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Grip of a spinning wheel, compared with one that rolls: best when it spins a little, poor when it spins a lot. slip in m/s. */
const sliding = (slip) => lerp(0.98, 0.8, smoothstep(1, 9, Math.abs(slip)));

/** car: the car's figures. state: where the results go, shared with the handling. */
export function createDrivetrain(car, state) {
  const R = car.wheelRadius;
  const torqueAt = torqueCurve(car);
  const top = car.gears.length;
  const ratio = (gear) => (gear === 0 ? 0 : (gear < 0 ? -car.reverse : car.gears[gear - 1]) * car.final);
  /** Revs of the engine at this speed, with the clutch closed. */
  const revsAt = (speed, gear) => (speed / R) * ratio(gear) / TURN;

  Object.assign(state, {
    gearbox: 'automatic', gear: 1, nextGear: 1, shifting: 0, sinceShift: 1,
    rpm: car.idle, load: 0, cut: false, stalled: false, cranking: 0,
    clutch: 0, // how far the pedal is pressed
    wheelspin: 0, // how much faster the driven wheels turn than the road, m/s
    boost: 0, spool: 0, // the turbo's pressure and the speed of its turbine, 0 to 1
    burn: 0, charge: 1, // the boost from the twin muffler: how strongly it burns, and what is left
  });
  const fitted = { turbo: 0, twin: false, thrust: 0 };
  let engine = car.idle * TURN; // radians a second
  let wheel = 0; // of the driven wheels
  let spinning = false;
  let bite = 0; // the automatic clutch, 0 open to 1 closed
  let limiter = 0; // seconds until the fuel comes back
  let lifted = 9; // seconds since the throttle closed
  let nextPop = 0;
  let wasOpen = 0;
  let empty = false;
  let asked = null; // the gear asked for while another one was still going in

  /** With a clutch of its own to work, it starts in neutral: in gear it would stall at once. */
  const first = () => (state.gearbox === 'clutch' ? 0 : 1);

  function reset() {
    Object.assign(state, { gear: first(), nextGear: first(), shifting: 0, sinceShift: 1, rpm: car.idle, load: 0, cut: false, stalled: false, cranking: 0, clutch: 0, wheelspin: 0, boost: 0, spool: 0, burn: 0 });
    engine = car.idle * TURN;
    wheel = 0;
    spinning = false;
    bite = 0;
    limiter = 0;
    lifted = 9;
    asked = null;
  }

  /** The gear a driver asks for: -1 is reverse, 0 neutral. */
  function select(gear) {
    if (gear < -1 || gear > top) return false;
    if (state.shifting > 0) {
      asked = gear; // one shift at a time: this one comes next
      return true;
    }
    if (gear === state.gear) return false;
    // No reverse on the move, and no gear that would tear the engine apart.
    const refused = (gear < 0 && state.vx > 1.5) || (gear > 0 && state.vx < -1.5) || Math.abs(revsAt(state.vx, gear)) > car.redline + OVERREV - 150;
    if (refused || (state.gearbox === 'clutch' && gear !== 0 && state.clutch < 0.55 && !state.stalled)) {
      state.events.push({ type: 'grind' });
      return false;
    }
    change(gear, SHIFT[state.gearbox]);
    return true;
  }
  /** One gear up (1) or down (-1). */
  const shift = (way) => select((state.shifting > 0 ? asked ?? state.nextGear : state.gear) + way);

  function change(gear, time) {
    if (fitted.twin && gear > state.gear && state.load > 0.6 && state.rpm > 3800) pop(1);
    state.nextGear = gear;
    state.shifting = time;
    state.sinceShift = 0;
    if (!time) state.gear = gear;
    else state.events.push({ type: 'shift' });
  }

  /** Changes gear by itself: later when the pedal is down, and back a gear when it is floored. */
  function automatic(speed, throttle) {
    if (state.sinceShift < 0.6 || state.gear < 1 || state.shifting > 0) return;
    const { gear } = state;
    const rolling = revsAt(speed, gear);
    const up = lerp(2700, car.redline - 180, throttle ** 1.3);
    const down = lerp(1300, car.redline * 0.58, throttle ** 2);
    const lower = revsAt(speed, gear - 1);
    if (gear < top && state.rpm > up && rolling > up * 0.62) change(gear + 1, SHIFT.automatic);
    else if (gear > 1 && rolling < down && lower < up - 400) change(gear - 1, SHIFT.automatic * 0.75);
    else if (gear > 1 && throttle > 0.9 && lower < car.redline - 1300 && speed > 5) change(gear - 1, SHIFT.automatic * 0.75);
  }

  /** What the clutch can carry, in Nm. */
  function clutchHolds(dt, input, turning) {
    const most = 2.4 * car.torque * (1 + fitted.turbo);
    if (state.shifting > 0) bite = 0;
    if (state.gearbox === 'clutch') {
      state.clutch += clamp((input.clutch ? 1 : 0) - state.clutch, -dt * 2.1, dt * 11);
      return state.shifting > 0 ? 0 : most * smoothstep(0.86, 0.3, state.clutch) ** 1.5;
    }
    state.clutch = 0;
    if (state.shifting > 0) return 0;
    // Pulling away it slips, and holds the harder the faster the engine turns. Once both turn
    // together it closes for good, until the car is too slow for the engine to keep running.
    // Against the handbrake the engine gets up to speed first.
    const held = state.handbrake && Math.abs(turning) < 2600 * TURN;
    const slow = Math.abs(turning) < (car.idle + 60) * TURN;
    const together = Math.abs(engine - turning) < 25 * TURN;
    bite = slow || held ? 0 : clamp(bite + dt * (together ? 9 : 4.5));
    const pulling = clamp((state.rpm - car.idle - (held ? 2900 : 110)) / 2500) ** 2;
    return most * Math.max(bite, pulling);
  }

  /**
   * One step of dt seconds. speed: of the car, m/s. grip: the most the driven tyres can push, N.
   * braking: the brakes on the driven wheels, N. Returns the push of the driven tyres, forward is +.
   */
  function step(dt, input, { speed, grip, braking }) {
    const { throttle } = state;
    state.sinceShift += dt;
    if (state.shifting > 0) {
      state.shifting -= dt;
      if (state.shifting < SHIFT[state.gearbox] * 0.5) state.gear = state.nextGear;
      if (state.shifting <= 0) {
        state.shifting = 0;
        state.gear = state.nextGear;
        if (asked !== null) {
          const next = asked;
          asked = null;
          select(next);
        }
      }
    }
    if (state.gearbox === 'automatic') automatic(speed, throttle);
    const r = state.shifting > 0 ? 0 : ratio(state.gear);
    if (!spinning) wheel = speed / R;

    // The engine.
    state.rpm = engine / TURN;
    startAgain(dt, throttle);
    let open = state.stalled || state.cranking > 0 ? 0 : throttle;
    if (state.shifting > 0 && state.gearbox !== 'clutch') {
      // The foot lifts for a higher gear, and for a lower one it raises the revs to meet it.
      const meet = Math.abs(revsAt(speed, state.nextGear));
      open = state.rpm < meet - 80 ? 0.75 : 0;
    }
    const over = Math.abs(state.wheelspin) - SPIN[state.gearbox] - Math.abs(speed) * 0.05;
    if (over > 0 && !state.handbrake) open *= clamp(1 - over * 0.45, 0.12, 1);
    limiter -= dt;
    if (state.rpm > car.redline + MARGIN) limiter = 0.055;
    state.cut = limiter > 0 && open > 0.05;
    if (state.gear < 0 && -speed > REVERSE_TOP) open = 0;
    turbo(dt, state.cut ? 0 : open);
    const friction = 13 + 0.0052 * state.rpm;
    let torque = state.cut ? -friction : torqueAt(state.rpm) * (1 + fitted.turbo * state.boost + (fitted.twin ? 0.07 : 0)) * open - friction * (1 - open);
    if (!state.stalled && open < 0.15 && state.rpm < car.idle + 90) torque += clamp((car.idle - state.rpm) * 0.3 + friction, 0, 60); // it keeps itself running
    if (state.stalled) torque = -60;
    state.load = state.cut || state.stalled ? 0 : open;

    // The clutch: as much torque as brings both sides together within this step, or as much as it holds.
    const turning = wheel * r;
    const holds = Math.abs(turning) > (car.redline + OVERREV) * TURN ? 0 : clutchHolds(dt, input, turning);
    let carried = 0;
    const way = Math.sign(r) || 1;
    const loss = spinning ? sliding(state.wheelspin) * grip * R * Math.sign(state.wheelspin) : 0;
    if (r) {
      const beyond = spinning ? WHEELS / (r * r) : (car.mass * R * R + WHEELS) / (r * r);
      const load = (loss + (spinning ? braking * R * Math.sign(wheel) : 0)) / r;
      const needed = ((engine - turning) / dt + torque / FLYWHEEL + load / beyond) / (1 / FLYWHEEL + 1 / beyond);
      carried = clamp(needed, -holds, holds);
    }
    engine += ((torque - carried) * dt) / FLYWHEEL;
    if (state.gearbox === 'clutch' && !state.stalled && !state.cranking && engine < STALL * TURN) {
      state.stalled = true;
      state.events.push({ type: 'stall' });
    }
    engine = Math.max(state.stalled || state.cranking > 0 ? 0 : car.idle * 0.55 * TURN * (state.gearbox === 'clutch' ? 0 : 1), engine);

    // The wheels: they roll with the road until the push is more than the tyres can hold.
    const push = (carried * r * 0.9) / R;
    let force;
    if (spinning) {
      const brakes = braking * R * Math.sign(wheel);
      const before = wheel - speed / R;
      wheel += ((push * R - loss - brakes) * dt) / WHEELS;
      const after = wheel - speed / R;
      force = sliding(before * R) * grip * Math.sign(before);
      if (Math.sign(after) !== Math.sign(before) || Math.abs(after) * R < 0.05) {
        spinning = false;
        wheel = speed / R;
      }
    } else {
      force = push;
      if (Math.abs(push) > grip && Math.sign(push) === way) {
        spinning = true;
        wheel = speed / R + 0.3 * Math.sign(push);
        force = grip * Math.sign(push);
      }
    }
    state.wheelspin = spinning ? wheel * R - speed : 0;
    state.rpm = engine / TURN;
    muffler(dt, input, throttle);
    wasOpen = throttle;
    return force;
  }

  /** A stalled engine starts again with the clutch pressed, or out of gear, and some gas. */
  function startAgain(dt, throttle) {
    if (state.cranking > 0) {
      state.cranking -= dt;
      engine = Math.max(engine, 260 * TURN);
      if (state.cranking <= 0) {
        state.cranking = 0;
        state.stalled = false;
        engine = car.idle * 1.25 * TURN;
      }
    } else if (state.stalled && throttle > 0.3 && (state.clutch > 0.6 || state.gear === 0 || state.gearbox !== 'clutch')) {
      state.cranking = CRANK;
      state.events.push({ type: 'starter' });
    }
  }

  /** The exhaust drives the turbine, which takes a moment, and the pressure follows. */
  function turbo(dt, open) {
    const flow = fitted.turbo ? open * smoothstep(1300, 4300, state.rpm) : 0;
    state.spool += (Math.max(flow, fitted.turbo ? 0.12 * smoothstep(800, 5000, state.rpm) : 0) - state.spool) * (1 - Math.exp(-dt / (flow > state.spool ? 0.42 : 0.95)));
    const target = open > 0.1 ? smoothstep(0.22, 0.86, state.spool) : 0;
    if (target < 0.2 && state.boost > 0.38 && open < 0.1) {
      state.events.push({ type: 'blowoff', strength: state.boost });
      state.boost *= 0.2;
    }
    state.boost += (target - state.boost) * (1 - Math.exp(-dt / (target > state.boost ? 0.12 : 0.07)));
  }

  /** Fuel that reaches the hot muffler bangs, and the boost sets a lot of it alight. */
  function muffler(dt, input, throttle) {
    lifted = throttle < 0.12 ? lifted + dt : 0;
    if (wasOpen >= 0.12 && throttle < 0.12) nextPop = 0.05 + Math.random() * 0.12;
    if (fitted.twin && lifted > 0 && lifted < 2.4 && state.rpm > 2700) {
      nextPop -= dt;
      if (nextPop <= 0) {
        pop(clamp(0.35 + Math.random() * 0.65 - lifted * 0.2, 0.2, 1));
        nextPop = (0.05 + 0.4 * Math.random() ** 2) * (1 + lifted);
      }
    }
    const wants = fitted.twin && input.boost && !empty && state.charge > 0;
    if (wants && state.burn < 0.05) state.events.push({ type: 'ignite' });
    state.burn += ((wants ? 1 : 0) - state.burn) * (1 - Math.exp(-dt / (wants ? 0.07 : 0.12)));
    if (state.burn < 0.01) state.burn = 0;
    state.charge = clamp(state.charge + (wants ? -dt / 3.6 : dt / 8));
    if (state.charge <= 0) empty = true;
    else if (state.charge > 0.18 || !input.boost) empty = false;
  }
  const pop = (strength) => state.events.push({ type: 'pop', strength, side: Math.random() < 0.5 ? -1 : 1 });

  /** The car is rolling already: the right gear for its speed, and the engine turning with it. */
  function roll(speed) {
    let gear = 1;
    while (gear < top && revsAt(speed, gear) > 3900) gear++;
    Object.assign(state, { gear, nextGear: gear, shifting: 0, sinceShift: 0.2, stalled: false, wheelspin: 0 });
    wheel = speed / R;
    engine = Math.max(car.idle * TURN, wheel * ratio(gear));
    spinning = false;
    bite = 1;
  }

  /** Fits mods: turbo, how much torque it adds (1 doubles it); twin, the twin muffler; thrust, its boost in m/s². */
  function fit({ turbo: added = 0, twin = false, thrust = 0 }) {
    Object.assign(fitted, { turbo: added, twin, thrust });
    if (!twin) state.burn = 0;
  }

  function use(gearbox) {
    state.gearbox = gearbox;
    state.stalled = false;
    if ((gearbox !== 'clutch' && state.gear === 0) || (gearbox === 'clutch' && Math.abs(state.vx) < 1)) state.gear = state.nextGear = first();
  }

  return { step, reset, roll, select, shift, change, fit, use, thrust: () => fitted.thrust * state.burn };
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
