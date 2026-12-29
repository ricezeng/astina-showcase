import { AdditiveBlending, BufferAttribute, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The gearbox working, with its case off: the clutch, the two shafts with their gears, the synchromesh
// sleeves with their forks, the reverse idler and the differential, from the engine in pieces (see
// teardown.js). A gear is changed the way it is in the car: the clutch lets go, a fork slides one
// sleeve out, the brass ring brings the next gear and its shaft to the same speed, the sleeve slides
// over and locks them, and the clutch takes up again. Everything turns at its real ratio, worked out
// from the teeth of the gears in the model, and the parts the power goes through are lit.
// What each part does is in the model (userData.does), and so are the axes, the teeth and how far
// the sleeves slide (userData.gearbox): see WORKS and DOES in scripts/model/engine/parts/transaxle.mjs.

const TAU = 2 * Math.PI;
const SPEED = (20 * TAU) / 60; // radians a second: the engine is shown turning at 20 rpm
const PEDAL = 0.4; // seconds for the clutch to go down or come up
const SLIDE = 0.35; // seconds for a sleeve to slide all the way
const MATCH = 0.55; // seconds the brass ring rubs on the gear's cone, at least
const BITE = 0.5; // how far down the pedal still lets the clutch grip
const LIFT = 0.004; // metres the pressure plate comes off the disc: in the car it is about a millimetre
const CORNER = 0.25; // at full lock, how much faster the outer wheel turns than the ring gear, and the inner one slower
const SPRING = { pivot: 0.056, rim: 0.07 }; // the diaphragm spring's fingers tilt about here, and lift the plate here: metres from the axis

// What the power goes through: always, and in each gear, up to the secondary shaft
const ENGINE = ['flywheel', 'pressurePlate', 'clutchFingers'];
const CLUTCHED = ['clutchDisc', 'primaryShaft'];
const THROUGH = {
  first: ['firstGear', 'sleeve12', 'synchro12'],
  second: ['secondGear', 'sleeve12', 'synchro12'],
  third: ['thirdGear', 'sleeve34', 'synchro34', 'thirdDriven'],
  fourth: ['fourthGear', 'sleeve34', 'synchro34', 'fourthDriven'],
  fifth: ['fifthGears', 'fifthDriven', 'sleeve5', 'fifthSynchro'],
  reverse: ['reverseIdler', 'sleeve12', 'synchro12'],
};
const OUTPUT = ['secondaryShaft', 'differential', 'pinionUpper', 'pinionLower', 'sideGearLeft', 'sideGearRight', 'driveShaftLeft', 'driveShaftRight'];
const KEYS = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', r: 'reverse', n: 'neutral', 0: 'neutral' };

// Until someone picks a gear, it goes up through them by itself, and round again
const TOUR = ['first', 'second', 'third', 'fourth', 'fifth'];
const STAY = 3.2; // seconds in each

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/**
 * model: the engine in pieces, with its parts as teardown.js has them. root: the stage, with the
 * panel (.gear-panel). scene: for the glow on the parts the power goes through. still: nothing turns
 * until it is asked to, and gears change at once, for visitors who asked for less movement.
 * onChoose(gear, before): another gear has been asked for.
 */
export function createGearbox(model, { parts, root, scene, still = false, redraw, onChoose = null }) {
  const spin = new Quaternion();
  const point = new Vector3();
  const { axes, middle, teeth, slides, shafts } = model.userData.gearbox;
  const panel = root.querySelector('.gear-panel');
  const words = JSON.parse(panel.dataset.words); // { gears: { first: { name, text, ratio }, ... }, stages, final, overall }
  const choices = [...panel.querySelectorAll('[data-gear]')];
  const pedal = panel.querySelector('[data-gearbox="clutch"]');
  const play = panel.querySelector('[data-gearbox="turn"]');
  const steering = panel.querySelector('[data-gearbox="steering"]');
  const show = Object.fromEntries(['ratio', 'now', 'about', 'left', 'right'].map((name) => [name, panel.querySelector(`[data-show="${name}"]`)]));

  const works = parts.filter((part) => part.node.userData.does).map((part) => ({ ...part, ...part.node.userData.does, name: part.node.name }));
  const byName = new Map(works.map((part) => [part.name, part]));
  for (const side of ['left', 'right']) {
    const made = driveShaft(side);
    works.push(made);
    byName.set(made.name, made);
  }
  for (const part of works) {
    const axis = axes[part.round ?? part.turns];
    part.pivot = axis ? new Vector3(part.spins ? middle : 0, ...axis) : null;
  }
  const fingers = byName.get('clutchFingers')?.meshes.map(bendable) ?? [];
  const glow = new MeshBasicMaterial({ color: '#ffb84d', transparent: true, opacity: 0.09, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });

  // How fast each gear turns the secondary shaft for each turn of the primary. A pair of gears turns
  // it the other way, and the idler between them in reverse turns it back again.
  const share = Object.fromEntries(Object.entries(teeth).filter(([gear]) => slides[gear]).map(([gear, count]) => [gear, gear === 'reverse' ? count[0] / count[2] : -count[0] / count[1]]));
  const engaged = (gear) => gear !== 'neutral';

  let on = false;
  let wanted = 'neutral';
  let gear = 'neutral'; // the one that is locked in
  let stage = 'driving'; // or what a change of gear is at: press, out, stop, match, in
  let since = 0; // seconds at it
  let touring = false; // going through the gears by itself
  let held = false; // the pedal, held down
  let down = 0; // how far down it is, 0 to 1
  let turning = !still;
  let tempo = turning ? 1 : 0; // everything's turning, faded in and out by the pause button
  let steer = 0; // -1 full lock left, to 1 right
  let corner = 0; // it follows the slider a little later
  const at = { low: 0, high: 0, end: 0, idler: 0 }; // how far each sleeve, and the idler, has slid
  const rate = { engine: SPEED, primary: 0, secondary: 0 }; // radians a second
  const angle = { engine: 0, primary: 0, secondary: 0, idler: 0, split: 0 }; // split: how far the wheels have turned apart
  let mesh = null; // what turns the reverse idler: { by, k, off }
  let lit = []; // the glow: [copy, mesh]
  let drawn = {};
  let bent = -1;

  // ---- How it works

  /** Someone has taken over: no more going through the gears by itself, and changes are read out. */
  function takeOver() {
    touring = false;
    show.now.parentElement.setAttribute('aria-live', 'polite');
    root.classList.add('is-touched'); // the hint has done its work
  }

  /** Asks for a gear. The change goes on from wherever the last one is. */
  function choose(next) {
    if (next === wanted || !(next in words.gears)) return;
    const before = wanted;
    wanted = next;
    onChoose?.(next, before);
    if (still) return jump();
    if (stage === 'driving') enter('press');
    else if (stage === 'match' || stage === 'in' || stage === 'stop') enter('out');
    tell();
    redraw();
  }

  function enter(next) {
    stage = next;
    since = 0;
    if (next === 'out') gear = 'neutral';
    tell();
  }

  /** Into the gear at once. */
  function jump() {
    gear = wanted;
    stage = 'driving';
    Object.assign(at, { low: 0, high: 0, end: 0, idler: 0 }, slides[gear]);
    rate.primary = rate.engine = SPEED;
    rate.secondary = engaged(gear) ? rate.primary * share[gear] : 0;
    mesh = null;
    if (gear === 'reverse') alignReverse(1);
    mesher();
    if (mesh) mesh.off = 0;
    down = held ? 1 : 0;
    pose();
    tell();
    redraw();
  }

  /** Slides everything towards where a gear has it, far of the way. True once it is there. */
  function slideTo(which, far, dt) {
    let there = true;
    for (const key of Object.keys(at)) {
      const to = (slides[which]?.[key] ?? 0) * far;
      const most = Math.max(...Object.values(slides).map((slide) => Math.abs(slide[key] ?? 0)));
      const step = (most / SLIDE) * dt;
      at[key] = Math.abs(to - at[key]) <= step ? to : at[key] + Math.sign(to - at[key]) * step;
      if (at[key] !== to) there = false;
    }
    return there;
  }

  const ease = (value, to, dt, time) => value + (to - value) * (1 - Math.exp(-dt / time));

  /** The change of gear, and how fast the shafts turn. */
  function run(dt) {
    since += dt;
    if (touring && turning && stage === 'driving' && since > (engaged(gear) ? STAY : 0.8)) choose(TOUR[(TOUR.indexOf(gear) + 1) % TOUR.length]);
    const pressed = held || stage !== 'driving';
    down = MathUtils.clamp(down + (pressed ? dt : -dt) / PEDAL, 0, 1);

    if (stage === 'press' && down === 1) enter('out');
    else if (stage === 'out' && slideTo('neutral', 1, dt)) {
      if (!engaged(wanted)) enter('driving');
      else enter(needsStop() ? 'stop' : 'match');
    } else if (stage === 'stop') {
      // The car has to stand still to go the other way
      rate.primary = ease(rate.primary, 0, dt, 0.15);
      rate.secondary = ease(rate.secondary, 0, dt, 0.25);
      if (Math.abs(rate.primary) + Math.abs(rate.secondary) < 0.02) {
        rate.primary = rate.secondary = 0;
        if (wanted !== 'reverse' || alignReverse(1 - Math.exp(-dt / 0.08))) enter('match');
      }
    } else if (stage === 'match') {
      // The ring rubs on the gear's cone, until the two turn as one
      const to = rate.secondary / share[wanted];
      rate.primary = ease(rate.primary, to, dt, 0.12);
      if (wanted === 'reverse') enter('in');
      else if (slideTo(wanted, 0.3, dt) && since > MATCH && Math.abs(rate.primary - to) < 0.02) enter('in');
    } else if (stage === 'in') {
      rate.primary = rate.secondary / share[wanted];
      if (slideTo(wanted, 1, dt)) {
        gear = wanted;
        enter('driving');
      }
    }

    rate.engine = ease(rate.engine, SPEED, dt, 0.7);
    if (down < BITE) {
      // The clutch grips: the engine and the shaft come to the same speed. In gear the car is behind the shaft, so the engine gives way more.
      const gap = rate.engine - rate.primary;
      const close = gap * (1 - Math.exp(-dt / (0.04 + 0.25 * down)));
      const give = engaged(gear) ? 0.7 : 0.02;
      rate.engine -= close * give;
      rate.primary += close * (1 - give);
    } else if (!engaged(gear) && stage !== 'match' && stage !== 'in') rate.primary = ease(rate.primary, 0, dt, 1.2);
    if (engaged(gear)) {
      if (down >= BITE) rate.primary = ease(rate.primary, 0, dt, 4); // it rolls on, slowing down
      rate.secondary = rate.primary * share[gear];
    } else if (stage === 'driving') rate.secondary = Math.abs(rate.secondary) < 0.004 ? 0 : ease(rate.secondary, 0, dt, 1.6);
  }

  const needsStop = () => wanted === 'reverse' || rate.secondary * share[wanted] < -1e-3; // rolling the other way

  // ---- The reverse idler's teeth go between those of its neighbours

  const toward = ([y, z], [toY, toZ]) => Math.atan2(toZ - z, toY - y); // from up towards the front, as the model's gears are measured
  const pitch = TAU / teeth.reverse[1];
  const [few, , many] = teeth.reverse;
  /** The idler's angle that has its teeth in mesh with the primary shaft's, or with those round the 1-2 sleeve, at their angles: right again each pitch further. */
  const fits = {
    primary: () => {
      const way = toward(axes.primary, axes.idler);
      return way + Math.PI - pitch / 2 + ((way - angle.primary) * few) / teeth.reverse[1];
    },
    secondary: () => toward(axes.idler, axes.secondary) - pitch / 2 - (angle.secondary * many) / teeth.reverse[1],
  };

  /** Standing still, turns the idler and the secondary shaft the little it takes for all three to mesh: share of the way. True once they do. */
  function alignReverse(part) {
    const idler = nearest(fits.primary() - angle.idler, pitch);
    angle.idler += idler * part;
    const sleeve = nearest(((fits.secondary() - angle.idler) * teeth.reverse[1]) / many, TAU / many);
    angle.secondary += sleeve * part;
    return Math.abs(idler) + Math.abs(sleeve) < 0.002;
  }
  const nearest = (value, step) => value - Math.round(value / step) * step;

  /** In reverse the primary shaft turns the idler. In first, the sleeve's teeth reach it, and it is carried round. */
  function mesher() {
    const by = at.idler > 0 ? 'primary' : at.low < 0 ? 'secondary' : null;
    if (by !== mesh?.by) {
      const from = by && angle.idler - fits[by]();
      mesh = by && { by, k: Math.round(from / pitch), off: nearest(from, pitch) };
    }
  }

  /** Turns everything on by dt seconds. */
  function turn(dt) {
    angle.engine += rate.engine * dt;
    angle.primary += rate.primary * dt;
    angle.secondary += rate.secondary * dt;
    const ring = (-rate.secondary * teeth.final[0]) / teeth.final[1];
    angle.split += ring * corner * CORNER * dt;
  }

  function follow(dt) {
    mesher();
    if (!mesh) return;
    mesh.off *= Math.exp(-dt / 0.05);
    angle.idler = fits[mesh.by]() + mesh.k * pitch + mesh.off;
  }

  // ---- What it looks like

  /** The angle of what a part turns with. */
  function angleOf(what) {
    if (what in angle) return angle[what];
    const ring = (-angle.secondary * teeth.final[0]) / teeth.final[1];
    if (what === 'differential') return ring;
    if (what === 'left') return ring + angle.split;
    if (what === 'right') return ring - angle.split;
    // A gear that is free on its shaft is turned by the one it meshes with: on the primary shaft for first, second and fifth
    const [primary, secondary] = teeth[what];
    return what === 'third' || what === 'fourth' ? (-angle.secondary * secondary) / primary : (-angle.primary * primary) / secondary;
  }

  function pose() {
    const lift = LIFT * MathUtils.smoothstep(down, 0.25, 1);
    const slid = { ...at, plate: lift, disc: lift * 0.4 };
    for (const part of works) {
      const { node, rest, pivot } = part;
      node.position.copy(rest);
      if (pivot && part.turns) {
        node.quaternion.setFromAxisAngle(X, angleOf(part.turns) % TAU);
        // The differential's pinions go round with its case, and turn on their pin as one wheel gets ahead
        if (part.spins) node.quaternion.multiply(spin.setFromAxisAngle(Y, ((-part.spins * angle.split * teeth.side[0]) / teeth.side[1]) % TAU));
        node.position.add(pivot).sub(point.copy(pivot).applyQuaternion(node.quaternion));
      }
      if (part.slides) node.position.x += slid[part.slides];
    }
    if (Math.abs(lift - bent) > 1e-5) {
      bent = lift;
      for (const bend of fingers) bend(lift);
    }
    model.updateMatrixWorld(true);
    for (const [copy, source] of lit) copy.matrix.copy(source.matrixWorld);
  }

  /** The spring's fingers: pushed in at the middle, they lift the plate at their outer ends. */
  function bendable(source) {
    const { position } = source.geometry.attributes;
    const [y, z] = axes.primary;
    const node = byName.get('clutchFingers').node;
    node.updateWorldMatrix(true, true);
    const toNode = source.matrixWorld.clone().premultiply(node.matrixWorld.clone().invert());
    const back = toNode.clone().invert();
    const from = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) point.fromBufferAttribute(position, i).applyMatrix4(toNode).toArray(from, i * 3);
    const moved = new BufferAttribute(new Float32Array(position.count * 3), 3);
    source.geometry.setAttribute('position', moved);
    source.frustumCulled = false;
    return (lift) => {
      for (let i = 0; i < position.count; i++) {
        point.fromArray(from, i * 3);
        point.x += (lift * (Math.hypot(point.y - y, point.z - z) - SPRING.pivot)) / (SPRING.rim - SPRING.pivot);
        point.applyMatrix4(back).toArray(moved.array, i * 3);
      }
      moved.needsUpdate = true;
    };
  }

  /** The end of a drive shaft with the hub its wheel is bolted to, which the model leaves out: it shows how fast that wheel turns. */
  function driveShaft(side) {
    const way = side === 'left' ? 1 : -1;
    const [y, z] = axes.differential;
    const length = 0.13;
    const piece = (r, long, x, dy = 0, dz = 0, round = 40) => new CylinderGeometry(r, r, long, round).rotateZ(Math.PI / 2).translate(shafts[side] + way * x, y + dy, z + dz);
    const studs = [0, 1, 2, 3].map((k) => piece(0.0045, 0.014, length + 0.013, 0.031 * Math.cos((k * TAU) / 4), 0.031 * Math.sin((k * TAU) / 4), 16));
    const geometry = mergeGeometries([piece(shafts.r, length + 0.03, length / 2 - 0.01), piece(0.044, 0.009, length + 0.004), piece(0.017, 0.012, length + 0.012), ...studs]);
    geometry.setAttribute('_ao', new BufferAttribute(new Uint8Array(geometry.attributes.position.count).fill(255), 1, true));
    let material = null;
    model.traverse((mesh) => mesh.isMesh && mesh.material.name === 'steel' && (material ??= mesh.material));
    const node = new Group();
    node.name = side === 'left' ? 'driveShaftLeft' : 'driveShaftRight';
    node.userData.part = true; // it casts a shadow of its own: see sun.js
    node.visible = false;
    const shape = new Mesh(geometry, material);
    node.add(shape);
    model.add(node);
    return { node, name: node.name, meshes: [shape], rest: works[0].rest.clone(), turns: side, round: 'differential', made: true };
  }

  /** Lights the parts the power goes through now. */
  function light() {
    const names = !on ? [] : [...ENGINE, ...(down < BITE ? [...CLUTCHED, ...(engaged(gear) ? [...THROUGH[gear], ...OUTPUT] : [])] : [])];
    const key = names.join();
    if (key === drawn.lit) return;
    drawn.lit = key;
    for (const [copy] of lit) copy.removeFromParent();
    lit = names.flatMap((name) => byName.get(name)?.meshes ?? []).map((source) => {
      const copy = new Mesh(source.geometry, glow);
      copy.matrixAutoUpdate = false;
      copy.frustumCulled = source.frustumCulled;
      copy.renderOrder = 2;
      copy.matrix.copy(source.matrixWorld);
      scene.add(copy);
      return [copy, source];
    });
  }

  // ---- The panel

  /** The gear chosen, and what is happening. */
  function tell() {
    for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.gear === wanted));
    const { name, text, ratio } = words.gears[wanted];
    const said = stage !== 'driving' ? words.stages[stage] : held ? words.stages.press : text;
    if (show.now.textContent !== name) show.now.textContent = name;
    if (show.about.textContent !== said) show.about.textContent = said;
    show.ratio.textContent = ratio ? words.overall.replace('{ratio}', ratio.toFixed(3)).replace('{turns}', (ratio * words.final).toFixed(1)) : '';
    panel.classList.toggle('is-changing', stage !== 'driving');
  }

  /** How fast each front wheel turns, next to the other: as a share of the ring gear's speed. */
  function tellWheels() {
    const percent = Math.round(corner * CORNER * 100);
    if (percent === drawn.percent) return;
    drawn.percent = percent;
    show.left.textContent = `${100 + percent}%`;
    show.right.textContent = `${100 - percent}%`;
  }

  /** Moves everything on by ms milliseconds. True while anything moves. */
  function update(ms) {
    if (!on) return false;
    const dt = Math.min(ms, 50) / 1000;
    const before = [down, corner, tempo];
    run(dt);
    tempo = still ? Number(turning) : MathUtils.clamp(tempo + (turning ? dt : -dt) / 0.5, 0, 1);
    corner = still || Math.abs(steer - corner) < 0.002 ? steer : ease(corner, steer, dt, 0.12);
    turn(dt * tempo);
    follow(dt);
    light();
    pose();
    tellWheels();
    return tempo > 0 || stage !== 'driving' || before.some((value, i) => value !== [down, corner, tempo][i]);
  }

  /** Shows it working, or puts its parts back where they were, for teardown.js to place again. */
  function start(working) {
    on = working;
    for (const part of works) {
      if (part.made) part.node.visible = working;
      if (!working) part.node.quaternion.identity();
    }
    held = false;
    if (working) {
      wanted = gear = 'neutral';
      stage = 'driving';
      since = 0;
      touring = !still;
      show.now.parentElement.setAttribute('aria-live', touring ? 'off' : 'polite');
      down = 0;
      Object.assign(at, { low: 0, high: 0, end: 0, idler: 0 });
      Object.assign(rate, { engine: SPEED, primary: SPEED, secondary: 0 });
      mesh = null;
      steer = corner = 0;
      steering.value = 0;
      tell();
      tellWheels();
      pose();
    } else {
      bent = 0;
      for (const bend of fingers) bend(0);
    }
    light();
  }

  function setTurning(next) {
    turning = next;
    play.setAttribute('aria-pressed', String(turning));
    redraw();
  }

  panel.addEventListener('click', ({ target }) => {
    const choice = target.closest('[data-gear]');
    if (choice) {
      takeOver();
      choose(choice.dataset.gear);
    } else if (target.closest('[data-gearbox="turn"]')) setTurning(!turning);
  });
  steering.addEventListener('input', () => {
    if (Math.abs(steering.value) < 6) steering.value = 0; // straight ahead is easy to find again
    takeOver();
    steer = steering.value / 100;
    redraw();
  });
  // The pedal: held down with a finger, the mouse, or Space or Enter on the button
  const press = (value) => {
    held = value && on;
    if (held) takeOver();
    pedal.classList.toggle('is-held', held);
    pedal.setAttribute('aria-pressed', String(held));
    if (still) down = held ? 1 : 0;
    if (on) tell();
    redraw();
  };
  pedal.addEventListener('pointerdown', (event) => {
    pedal.setPointerCapture(event.pointerId);
    press(true);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) pedal.addEventListener(end, () => press(false));
  pedal.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) press(true);
  });
  pedal.addEventListener('keyup', (event) => (event.key === ' ' || event.key === 'Enter') && press(false));
  pedal.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press on a phone
  root.addEventListener('keydown', (event) => {
    if (!on || event.ctrlKey || event.metaKey || event.altKey) return;
    const next = KEYS[event.key.toLowerCase()];
    if (!next) return;
    takeOver();
    choose(next);
  });
  setTurning(turning);

  return {
    update,
    start,
    choose,
    /** Its parts, and the drive shafts. */
    parts: works,
    get wanted() {
      return wanted;
    },
    get gear() {
      return gear;
    },
    get stage() {
      return stage;
    },
    rate,
    angle,
    at,
    fits,
    share,
  };
}
