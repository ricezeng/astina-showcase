import { ACESFilmicToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { loadCar } from '../../three/car.js';
import { DIALS } from '../../three/textures.js';
import { createWorld } from '../../three/world/index.js';
import { createCameras, lens } from './cameras.js';
import { createControls } from './controls.js';
import { createDials } from './dials.js';
import { createEffects } from './effects.js';
import { createGarage } from './garage.js';
import { roadGround } from './ground.js';
import { createHandling } from './handling.js';
import { createRig } from './rig.js';
import { createBank } from './sound/bank.js';
import { FIRST, createSound } from './sound/player.js';

// The drive: the world, the car on it, the cameras, the dials and the sound. Downloaded only
// when someone opens Drive, or is about to.

const STEP = 1 / 120; // seconds of driving worked out at a time
const START = 60; // metres along the road: on the cliff road, with the bridge ahead
const MOST_PIXELS = 4.5e6;
const SHARPNESS = [1, 0.8, 0.65, 0.5]; // tried in this order on devices that can't keep up
const SLOW = 21; // milliseconds: a typical frame slower than this lowers the resolution

export async function createGame(root, { onProgress }) {
  const canvas = root.querySelector('.drive-canvas');
  const data = root.dataset;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const camera = new PerspectiveCamera(lens(1), 1, 0.1, 7000);

  const bank = createBank();
  bank.prepare(FIRST);
  const loading = loadCar(data.model, {
    paint: data.paint, flecks: data.flecks, plate: { text: data.plate, side: data.plateSide }, tyre: data.tyre && JSON.parse(data.tyre), liveGauges: true, onProgress,
  });
  await new Promise(requestAnimationFrame); // shows the status before the world is built
  const world = createWorld(renderer);
  const { car, cabinLight, needles } = await loading;

  const scene = new Scene();
  scene.add(world.group);
  scene.fog = world.fog;
  scene.environment = world.environment;

  const handling = createHandling(roadGround(world.road, world.edges), JSON.parse(data.car || '{}'));
  const { state } = handling;
  const rig = createRig(car, state);
  scene.add(rig.group, rig.glows);
  const cameras = createCameras(camera, { rig, state, eye: new Vector3(...data.eye.split(',').map(Number)), land: world.land.height });
  const { view } = cameras;
  const effects = createEffects(rig, state);
  scene.add(effects.group);
  const dials = createDials(root, {
    rpm: Number(data.rpmMost) || DIALS.rpm.most, speed: Number(data.speedMost) || DIALS.speed.most, red: Number(data.rpmRed) || Infinity,
  });
  const tools = Object.fromEntries([...root.querySelectorAll('[data-tool]')].map((button) => [button.dataset.tool, button]));
  let sound = null; // made on the first start, from the tap that opened the drive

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
  const controls = createControls(root, {
    onCamera: switchView,
    onMute: mute,
    onReset: reset,
    onGarage: () => garage.open(),
    onShift: (way) => handling.shift(way),
    onSelect: (gear) => handling.select(gear),
    onUse: () => root.classList.add('is-touched'),
  });
  tools.camera?.addEventListener('click', switchView);
  tools.sound?.addEventListener('click', mute);
  tools.reset?.addEventListener('click', reset);

  function reset() {
    handling.reset(state.s);
    settle();
  }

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

  function frame(now) {
    loop = requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - (previous || now)) / 1000);
    if (previous) keepPace(now - previous);
    previous = now;
    advance(seconds, controls.update(seconds));
    renderer.render(scene, camera);
  }

  /** Moves everything on by this many seconds. */
  function advance(seconds, input) {
    time += seconds;
    spare += seconds;
    while (spare >= STEP) {
      rig.remember();
      handling.step(STEP, input);
      spare -= STEP;
    }
    rig.update(seconds, spare / STEP);
    cameras.update(seconds);
    dials.update(state, seconds);
    say(state.stalled ? message.dataset.stalled : '');
    needles.value.set(dials.needles.rpm, dials.needles.speed);
    rig.light(seconds, camera);
    effects.update(seconds);
    world.follow(rig.group.position);
    world.update(time);
    sound?.update(state, { inside: view.inside });
    state.knock = 0;
    state.events.length = 0;
  }

  /** Lowers the resolution until the typical frame is on time. If that doesn't help, it goes back up. */
  function keepPace(milliseconds) {
    if (pace.settled) return;
    pace.times.push(milliseconds);
    if (pace.times.length < 60) return;
    const typical = pace.times.sort((a, b) => a - b)[30];
    pace.times = [];
    if (typical <= SLOW) {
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
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (width * height))) * SHARPNESS[pace.step]);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    cameras.update(0);
    if (loop) renderer.render(scene, camera);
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
  dials.update(state, 1);
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);

  /** audio: an AudioContext made in the tap or click that opened the drive. */
  function start(audio) {
    if (loop) return;
    if (audio && !sound) {
      sound = createSound(audio, bank, { recording: data.sound, recordedRpm: Number(data.soundRpm) || 3000 });
      sound.fit({ turbo: fitted.includes('turbo'), twin: fitted.includes('twin') });
    }
    if (tools.sound) tools.sound.hidden = !sound;
    controls.listen(true);
    sound?.resume();
    previous = 0;
    loop = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(loop);
    loop = 0;
    controls.listen(false);
    sound?.pause();
  }

  const game = { start, stop, tick: advance, handling, world, camera, renderer, scene, view, rig };
  if (import.meta.env.DEV) {
    /** Saves the stills of the start, poster-drive-wide.png and poster-drive-tall.png, for scripts/model/. */
    game.saveStills = async () => {
      const running = Boolean(loop);
      stop();
      for (const [shape, width, height] of [['wide', 2400, 1350], ['tall', 2400, 3000]]) {
        handling.reset(START);
        settle();
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        cameras.update(0);
        renderer.render(scene, camera);
        const still = await new Promise((done) => canvas.toBlob(done, 'image/png'));
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(still), download: `poster-drive-${shape}.png` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
      resize();
      if (running) start();
    };
    window.driving = game; // for trying things out in the browser's console
  }
  return game;
}
