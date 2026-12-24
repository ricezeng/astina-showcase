import { DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { FINISH, createKit } from '../robot/kit.js';
import { createMachineMaterial } from '../robot/machine.js';
import { createPuffs } from '../puffs.js';
import { KINDS } from './foes.js';

// The Astina's weapons in the battle: a rotary gun, missiles that find what they were locked on
// to, and a grenade launcher whose charged shot is a nuke. The robot fires them from its forearms
// and shoulders; the flying car fires the gun and the missiles from its wings, and drops bombs
// and the nuke from underneath. The gun's bolts are shots (shots.js).
// Missiles, grenades and the nuke are rounds, which fly here and burst with blasts.js; the nuke's
// own blast is nuke.js.

export const WEAPONS = ['gun', 'missiles', 'launcher'];

const GRAVITY = 16; // m/s² for what is thrown: more than is true, so that it comes down sooner
/** The gun: shots a second, from when its barrels start to turn to when they are up to speed, and how long that takes. */
const GUN = { slow: 9, fast: 22, spin: 0.45, damage: 7, spread: 0.0045 };
const BOLT = { speed: 260, range: 420, long: 9, wide: 0.09, colour: [1.5, 3.4, 1.25] };
/** Missiles: four a moment apart, then a reload. They leave slowly, then their motors take them up to top speed. */
const MISSILE = { salvo: 4, apart: 0.09, reload: 2.1, damage: 65, splash: 7, start: 22, top: 120, push: 170, turn: 5, life: 5 };
/** What missiles lock on to: one more every so often, near enough the sight and close enough. Locks are kept a little further out. */
const LOCK = { every: 0.18, cone: 0.16, keep: 0.5, range: 340, most: 4 };
const GRENADE = { speed: 64, every: 0.36, damage: 85, splash: 10 };
const DROP = 3; // m/s down, as a bomb leaves the flying car
const DRAG = 0.3; // how much of a dropped bomb's speed forward the air takes, each second, so that it falls behind
/**
 * The nuke: how ready it is at first, the seconds of fighting it takes to be ready, how much each
 * machine destroyed brings it on, and how long fire is held to launch it. It leaves slowly, climbs
 * over the roofs, and comes down on where the sight was, or further out than that if it was close.
 */
const NUKE = { first: 0.4, fill: 40, kill: 0.05, hold: 1.1, tap: 0.25, start: 34, top: 85, push: 45, turn: 1.6, least: 90, life: 14 }; // tap: let go before this much of the charge, it is a grenade
const SWITCH = 0.25; // seconds to change weapons
const MOST = 40; // rounds in the air at once
const FORWARD = new Vector3(0, 0, 1);
const FLAME = [4.2, 2.1, 0.75];
const PAINT = { [FINISH.armour]: { color: '#cfcac0', wear: 0.25 }, [FINISH.accent]: { color: '#9a2a1e', wear: 0.2 }, [FINISH.glow]: { color: '#ff6a2a', glow: 6 } };
const { clamp, lerp } = MathUtils;
const any = (most) => (Math.random() - 0.5) * 2 * most;

/** A missile in the kit k, along +z, its nose forward: 1.2 metres long. */
export function missileInto(k) {
  const { armour, accent, dark, glow, chrome } = FINISH;
  k.turned([[0, -0.6], [0.04, -0.6], [0.058, -0.57], [0.068, -0.5], [0.068, 0.12], [0.068, 0.3], [0.062, 0.42], [0.045, 0.52], [0.022, 0.58], [0, 0.6]], { turn: [90, 0, 0], sides: 12, finishes: [glow, dark, dark, armour, accent, armour, armour, chrome, chrome] });
  for (let i = 0; i < 4; i++) k.within({ turn: [0, 0, 45 + i * 90] }, () => k.block([0.006, 0.12, 0.16], { at: [0, 0.11, -0.44], bevel: 0.002, taper: [1, 0.6], finish: dark }));
  for (let i = 0; i < 4; i++) k.within({ turn: [0, 0, 45 + i * 90] }, () => k.block([0.004, 0.05, 0.08], { at: [0, 0.085, 0.2], bevel: 0.0015, finish: dark }));
}

/** One on its own, for the rounds in flight. */
function missileShape() {
  const k = createKit({ tile: 0.6 });
  missileInto(k);
  return k.build();
}

/** A grenade: a fat shell with a band that glows. */
function grenadeShape() {
  const k = createKit({ tile: 0.4 });
  const { dark, glow, frame, accent } = FINISH;
  k.turned([[0, -0.1], [0.045, -0.095], [0.068, -0.07], [0.07, -0.02], [0.07, 0.02], [0.066, 0.06], [0.04, 0.1], [0, 0.115]], { turn: [90, 0, 0], sides: 12, finishes: [dark, frame, glow, accent, frame, frame, dark] });
  return k.build();
}

/**
 * plan: the city. foes, shots, blasts: see their files. pictures: the battle's, for the metal.
 * on: fired(kind, from, way, side), locked(foe), hit(result, at), burst(kind, at), nuke(at).
 */
export function createArsenal({ plan, foes, shots, blasts, pictures, phone = false, on = {} }) {
  const group = new Group();
  const material = createMachineMaterial({ skin: pictures.metal, relief: pictures.metalRelief, palette: PAINT });
  const missiles = new InstancedMesh(missileShape(), material, 32);
  const grenades = new InstancedMesh(grenadeShape(), material, 20);
  for (const mesh of [missiles, grenades]) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.visible = false;
  }
  const trails = createPuffs(phone ? 300 : 640); // the missiles' smoke, which would push the rest out
  group.add(missiles, grenades, trails.mesh);
  const SMOKE = phone ? 3 : 1.6; // metres between puffs of a missile's smoke

  const state = {
    weapon: 'gun', wait: 0, spin: 0, side: 0, salvo: 0, salvoIn: 0, aimed: [], locks: [], lockIn: 0,
    nuke: NUKE.first, charge: 0, held: false, spent: false, queued: false,
  };
  const rounds = Array.from({ length: MOST }, () => ({ live: false, kind: 'missile', at: new Vector3(), speed: new Vector3(), aim: new Vector3(), target: null, age: 0, smoke: 0, free: false, high: 0 }));
  let next = 0;
  let carried = null; // how fast the flying car goes, which what it fires takes with it
  const [way, want, axis, centre, tail, still, drift] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const [past, ahead, along] = [new Vector3(), new Vector3(), new Vector3()];
  const [matrix, turn, size] = [new Matrix4(), new Quaternion(), new Vector3()];
  const hit = { nx: 0, ny: 1, nz: 0 };

  // ---------------------------------------------------------------- which weapon
  /** name: one of WEAPONS. */
  function select(name) {
    if (name === state.weapon || !WEAPONS.includes(name)) return;
    Object.assign(state, { weapon: name, wait: Math.max(state.wait, SWITCH), spin: 0, charge: 0, queued: false, spent: state.held, lockIn: LOCK.every });
    state.locks.length = 0;
    on.switched?.(name);
  }
  /** The next one, or with -1 the one before. */
  const cycle = (step = 1) => select(WEAPONS[(WEAPONS.indexOf(state.weapon) + step + WEAPONS.length) % WEAPONS.length]);

  // ---------------------------------------------------------------- firing
  /**
   * Once for each frame. trigger: whether fire is held down. ready: whether what fires from the
   * forearms can (the robot's arms are up). eye and look: the camera's place and direction (length
   * 1). target: where the sight falls. mounts: gun(side), pod(k, way) and launcher(), each the place
   * it leaves from, as a Vector3 that may be reused; and from the flying car carry, its speed in
   * m/s, and drop: whether grenades and the nuke are dropped. fighting: whether the battle is on.
   */
  function update(seconds, { trigger, ready, eye, look, target, mounts, fighting }) {
    carried = mounts.carry ?? null;
    const pressed = trigger && !state.held;
    const released = !trigger && state.held;
    state.held = trigger;
    if (fighting) state.nuke = Math.min(1, state.nuke + seconds / NUKE.fill);
    state.wait = Math.max(-0.1, state.wait - seconds);
    salvo(seconds, target, mounts);
    if (state.weapon === 'gun') gun(seconds, trigger && ready && fighting, target, mounts);
    else {
      state.spin = Math.max(0, state.spin - seconds / (GUN.spin * 2));
      if (state.wait < 0) state.wait = 0;
    }
    if (state.weapon === 'missiles') {
      lockOn(seconds, eye, look);
      if (trigger && fighting && state.wait <= 0 && !state.salvo) {
        state.aimed = state.locks.slice();
        state.locks.length = 0;
        state.lockIn = LOCK.every * 2;
        Object.assign(state, { salvo: MISSILE.salvo, salvoIn: 0 });
      }
    }
    if (state.weapon === 'launcher' && fighting) launcher(seconds, trigger, pressed, released, ready, target, mounts);
    if (!trigger) Object.assign(state, { charge: 0, spent: false });
  }

  function gun(seconds, firing, target, mounts) {
    state.spin = clamp(state.spin + (firing ? seconds / GUN.spin : -seconds / (GUN.spin * 2)), 0, 1);
    if (!firing) {
      state.wait = Math.max(0, state.wait);
      return;
    }
    for (let count = 0; state.wait <= 0 && count < 3; count++) {
      state.wait += 1 / lerp(GUN.slow, GUN.fast, state.spin);
      state.side = 1 - state.side;
      const from = mounts.gun(state.side);
      way.subVectors(target, from).normalize();
      const spread = GUN.spread * (0.5 + state.spin);
      way.set(way.x + any(spread), way.y + any(spread), way.z + any(spread)).normalize();
      shots.fire({ from, way, side: 0, damage: GUN.damage, ...BOLT, speed: BOLT.speed + (carried ? Math.max(0, carried.dot(way)) : 0) });
      on.fired?.('gun', from, way, state.side);
    }
  }

  /** The missiles of a salvo leave one after the other, each for one of what was locked on to. */
  function salvo(seconds, target, mounts) {
    if (!state.salvo) return;
    state.salvoIn -= seconds;
    while (state.salvo > 0 && state.salvoIn <= 0) {
      const k = MISSILE.salvo - state.salvo;
      const foe = state.aimed.length ? state.aimed[k % state.aimed.length] : null;
      const from = mounts.pod(k, way);
      const round = launch('missile', from, way, MISSILE.start, foe, target);
      if (carried) {
        round.speed.add(carried);
        round.top += carried.length();
      }
      on.fired?.('missile', from, way, k % 2);
      state.salvo--;
      state.salvoIn += MISSILE.apart;
    }
    if (!state.salvo) {
      state.wait = MISSILE.reload;
      state.aimed.length = 0;
    }
  }

  /** One lock more every so often, on the machine nearest the sight, while there is room for it. */
  function lockOn(seconds, eye, look) {
    const { locks } = state;
    for (let i = locks.length - 1; i >= 0; i--) {
      const foe = locks[i];
      if (!foe.live || foe.dead || off(foe, eye, look) > LOCK.keep || centre.distanceTo(eye) > LOCK.range * 1.15) locks.splice(i, 1);
    }
    state.lockIn -= seconds;
    if (state.lockIn > 0 || locks.length >= LOCK.most) return;
    let best = null;
    let closest = LOCK.cone;
    for (const foe of foes.all) {
      if (!foe.live || foe.dead) continue;
      let held = 0;
      for (const other of locks) if (other === foe) held++;
      if (held >= KINDS[foe.kind].locks) continue; // big ones take more than one
      const angle = off(foe, eye, look);
      if (angle < closest && centre.distanceTo(eye) < LOCK.range) [best, closest] = [foe, angle];
    }
    if (!best) return;
    // Not through a wall.
    if (!plan.sees(eye, foes.middle(best, centre))) {
      state.lockIn = 0.1;
      return;
    }
    locks.push(best);
    state.lockIn = LOCK.every;
    on.locked?.(best);
  }

  /** How far off the sight a machine is, in radians. Leaves its middle in centre. */
  function off(foe, eye, look) {
    foes.middle(foe, centre);
    want.subVectors(centre, eye);
    const far = want.length() || 1;
    return Math.acos(clamp(want.dot(look) / far, -1, 1));
  }

  /**
   * Press for a grenade, hold for more. Once the nuke is ready, holding charges it instead, and when
   * it is charged it goes; let go at once and it was a grenade after all.
   */
  function launcher(seconds, trigger, pressed, released, ready, target, mounts) {
    const armed = state.nuke >= 1;
    if (armed ? released && !state.spent && state.charge < NUKE.tap : pressed) state.queued = true;
    if (state.queued) {
      if (ready && state.wait <= 0) {
        throwOne('grenade', target, mounts);
        state.queued = false;
      }
      return;
    }
    if (!trigger || state.spent) return;
    if (!armed) {
      if (ready && state.wait <= 0) throwOne('grenade', target, mounts);
      return;
    }
    state.charge = Math.min(1, state.charge + seconds / NUKE.hold);
    if (state.charge < 1 || !ready) return;
    throwOne('nuke', target, mounts);
    Object.assign(state, { nuke: 0, charge: 0, spent: true });
  }

  function throwOne(kind, target, mounts) {
    const from = mounts.launcher(way);
    if (carried && mounts.drop) {
      // From under the flying car: it falls from there, as fast as the car flies.
      want.copy(carried).y -= DROP;
      const fast = want.length() || 1;
      const round = launch(kind, from, way.copy(want).divideScalar(fast), fast);
      round.falling = true;
      if (kind === 'nuke') round.aim.set(0, -1e5, 0); // it goes off where it lands
    } else if (kind === 'nuke') {
      // Never into the wall in front: out to where it can be seen, and over the roofs on the way.
      want.set(target.x - from.x, 0, target.z - from.z);
      let far = want.length();
      if (far < 1) {
        want.set(0, 0, 1);
        far = 0;
      }
      want.normalize();
      if (far < NUKE.least) {
        far = NUKE.least;
        centre.set(from.x + want.x * far, 1e4, from.z + want.z * far);
      } else centre.copy(target);
      centre.y = plan.floorAt(centre.x, centre.z, centre.y + 1); // the ground under the sky, or under a drone
      way.copy(want).multiplyScalar(0.5).setY(1).normalize();
      launch('nuke', from, way, NUKE.start, null, centre).high = Math.min(110, 30 + far * 0.3);
    } else {
      lob(from, target, GRENADE.speed, way);
      launch(kind, from, way, GRENADE.speed);
    }
    state.wait = GRENADE.every;
    on.fired?.(kind, from, way, 1);
  }

  /** Which way to throw something this fast so that it comes down on target: the lower of the two arcs, or at 45° when it is out of reach. */
  function lob(from, target, speed, out) {
    const [dx, dz] = [target.x - from.x, target.z - from.z];
    const far = Math.max(1e-3, Math.hypot(dx, dz));
    const dy = target.y - from.y;
    const v2 = speed * speed;
    const root = v2 * v2 - GRAVITY * (GRAVITY * far * far + 2 * dy * v2);
    const angle = root >= 0 ? Math.atan2(v2 - Math.sqrt(root), GRAVITY * far) : Math.PI / 4;
    return out.set((dx / far) * Math.cos(angle), Math.sin(angle), (dz / far) * Math.cos(angle));
  }

  /** A round leaves from, going way (length 1) this fast. Missiles go for target, a machine, or else for aim. */
  function launch(kind, from, out, speed, target = null, aim = null) {
    const round = rounds[next];
    next = (next + 1) % MOST;
    Object.assign(round, { live: true, kind, age: 0, smoke: 0, target, free: false, falling: false, top: MISSILE.top });
    round.at.copy(from);
    round.speed.copy(out).multiplyScalar(speed);
    if (aim) round.aim.copy(aim);
    return round;
  }

  /**
   * Where a bomb dropped from here, by a car flying this fast (m/s), would come down: in out, or
   * null if it would still be falling after a few seconds.
   */
  function predict(start, speed, out) {
    past.copy(start);
    for (let k = 1; k <= 40; k++) {
      const t = k * 0.2; // 8 s: enough from the highest it flies
      const on = (1 - Math.exp(-DRAG * t)) / DRAG; // how far forward, for each m/s it had
      ahead.set(start.x + speed.x * on, start.y + (speed.y - DROP) * t - 0.5 * GRAVITY * t * t, start.z + speed.z * on);
      along.subVectors(ahead, past);
      const long = along.length();
      along.divideScalar(long || 1);
      const free = plan.flight(past.x, past.y, past.z, along.x, along.y, along.z, long);
      if (free < long) return out.copy(past).addScaledVector(along, free);
      past.copy(ahead);
    }
    return null;
  }

  /** A machine was destroyed: the nuke comes on. */
  const credit = () => (state.nuke = Math.min(1, state.nuke + NUKE.kill));

  // ---------------------------------------------------------------- what flies
  /** Moves the rounds on, and bursts those that hit something. spheres: what can be hit, see shots.js. */
  function fly(seconds, spheres) {
    let [m, g] = [0, 0];
    for (const round of rounds) {
      if (!round.live) continue;
      round.age += seconds;
      if (round.kind === 'missile') steer(round, seconds);
      else if (round.kind === 'nuke' && !round.falling) guide(round, seconds);
      else {
        round.speed.y -= GRAVITY * seconds;
        if (round.falling) {
          const keep = Math.exp(-DRAG * seconds);
          round.speed.x *= keep;
          round.speed.z *= keep;
        }
      }
      const fast = round.speed.length();
      const step = fast * seconds;
      way.copy(round.speed).divideScalar(fast || 1);
      let best = step;
      let what = null;
      for (const s of spheres) {
        if (s.side === 0) continue; // not the Astina's own
        const [dx, dy, dz] = [round.at.x - s.x, round.at.y - s.y, round.at.z - s.z];
        const b = dx * way.x + dy * way.y + dz * way.z;
        const c = dx * dx + dy * dy + dz * dz - s.r * s.r;
        if (c > 0 && b > 0) continue;
        const d = b * b - c;
        if (d < 0) continue;
        const t = Math.max(0, -b - Math.sqrt(d));
        if (t < best) [best, what] = [t, s];
      }
      const wall = plan.flight(round.at.x, round.at.y, round.at.z, way.x, way.y, way.z, best, hit);
      const there = round.kind === 'nuke' && round.at.distanceToSquared(round.aim) < 25; // it needn't hit anything
      const ended = what || there || wall < best - 1e-4 || round.age > (round.kind === 'nuke' ? NUKE.life : MISSILE.life);
      if (wall < best - 1e-4) [best, what] = [wall, null];
      tail.copy(round.at);
      round.at.addScaledVector(way, best);
      smoke(round, best);
      if (ended) {
        burst(round, what?.what ?? null);
        continue;
      }
      turn.setFromUnitVectors(FORWARD, way);
      matrix.compose(round.at, turn, size.setScalar(round.kind === 'nuke' ? 2.6 : 1));
      if (round.kind === 'grenade') grenades.setMatrixAt(g++, matrix);
      else missiles.setMatrixAt(m++, matrix);
    }
    for (const [mesh, count] of [[missiles, m], [grenades, g]]) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    }
    trails.update(seconds);
  }

  /** A missile turns towards what it was locked on to, or where the sight was, more sharply once it is under way. */
  function steer(round, seconds) {
    const fast = round.speed.length() || 1;
    way.copy(round.speed).divideScalar(fast);
    if (round.target && (!round.target.live || round.target.dead)) round.target = null; // on to where it was
    if (round.target) {
      foes.middle(round.target, round.aim);
      const t = round.aim.distanceTo(round.at) / Math.max(fast, 40); // where it will be by then
      round.aim.x += round.target.vx * t;
      round.aim.y += (round.target.vy ?? 0) * t;
      round.aim.z += round.target.vz * t;
    } else if (!round.free && round.at.distanceToSquared(round.aim) < 36) round.free = true; // past it: on in a line
    if (round.age > 0.1 && !round.free) {
      want.subVectors(round.aim, round.at).normalize();
      if (!round.target && way.angleTo(want) > 1.7 && round.age > 0.6) round.free = true;
      else turnTo(want, MISSILE.turn * Math.min(1, round.age * 3.3) * seconds);
    }
    round.speed.copy(way).multiplyScalar(Math.min(round.top, fast + MISSILE.push * seconds));
  }

  /** The nuke climbs to its height over the roofs, holds it, and once it is nearly over the place, it dives on it. */
  function guide(round, seconds) {
    const fast = round.speed.length() || 1;
    way.copy(round.speed).divideScalar(fast);
    const far = Math.hypot(round.aim.x - round.at.x, round.aim.z - round.at.z);
    want.copy(round.aim);
    if (far > 35 + round.high * 0.4) want.y = Math.max(round.aim.y + round.high, round.at.y);
    want.sub(round.at).normalize();
    if (round.age > 0.7) turnTo(want, NUKE.turn * (far < 60 ? 2 : 1) * seconds); // up and clear first
    round.speed.copy(way).multiplyScalar(Math.min(NUKE.top, fast + NUKE.push * seconds));
  }

  /** Turns way towards want, by no more than most radians. */
  function turnTo(target, most) {
    const angle = way.angleTo(target);
    if (angle < 1e-4) return;
    axis.crossVectors(way, target);
    if (axis.lengthSq() < 1e-10) axis.set(0, 1, 0);
    way.applyAxisAngle(axis.normalize(), Math.min(angle, most));
  }

  /**
   * Flame at the tail, and smoke along the way it came, a puff every so often. A grenade has only a
   * small glow, so that its arc can be seen, and a thin trail.
   */
  function smoke(round, moved) {
    const { kind } = round;
    const scale = kind === 'nuke' ? 2.6 : 1;
    const grenade = kind === 'grenade';
    trails.add({ at: centre.copy(round.at).addScaledVector(way, (grenade ? -0.1 : -0.62) * scale), speed: still.set(0, 0, 0), life: 0.05, size: (grenade ? 0.22 : 0.55) * scale, grow: 2, colour: kind === 'nuke' ? [7, 4, 1.8] : grenade ? [2.6, 1.3, 0.5] : FLAME, solid: 1, glow: 1, drag: 0, lift: 0 });
    const every = grenade ? SMOKE * 2 : kind === 'nuke' ? SMOKE * 0.6 : SMOKE * 0.75;
    for (round.smoke += moved; round.smoke > every; round.smoke -= every) {
      const back = round.smoke - every; // how far back along this step
      const shade = 0.4 + Math.random() * 0.08;
      drift.set(any(0.5), 0.3 + Math.random() * 0.5, any(0.5));
      const size = grenade ? 0.22 : kind === 'nuke' ? 1.2 : 0.6;
      trails.add({ at: centre.copy(round.at).addScaledVector(way, -back - 0.7 * scale), speed: drift, life: (kind === 'nuke' ? 2.6 : grenade ? 0.7 : 1.4) + Math.random() * 0.5, size: size + Math.random() * 0.15, grow: grenade ? 1.2 : kind === 'nuke' ? 2.2 : 1.9, colour: [shade, shade * 0.97, shade * 0.93], solid: grenade ? 0.25 : 0.45, drag: 1.4, lift: 0.5 });
    }
  }

  /** A round hits something, or its motor burns out. foe: the machine it hit, or null. */
  function burst(round, foe) {
    round.live = false;
    const { kind, at } = round;
    if (kind === 'nuke') return on.nuke?.(at);
    const { damage, splash } = kind === 'missile' ? MISSILE : GRENADE;
    blasts.explode(at, kind === 'missile' ? 0.45 : 0.62);
    if (foe) on.hit?.(foes.hit(foe, damage), at);
    around(at, splash, damage * 0.75, foe);
    on.burst?.(kind, at);
    return null;
  }

  /** Damage to every machine within reach of a blast, less the further off it is. except: one that took it all already. */
  function around(at, reach, damage, except = null) {
    for (const foe of foes.all) {
      if (!foe.live || foe.dead || foe === except) continue;
      const far = Math.max(0, foes.middle(foe, centre).distanceTo(at) - KINDS[foe.kind].body);
      if (far < reach) on.hit?.(foes.hit(foe, damage * (1 - far / reach)), centre);
    }
  }

  /** Nothing in the air, nothing locked on to. */
  function clear() {
    for (const round of rounds) round.live = false;
    Object.assign(state, { salvo: 0, charge: 0, queued: false, spent: false, held: false, wait: 0, spin: 0 });
    state.locks.length = 0;
    state.aimed.length = 0;
    for (const mesh of [missiles, grenades]) {
      mesh.count = 0;
      mesh.visible = false;
    }
    trails.clear();
  }

  /** For a new battle: the nuke as ready as it is at first. */
  function reset() {
    clear();
    Object.assign(state, { weapon: state.weapon, nuke: NUKE.first });
  }

  return { group, state, select, cycle, update, fly, predict, credit, around, clear, reset, trails, missiles, grenades, GUN, NUKE };
}
