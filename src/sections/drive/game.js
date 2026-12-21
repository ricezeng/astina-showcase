import { ACESFilmicToneMapping, Group, MathUtils, PCFShadowMap, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { loadCar } from '../../three/car.js';
import { createGlow } from '../../three/glow.js';
import { DIALS } from '../../three/textures.js';
import { createWorld } from '../../three/world/index.js';
import { createControls } from './controls.js';
import { createHandling } from './handling.js';
import { createBank } from './sound/bank.js';
import { FIRST, createSound } from './sound/player.js';

// The drive: the world, the car on it, the two cameras, the dials and the sound. Downloaded
// only when someone opens Drive, or is about to.

const STEP = 1 / 120; // seconds of driving worked out at a time
const START = 60; // metres along the road: on the cliff road, with the bridge ahead
const MOST_PIXELS = 4.5e6;
const SHARPNESS = [1, 0.8, 0.65, 0.5]; // tried in this order on devices that can't keep up
const SLOW = 21; // milliseconds: a typical frame slower than this lowers the resolution

/** Angles of view, in degrees from top to bottom of the picture. The stills are taken with the first two. */
export const LENS = { wide: 50, tall: 68, seat: 58, seatTall: 76 };
const STILL = { wide: 16 / 9, tall: 4 / 5 }; // the shapes of the stills

/**
 * The angle of view for a screen of this shape. The still covers the screen, cut to fit, so
 * a screen wider than the still sees less of its height; the live picture does the same.
 */
function lens(aspect, inside) {
  const tall = aspect < 1;
  const angle = inside ? (tall ? LENS.seatTall : LENS.seat) : tall ? LENS.tall : LENS.wide;
  const shape = tall ? STILL.tall : STILL.wide;
  if (aspect <= shape) return angle;
  return MathUtils.radToDeg(2 * Math.atan((Math.tan(MathUtils.degToRad(angle / 2)) * shape) / aspect));
}
const STEERING_RATIO = 15; // turns of the steering wheel for each turn of the front wheels
const PIVOT = new Vector3(0, 0.45, 0); // the body leans about this, near the axles
const LOOK = new Vector3(0, -0.07, 1); // from the driver's eyes, a little down the road
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const ease = (seconds, rate) => 1 - Math.exp(-seconds * rate);

export async function createGame(root, { onProgress }) {
  const canvas = root.querySelector('.drive-canvas');
  const data = root.dataset;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const camera = new PerspectiveCamera(LENS.wide, 1, 0.1, 7000);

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

  // The car: its place on the road, and a body on top that leans. The wheels stay upright.
  const rig = new Group();
  rig.rotation.order = 'YXZ';
  const body = new Group();
  rig.add(body);
  const glass = { red: [], revlens: [] }; // the lamps that light up at the back, by the name of their glass
  for (const part of [...car.children]) {
    const inside = /^(cabin|dash|steering)/.test(part.name);
    part.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.castShadow = part.name !== 'ground' && !mesh.material.transparent;
      mesh.receiveShadow = inside; // no sun through the roof
      if (!inside) glass[mesh.material.name]?.push(mesh);
    });
    (/^(wheel|brake|ground)/.test(part.name) ? rig : body).add(part);
  }
  scene.add(rig);
  const turning = (name, front, spins) => {
    const part = rig.getObjectByName(name);
    return part && { part, base: part.quaternion.clone(), front, spins };
  };
  const wheels = [
    turning('wheelF', true, true), turning('wheelFL', true, true), turning('wheelR', false, true), turning('wheelRL', false, true),
    turning('brakeF', true, false), turning('brakeFL', true, false),
  ].filter(Boolean);
  const steering = body.getObjectByName('steering');
  const steeringBase = steering?.quaternion.clone();
  const lamps = [
    lamp(glass.red, '#ff2014', 2.2, () => state.brake > 0.05),
    lamp(glass.revlens, '#ffe9c4', 0.9, () => state.gear < 0),
  ];

  /** Lamps that come on together. They take a moment to light up and to go out, as bulbs do. */
  function lamp(lenses, colour, brightness, lit) {
    const materials = new Set(lenses.map((lens) => lens.material));
    for (const material of materials) material.emissive.set(colour);
    const glow = createGlow(body, lenses, colour);
    scene.add(glow.group);
    let level = 0;
    return (seconds) => {
      level += (Number(lit()) - level) * ease(seconds, 22);
      for (const material of materials) material.emissiveIntensity = level * brightness;
      glow.update(level, camera);
    };
  }

  const handling = createHandling(world.road, world.edges, JSON.parse(data.car || '{}'));
  const { state } = handling;
  const eye = new Vector3(...data.eye.split(',').map(Number));
  const gauges = { rpm: Number(data.rpmMost) || DIALS.rpm.most, speed: Number(data.speedMost) || DIALS.speed.most };
  let sound = null; // made on the first start, from the tap that opened the drive

  const view = { inside: false, yaw: 0, height: 0 };
  const lean = { pitch: 0, roll: 0, pitchSpeed: 0, rollSpeed: 0 };
  const last = { x: 0, y: 0, z: 0, heading: 0 };
  const dial = {
    rpm: root.querySelector('[data-dial="rpm"] .needle'),
    speed: root.querySelector('[data-dial="speed"] .needle'),
    gear: root.querySelector('.drive-gear'),
    kmh: root.querySelector('.drive-kmh'),
    shown: { gear: '', kmh: '' },
    needles: { rpm: 0, speed: 0 },
  };
  const tools = Object.fromEntries([...root.querySelectorAll('[data-tool]')].map((button) => [button.dataset.tool, button]));
  const spin = new Quaternion();
  const turn = new Quaternion();
  const target = new Vector3();
  const pace = { step: 0, times: [], first: 0, settled: false };
  let loop = 0;
  let previous = 0;
  let spare = 0;

  const controls = createControls(root, {
    onCamera: switchView,
    onMute: mute,
    onReset: () => {
      handling.reset(state.s);
      settle();
    },
    onUse: () => root.classList.add('is-touched'),
  });
  tools.camera?.addEventListener('click', switchView);
  tools.sound?.addEventListener('click', mute);
  tools.reset?.addEventListener('click', () => {
    handling.reset(state.s);
    settle();
  });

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
    Object.assign(last, { x: state.x, y: state.y, z: state.z, heading: state.heading });
    view.yaw = state.heading;
    view.height = state.y;
    Object.assign(lean, { pitch: 0, roll: 0, pitchSpeed: 0, rollSpeed: 0 });
    spare = 0;
    place(1);
    aim(0);
  }

  /** The car between its last two steps, so it moves smoothly at any frame rate. */
  function place(blend) {
    rig.position.set(
      MathUtils.lerp(last.x, state.x, blend),
      MathUtils.lerp(last.y, state.y, blend),
      MathUtils.lerp(last.z, state.z, blend),
    );
    rig.rotation.set(-Math.atan(state.grade), last.heading + angleTo(last.heading, state.heading) * blend, 0);
  }

  /** The body dips under braking, squats under power and leans out of bends, on soft springs. */
  function leanBody(seconds) {
    const pitch = MathUtils.clamp(-state.ax * 0.0045, -0.045, 0.045);
    const roll = MathUtils.clamp(state.ay * 0.0065, -0.06, 0.06);
    const steps = Math.ceil(seconds / 0.008);
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      lean.pitchSpeed += (140 * (pitch - lean.pitch) - 14 * lean.pitchSpeed) * dt;
      lean.rollSpeed += (110 * (roll - lean.roll) - 12 * lean.rollSpeed) * dt;
      lean.pitch += lean.pitchSpeed * dt;
      lean.roll += lean.rollSpeed * dt;
    }
    body.rotation.set(lean.pitch, 0, lean.roll);
    body.position.copy(PIVOT).sub(target.copy(PIVOT).applyEuler(body.rotation));
  }

  function turnWheels() {
    for (const { part, base, front, spins } of wheels) {
      turn.setFromAxisAngle(Y, front ? state.steer : 0);
      spin.setFromAxisAngle(X, spins ? (front ? state.spinFront : state.spinRear) : 0);
      part.quaternion.copy(turn).multiply(spin).multiply(base);
    }
    // The steering wheel turns clockwise, as the driver sees it, to go right.
    steering?.quaternion.copy(steeringBase).multiply(spin.setFromAxisAngle(Z, -state.steer * STEERING_RATIO));
  }

  /** Behind the car, swinging round the way it travels when it slides; or the driver's view. */
  function aim(seconds) {
    const speed = Math.hypot(state.vx, state.vy);
    const angle = lens(camera.aspect, view.inside);
    if (view.inside) {
      body.updateWorldMatrix(true, false);
      camera.position.copy(eye);
      body.localToWorld(camera.position);
      target.copy(eye).add(LOOK);
      body.localToWorld(target);
      camera.up.copy(Y).transformDirection(body.matrixWorld);
      camera.near = 0.04;
      camera.fov = angle + 6 * MathUtils.smoothstep(speed, 8, 55);
    } else {
      const sliding = state.vx > 2 ? Math.atan2(state.vy, state.vx) * 0.55 : 0;
      view.yaw += angleTo(view.yaw, state.heading + sliding) * ease(seconds, 3.2);
      view.height += (rig.position.y - view.height) * ease(seconds, 9);
      const distance = 5.6 + speed * 0.028;
      camera.position.set(
        rig.position.x - Math.sin(view.yaw) * distance,
        view.height + 1.75 + speed * 0.006,
        rig.position.z - Math.cos(view.yaw) * distance,
      );
      camera.position.y = Math.max(camera.position.y, world.land.height(camera.position.x, camera.position.z) + 0.6);
      target.set(rig.position.x + Math.sin(view.yaw) * 3, view.height + 1.05, rig.position.z + Math.cos(view.yaw) * 3);
      camera.up.copy(Y);
      camera.near = 0.1;
      camera.fov = angle + 9 * MathUtils.smoothstep(speed, 8, 55);
    }
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }

  /** The dials on the screen and in the car. Their needles have a little weight to them. */
  function showGauges(seconds) {
    const needles = dial.needles;
    needles.rpm += (Math.min(state.rpm / gauges.rpm, 1.02) - needles.rpm) * ease(seconds, 16);
    needles.speed += (Math.min(state.kmh / gauges.speed, 1.02) - needles.speed) * ease(seconds, 10);
    if (dial.rpm) dial.rpm.style.transform = `rotate(${needles.rpm * (DIALS.rpm.from - DIALS.rpm.to)}deg)`;
    if (dial.speed) dial.speed.style.transform = `rotate(${needles.speed * (DIALS.speed.from - DIALS.speed.to)}deg)`;
    const gear = state.shifting > 0 ? '·' : state.gear < 0 ? 'R' : String(state.gear);
    const kmh = String(Math.round(state.kmh));
    if (dial.gear && gear !== dial.shown.gear) dial.gear.textContent = dial.shown.gear = gear;
    if (dial.kmh && kmh !== dial.shown.kmh) dial.kmh.textContent = dial.shown.kmh = kmh;
  }

  function frame(now) {
    loop = requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - (previous || now)) / 1000);
    if (previous) keepPace(now - previous);
    previous = now;

    const input = controls.update(seconds);
    spare += seconds;
    while (spare >= STEP) {
      Object.assign(last, { x: state.x, y: state.y, z: state.z, heading: state.heading });
      handling.step(STEP, input);
      spare -= STEP;
    }
    place(spare / STEP);
    leanBody(seconds);
    turnWheels();
    aim(seconds);
    showGauges(seconds);
    needles.value.set(dial.needles.rpm, dial.needles.speed);
    for (const light of lamps) light(seconds);
    world.follow(rig.position);
    world.update(now / 1000);
    sound?.update(state, { inside: view.inside });
    state.knock = 0;
    renderer.render(scene, camera);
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
    aim(0);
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

  handling.reset(START);
  settle();
  resize();
  showGauges(1);
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);

  /** audio: an AudioContext made in the tap or click that opened the drive. */
  function start(audio) {
    if (loop) return;
    if (audio && !sound) sound = createSound(audio, bank, { recording: data.sound, recordedRpm: Number(data.soundRpm) || 3000 });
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

  const game = { start, stop, handling, world, camera, renderer, scene, view };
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
        aim(0);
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
