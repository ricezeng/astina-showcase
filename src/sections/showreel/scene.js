import { AdditiveBlending, CanvasTexture, Color, Group, MathUtils, PerspectiveCamera, Quaternion, Sprite, SpriteMaterial, Vector3, Vector4 } from 'three';
import { createRest } from '../../lib/slowly.js';
import { loadCar } from '../../three/car.js';
import { createBeams, createDust, createFlecks, createGate, createGhost, createRush, lampPlaces } from '../../three/ghost.js';
import { createGlow } from '../../three/glow.js';
import { poseInsides, sortInsides } from '../../three/insides.js';
import { splitPanels } from '../../three/panels.js';
import { createStage } from '../../three/stage.js';
import { createStudio, NOT_MIRRORED } from '../../three/studio.js';
import { createPath } from './path.js';
import { KINDS, plain } from './shots.js';

// The film: the car in a dark studio, drawn live. show(t) is called for every frame with a moment of
// the film, in seconds, and puts everything where it is then. See shots.js for what happens when.

const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const PIXELS = PHONE ? [0.75e6, 0.5e6, 0.35e6] : [1.9e6, 1.2e6, 0.8e6, 0.5e6];
const WIDE = 16 / 9; // the shape of a screen that the lenses in content.json are for
const MIX = 0.8; // seconds before and after a shot in which its lamps come up and go down
const SHUTTER = 1 / 45; // seconds: how much a turning wheel is blurred
const AT_ONCE = 10; // things drawn for the first time in one go, see rehearse()
const SHARES = [0.55, 0.35]; // how much of the loading is downloading the car, and getting its materials ready. The rest is the rehearsal
const IN_SIDE = /^(cabin|dash|steering)/;
const ROLLS = /^(wheel|brake)/;
const HOLDS = /^(exhaust|soot|steel|steeldark|spring)$/; // these stay solid when the bodywork turns to glass
const LIT = { heads: { lensball: 5, reflector: 1.6, headglass: 1.1, clearlens: 0.15 }, tails: { red: 1.5, reflex: 0.4, panelred: 0.1 } };
const tangent = (angle) => Math.tan(MathUtils.degToRad(angle / 2));

/**
 * root: the section, whose data say what to show. time(now) returns the moment of the film to show, the
 * seconds since the frame before and whether to draw at all: { t, dt, moving }. onShow() is called once
 * everything is in its place: with project(point), which returns where a place in the car is on the
 * screen, in pixels, the size of that, and the numbers and sounds that belong to the moment.
 */
