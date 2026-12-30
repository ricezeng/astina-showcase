import { Box3, CatmullRomCurve3, MathUtils, PerspectiveCamera, Ray, Raycaster, Spherical, Vector2, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { calm, gsap } from '../../lib/motion.js';
import { loadCar } from '../../three/car.js';
import { createLook } from '../../three/look.js';
import { createPanorama } from '../../three/panorama.js';
import { createStage } from '../../three/stage.js';
import { createEngine } from './engine.js';
import { createHand } from './hand.js';
import { goRound, lookRound } from './tour.js';

// The stills were taken with these lenses, so the live car lines up with them.
// Outside: 26° on a wide 16:9 still, 43° on a tall 4:5 one, or the stage's data-tall-lens. From the driver's seat: 62° and 56°.
const WIDE = { shape: 16 / 9, angle: 26 };
const TALL = { shape: 4 / 5, angle: 43 };
const SEAT = { lens: 62, tall: 56, closest: 22, widest: 75 };
// Taken apart, the engine spreads out to nearly two metres across: the camera may go further back, with a wider lens.
// A part on its own fills a little less of the picture, and the camera may come right up to it. If
// each of the things it is made of would be less than a fifth of the picture high, the camera goes
// up to the nearest of them, and those within 7 cm of it.
const APART = { lens: 30, far: 7, fill: 0.8, closest: 0.04, speck: 0.2, group: 0.07 };
// The gearbox working is seen from behind, over the differential, and in reverse from the front, where
// the reverse idler is. It takes up this much of the picture.
const GEARS = { way: new Vector3(0.5, 0.5, -0.7).normalize(), reverse: new Vector3(0.45, 0.3, 0.84).normalize(), fill: 0.78 };

const tangent = (angle) => Math.tan(MathUtils.degToRad(angle / 2));
const angleOf = (tan) => MathUtils.radToDeg(2 * Math.atan(tan));
const point = (text) => (text ? new Vector3(...text.split(',').map(Number)) : null);
const SEAT_TALL = tangent(SEAT.tall) / tangent(SEAT.lens);
// A phone gets the lighter copy of the model, if there is one: it downloads faster and draws with less heat.
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;

const FILES = 0.6; // how much of the loading is downloading. The rest is getting everything ready to be drawn
const editing = new URLSearchParams(location.search).has('edit'); // to take stills with: see edit.js

/** onProgress(share): how far the loading has got, 0 to 1. */
export async function createScene(root, { onProgress, onChoose = null }) {
  const canvas = root.querySelector('.stage-canvas');
  const camera = new PerspectiveCamera(WIDE.angle, 1, 0.05, 700);
  const { paint, flecks, plate, plateSide, tyre, place: address, placeTurn, brightness } = root.dataset;
  // How close the camera may come to the model, and how far it may go, in metres. The engine is smaller than the car.
  const near = Number(root.dataset.near) || 0.45;
  const far = Number(root.dataset.far) || 8;
  // On a tall screen the lens is wider, to show as much across as a wide one. A smaller model can do with less.
  const OUT_TALL = tangent(Number(root.dataset.tallLens) || TALL.angle) / tangent(WIDE.angle);
  const eye = point(root.dataset.eye); // the driver's
  // The engine can be cut open. What is inside is a model of its own, downloaded the first time someone asks to see it.
  const insideModel = (PHONE && root.dataset.insidePhoneModel) || root.dataset.insideModel;
  // It can also be taken apart. That is another model, of the whole engine in pieces: see teardown.js.
  const piecesModel = (PHONE && root.dataset.apartPhoneModel) || root.dataset.apartModel;
  const status = root.querySelector('.stage-status');
  const stage = createStage(canvas, camera, { place: address, turn: Number(placeTurn) || 0, phone: PHONE, eye });
  const { car } = await loadCar((PHONE && root.dataset.phoneModel) || root.dataset.model, {
    paint, flecks, plate: { text: plate, side: plateSide }, tyre: tyre && JSON.parse(tyre), place: stage.place, onProgress: (share) => onProgress(FILES * share),
  });
  const running = root.dataset.stage === 'engine'; // it can be started, and its parts move
  if (running) {
    car.userData.moves = true; // so the sun's shadows follow each part: see sun.js
    for (const part of car.children) part.userData.part = true;
  }
  const ready = stage.add(car, (share) => onProgress(FILES + (1 - FILES) * share));

  const box = new Box3();
  for (const part of car.children) if (part.name !== 'ground') box.expandByObject(part);
  const middle = box.getCenter(new Vector3());
  const closed = box.clone();

  // Outside, the camera circles the car. Inside, it stays at the driver's eye and turns. The
  // engine cut open is circled like its outside: each view says which of the two it belongs to.
  const whole = { mode: 'outside', camera: point(root.dataset.camera), target: point(root.dataset.target), lens: WIDE.angle };
  const door = eye && eye.clone().add(new Vector3(eye.x > 0 ? 1.55 : -1.55, 0.07, 0.12)); // outside the driver's window
  const seat = eye && { mode: 'inside', inside: true, camera: eye, target: point(root.dataset.look), lens: SEAT.lens, via: door };
  const cutaway = insideModel && { mode: 'inside', camera: point(root.dataset.insideCamera), target: point(root.dataset.insideTarget), lens: WIDE.angle };
  const roundAll = new Set([whole, cutaway]); // views that turn all the way round, outside what is there, as the views of the engine taken apart do
  const views = [...root.querySelectorAll('.pin')].map((pin) => {
    const at = point(pin.dataset.position);
    const mode = pin.dataset.for;
    if (mode === 'inside' && seat) return { pin, at, mode, inside: true, camera: eye, target: point(pin.dataset.target) ?? at, via: door, lens: Number(pin.dataset.lens) || 32 };
    return {
      pin,
      at,
      mode,
      facing: point(pin.dataset.facing)?.normalize(),
      camera: point(pin.dataset.camera),
      target: point(pin.dataset.target) ?? at,
      via: point(pin.dataset.via),
      lens: Number(pin.dataset.lens) || WIDE.angle,
    };
  });

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.7;
  controls.addEventListener('start', () => {
    root.classList.add('is-touched');
    tour?.kill();
  });

  const look = createLook(canvas, {
    calm,
    perPixel: () => (2 * tangent(camera.fov)) / canvas.clientHeight, // in the middle of the picture
    onZoom: zoom,
    onStart() {
      root.classList.add('is-touched');
      head?.kill();
    },
  });

  const panorama = eye && root.dataset.panorama
    ? createPanorama(root.dataset.panorama, { at: eye, turn: Number(root.dataset.panoramaTurn) || 0, car, renderer: stage.renderer, onChange: develop })
    : null;
  if (panorama) stage.scene.add(panorama.sphere);

  let view = whole;
  let flight = null; // moving the camera from place to place
  let tour = null; // going round by itself, after it has opened
  let head = null; // turning the head in the driver's seat
  let engine = null; // the engine running, if this is one
  let hand = null; // turning it by hand, cut open
  let opened = false; // the engine, cut open
  let insides = null; // what is inside it, on its way or here
  let pieces = null; // the engine in pieces, on its way or here
  let teardown = null; // taking it apart, once it has been
  let parted = false; // taken apart, or on the way
  let parting = Promise.resolve(); // taking it apart or putting it back together, one after the other
  let lone = null; // a piece of it shown on its own
  let gearbox = null; // the gearbox working, once it has been asked for
  let working = false; // and it is shown
  let waiting = null; // for the parts to get back together
  let session = 0; // one for each time the stage is opened: what was on its way when it closed is let go
  let framing = null; // zooming and making room for a card in the driver's seat
  let after = null; // a part picked on the way into the car
  let lastFrame = 0;
  const frame = { x: 0, y: 0, lens: whole.lens, tall: OUT_TALL }; // what the camera shows around its target
  const ahead = new Vector3();

  stage.onResize = () => {
    if (!flight) Object.assign(frame, room());
    aim();
  };
  stage.onFrame = (now) => {
    const milliseconds = Math.min(100, now - (lastFrame || now));
    lastFrame = now;
    const coming = teardown?.update(milliseconds); // its parts, coming off or going back, before the sun's shadows follow them
    teardown?.follow();
    const turning = engine?.update(milliseconds); // its pulleys, and later its insides
    const shifting = working && gearbox.update(milliseconds); // its shafts and gears
    if (shifting) setting?.sun?.follow();
    if (!flight && view.inside) {
      if (look.update(milliseconds)) {
        faceLook();
        stage.redraw();
      }
    } else if (!flight) {
      keepOutside();
      if (controls.update()) stage.redraw();
    }
    placePins();
    if (hand && root.dataset.mode === 'inside') hand.update(camera, canvas.clientWidth, canvas.clientHeight);
    takeAim(eye ? 1 - MathUtils.smoothstep(box.distanceToPoint(camera.position), 0, 0.8) : 0); // only a car has a cabin to look into
    return Boolean(flight || tour?.isActive() || head?.isActive() || framing?.isActive() || turning || coming || shifting);
  };
  controls.addEventListener('change', stage.redraw);
  place(false);

  /** How far to move the picture sideways or up, so the card doesn't cover the part. */
  function room() {
    const card = root.querySelector('.stage-card:not([hidden])') ?? (root.dataset.mode === 'gears' ? root.querySelector('.gear-panel') : null);
    if (!card) return { x: 0, y: 0 };
    const area = card.getBoundingClientRect();
    return area.width < innerWidth * 0.6 ? { x: (innerWidth - area.left) / 2, y: 0 } : { x: 0, y: (innerHeight - area.top) / 2 };
  }

  /** Fits the picture to the window. At the standard lens it lines up with the stills. */
  function aim() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return; // not on screen yet
    const wide = width > height;
    const high = tangent(frame.lens) * (wide ? Math.max(1, (height * WIDE.shape) / width) : frame.tall * Math.max(1, (height * TALL.shape) / width));
    camera.aspect = width / height;
    camera.fov = Math.min(88, angleOf(high));
    camera.near = view.alone ? 0.01 : 0.05; // right up to a part on its own
    camera.setViewOffset(width, height, frame.x, frame.y, width, height);
  }

  /**
   * Focuses on the part of the car in view, and sets the film for the light there. The cabin is
   * darker than the road, so inside, 0 to 1, it gets more light, as a camera would give it: the
   * windows go nearly white, the shadows come up a little, and the blue of the sky is balanced.
   */
  function takeAim(inside) {
    const away = camera.position.distanceTo(controls.target);
    const nearest = away * MathUtils.lerp(1, 0.85, MathUtils.smoothstep(away, 1.5, 4.5));
    stage.focus(Math.min(0.006, away * 0.0012), MathUtils.lerp(nearest, 0.9, inside));
    const { exposure, lift, balance, glow } = stage.film.look;
    exposure.value = (Number(brightness) || 1) * (1 + 2.25 * inside);
    lift.value = 0.2 + 0.3 * inside;
    balance.value.set(1 + 0.05 * inside, 1, 1 - 0.08 * inside);
    glow.value = 0.05 - 0.025 * inside;
  }

  /** The 360° photo has been developed already, so it is shown as it is. share: how far it has faded in. */
  function develop(share) {
    stage.film.look.plain.value = share;
    stage.redraw();
  }

  /** In the driver's seat the two-finger pinch and the wheel change the lens. */
  function zoom(factor) {
    if (!view.inside || flight) return;
    framing?.kill();
    frame.lens = MathUtils.clamp(angleOf(tangent(frame.lens) * factor), SEAT.closest, SEAT.widest);
    aim();
    stage.redraw();
  }

  function faceLook() {
    look.direction(ahead).add(eye);
    camera.position.copy(eye);
    camera.lookAt(ahead);
    controls.target.copy(ahead);
  }

  /**
   * Free to turn round the whole car, or the engine cut open or apart. Close to a part, only a look
   * from the sides. A part of the engine on its own can be turned all the way round, and zoomed in
   * on where the pointer is.
   */
  function limit() {
    const close = !roundAll.has(view) && !view.apart;
    const way = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    controls.minAzimuthAngle = close ? way.theta - 0.7 : -Infinity;
    controls.maxAzimuthAngle = close ? way.theta + 0.7 : Infinity;
    controls.minPolarAngle = close ? Math.max(0.2, way.phi - 0.4) : view.alone ? 0.05 : 0.15;
    controls.maxPolarAngle = close ? Math.min(1.54, way.phi + 0.3) : view.alone ? Math.PI - 0.05 : 1.54;
    controls.minDistance = close ? way.radius * 0.6 : view.alone ? APART.closest : view.apart ? near : Math.min(1, near * 2);
    controls.maxDistance = close ? way.radius * 1.5 : view.alone ? view.reach : view.apart ? APART.far : far; // further away from the car, the camera would leave the ground it stands on
    controls.enablePan = !close;
    controls.zoomToCursor = Boolean(view.alone);
  }

  /** Hands the camera to the controls for where it is: turning round the car, or looking around from the seat. */
  function settle() {
    look.enabled = Boolean(view.inside);
    controls.enabled = !view.inside;
    if (view.inside) {
      look.face(controls.target.clone().sub(eye));
      faceLook();
    } else {
      limit();
      controls.update();
    }
    panorama?.show(Boolean(view.inside));
  }

  /** Puts the camera straight in its starting place, outside or in the seat. */
  function place(inside) {
    for (const tween of [flight, tour, head, framing]) tween?.kill();
    flight = tour = head = framing = after = null;
    view = inside && seat ? seat : whole;
    camera.position.copy(view.camera);
    controls.target.copy(view.target);
    Object.assign(frame, { x: 0, y: 0, lens: view.lens, tall: view.inside ? SEAT_TALL : OUT_TALL });
    root.classList.remove('is-switching');
    settle();
    aim();
    stage.redraw();
  }

  /** Stops the camera from going through the bodywork, and keeps the car in reach. Taken apart, it may go in among the parts. */
  function keepOutside() {
    if (!roundAll.has(view) && !view.apart) return;
    const { target } = controls;
    const kept = target.clone().clamp(box.min, box.max);
    camera.position.add(kept.clone().sub(target));
    target.copy(kept);
    if (view.apart) return;
    const out = camera.position.clone().sub(target).normalize();
    const edge = new Ray(target.clone().addScaledVector(out, 20), out.clone().negate()).intersectBox(box, new Vector3());
    controls.minDistance = (edge ? edge.distanceTo(target) : 0) + near;
  }

  function placePins() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const spot = new Vector3();
    for (const { pin, at, facing, mode } of views) {
      if (mode !== root.dataset.mode) continue; // the other set is hidden
      const seen = !facing || facing.dot(spot.copy(camera.position).sub(at).normalize()) > 0.12;
      spot.copy(at).project(camera);
      pin.classList.toggle('is-hidden', !seen || spot.z > 1 || Math.abs(spot.x) > 1.1 || Math.abs(spot.y) > 1.1);
      pin.style.transform = `translate(${((spot.x + 1) / 2) * width}px, ${((1 - spot.y) / 2) * height}px)`;
    }
    if (parted && !lone && !working) teardown?.placeLabels(camera, width, height);
  }

  /** Points on the way round the car from a to b, never through it. */
  function round(a, b) {
    const [from, to] = [a, b].map((place) => new Spherical().setFromVector3(place.clone().sub(middle)));
    const turn = MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
    const steps = Math.max(2, Math.ceil(Math.abs(turn) / 0.35));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const share = i / steps;
      const wider = 1 + 0.12 * Math.abs(turn) * Math.sin(Math.PI * share);
      return new Vector3()
        .setFromSpherical(new Spherical(MathUtils.lerp(from.radius, to.radius, share) * wider, MathUtils.lerp(from.phi, to.phi, share), from.theta + turn * share))
        .add(middle);
    });
  }

  /** Flies to another place: round the car, and in or out through the driver's window. */
  function fly(next) {
    const start = camera.position.clone();
    const way = round(view.via ?? start, next.via ?? next.camera);
    const path = new CatmullRomCurve3([...(view.via ? [start] : []), ...way, ...(next.via ? [next.camera.clone()] : [])].filter((place, i, all) => !i || place.distanceTo(all[i - 1]) > 0.02), false, 'centripetal');
    const from = controls.target.clone();
    const away = { ...room(), lens: next.lens, tall: next.inside ? SEAT_TALL : OUT_TALL };
    for (const tween of [flight, tour, head, framing]) tween?.kill();
    tour = head = framing = null;
    if (view.inside && !next.inside) panorama?.show(false);
    view = next;
    controls.enabled = false;
    look.enabled = false;
    look.stop();

    const move = (share) => {
      if (path.points.length > 1) camera.position.copy(path.getPointAt(share));
      controls.target.lerpVectors(from, next.target, MathUtils.smoothstep(share, 0, 0.92));
      camera.lookAt(controls.target);
      aim();
    };
    const arrive = () => {
      flight = null;
      camera.position.copy(next.camera);
      controls.target.copy(next.target);
      Object.assign(frame, away, room()); // the phone may have been turned on the way
      root.classList.remove('is-switching');
      settle();
      aim();
      stage.redraw();
      if (after) {
        turn(after);
        after = null;
      }
    };
    if (calm) return arrive();
    const progress = { share: 0 };
    const duration = MathUtils.clamp(0.8 + (path.points.length > 1 ? path.getLength() : 0) * 0.16, 1, 2.4); // there already, it only turns
    flight = gsap.timeline({ onComplete: arrive })
      .to(progress, { share: 1, duration, ease: 'power2.inOut', onUpdate: () => move(progress.share) }, 0)
      .to(frame, { ...away, duration, ease: 'power2.inOut' }, 0);
  }

  /** Changes numbers smoothly, or at once for visitors who asked for less movement. */
  function animate(target, values, onUpdate) {
    if (calm) {
      Object.assign(target, values);
      onUpdate();
      return null;
    }
    return gsap.to(target, { ...values, duration: 0.9, ease: 'power2.inOut', onUpdate });
  }

  /** In the seat: turns the head towards a part and zooms in on it. */
  function turn(next) {
    view = next;
    head?.kill();
    framing?.kill();
    look.stop();
    head = animate(look, look.angles(next.target.clone().sub(eye)), faceLook);
    framing = animate(frame, { ...room(), lens: next.lens }, aim);
    stage.redraw();
  }

  /** In the seat: back to the normal lens, still looking the same way. */
  function relax() {
    view = seat;
    framing?.kill();
    framing = animate(frame, { x: 0, y: 0, lens: SEAT.lens }, aim);
    stage.redraw();
  }

  /** Where the camera goes back to from a part: round the whole car or engine, the driver's seat, round the engine cut open, or to the step it has been taken apart to, or to a part of it on its own. */
  const home = () => (working ? viewGearbox() : parted && teardown ? (lone ? viewAlone(lone) : viewOf(teardown.step)) : root.dataset.mode === 'inside' ? seat ?? cutaway : whole);

  /** Cuts the engine open and goes round to look in, or closes it up and goes back. */
  async function openUp(open) {
    if (open === opened || !engine) return;
    opened = open;
    root.classList.add('is-switching');
    try {
      const inner = open ? await loadInsides() : null;
      if (opened !== open) return; // changed back while it was on its way
      engine.cutaway(inner);
      (await stage.place).shade(car);
      measure();
      await stage.film.prepare(stage.scene, camera);
      if (opened !== open) return;
      fly(open ? cutaway : whole);
    } catch (error) {
      opened = false;
      engine.cutaway(null);
      root.classList.remove('is-switching');
      throw error;
    }
  }

  /** The engine's insides, downloaded once. If that fails, the next try starts again. */
  function loadInsides() {
    const progress = (share) => (status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`);
    insides ??= loadCar(insideModel, { place: stage.place, onProgress: progress })
      .then(({ car: inner }) => {
        for (const part of inner.children) part.userData.part = true; // each casts its own shadow, which follows it
        return inner;
      })
      .finally(() => (status.textContent = ''));
    insides.catch(() => (insides = null));
    return insides;
  }

  /** What the camera stays out of: the engine cut open has no front, and the stand doesn't count, so the camera can come up to the cut. Taken apart, or a part on its own, what it stays near. */
  function measure() {
    if (working) box.copy(gearboxBoxes().reduce((all, one) => all.union(one), new Box3())).expandByScalar(0.05);
    else if (lone && teardown) box.copy(teardown.placeOf(lone)).expandByScalar(0.08);
    else if (parted && teardown) box.copy(teardown.reach());
    else if (opened) {
      box.makeEmpty();
      car.traverseVisible((node) => node.isMesh && !onStand(node) && box.expandByObject(node));
    } else box.copy(closed);
    box.getCenter(middle);
  }
  const onStand = (node) => Boolean(node && (node.userData.fixed || onStand(node.parent)));

  // A drag that starts on a pin turns the car too. Without a drag it stays a click on the pin.
  for (const { pin } of views) {
    let down = null;
    pin.addEventListener('pointerdown', (event) => (down = event));
    pin.addEventListener('pointermove', (event) => {
      if (!down || Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 6) return;
      canvas.dispatchEvent(new PointerEvent('pointerdown', down));
      down = null;
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) pin.addEventListener(end, () => (down = null));
  }

  // Arrow keys turn the car, or look around from the seat. Plus and minus zoom.
  root.addEventListener('keydown', ({ key, target }) => {
    const turnKey = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    const zoomKey = { '+': 0.85, '=': 0.85, '-': 1.18 }[key];
    if (flight || (!turnKey && !zoomKey) || (turnKey?.[1] && target.closest('.stage-card')) || (turnKey && target.closest('.engine-hand, .gear-panel'))) return;
    tour?.kill();
    if (view.inside) {
      head?.kill();
      if (turnKey) look.turnBy(-turnKey[0] * 0.2, -turnKey[1] * 0.1);
      else zoom(zoomKey);
      stage.redraw();
      return;
    }
    const way = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (turnKey) {
      way.theta += turnKey[0] * 0.2;
      way.phi += turnKey[1] * 0.1;
    } else way.radius *= zoomKey;
    camera.position.setFromSpherical(way.makeSafe()).add(controls.target);
    controls.update();
    stage.redraw();
  });

  stage.resize();
  await ready;
  const setting = await stage.place;
  if (running) {
    engine = createEngine(car, { place: setting, root, scene: stage.scene, still: calm });
    hand = createHand(root, engine, { redraw: stage.redraw });
  }
  document.addEventListener('visibilitychange', () => document.hidden && engine?.halt());

  const scene = {
    /** inside: start in the driver's seat. index: a part to go to straight away. Without one, it shows itself from all sides until someone touches it. */
    start(inside, index) {
      place(inside);
      stage.resize();
      stage.start();
      if (index !== null) scene.show(index);
      else if (calm || editing) return;
      else if (view.inside) head = lookRound(look, Math.sign(-eye.x), faceLook);
      else tour = goRound(camera, controls.target, closed, stage.redraw);
    },
    stop() {
      engine?.halt();
      session++;
      waiting?.();
      if (working) leaveGearbox();
      if (lone) {
        lone = null;
        teardown.alone(null);
        for (const node of car.children) if (node.userData.fixed) node.visible = true;
      }
      if (parted) {
        parted = false;
        teardown?.reset();
        if (pieces) pieces.then((model) => (model.visible = false)).catch(() => {});
        engine.hide(false);
        stage.place.then((setting) => setting.shade(car));
        measure();
      }
      if (opened) {
        opened = false;
        engine.cutaway(null);
        stage.place.then((setting) => setting.shade(car));
        measure();
      }
      place(false);
      stage.stop();
    },
    show(index) {
      const next = views[index] ?? home();
      if (next.inside && view.inside) {
        if (flight) after = next === seat ? null : next; // finish getting in first
        else if (next === seat) relax();
        else turn(next);
        return;
      }
      if (next !== view || flight) fly(next);
    },
    /**
     * mode: outside, inside, apart or gears. Gets into the driver's seat, or back out to the whole car. The
     * engine: cuts it open or closes it up, or takes it apart or puts it back together,
     * or shows its gearbox working.
     */
    go(mode) {
      const inside = mode === 'inside';
      if (piecesModel) return inOrder(async () => {
        if (mode === 'gears') return showGearbox();
        if (mode === 'apart') return separate();
        await together();
        if (cutaway) await openUp(inside);
      });
      if (cutaway) return openUp(inside);
      if (!seat || inside === Boolean(view.inside)) return;
      root.classList.add('is-switching');
      fly(inside ? seat : whole);
    },
  };
  /** Taken apart: shows a piece on its own, to turn round and look at closely, or with null, all of them again. */
  scene.alone = (piece) => inOrder(() => alone(piece));
  /** A part on its own moves over for its card, or back to the middle without it. */
  scene.reframe = () => {
    if (flight) return; // it will, when it gets there
    framing?.kill();
    framing = animate(frame, room(), aim);
    stage.redraw();
  };
  /** Taken apart: lights up a piece, the one whose card is open, and turns to it, or with null goes back. */
  scene.choose = (piece) => {
    if (!teardown) return;
    teardown.choose(piece);
    const box = piece && teardown.placeOf(piece);
    if (!box || !parted) {
      framing?.kill();
      framing = animate(frame, { x: 0, y: 0 }, aim);
      stage.redraw();
      return;
    }
    const target = box.getCenter(new Vector3());
    fly({ mode: 'apart', apart: true, camera: camera.position.clone().add(target).sub(controls.target), target, lens: frame.lens });
  };
  Object.defineProperty(scene, 'teardown', { get: () => teardown });
  Object.defineProperty(scene, 'gearbox', { get: () => gearbox });

  /** One change after another: the next starts when the last has finished. */
  function inOrder(change) {
    const done = parting.then(change);
    parting = done.catch(() => {});
    return done;
  }

  /** The engine in pieces, downloaded once. If that fails, the next try starts again. */
  function loadPieces() {
    const progress = (share) => (status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`);
    pieces ??= loadCar(piecesModel, { place: stage.place, onProgress: progress }).then(({ car: model }) => model).finally(() => (status.textContent = ''));
    pieces.catch(() => (pieces = null));
    return pieces;
  }

  /**
   * Shows a piece on its own, with its stand hidden too, or with null, everything again, at the step
   * it was taken apart to. Its shadow is worked out again, and the camera goes round to it.
   */
  async function alone(piece) {
    if (!parted || !teardown || piece === lone) return;
    lone = piece;
    teardown.alone(piece);
    for (const node of car.children) if (node.userData.fixed) node.visible = !piece;
    (await stage.place).shade(car);
    measure();
    fly(piece ? viewAlone(piece) : viewOf(teardown.step));
  }

  /** Only the gearbox's insides and the clutch, working, straight from the whole engine or the engine cut open. The stand is hidden too. */
  async function showGearbox() {
    if (working || (!parted && !(await takePieces()))) return;
    const mine = session;
    const { createGearbox } = await import('./gearbox.js');
    if (mine !== session) return; // the stage was closed meanwhile
    if (lone) teardown.alone(null);
    lone = null;
    gearbox ??= createGearbox(await pieces, { parts: teardown.parts, root, scene: stage.scene, still: calm, redraw: stage.redraw, onChoose: (next, before) => (next === 'reverse') !== (before === 'reverse') && fly(viewGearbox()) });
    working = true;
    root.classList.add('is-working');
    teardown.work(true);
    gearbox.start(true);
    for (const node of car.children) if (node.userData.fixed) node.visible = false;
    setting.shade(car);
    measure();
    fly(viewGearbox());
  }

  /** Puts its parts back among the others. */
  function leaveGearbox() {
    working = false;
    root.classList.remove('is-working');
    gearbox.start(false);
    teardown.work(false);
    for (const node of car.children) if (node.userData.fixed) node.visible = true;
  }

  /** Boxes round what works in the gearbox. */
  const gearboxBoxes = () => gearbox.parts.map(({ node }) => new Box3().setFromObject(node));

  /** Where the camera goes for the gearbox working: beside its panel. */
  function viewGearbox() {
    const way = gearbox.wanted === 'reverse' ? GEARS.reverse : GEARS.way;
    const { target, distance } = fit(gearboxBoxes(), way, APART.lens, { fill: GEARS.fill, room: room() });
    return { mode: 'gears', apart: true, camera: target.clone().addScaledVector(way, distance), target, lens: APART.lens };
  }

  /** Takes it apart: it stops, closes up if it was cut open, and its model in pieces takes its place, to be lifted off the stand and taken apart. From a part on its own, back to all of them. */
  async function separate() {
    if (parted) return alone(null);
    if (await takePieces()) teardown.go(1);
  }

  /** The engine in pieces takes the whole one's place, still put together, once it is here. False if the stage was closed meanwhile. */
  async function takePieces() {
    if (!engine) return false;
    const mine = session;
    engine.halt(); // it stops at once, while its parts come
    root.classList.add('is-switching');
    try {
      const [model, { createTeardown }] = await Promise.all([loadPieces(), import('./teardown.js')]);
      if (mine !== session) return false; // the stage was closed meanwhile
      if (!teardown) {
        model.visible = false;
        car.add(model);
        teardown = createTeardown(model, { root, scene: stage.scene, still: calm, onStep: (step) => fly(viewOf(step)), onSettle: settled });
      }
      parted = true;
      engine.hide(true);
      if (opened) {
        opened = false;
        engine.cutaway(null);
      }
      model.visible = true;
      (await stage.place).shade(car);
      measure();
      await stage.film.prepare(stage.scene, camera);
      return mine === session;
    } catch (error) {
      if (mine !== session) return false;
      parted = false;
      engine.hide(false);
      const model = await pieces?.catch(() => null);
      if (model) model.visible = false;
      root.classList.remove('is-switching');
      throw error;
    }
  }

  /** Puts it all back together and down on its stand, where the whole engine takes its place again. */
  async function together() {
    if (!parted) return;
    if (working) leaveGearbox();
    const mine = session;
    root.classList.add('is-switching');
    const down = new Promise((resolve) => (waiting = resolve));
    teardown.go(-1);
    await down;
    waiting = null;
    if (mine !== session) return; // closed on the way, and put back already
    parted = false;
    (await pieces).visible = false;
    engine.hide(false);
    (await stage.place).shade(car);
    measure();
    stage.redraw();
  }

  /** The parts have stopped where they were going: the shadows are worked out again, as the sun sees them all, and the camera stays near them. */
  async function settled(step) {
    if (step === -1) return waiting?.(); // back on its stand: the whole engine takes its place, and is shaded then
    (await stage.place).shade(car);
    measure();
    stage.redraw();
  }

  /** Where the camera goes for a step: round the parts that come off in it, all of them in view. Back on its stand, round the whole engine. */
  function viewOf(step) {
    if (step < 0) return whole;
    const { boxes, way } = teardown.view(step);
    const { target, distance } = fit(boxes, way, APART.lens);
    return { mode: 'apart', apart: true, camera: target.clone().addScaledVector(way, distance), target, lens: APART.lens };
  }

  /**
   * Where the camera goes for a piece on its own: close enough for it to fill the picture beside its
   * card, from the way it shows best, clear of the buttons above and below. A piece of many small
   * things, such as the valve keepers, would be specks: the camera goes up to the nearest of them
   * instead, with the rest going away behind, and may go back far enough to see all of them.
   */
  function viewAlone(piece) {
    const { boxes, things, way } = teardown.look(piece);
    const covered = room();
    const free = canvas.clientHeight - 2 * covered.y;
    const buttons = root.querySelector('.engine-controls')?.getBoundingClientRect().bottom ?? 0;
    const fill = MathUtils.clamp(1 - (2 * (buttons + 8)) / free, 0.5, APART.fill);
    const all = fit(boxes, way, APART.lens, { fill, room: covered });
    let { target, distance } = all;
    const biggest = Math.max(...things.map((thing) => thing.getSize(new Vector3()).length()));
    if (things.length > 2 && biggest < APART.speck * 2 * all.distance * all.picture) {
      const from = all.target.clone().addScaledVector(way, all.distance);
      const nearest = things.reduce((best, thing) => (thing.distanceToPoint(from) < best.distanceToPoint(from) ? thing : best));
      const middle = nearest.getCenter(new Vector3());
      const group = things.filter((thing) => thing.getCenter(new Vector3()).distanceTo(middle) < APART.group);
      ({ target, distance } = fit(group, way, APART.lens, { fill: fill * 0.85, room: covered }));
    }
    return { mode: 'part', apart: true, alone: true, camera: target.clone().addScaledVector(way, distance), target, lens: APART.lens, reach: Math.max(1, all.distance * 1.6) };
  }

  /**
   * Where to look, and how far back the camera has to be, looking the way given with this lens, for
   * every corner of the boxes to be in the picture, in the middle of it, with room above and below
   * for the buttons. It is worked out three times, moving the middle to the middle of what is seen.
   * fill: how much of the picture's height they may take. room: what a card covers, as room() has it.
   * picture: half the picture's height, for each metre away.
   */
  function fit(boxes, way, lens, { fill = 0.86, room: covered = { x: 0, y: 0 } } = {}) {
    const { clientWidth: width, clientHeight: height } = canvas;
    const wide = width > height;
    const picture = tangent(lens) * (wide ? Math.max(1, (height * WIDE.shape) / width) : OUT_TALL * Math.max(1, (height * TALL.shape) / width));
    const high = fill * picture * Math.max(0.2, 1 - (2 * covered.y) / height);
    const across = (fill + 0.06) * picture * Math.max(0.2, (width - 2 * covered.x) / height);
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), way).normalize();
    const up = new Vector3().crossVectors(way, right);
    const corners = [];
    for (const { min, max } of boxes) for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) corners.push(new Vector3(x, y, z));
    const target = boxes.reduce((all, box) => all.union(box), new Box3()).getCenter(new Vector3());
    const from = new Vector3();
    let distance = near;
    for (let pass = 0; pass < 3; pass++) {
      distance = near;
      for (const corner of corners) {
        from.subVectors(corner, target);
        const toward = from.dot(way);
        distance = Math.max(distance, toward + Math.abs(from.dot(right)) / across, toward + Math.abs(from.dot(up)) / high);
      }
      const seen = { left: Infinity, right: -Infinity, low: Infinity, top: -Infinity };
      for (const corner of corners) {
        from.subVectors(corner, target);
        const depth = distance - from.dot(way);
        const x = from.dot(right) / depth;
        const y = from.dot(up) / depth;
        seen.left = Math.min(seen.left, x);
        seen.right = Math.max(seen.right, x);
        seen.low = Math.min(seen.low, y);
        seen.top = Math.max(seen.top, y);
      }
      target.addScaledVector(right, ((seen.left + seen.right) / 2) * distance).addScaledVector(up, ((seen.low + seen.top) / 2) * distance);
    }
    return { target, distance: Math.min(APART.far, distance), picture };
  }

  // Cut open and switched off, the crankshaft's pulley can be dragged round to turn the engine by
  // hand: along the way its rim goes on the screen where it was caught, or seen edge on, up and down.
  // A drag anywhere else turns the view, as always.
  const caster = new Raycaster();
  const toScreen = (point) => {
    const at = point.clone().project(camera);
    return new Vector2(((at.x + 1) / 2) * canvas.clientWidth, ((1 - at.y) / 2) * canvas.clientHeight);
  };
  const onPulley = (event) => {
    if (!engine?.turnable || !engine.pulley || root.dataset.mode !== 'inside' || flight) return null;
    const area = canvas.getBoundingClientRect();
    caster.setFromCamera(new Vector2(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2), camera);
    return caster.intersectObject(engine.pulley, true)[0] ?? null;
  };
  let crank = null; // the pulley, caught: where, and how many pixels make a radian, which way
  root.addEventListener('pointerdown', (event) => {
    if (event.target !== canvas || !event.isPrimary) return;
    const caught = onPulley(event);
    if (!caught) return;
    event.stopPropagation(); // not a turn of the view
    root.classList.add('is-touched');
    canvas.setPointerCapture(event.pointerId);
    const axis = new Vector3(1, 0, 0).transformDirection(engine.pulley.matrixWorld);
    const middle = new Vector3().setFromMatrixPosition(engine.pulley.matrixWorld);
    const rim = caught.point.clone().sub(middle);
    const from = toScreen(caught.point);
    const way = toScreen(caught.point.clone().addScaledVector(axis.cross(rim), 0.01)).sub(from).multiplyScalar(100);
    const size = Math.max(toScreen(middle.clone().add(rim)).distanceTo(toScreen(middle)), 30);
    crank = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: engine.angle, way: way.length() < 0.35 * size ? new Vector2(0, -size) : way };
    canvas.style.cursor = 'grabbing';
  }, { capture: true });
  let hovering = 0;
  canvas.addEventListener('pointermove', (event) => {
    if (crank && event.pointerId === crank.id) {
      const along = (event.clientX - crank.x) * crank.way.x + (event.clientY - crank.y) * crank.way.y;
      if (engine.turnTo(crank.angle + along / crank.way.lengthSq())) stage.redraw();
      return;
    }
    if (event.buttons || event.pointerType !== 'mouse' || hovering) return;
    hovering = requestAnimationFrame(() => {
      hovering = 0;
      canvas.style.cursor = onPulley(event) ? 'grab' : '';
    });
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(end, (event) => {
      if (!crank || event.pointerId !== crank.id) return;
      crank = null;
      canvas.style.cursor = '';
    });
  }

  root.querySelector('.gear-more')?.addEventListener('toggle', () => working && scene.reframe());

  // Taken apart, a tap on a piece opens its card, and a tap beside the parts closes it. A drag turns the engine, as always.
  let press = null;
  canvas.addEventListener('pointerdown', (event) => (press = event.isPrimary ? { x: event.clientX, y: event.clientY, time: event.timeStamp } : null));
  canvas.addEventListener('pointerup', (event) => {
    const tap = press && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6 && event.timeStamp - press.time < 400;
    press = null;
    if (!tap || !parted || !teardown || working) return;
    const area = canvas.getBoundingClientRect();
    onChoose?.(teardown.pick(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2, camera));
  });

  if (editing) {
    const { startEditing } = await import('./edit.js');
    const lens = (shape) => (shape === 'wide' ? frame.lens : angleOf(tangent(frame.lens) * frame.tall));
    startEditing({ root, canvas, camera, controls, car, stage, scene, eye, look, lens, inside: () => Boolean(view.inside), engine });
  }
  return scene;
}
