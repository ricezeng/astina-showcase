import { AdditiveBlending, CanvasTexture, Group, MathUtils, Sprite, SpriteMaterial, Vector3 } from 'three';
import { createBank } from '../drive/sound/bank.js';
import { CRANKING, ENGINE_FIRST, createSound } from '../drive/sound/player.js';
import { runBelt } from './belt.js';
import { createGas } from './gas.js';

// The engine on its stand, running: started, revved and switched off. Its pulleys turn with the
// crankshaft and the whole engine rocks on its rubber pads, the way a real one does when it is
// blipped. The sound is the one Drive makes for the car's own engine, in the open.
// Cut open, its insides move too: the pistons and rods, the camshafts at half the crankshaft's
// speed, the valves and springs as the cams push them, the timing belt and the distributor's rotor,
// and the gas in each cylinder as it goes round its four strokes. That is shown slowed right down,
// and when it isn't running a motor turns it slowly, as on a show stand, or it can be turned by
// hand (see hand.js). Taken apart (see teardown.js), it is hidden, and switched off first.

const IDLE = 850; // revolutions a minute
const LIMIT = 7000; // the fuel is cut here, and comes back below CUT_BACK
const CUT_BACK = 6750;
const INERTIA = 0.11; // kg m²: the crankshaft, flywheel and clutch
const PEAK = 160; // newton metres, at 4,000 rpm
const PER_RPM = (2 * Math.PI) / 60; // radians a second
const ROLL = 0.011; // radians the engine leans back on its pads at full torque
const SWAY = { rate: 2 * Math.PI * 3.2, damping: 0.22 }; // how it rocks back: the pads' spring, and how quickly the rocking dies
const SLOW = 25; // cut open, everything is shown this many times slower than it turns
const MOTOR = 20; // rpm: cut open and not running, it is turned this slowly
const FLAME = 0.7; // radians of the crankshaft that the flame in a cylinder lasts
const FLASH = 0.12; // and the spark at the distributor's rotor
const CYCLE = 4 * Math.PI; // the four strokes take two turns
// The plug fires this long before the piston is at the top: 10° at idle, in the workshop manual. The
// engine's computer brings it further forward at higher revs; cut open, it is shown as at idle.
export const SPARK = MathUtils.degToRad(10);
const STROKE = 0.9; // seconds to turn it on a stroke by hand
// A cylinder's four strokes in turn, from the top as it fires: half a turn of the crankshaft each.
export const STROKES = ['power', 'exhaust', 'intake', 'compression'];

/** Which stroke a cylinder that fires at fires is on, with the crankshaft at angle, and how far through it, 0 to 1. */
export function strokeOf(angle, fires) {
  const into = MathUtils.euclideanModulo(angle - fires, CYCLE) / Math.PI + 1e-9; // right at the start of a stroke, that stroke
  return { stroke: STROKES[Math.floor(into) % STROKES.length], through: into % 1 };
}

/** The torque at these revs with the throttle wide open, in newton metres. */
function torque(rpm) {
  if (rpm < 4000) return PEAK * (0.72 + 0.28 * Math.sin((Math.PI / 2) * MathUtils.clamp((rpm - 1000) / 3000, 0, 1)));
  return PEAK * (1 - 0.3 * ((rpm - 4000) / 3000) ** 1.5);
}
/** What friction and pumping take with the throttle shut, in newton metres. */
const drag = (rpm) => (rpm > 1 ? 10 + 0.004 * rpm + 0.9e-6 * rpm * rpm : 0);

/**
 * model: the engine from loadCar(). Parts with userData.turns spin that many times for each turn
 * of the crankshaft; the one with userData.fixed (the stand) stays put, and the ones with
 * userData.cutaway 'hide' come off when it is cut open. place: for the sun's shadows, which follow
 * the parts. root: the stage, with the engine's buttons. scene: what the stage draws, for the gas in
 * the cylinders, which is no part of the engine's shadow. still: no motor and no turning on a stroke
 * gradually, for visitors who asked for less movement.
 */
