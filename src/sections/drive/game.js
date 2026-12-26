import { PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { createRest } from '../../lib/slowly.js';
import { loadCar } from '../../three/car.js';
import { createFilm } from '../../three/film.js';
import { DIALS } from '../../three/textures.js';
import { createWorld } from '../../three/world/index.js';
import { loadCoast } from '../../three/world/pictures.js';
import { mirroring } from '../../three/world/reflect.js';
import { shaded } from '../../three/world/shade.js';
import { createCameras, lens } from './cameras.js';
import { createControls } from './controls.js';
import { createDials } from './dials.js';
import { createEffects } from './effects.js';
import { createGarage } from './garage.js';
import { landGround, swappable } from './ground.js';
import { createHandling } from './handling.js';
import { createMap } from './map.js';
import { createRig } from './rig.js';
import { createBank } from './sound/bank.js';
import { FIRST, createSound } from './sound/player.js';

// The drive: the world, the car on it, the cameras, the dials and the sound. Downloaded only
// when someone opens Drive, or is about to.

const STEP = 1 / 120; // seconds of driving worked out at a time
const START = 60; // metres along the road: on the cliff road, with the bridge ahead
const MOST_PIXELS = 4.5e6; // on the screen
const PHONE = matchMedia('(pointer: coarse)').matches;
const MOVING = PHONE ? 1.5e6 : 2.6e6; // and in the picture that is drawn for it
const SHARPNESS = [1, 0.8, 0.65, 0.5]; // tried in this order on devices that can't keep up
const SLOW = 21; // milliseconds: a typical frame slower than this lowers the resolution
const AHEAD = 6; // seconds of driving after which the robot and its battlefield are built, bit by bit

/** How the coast is developed: see three/film.js. */
const FILM = { exposure: 1, glow: 0.045, corners: 0, grain: 0, pale: 1 };
/** What the car's sounds hear while it is a robot: nothing. */
const RESTING = { kind: 2, s: 0, d: 0, vx: 0, vy: 0, ay: 0, rpm: 0, load: 0, gear: 0, slip: 0, scrape: 0, knock: 0, spool: 0, burn: 0, cut: false, stalled: true, events: [] };

export async function createGame(root, { onProgress }) {
  const canvas = root.querySelector('.drive-canvas');
  const data = root.dataset;
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const camera = new PerspectiveCamera(lens(1), 1, 0.1, 7000);
  const film = createFilm(renderer, { count: 24 });

  const bank = createBank();
  bank.prepare(FIRST);
  const loading = loadCar(data.model, {
    paint: data.paint, flecks: data.flecks, plate: { text: data.plate, side: data.plateSide }, tyre: data.tyre && JSON.parse(data.tyre), liveGauges: true, onProgress,
  });
  const coast = data.coast ? loadCoast(data.coast, { phone: PHONE, after: loading }) : null; // the surfaces after the car: driving can start without them
  await new Promise(requestAnimationFrame); // shows the status before the world is built
  const world = createWorld(renderer, { phone: PHONE, words: data.signs ? JSON.parse(data.signs) : {} });
  // The land round the start is built while the car comes.
  const begin = world.network.byName.loop.at(START, {});
  world.view(new Vector3(begin.x - begin.tx * 6, begin.y + 2, begin.z - begin.tz * 6));
  const { car, cabinLight, needles } = await loading;
  await coast?.sky.then(world.photograph, (error) => console.warn('The coast keeps its plain sky.', error));
  // The surfaces come after: they are sent to the graphics card one a frame, then fade in.
  const dressed = coast?.surfaces
    .then(async (surfaces) => {
      for (const { colour, relief } of Object.values(surfaces)) {
        for (const texture of [colour, relief]) {
          renderer.initTexture(texture);
          await new Promise(requestAnimationFrame);
        }
      }
      world.dress(surfaces);
    })
    .catch((error) => console.warn('The coast keeps its plain colours.', error));
  const leafy = coast?.leaves.then(world.leaves).catch((error) => console.warn('The plants keep their drawn leaves.', error));

  const scene = new Scene();
  scene.add(world.group);
  scene.fog = world.fog;
  scene.environment = world.environment;

  const road = landGround(world);
  const ground = swappable(road);
  const handling = createHandling(ground, JSON.parse(data.car || '{}'));
  const { state } = handling;
  const rig = createRig(car, state);
  scene.add(rig.group, rig.glows);
  // The car goes into the shade of a cliff or a tree as everything round it does, and mirrors the
  // coast round it (see world/reflect.js); in the battle, the sky.
  const carMaterials = new Set();
  rig.group.traverse((mesh) => [mesh.material].flat().forEach((material) => material?.isMeshStandardMaterial && !carMaterials.has(material) && carMaterials.add(mirroring(shaded(material)))));
  const middle = new Vector3();
  /** Each frame: what the car mirrors, made again where it is on the coast. */
  const reflect = () => world.reflect(battle?.place === 'battle' ? null : scene, middle.copy(rig.group.position).setY(rig.group.position.y + 0.7));
  const cameras = createCameras(camera, { rig, state, eye: new Vector3(...data.eye.split(',').map(Number)), around: { land: world.land.height } });
  const { view } = cameras;
  const effects = createEffects(rig, state);
  scene.add(effects.group);
  const dials = createDials(root, {
    rpm: Number(data.rpmMost) || DIALS.rpm.most, speed: Number(data.speedMost) || DIALS.speed.most, red: Number(data.rpmRed) || Infinity,
  });
  const tools = Object.fromEntries([...root.querySelectorAll('[data-tool]')].map((button) => [button.dataset.tool, button]));
  let sound = null; // made on the first start, from the tap that opened the drive
  let fightSound = null; // the robot's and the battle's, made once there is sound and its file has come
  let createFightSound = null;
  const heard = (name) => (...args) => fightSound?.[name](...args);
  const hearing = Object.fromEntries(['Step', 'Land', 'Jump', 'Shoot', 'Blast', 'Hurt', 'Down', 'FoeShot', 'FoeStep', 'Struck', 'Change', 'Cross', 'Lock', 'Switch', 'Shock', 'Wings'].map((name) => [`on${name}`, heard(name[0].toLowerCase() + name.slice(1))]));
  function listen() {
    if (sound && createFightSound) fightSound ??= createFightSound(sound, bank, camera);
  }

  const message = root.querySelector('.drive-message');
  const say = (text = '') => message.textContent !== text && (message.textContent = text);

  const pace = { step: 0, times: [], first: 0, settled: false };
  let loop = 0;
  let previous = 0;
  let spare = 0;
  let time = 0;

  const mods = Object.fromEntries(JSON.parse(data.modList || '[]').map((mod) => [mod.id, mod]));
  let fitted = [];
  const garage = createGarage(root, {
    onChange({ gearbox, mods: chosen }) {
      fitted = chosen.filter((id) => mods[id]);
      const has = (id) => fitted.includes(id) && mods[id];
      handling.use(gearbox);
      handling.fit({ turbo: has('turbo')?.torque ?? 0, twin: Boolean(has('twin')), thrust: has('twin')?.thrust ?? 0, grip: has('tyres')?.grip ?? 1 });
      effects.fit({ twin: Boolean(has('twin')) });
      sound?.fit({ turbo: Boolean(has('turbo')), twin: Boolean(has('twin')) });
    },
  });
  const onUse = () => root.classList.add('is-touched');
  const controls = createControls(root, {
    onCamera: switchView,
    onMute: mute,
    onReset: reset,
    onGarage: () => battle?.place !== 'battle' && garage.open(), // not among the machines
    onMap: () => battle?.place !== 'battle' && map.toggle(),
    onTransform: transform,
    onWings: () => battle?.fly(),
    onShift: (way) => handling.shift(way),
    onSelect: (gear) => handling.select(gear),
    onUse,
  });
  tools.camera?.addEventListener('click', switchView);
  tools.sound?.addEventListener('click', mute);
  tools.reset?.addEventListener('click', reset);
  tools.robot?.addEventListener('click', transform);
  tools.road?.addEventListener('click', () => battle?.leave());
  tools.wings?.addEventListener('click', () => battle?.fly());

  /** Back on the nearest road; or to one of the places on the map. */
  function reset(where) {
    handling.reset(typeof where === 'string' ? world.place(where) : undefined);
    settle();
  }
  const map = createMap(root, world, { onJump: (name) => battle?.place !== 'battle' && reset(name) });

  function switchView() {
    view.inside = !view.inside;
    root.dataset.view = view.inside ? 'seat' : 'chase';
    tools.camera?.setAttribute('aria-pressed', view.inside);
    cabinLight.value = view.inside ? 1.5 : 0.2;
  }

  function mute() {
    if (!sound) return;
    tools.sound?.setAttribute('aria-pressed', sound.mute());
  }

  /** Puts the car and camera where the car is now, without any easing: at the start and after a reset. */
  function settle() {
    spare = 0;
    rig.settle();
    cameras.settle();
    effects.clear();
  }

  // ---------------------------------------------------------------- the robot
  let battle = null; // see battle/index.js
  let building = null;
  let eager = false; // someone is waiting for it
  const rest = createRest();

  /** Downloads and builds the robot and the battlefield, a little for each frame. */
  function build() {
    // Its sounds start being made while it is built.
    if (!createFightSound) import('./sound/fight.js').then((made) => {
      createFightSound = made.createFightSound;
      listen();
    }).catch((error) => console.warn('The battle will be silent.', error));
    building ??= import('./battle/index.js')
      .then(({ createBattle }) => createBattle({ renderer, film, camera, coast: scene, world, rig, handling, ground, road, cameras, effects, root, drive, onUse, onMute: mute, onShape, onPlace, ...hearing }, { files: data.battle, rest }))
      .then((ready) => {
        battle = ready;
        if (eager) battle.toggle();
      })
      .catch((error) => {
        console.error(error);
        building = null; // so that the next try starts again
      })
      .finally(() => (eager = false));
    return building;
  }

  function transform() {
    if (!data.battle) return;
    if (view.inside) switchView();
    if (battle) {
      battle.toggle();
      return;
    }
    eager = true;
    rest.most = 24;
    build();
  }

  /** Keys and thumbs move either the car, or the robot and the car in the air. */
  function onShape(shape) {
    controls.listen(Boolean(loop) && shape === 'car' && !battle?.flying);
    root.classList.remove('is-touched'); // other hints
  }
  function onPlace(place) {
    Object.assign(pace, { times: [], settled: false });
    if (place === 'battle') garage.open(false); // the mods are for the coast; the wings take its place
  }

  // ---------------------------------------------------------------- once for each frame
  function frame(now) {
    loop = requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - (previous || now)) / 1000);
    if (previous) keepPace(now - previous);
    previous = now;
    advance(seconds, controls.update(seconds));
    draw();
  }

  function draw() {
    if (battle?.active) battle.draw();
    else film.draw(scene, camera);
  }

  /** Moves everything on by this many seconds. */
  function advance(seconds, input) {
    time += seconds;
    if (battle?.active) battle.update(seconds, input);
    else {
      drive(seconds, input);
      if (state.sunk) reset(); // into the sea: back on the road
      world.follow(rig.group.position);
      if (time > AHEAD && data.battle && !building && !navigator.connection?.saveData) build();
    }
    const driving = battle?.shape !== 'robot' && !battle?.flying;
    dials.update(state, seconds);
    say(eager ? message.dataset.wait : driving && state.stalled ? message.dataset.stalled : '');
    needles.value.set(dials.needles.rpm, dials.needles.speed);
    if (battle?.shape !== 'robot') rig.light(seconds, camera);
    effects.update(seconds);
    world.update(time, battle?.place === 'battle' ? null : camera.position, camera);
    reflect();
    if (battle?.place !== 'battle') map.update(state);
    sound?.update(driving ? state : RESTING, { inside: view.inside, away: battle?.place === 'battle' });
    fightSound?.update(seconds, battle);
    state.knock = 0;
    state.bump = 0;
    state.events.length = 0;
  }

  /** The car moves on, and the camera with it. */
  function drive(seconds, input) {
    spare += seconds;
    while (spare >= STEP) {
      rig.remember();
      handling.step(STEP, input);
      spare -= STEP;
    }
    rig.update(seconds, spare / STEP);
    if (state.bump > 3) cameras.knock(Math.min(0.3, (state.bump - 3) * 0.06)); // a hard landing, or a deep hole
    cameras.update(seconds);
  }

  /** Lowers the resolution until the typical frame is on time. If that doesn't help, it goes back up. */
  function keepPace(milliseconds) {
    if (pace.settled) return;
    pace.times.push(milliseconds);
    if (pace.times.length < 60) return;
    const typical = pace.times.sort((a, b) => a - b)[30];
    pace.times = [];
    if (typical <= SLOW || battle?.busy) {
      pace.settled = pace.step > 0;
      return;
    }
    pace.first ||= typical;
    if (pace.step < SHARPNESS.length - 1) pace.step++;
    else {
      pace.settled = true;
      if (typical < pace.first * 0.85) return;
      pace.step = 0;
    }
    resize();
  }

  function resize(width = canvas.clientWidth, height = canvas.clientHeight) {
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (width * height))));
    renderer.setSize(width, height, false);
    film.pixels = MOVING * SHARPNESS[pace.step] ** 2;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!battle?.active) cameras.update(0);
    if (loop) draw();
  }
  new ResizeObserver(() => resize()).observe(canvas);

  // A phone can take the graphics memory back while the page is in the background.
  canvas.addEventListener('webglcontextrestored', () => (scene.environment = world.relight()));
  document.addEventListener('visibilitychange', () => {
    if (!loop) return;
    if (document.hidden) sound?.pause();
    else sound?.resume();
  });

  garage.apply();
  handling.reset(START);
  settle();
  resize();
  // Nothing is shown until the land round the car is there.
  world.view(camera.position);
  await world.ready;
  // The town is out of sight from the start, so it is left out until its programs are made, once
  // the drive is showing: they would hold up the start.
  const town = world.town.group;
  const holder = town.parent;
  holder.remove(town);
  world.update(time, camera.position, camera); // the far shadows
  reflect();
  dials.update(state, 1);
  for (const [name, value] of Object.entries(FILM)) film.look[name].value = value;
  await film.prepare(scene, camera);
  draw();
  film.prepare(town, camera, scene).finally(() => holder.add(town));

  /** audio: an AudioContext made in the tap or click that opened the drive. */
  function start(audio) {
    if (loop) return;
    if (audio && !sound) {
      sound = createSound(audio, bank, { recording: data.sound, recordedRpm: Number(data.soundRpm) || 3000 });
      sound.fit({ turbo: fitted.includes('turbo'), twin: fitted.includes('twin') });
      listen();
    }
    if (tools.sound) tools.sound.hidden = !sound;
    previous = 0;
    loop = requestAnimationFrame(frame);
    onShape(battle?.shape ?? 'car');
    battle?.hands.listen((battle.shape === 'robot' || battle.flying) && !battle.busy);
    sound?.resume();
  }

  function stop() {
    cancelAnimationFrame(loop);
    loop = 0;
    controls.listen(false);
    battle?.hands.listen(false);
    sound?.pause();
  }

  const game = { start, stop, tick: advance, draw, build, transform, handling, world, camera, renderer, film, scene, view, rig, get battle() { return battle; }, get sound() { return sound; }, get fightSound() { return fightSound; } };
  if (import.meta.env.DEV) {
    /** Saves the stills of the start, poster-drive-wide.png and poster-drive-tall.png, for scripts/model/. */
    game.saveStills = async () => {
      const running = Boolean(loop);
      stop();
      await Promise.all([dressed, leafy]); // the surfaces and leaves, which come after the car,
      await new Promise((done) => setTimeout(done, 1100)); // and fade in over a second
      for (const [shape, width, height] of [['wide', 2400, 1350], ['tall', 2400, 3000]]) {
        handling.reset(START);
        settle();
        world.update(time, camera.position, camera);
        await world.ready;
        // The far shadows and what the car mirrors, made again with all the land round the start in them.
        world.update(time, null);
        world.update(time, camera.position, camera);
        world.reflect(null);
        reflect();
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        film.pixels = Infinity;
        camera.aspect = width / height;
        cameras.update(0);
        film.draw(scene, camera);
        for (film.restart(); film.busy; ) film.step(scene, camera);
        const still = await new Promise((done) => canvas.toBlob(done, 'image/png'));
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(still), download: `poster-drive-${shape}.png` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
      resize();
      if (running) start();
    };
    /** Puts the car at a place to begin (see ground.js), and the camera behind it. */
    game.put = (where) => {
      handling.reset(where);
      settle();
    };
    window.driving = game; // for trying things out in the browser's console
  }
  return game;
}