export async function createScene(root, canvas, { onProgress, time, onShow }) {
  const { model, phoneModel, engine: engineModels, shots, panels, paint, flecks: fleckColour, plate, tyre, gears } = JSON.parse(root.dataset.film);
  const camera = new PerspectiveCamera(28, 1, 0.05, 120);
  camera.layers.enable(NOT_MIRRORED);
  const background = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
  const stage = createStage(canvas, camera, {
    place: (renderer) => createStudio(renderer, { background, phone: PHONE }), phone: PHONE, moving: PIXELS, extras: { flare: true, spins: 2, defocus: !PHONE },
  });
  const rest = createRest();
  const { car, cabinLight } = await loadCar((PHONE && phoneModel) || model, { paint, flecks: fleckColour, plate, tyre, place: stage.place, onProgress: (share) => onProgress(SHARES[0] * share) });
  const studio = await stage.place;
  const { set: room } = studio;

  // The parts of the car, by what the film does with them
  const parts = car.children.map((part) => part.name);
  const shell = meshesOf(car.children.filter(({ name }) => !IN_SIDE.test(name) && !ROLLS.test(name)));
  const others = meshesOf(car.children.filter(({ name }) => IN_SIDE.test(name) || ROLLS.test(name)));
  const wheels = car.children.filter(({ name }) => ROLLS.test(name)).map((node) => ({
    node, base: node.quaternion.clone(), turns: /^wheel/.test(node.name), front: node.position.z > 0, side: Math.sign(node.position.x), at: node.position.clone(),
  }));
  const radius = wheels[0]?.node.position.y ?? 0.3; // a wheel's middle is as high as it is big
  const wheelsOnly = others.filter((mesh) => wheels.some(({ node }) => within(mesh, node)));

  // The bodywork is cut by the studio's plane, and the rest by one of its own: either the same, or none
  const kept = { value: new Vector4(0, 0, 0, 1) };
  const whole = { value: new Vector4(0, 0, 0, 1) };
  const copies = new Map();
  const own = (mesh, plane) => {
    const { material } = mesh;
    const key = `${material.uuid}${plane === kept ? 'kept' : 'whole'}`;
    if (!copies.has(key)) copies.set(key, withPlane(material, plane));
    mesh.material = copies.get(key);
  };
  for (const mesh of others) own(mesh, kept);
  for (const mesh of shell) if (HOLDS.test(mesh.material.name)) own(mesh, kept);
  for (const mesh of others) if (!wheelsOnly.includes(mesh)) mesh.layers.set(NOT_MIRRORED);

  const triangles = [...shell, ...others].reduce((sum, { geometry }) => sum + geometry.index.count / 3, 0);
  car.updateMatrixWorld(true);
  const size = { front: 0, back: 0, wide: 0, high: 0 };
  const at = new Vector3();
  for (const { geometry: { attributes: { position } }, matrixWorld } of [...shell, ...wheelsOnly]) {
    for (let i = 0; i < position.count; i += 7) {
      at.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
      size.front = Math.max(size.front, at.z);
      size.back = Math.min(size.back, at.z);
      size.wide = Math.max(size.wide, Math.abs(at.x));
      size.high = Math.max(size.high, at.y);
    }
  }

  // Lamps of the car: what shines, the halos round it and the beams
  const lens = (names) => shell.filter((mesh) => names.includes(mesh.material.name));
  const [headAt] = lampPlaces(lens(['headglass']));
  const [tailAt] = lampPlaces(lens(['red']));
  room.head.set(-headAt.x, headAt.y, headAt.z, 0);
  room.tail.set(-tailAt.x, tailAt.y, tailAt.z, 0);
  const shining = Object.entries(LIT).flatMap(([which, names]) => Object.entries(names).map(([name, power]) => {
    const materials = [...new Set(lens([name]).map((mesh) => mesh.material))];
    for (const material of materials) material.emissive.set(which === 'heads' ? '#ffedd0' : '#ff1c10');
    return { which, power, materials };
  }));
  const halos = { heads: createGlow(car, lens(['lensball']), '#ffeedb'), tails: createGlow(car, lens(['red']), '#ff2415') };
  const beams = createBeams(lampPlaces(lens(['headglass'])));

  // The other ways to show it
  const hologram = createGhost(shell, studio.uniforms, '#8fd0ff');
  const hologramRest = createGhost(wheelsOnly, { studioCut: kept }, '#8fd0ff');
  const flecks = await createFlecks(car, [...shell, ...wheelsOnly], studio.uniforms, { count: PHONE ? 45000 : 130000, colour: fleckColour ?? '#ffffff', rest });
  const dust = createDust({ count: PHONE ? 500 : 1400, colour: fleckColour ?? '#ffffff' });
  const gate = createGate({ wide: size.wide + 0.32, high: size.high + 0.3 });
  const rush = createRush({ count: PHONE ? 60 : 130 });
  const opened = await splitPanels(car, parts.filter((name) => !IN_SIDE.test(name) && !ROLLS.test(name)), panels, { rest });
  const extra = new Group();
  extra.add(halos.heads.group, halos.tails.group, beams.mesh, flecks.points, dust.points, gate.group, rush.mesh);
  extra.traverse((node) => (node.isSprite || node.isPoints || node === beams.mesh) && node.layers.set(NOT_MIRRORED));
  stage.scene.add(extra);

  await stage.add(car, (share) => onProgress(SHARES[0] + SHARES[1] * share));

  // The engine comes later: it is only there from the middle of the film on
  let engine = null;
  const loadEngine = async () => {
    if (!engineModels) return;
    engine = await bringEngine();
    await rehearse(during(['xray', 'apart']));
  };

  async function bringEngine() {
    const pick = ({ model: file, phoneModel: light }) => (PHONE && light) || file;
    const [outside, inside] = await Promise.all([engineModels.outside, engineModels.inside].map((files) => loadCar(pick(files), { place: stage.place })));
    const group = new Group();
    group.name = 'engine';
    group.position.set(...engineModels.at);
    for (const node of [...outside.car.children]) if (!node.userData.fixed && node.userData.cutaway !== 'hide') group.add(node);
    const parts = [...inside.car.children];
    group.add(...parts);
    for (const mesh of meshesOf([group])) mesh.material = copies.get(mesh.material) ?? copies.set(mesh.material, withPlane(mesh.material, whole)).get(mesh.material);
    const found = sortInsides([...group.children]);
    const sparks = [];
    for (const part of parts) for (const [x, y, z, fires] of part.userData.flames ?? []) sparks.push(flame(part, x, y, z, fires));
    group.visible = false; // or the film, which is running by now, would wait for it
    stage.scene.add(group);
    await stage.film.prepare(group, camera, stage.scene);
    return { group, found, sparks };
  }

  const path = createPath(shots);
  const starts = shots.reduce((list, { seconds }) => [...list, list.at(-1) + seconds], [0]);
  const length = starts.pop();
  const turn = new Quaternion();
  const steer = new Quaternion();
  const [X, Y] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0)];
  const [face, right, up, eye] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const shape = { width: canvas.clientWidth, height: canvas.clientHeight };
  // What goes on while the picture is alive, even when the film stands still: seconds, metres driven, and how far the engine has turned
  const live = { seconds: 0, gone: 0, crank: 0 };
  let shown = 0;
  let quiet = false; // while a moment is drawn that nobody is to see
  const drawn = new WeakSet(); // what has been, at least once

  stage.onResize = (width, height) => {
    Object.assign(shape, { width, height });
    show(shown);
  };
  stage.onFrame = (now) => {
    const { t, dt, moving } = time(now);
    if (moving) show(t, dt);
    return moving;
  };

  /** Puts everything where it is at t seconds. dt: the seconds since the last time, for what goes on by itself. */
  function show(t, dt = 0) {
    shown = t;
    live.seconds += dt;
    const slow = live.seconds;
    const sway = Math.sin(slow * 0.31) * 0.6 + Math.sin(slow * 0.17 + 1) * 0.4;
    const set = plain();
    const numbers = shots.map(() => null);
    shots.forEach(({ kind, seconds }, i) => {
      const u = t - starts[i];
      const [first, final] = [i === 0, i === shots.length - 1];
      if ((u < -MIX && !first) || (u > seconds + MIX && !final)) return;
      const share = (first ? 1 : MathUtils.smoothstep(u, -MIX, MIX)) * (final ? 1 : 1 - MathUtils.smoothstep(u, seconds - MIX, seconds + MIX));
      KINDS[kind](set, u, seconds, share, { size, sway, triangles, gears, radius });
      numbers[i] = set.dial;
      set.dial = null;
    });
    live.gone += set.speed * dt;
    live.crank += set.turning * dt;

    // The car
    room.cut.set(0, 0, 1, -set.solidFrom);
    kept.value.set(0, 0, set.all ? 1 : 0, set.all ? -set.solidFrom : 1);
    const cutting = Math.max(0, set.gate?.power ?? 0);
    room.cutLight.set(0.75, 0.95, 1).multiplyScalar(5 * cutting);
    hologram.show(set.ghost > 0.01);
    hologramRest.show(set.ghost > 0.01 && set.all);
    for (const { look } of [hologram, hologramRest]) {
      look.level.value = set.ghost;
      look.slices.value = set.slices;
      look.scroll.value = slow * 0.05;
    }
    flecks.points.visible = set.flecks > 0.01;
    flecks.look.level.value = set.flecks;
    flecks.look.gather.value = set.gather;
    flecks.look.time.value = slow + t * 0.6;
    dust.look.level.value = set.dust;
    dust.look.time.value = slow;
    dust.look.gone.value = live.gone % 4096;
    opened.pose(set.apart, (x) => MathUtils.smootherstep(x, 0, 1));
    const rolled = live.gone / radius;
    for (const { node, base, turns, front, side, at: home } of wheels) {
      node.quaternion.copy(base);
      if (turns) node.quaternion.premultiply(turn.setFromAxisAngle(X, rolled));
      if (front) node.quaternion.premultiply(steer.setFromAxisAngle(Y, set.steer));
      node.position.copy(home).setX(home.x + side * 0.42 * MathUtils.smootherstep(set.apart, 0.15, 0.85));
    }
    if (engine) {
      engine.group.visible = set.engine > 0;
      if (engine.group.visible) runEngine(live.crank);
    }
    cabinLight.value = set.cabin;

    // Its lamps
    for (const { which, power, materials } of shining) for (const material of materials) material.emissiveIntensity = power * (which === 'heads' ? set.heads : Math.max(set.tails, 2.1 * set.brake));
    beams.set(set.heads * (0.55 + 0.45 * set.tunnel / 9) * (1 - set.apart));
    room.head.w = 16 * set.heads;
    room.tail.w = 0.7 * Math.max(set.tails, 2 * set.brake);

    // The studio
    const lamps = [...set.lamps];
    if (set.gate) lamps.unshift(...gate.set(set.gate.z, set.gate.power));
    else gate.set(0, 0);
    studio.lamps(lamps);
    room.tunnel.set(2.9, 5, live.gone, set.tunnel);
    room.bar.set(1.7, 0.09, set.speed * SHUTTER * 0.5);
    room.moved.set(live.gone % 4096, Math.min(1, set.speed / 12));
    room.glint.value = set.glint;
    rush.mesh.visible = set.rush > 0.01;
    rush.look.level.value = set.rush * 2.2;
    rush.look.gone.value = live.gone;
    rush.look.stretch.value = 0.35 + (0.9 * set.speed) / 26;

    aim(path(t), slow, set, sway);
    const { exposure, flare, glow } = stage.film.look;
    exposure.value = set.exposure;
    flare.value = set.flare;
    glow.value = 0.07;
    halos.heads.update(Math.min(1, set.heads), camera);
    halos.tails.update(0.25 * Math.min(1, set.tails) + 0.3 * set.brake, camera);
    blurWheels(set);
    if (!quiet) onShow?.({ t, project, ...shape, numbers, set, crank: live.crank });
  }

  /** Points the camera, with a lens that fits the screen. */
  function aim({ position, target, lens: angle, tall }, slow, { shake, haze, narrow, open }, sway) {
    const { width, height } = shape;
    if (!width || !height) return;
    const ratio = width / height;
    const share = MathUtils.lerp(tall, 1, MathUtils.smoothstep(ratio, 0.6, 1.4));
    camera.aspect = ratio;
    camera.fov = Math.min(100, MathUtils.radToDeg(2 * Math.atan(Math.max(tangent(angle), (tangent(angle) * WIDE * share) / ratio))));
    camera.position.set(...position);
    const rough = shake * 0.006;
    camera.position.x += rough * (Math.sin(slow * 31) + Math.sin(slow * 47 + 1)) + 0.03 * sway;
    camera.position.y += rough * (Math.sin(slow * 37 + 2) + Math.sin(slow * 53)) + 0.015 * sway;
    camera.lookAt(eye.set(...target));
    // The car stands clear of the words: above the middle on a tall screen, and the further to the right the wider it is
    const wide = MathUtils.smoothstep(ratio, 0.7, 1.3);
    const wider = MathUtils.smoothstep(ratio, 1.8, 2.6);
    camera.setViewOffset(width, height, -(0.045 * wide + 0.1 * wider) * width, MathUtils.lerp(0.07, 0.045, wide) * height, width, height);
    camera.updateMatrixWorld();
    const out = Math.hypot(position[0], position[2]) || 1;
    room.dawn.set(-position[0] / out, -position[2] / out, narrow, haze * 2.2);
    stage.focus(0, camera.position.distanceTo(eye), open);
  }

  /** The two wheels that face the camera are blurred as they turn. */
  function blurWheels({ speed }) {
    let i = 0;
    const by = Math.min(1.4, (speed / radius) * SHUTTER);
    for (const { node, turns, side } of wheels) {
      if (!turns || side * camera.position.x < 0) continue;
      const sees = by > 0.03 && Math.abs(camera.position.x) > 1;
      const rim = 0.212;
      stage.film.spin(i++, sees ? by : 0, face.copy(node.position).setX(node.position.x + side * 0.02), right.set(0, 0, rim), up.set(0, rim, 0), camera);
    }
  }

  function runEngine(angle) {
    poseInsides(engine.found, angle);
    for (const spark of engine.sparks) {
      const since = MathUtils.euclideanModulo(angle - spark.userData.fires + 0.17, 4 * Math.PI);
      spark.visible = since < 1.6;
      spark.material.opacity = Math.max(0, 1 - since / 1.6) ** 1.5;
    }
  }

  /** Where a place in the car is on the screen, in pixels from the top left. away is how far off it is, below 0 behind the camera. */
  function project(point) {
    at.set(...point).applyMatrix4(camera.matrixWorldInverse);
    const away = -at.z;
    at.applyMatrix4(camera.projectionMatrix);
    return { x: ((at.x + 1) / 2) * shape.width, y: ((1 - at.y) / 2) * shape.height, away };
  }

  /**
   * Draws moments of the film where nobody sees them, so that nothing stutters when they come up.
   * Whatever is drawn for the first time holds up the page, so there are only a few new things at once.
   */
  async function rehearse(moments) {
    for (const [i, t] of moments.entries()) {
      if (!engine) onProgress(SHARES[0] + SHARES[1] + (1 - SHARES[0] - SHARES[1]) * (i / moments.length));
      for (let more = true; more;) {
        const kept = shown;
        quiet = true;
        show(t);
        const seen = [];
        stage.scene.traverseVisible((node) => node.material && seen.push(node));
        const fresh = seen.filter((node) => !drawn.has(node));
        const now = new Set(fresh.slice(0, AT_ONCE));
        for (const node of seen) node.visible = now.has(node);
        stage.film.warm(stage.scene, camera);
        for (const node of seen) node.visible = true;
        for (const node of now) drawn.add(node);
        more = fresh.length > AT_ONCE;
        show(kept);
        quiet = false;
        await new Promise((done) => setTimeout(done));
      }
    }
  }
  const during = (kinds) => shots.flatMap(({ kind, seconds }, i) => (kinds.includes(kind) ? [0.15, 0.5, 0.85].map((share) => starts[i] + share * seconds) : []));

  /** Shows another moment while the film stands still. */
  function redraw(t) {
    show(t);
    stage.redraw();
  }

  await rehearse(during(shots.map(({ kind }) => kind)));
  return { stage, car, camera, path, length, show, redraw, loadEngine, start: stage.start, stop: stage.stop };
}