export function createEngine(model, { place, root, scene = null, still = false }) {
  const spinning = [];
  const covers = [];
  model.traverse((node) => node.userData.turns && spinning.push(node));
  model.traverse((node) => node.userData.cutaway === 'hide' && covers.push(node));
  const crankPulley = spinning.find((node) => node.userData.turns === 1) ?? spinning[0];

  // Everything on the pads, in one group that rocks round the crankshaft.
  const mount = new Group();
  mount.name = 'mount';
  if (crankPulley) mount.position.set(0, crankPulley.position.y, crankPulley.position.z);
  for (const part of [...model.children]) {
    if (part.userData.fixed) continue;
    part.position.sub(mount.position);
    mount.add(part);
  }
  model.add(mount);
  model.updateMatrixWorld(true);

  const start = root.querySelector('[data-engine="start"]');
  const rev = root.querySelector('[data-engine="rev"]');
  const bank = createBank();
  let sound = null;
  let state = 'off'; // getting ready, cranking, running or off
  let rpm = 0;
  let angle = 0; // of the crankshaft, in radians
  let shown = 0; // the angle its parts are shown at: slower than the real one when it is cut open
  let insides = null; // the moving parts inside, once it has been cut open
  let cutOpen = false;
  let away = false; // taken apart: hidden, and not to be started
  let throttle = 0; // 0 to 1, as the pedal would have it
  let open = 0; // how far the throttle really is open: it follows the pedal a little later
  let air = 0; // what the idle valve lets by
  let settled = 0; // the idle valve's memory of how far off it has been
  let cut = false;
  let since = 0; // seconds in this state
  let before = 0; // the revs a frame ago
  let roll = 0;
  let swing = 0; // how fast the roll changes
  let shake = 0;
  let events = [];
  let wanted = false; // the pedal, held
  let motor = !still; // the show stand's motor, which turns it slowly cut open and switched off
  let turning = null; // on to the next stroke, by hand: { from, to, time }
  let moved = false; // turned by hand since the last frame

  bank.prepare(ENGINE_FIRST);

  /** Turns the key: the sound has to be ready first, the first time. */
  function turnOn() {
    if (state !== 'off') return;
    if (!sound) {
      try {
        const context = new AudioContext({ latencyHint: 'interactive' });
        sound = createSound(context, bank, { engineOnly: true });
      } catch (error) {
        console.warn('No sound for the engine.', error);
      }
    }
    sound?.resume();
    setState('getting ready');
    Promise.resolve(sound?.ready).catch(() => {}).then(() => {
      if (state !== 'getting ready') return;
      setState('cranking');
      events.push({ type: 'starter' });
    });
  }

  function turnOff() {
    if (state === 'off') return;
    setState('off');
    wanted = false;
  }

  function setState(next) {
    state = next;
    since = 0;
    root.dataset.engine = next;
    start.setAttribute('aria-pressed', String(next !== 'off'));
    start.textContent = next === 'off' ? start.dataset.off : start.dataset.on;
    rev.disabled = next !== 'running';
    if (rev.disabled) wanted = false;
    if (next !== 'off') turning = null;
  }

  /** Hides it while it is taken apart, switched off and still, or shows it again. */
  function hide(hidden) {
    away = hidden;
    if (hidden) {
      turnOff();
      rpm = swing = roll = 0;
    }
    start.disabled = hidden;
    mount.visible = !hidden;
    if (insides?.gas) insides.gas.mesh.visible = cutOpen && !hidden;
  }

  /** Moves everything on by ms milliseconds. True while anything moves. */
  function update(ms) {
    const dt = Math.min(ms, 50) / 1000;
    since += dt;
    throttle = wanted && state === 'running' ? 1 : 0;
    open += (throttle - open) * (1 - Math.exp(-dt / (throttle > open ? 0.05 : 0.09)));

    let push = 0; // the burning's torque, newton metres
    if (state === 'cranking') {
      // The starter turns it over in lumps, one for each cylinder's squeeze.
      const target = 240 + 70 * Math.sin(2 * angle);
      rpm += (target - rpm) * (1 - Math.exp(-dt / 0.05));
      if (since > CRANKING) {
        setState('running');
        settled = 0;
      }
    } else if (state === 'running') {
      if (rpm > LIMIT) cut = true;
      else if (rpm < CUT_BACK) cut = false;
      // The idle valve keeps it at its idle when the pedal is up, and opens a little early when
      // the revs come down fast. It catches with a little too much air, which soon goes.
      const off = (IDLE - rpm) / IDLE;
      const falling = Math.min(0, rpm - before) / dt;
      settled = MathUtils.clamp(settled + 0.3 * off * dt, -0.02, 0.05);
      const wantedAir = 0.021 + 0.15 * off + settled + (rpm < 2500 ? -0.00004 * falling : 0) + 0.2 * Math.exp(-since / 0.45);
      air += (MathUtils.clamp(wantedAir, 0, 0.3) - air) * (1 - Math.exp(-dt / 0.08));
      const gas = Math.max(open, air);
      push = cut ? 0 : torque(rpm) * gas ** 0.55;
    }
    const net = push - drag(rpm) - (state === 'off' && rpm < 260 ? 60 : 0); // the last squeeze stops it short
    const was = rpm;
    before = rpm;
    if (state !== 'cranking') rpm = Math.max(0, rpm + ((net / INERTIA) * dt) / PER_RPM);
    if (state === 'off' && was > 120 && rpm <= 120) swing += 0.09; // and it rocks back as it stops
    if (state === 'off' && rpm < 120) rpm = Math.max(0, rpm - 600 * dt);
    angle = (angle + rpm * PER_RPM * dt) % CYCLE;
    const speed = cutOpen ? Math.max(motor && !turning ? MOTOR : 0, rpm / SLOW) : rpm;
    shown = (shown + speed * PER_RPM * dt) % CYCLE;
    if (turning) stepOn(dt);

    // It leans against its own torque, and shakes a little while it runs.
    const lean = -ROLL * (push / PEAK) - (state === 'cranking' ? 0.002 : 0);
    swing += (SWAY.rate ** 2 * (lean - roll) - 2 * SWAY.damping * SWAY.rate * swing) * dt;
    roll += swing * dt;
    shake = state === 'running' || state === 'cranking' ? (rpm < 1500 ? 0.00035 : 0.00015) * (Math.random() - 0.5) : 0;
    mount.rotation.x = roll + shake;
    pose();
    mount.updateMatrixWorld(true);
    place.sun?.follow();

    sound?.update({ rpm, load: state === 'running' ? Math.max(open, air * 2) : 0, cut, stalled: state !== 'running', events, vx: 0, vy: 0, kind: -1, d: 0, slip: 0, ay: 0, scrape: 0, s: 0 }, { away: true });
    events = [];
    const changed = moved || Boolean(turning);
    moved = false;
    return !away && (rpm > 0.5 || Math.abs(swing) > 1e-4 || Math.abs(lean - roll) > 1e-4 || state !== 'off' || speed > 0 || changed);
  }

  /** On towards the next stroke, slowing as it gets there. */
  function stepOn(dt) {
    turning.time += dt;
    const share = Math.min(1, turning.time / STROKE);
    shown = MathUtils.euclideanModulo(MathUtils.lerp(turning.from, turning.to, 0.5 - 0.5 * Math.cos(Math.PI * share)), CYCLE);
    if (share === 1) turning = null;
  }

  /** Cut open and switched off, it can be turned by hand. */
  const turnable = () => cutOpen && !away && state === 'off' && rpm < 1;

  /** Turns it by hand to angle, in radians of the crankshaft from cylinder 1 firing. The motor stops. False if it can't be turned now. */
  function turnTo(to) {
    if (!turnable()) return false;
    motor = false;
    turning = null;
    shown = MathUtils.euclideanModulo(to, CYCLE);
    settle();
    return true;
  }

  /** Turns it on to the next stroke, or back to the last, way 1 or -1: half a turn of the crankshaft. */
  function step(way) {
    if (!turnable()) return false;
    motor = false;
    const from = turning ? MathUtils.lerp(turning.from, turning.to, 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, turning.time / STROKE))) : shown;
    const at = turning ? turning.to : shown;
    const to = way > 0 ? (Math.floor(at / Math.PI + 1e-6) + 1) * Math.PI : (Math.ceil(at / Math.PI - 1e-6) - 1) * Math.PI;
    if (still) return turnTo(to);
    turning = { from, to, time: 0 };
    return true;
  }

  /** Puts the parts where they are now, and their shadows with them. */
  function settle() {
    pose();
    mount.updateMatrixWorld(true);
    place.sun?.follow();
    moved = true;
  }

  /** Puts every moving part where it is at the angle shown. */
  function pose() {
    for (const node of spinning) node.rotation.x = shown * node.userData.turns;
    if (!insides || !cutOpen) return;
    for (const node of insides.moving) node.position.copy(node.userData.rest);
    const { pistons, rods, valves, springs, flames } = insides;
    for (const node of pistons) node.position.y += rise(node.userData.piston);
    for (const node of rods) {
      const { throw: start, stroke, rod } = node.userData.rod;
      node.position.y += rise(node.userData.rod);
      node.rotation.x = Math.asin((-stroke * Math.sin(shown + start)) / rod);
    }
    for (const node of valves) node.position.addScaledVector(node.userData.axis, -lift(node.userData.valve));
    for (const node of springs) node.scale.y = 1 - lift(node.userData.spring) / node.userData.spring.length;
    // Cut open, it is shown burning as if it ran, so that the four strokes can be followed turning
    // it slowly too: only not while the fuel is cut at the rev limit.
    const burning = !(state === 'running' && cut);
    for (const flame of flames) {
      const since = MathUtils.euclideanModulo(shown - flame.userData.fires + SPARK, CYCLE);
      flame.visible = burning && since < FLAME;
      flame.material.opacity = (1 - since / FLAME) ** 1.5;
    }
    for (const spark of insides.sparks) {
      const since = MathUtils.euclideanModulo(shown - spark.userData.fires + SPARK, CYCLE);
      spark.visible = burning && since < FLASH;
      spark.material.opacity = 1 - since / FLASH;
    }
    if (insides.gas) {
      const { plugs, crown } = insides.gas;
      insides.gas.update(shown, pistons.map((node) => node.position.y - plugs.position.y + crown), burning);
    }
    insides.belt?.turn(shown);
  }

  /** How far a piston, or the top of its rod, is above where it was made: at the top or bottom of its stroke. */
  function rise({ throw: start, stroke, rod }) {
    const height = (a) => stroke * Math.cos(a) + Math.sqrt(rod * rod - (stroke * Math.sin(a)) ** 2);
    return height(shown + start) - height(start);
  }

  /** How far a cam has pushed its valves open: a flat tappet on a lobe made of two circles. phase: when it is open widest. */
  function lift({ phase, base, nose, reach }) {
    return Math.max(0, reach * Math.cos((shown - phase) / 2) + nose - base);
  }

  /** Cuts it open with the parts of inner, a model made like the engine's, or closes it up again with null, all its parts back in place. */
  function cutaway(inner) {
    if (inner && !insides) insides = adopt(inner);
    cutOpen = Boolean(inner);
    turning = null;
    for (const part of covers) part.visible = !cutOpen;
    for (const part of insides?.parts ?? []) part.visible = cutOpen;
    if (insides?.gas) insides.gas.mesh.visible = cutOpen && !away;
    pose();
    mount.updateMatrixWorld(true);
  }

  /** Puts the parts inside on the pads with the rest, and sorts them by how they move. */
  function adopt(inner) {
    const parts = [...inner.children];
    const found = { parts, moving: [], pistons: [], rods: [], valves: [], springs: [], flames: [], sparks: [], gas: null, belt: null, cylinders: [] };
    for (const part of parts) {
      part.position.sub(mount.position);
      mount.add(part);
      const { turns, piston, rod, valve, spring, flames, sparks, gas, belt } = part.userData;
      part.userData.rest = part.position.clone();
      if (piston || rod || valve) found.moving.push(part);
      if (turns) spinning.push(part);
      if (piston) found.pistons.push(part);
      if (rod) found.rods.push(part);
      if (spring) found.springs.push(part);
      if (valve) {
        part.userData.axis = new Vector3(0, 1, 0).applyQuaternion(part.quaternion); // up the valves, towards the camshaft
        found.valves.push(part);
      }
      for (const [x, y, z, fires] of flames ?? []) found.flames.push(flame(part, x, y, z, fires));
      for (const [x, y, z, fires] of sparks ?? []) found.sparks.push(flame(part, x, y, z, fires, { colour: '#bcd6ff', size: 0.016 }));
      if (flames && gas) {
        // Each cylinder: where it is along the crankshaft, when it fires, and where its tag goes, above it
        found.cylinders = flames.map(([x, , , fires]) => ({ x, fires, tag: new Vector3(x, gas.tag[0], gas.tag[1]), part }));
        if (scene) {
          found.gas = Object.assign(createGas(found.cylinders, gas, SPARK), { plugs: part, crown: gas.crown });
          found.gas.follow(part);
          scene.add(found.gas.mesh);
        }
      }
      if (belt) {
        let mesh = null;
        part.traverse((node) => node.isMesh && node.material.name === 'vbelt' && (mesh = node));
        if (mesh) found.belt = runBelt(mesh, part, belt.circles);
      }
    }
    return found;
  }

  /** The flame in a cylinder, lit at the spark plug's tip as the cylinder fires, or the spark at the distributor's rotor. */
  function flame(plugs, x, y, z, fires, { colour = '#ffa04a', size = 0.07 } = {}) {
    glow ??= glowPicture();
    const sprite = new Sprite(new SpriteMaterial({ map: glow, color: colour, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    sprite.userData.fires = fires;
    sprite.visible = false;
    sprite.renderOrder = 3; // over the gas
    plugs.add(sprite);
    return sprite;
  }
  let glow = null;

  // The key, and the pedal: held down with a finger, the mouse, or Space or Enter on the button.
  start.addEventListener('click', () => (state === 'off' ? turnOn() : turnOff()));
  const press = (down) => {
    wanted = down && state === 'running';
    rev.classList.toggle('is-held', wanted);
  };
  rev.addEventListener('pointerdown', (event) => {
    if (rev.disabled) return;
    rev.setPointerCapture(event.pointerId);
    press(true);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) rev.addEventListener(end, () => press(false));
  rev.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) press(true);
  });
  rev.addEventListener('keyup', (event) => (event.key === ' ' || event.key === 'Enter') && press(false));
  rev.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press on a phone
  rev.addEventListener('blur', () => press(false));
  setState('off');

  return {
    update,
    cutaway,
    hide,
    /** The stage is closed or hidden: everything stops at once. */
    halt() {
      turnOff();
      rpm = 0;
      swing = 0;
      roll = 0;
      sound?.pause();
    },
    get state() {
      return state;
    },
    get rpm() {
      return rpm;
    },
    get angle() {
      return shown;
    },
    get open() {
      return cutOpen;
    },
    get hidden() {
      return away;
    },
    turnTo,
    step,
    /** Cut open and switched off, it can be turned by hand. */
    get turnable() {
      return turnable();
    },
    /** The show stand's motor, which turns it slowly cut open and switched off. */
    get motor() {
      return motor;
    },
    set motor(on) {
      motor = Boolean(on);
      turning = null;
      moved = true;
    },
    /** The crankshaft's pulley, which can be dragged round to turn it by hand. */
    pulley: crankPulley,
    /** Once it has been cut open, its cylinders: where each is along the crankshaft, when it fires, and the node they are in. */
    get cylinders() {
      return insides?.cylinders ?? [];
    },
  };
}

/** A soft round glow, bright in the middle. */
function glowPicture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255, 255, 255, 1)');
  fade.addColorStop(0.25, 'rgba(255, 255, 255, 0.55)');
  fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = fade;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}
