import { AdditiveBlending, CanvasTexture, Group, MathUtils, Sprite, SpriteMaterial, Vector3 } from 'three';
import { createBank } from '../drive/sound/bank.js';
import { CRANKING, ENGINE_FIRST, createSound } from '../drive/sound/player.js';

// The engine on its stand, running: started, revved and switched off. Its pulleys turn with the
// crankshaft and the whole engine rocks on its rubber pads, the way a real one does when it is
// blipped. The sound is the one Drive makes for the car's own engine, in the open.
// Cut open, its insides move too: the pistons and rods, the camshafts at half the crankshaft's
// speed, and the valves and springs as the cams push them. That is shown slowed right down, and
// when it isn't running a motor turns it slowly, as on a show stand. Cut open, it can also be
// taken apart, each part moving away along its userData.apart, and put back together.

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
const CYCLE = 4 * Math.PI; // the four strokes take two turns
const SPREAD = 0.32; // seconds: how quickly the parts come apart or go back, as they slow down at the end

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
 * the parts. root: the stage, with the engine's buttons. still: no motor, and parts that come apart
 * at once, for visitors who asked for less movement. onApart(apart): it is being taken apart or put
 * back together. onSettle(): the parts have got where they were going.
 */
export function createEngine(model, { place, root, still = false, onApart = null, onSettle = null }) {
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
  const parts = root.querySelector('[data-engine="apart"]');
  const bank = createBank();
  let sound = null;
  let state = 'off'; // getting ready, cranking, running or off
  let rpm = 0;
  let angle = 0; // of the crankshaft, in radians
  let shown = 0; // the angle its parts are shown at: slower than the real one when it is cut open
  let insides = null; // the moving parts inside, once it has been cut open
  let cutOpen = false;
  let apart = false; // taken apart, or on the way
  let spread = 0; // how far apart the parts are, 0 to 1
  let stopped = 0; // how far apart they were when they last stopped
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
  }

  /** Takes it apart, which stops it first, or puts it back together. quiet: without telling the stage, which is going somewhere else. */
  function takeApart(on, { quiet = false } = {}) {
    if (on === apart || (on && !cutOpen)) return;
    apart = on;
    if (apart) {
      turnOff();
      rpm = 0;
    }
    start.disabled = apart;
    root.toggleAttribute('data-apart', apart);
    if (parts) {
      parts.setAttribute('aria-pressed', String(apart));
      parts.textContent = apart ? parts.dataset.on : parts.dataset.off;
    }
    if (still) spread = apart ? 1 : 0;
    if (!quiet) onApart?.(apart);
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
    const together = !apart && spread < 0.01; // apart, the motor waits
    const speed = cutOpen ? Math.max(still || !together ? 0 : MOTOR, rpm / SLOW) : rpm;
    shown = (shown + speed * PER_RPM * dt) % CYCLE;
    const goal = apart ? 1 : 0;
    spread = Math.abs(goal - spread) < 0.0005 ? goal : spread + (goal - spread) * (1 - Math.exp(-dt / SPREAD));
    const spreading = spread !== stopped;
    if (spread === goal && stopped !== goal) {
      stopped = goal;
      onSettle?.();
    }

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
    const moving = rpm > 0.5 || Math.abs(swing) > 1e-4 || Math.abs(lean - roll) > 1e-4 || state !== 'off' || speed > 0 || spreading;
    return moving;
  }

  /** Puts every moving part where it is at the angle shown, and as far apart as it has been taken. */
  function pose() {
    for (const node of spinning) node.rotation.x = shown * node.userData.turns;
    if (!insides) return;
    const out = MathUtils.smootherstep(spread, 0, 1);
    for (const node of insides.moving) node.position.copy(node.userData.rest).addScaledVector(node.userData.away, out); // closed up too, for the parts outside
    if (!cutOpen) return;
    const { pistons, rods, valves, springs, flames } = insides;
    for (const node of pistons) node.position.y += rise(node.userData.piston);
    for (const node of rods) {
      const { throw: start, stroke, rod } = node.userData.rod;
      node.position.y += rise(node.userData.rod);
      node.rotation.x = Math.asin((-stroke * Math.sin(shown + start)) / rod);
    }
    for (const node of valves) node.position.addScaledVector(node.userData.axis, -lift(node.userData.valve));
    for (const node of springs) node.scale.y = 1 - lift(node.userData.spring) / node.userData.spring.length;
    const firing = state === 'running' && !cut;
    for (const flame of flames) {
      const since = MathUtils.euclideanModulo(shown - flame.userData.fires, CYCLE);
      flame.visible = firing && since < FLAME;
      flame.material.opacity = (1 - since / FLAME) ** 1.5;
    }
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
    if (!inner) {
      takeApart(false, { quiet: true });
      spread = stopped = 0; // the stage works out the shadows again itself
    }
    cutOpen = Boolean(inner);
    for (const part of covers) part.visible = !cutOpen;
    for (const part of insides?.parts ?? []) part.visible = cutOpen;
    pose();
    mount.updateMatrixWorld(true);
  }

  /** Puts the parts inside on the pads with the rest, and sorts them by how they move. Outside parts with userData.apart move too when it is taken apart. */
  function adopt(inner) {
    const parts = [...inner.children];
    const found = { parts, moving: [], pistons: [], rods: [], valves: [], springs: [], flames: [] };
    for (const part of mount.children) {
      if (!part.userData.apart) continue;
      part.userData.rest = part.position.clone();
      part.userData.away = new Vector3(...part.userData.apart);
      found.moving.push(part);
    }
    for (const part of parts) {
      part.position.sub(mount.position);
      mount.add(part);
      const { turns, piston, rod, valve, spring, flames, apart: away } = part.userData;
      part.userData.rest = part.position.clone();
      part.userData.away = new Vector3(...(away ?? [0, 0, 0]));
      if (away || piston || rod || valve) found.moving.push(part);
      if (turns) spinning.push(part);
      if (piston) found.pistons.push(part);
      if (rod) found.rods.push(part);
      if (spring) found.springs.push(part);
      if (valve) {
        part.userData.axis = new Vector3(0, 1, 0).applyQuaternion(part.quaternion); // up the valves, towards the camshaft
        found.valves.push(part);
      }
      for (const [x, y, z, fires] of flames ?? []) found.flames.push(flame(part, x, y, z, fires));
    }
    return found;
  }

  /** The flame in a cylinder, lit at the spark plug's tip as the cylinder fires. */
  function flame(plugs, x, y, z, fires) {
    glow ??= glowPicture();
    const sprite = new Sprite(new SpriteMaterial({ map: glow, color: '#ffa04a', blending: AdditiveBlending, transparent: true, depthWrite: false }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(0.07);
    sprite.userData.fires = fires;
    sprite.visible = false;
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

  if (parts) parts.addEventListener('click', () => takeApart(!apart));

  return {
    update,
    cutaway,
    takeApart,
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
    get apart() {
      return apart;
    },
    get spread() {
      return spread;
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