const meshesOf = (nodes) => {
  const found = [];
  for (const node of nodes) node.traverse((mesh) => mesh.isMesh && found.push(mesh));
  return found;
};

function within(node, parent) {
  while (node && node !== parent) node = node.parent;
  return Boolean(node);
}

/** The same finish, cut by a plane of its own. */
function withPlane(material, plane) {
  const copy = material.clone();
  copy.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    shader.uniforms.studioCut = plane;
  };
  copy.customProgramCacheKey = () => material.customProgramCacheKey();
  return copy;
}

let glow = null;
/** The flame in a cylinder, as it fires. */
function flame(part, x, y, z, fires) {
  glow ??= glowPicture();
  const sprite = new Sprite(new SpriteMaterial({ map: glow, color: new Color('#ff8a2a').multiplyScalar(2.4), blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
  sprite.position.set(x, y, z);
  sprite.scale.setScalar(0.12);
  sprite.renderOrder = 3;
  sprite.visible = false;
  sprite.userData.fires = fires;
  sprite.layers.set(NOT_MIRRORED);
  part.add(sprite);
  return sprite;
}

/** A soft round glow, bright in the middle. */
function glowPicture() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const context = canvas.getContext('2d');
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, strength] of [[0, 1], [0.25, 0.55], [1, 0]]) fade.addColorStop(at, `rgba(255, 255, 255, ${strength})`);
  context.fillStyle = fade;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}
