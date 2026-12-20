import { Box3, CatmullRomCurve3, MathUtils, PerspectiveCamera, Ray, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { calm, gsap } from '../../lib/motion.js';
import { loadCar } from '../../three/car.js';
import { createStage } from '../../three/stage.js';

// The stills were taken with these two lenses, so the live car lines up with them.
const WIDE = { shape: 16 / 9, angle: 26 };
const TALL = { shape: 4 / 5, angle: 43 };

const tangent = (angle) => Math.tan(MathUtils.degToRad(angle / 2));
const point = (text) => (text ? new Vector3(...text.split(',').map(Number)) : null);

export async function createScene(root, { onProgress }) {
  const canvas = root.querySelector('.stage-canvas');
  const colours = getComputedStyle(document.documentElement);
  const camera = new PerspectiveCamera(WIDE.angle, 1, 0.05, 60);
  const stage = createStage(canvas, camera, { glow: colours.getPropertyValue('--text').trim() });
  const { paint, flecks, plate, plateSide } = root.dataset;
  const { car, cabinLight } = await loadCar(root.dataset.model, { paint, flecks, plate: { text: plate, side: plateSide }, onProgress });
  stage.scene.add(car);

  const box = new Box3();
  for (const part of car.children) if (part.name !== 'ground') box.expandByObject(part);
  const middle = box.getCenter(new Vector3());

  const views = [...root.querySelectorAll('.pin')].map((pin) => ({
    pin,
    at: point(pin.dataset.position),
    facing: point(pin.dataset.facing).normalize(),
    camera: point(pin.dataset.camera),
    target: point(pin.dataset.target) ?? point(pin.dataset.position),
    via: point(pin.dataset.via),
    lens: Number(pin.dataset.lens) || WIDE.angle,
  }));
  const whole = { camera: point(root.dataset.camera), target: point(root.dataset.target), lens: WIDE.angle };

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.7;
  controls.addEventListener('start', () => root.classList.add('is-touched'));

  let view = whole;
  let flight = null;
  const frame = { x: 0, y: 0, lens: whole.lens }; // what the camera shows around its target
  camera.position.copy(whole.camera);
  controls.target.copy(whole.target);
  limit();

  stage.onResize = () => {
    if (!flight) Object.assign(frame, room());
    aim();
  };
  stage.onFrame = () => {
    if (!flight) {
      keepOutside();
      if (controls.update()) stage.redraw();
    }
    placePins();
    cabinLight.value = 3.8 - 3.6 * MathUtils.smoothstep(box.distanceToPoint(camera.position), 0, 0.8);
    return Boolean(flight);
  };
  controls.addEventListener('change', stage.redraw);

  /** How far to move the picture sideways or up, so the card doesn't cover the part. */
  function room() {
    const card = root.querySelector('.stage-card:not([hidden])');
    if (!card) return { x: 0, y: 0 };
    const area = card.getBoundingClientRect();
    return area.width < innerWidth * 0.6 ? { x: (innerWidth - area.left) / 2, y: 0 } : { x: 0, y: (innerHeight - area.top) / 2 };
  }

  /** Fits the picture to the window. At the standard lens it lines up with the still. */
  function aim() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const { shape, angle } = width > height ? WIDE : TALL;
    const zoom = tangent(frame.lens) / tangent(WIDE.angle);
    const high = tangent(angle) * zoom * Math.max(1, (height * shape) / width);
    camera.aspect = width / height;
    camera.fov = Math.min(88, MathUtils.radToDeg(2 * Math.atan(high)));
    camera.setViewOffset(width, height, frame.x, frame.y, width, height);
  }

  /** Free to turn round the whole car. Close to a part, only a look from the sides. */
  function limit() {
    const close = view !== whole;
    const way = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    controls.minAzimuthAngle = close ? way.theta - 0.7 : -Infinity;
    controls.maxAzimuthAngle = close ? way.theta + 0.7 : Infinity;
    controls.minPolarAngle = close ? Math.max(0.2, way.phi - 0.4) : 0.15;
    controls.maxPolarAngle = close ? Math.min(1.54, way.phi + 0.3) : 1.54;
    controls.minDistance = close ? way.radius * 0.6 : 1;
    controls.maxDistance = close ? way.radius * 1.5 : 11;
    controls.enablePan = !close;
  }

  /** Stops the camera from going through the bodywork, and keeps the car in reach. */
  function keepOutside() {
    if (view !== whole) return;
    const { target } = controls;
    const kept = target.clone().clamp(box.min, box.max);
    camera.position.add(kept.clone().sub(target));
    target.copy(kept);
    const out = camera.position.clone().sub(target).normalize();
    const edge = new Ray(target.clone().addScaledVector(out, 20), out.clone().negate()).intersectBox(box, new Vector3());
    controls.minDistance = (edge ? edge.distanceTo(target) : 0) + 0.45;
  }

  function placePins() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const spot = new Vector3();
    for (const { pin, at, facing } of views) {
      const seen = facing.dot(spot.copy(camera.position).sub(at).normalize()) > 0.12;
      spot.copy(at).project(camera);
      pin.classList.toggle('is-hidden', !seen || Math.abs(spot.x) > 1.1 || Math.abs(spot.y) > 1.1);
      pin.style.transform = `translate(${((spot.x + 1) / 2) * width}px, ${((1 - spot.y) / 2) * height}px)`;
    }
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

  function fly(next) {
    const start = camera.position.clone();
    const way = round(view.via ?? start, next.via ?? next.camera);
    const path = new CatmullRomCurve3([...(view.via ? [start] : []), ...way, ...(next.via ? [next.camera.clone()] : [])].filter((place, i, all) => !i || place.distanceTo(all[i - 1]) > 0.02), false, 'centripetal');
    const from = controls.target.clone();
    const away = { ...room(), lens: next.lens };
    flight?.kill();
    view = next;
    controls.enabled = false;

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
      aim();
      controls.enabled = true;
      limit();
      controls.update();
      stage.redraw();
    };
    if (calm) return arrive();
    const progress = { share: 0 };
    const duration = MathUtils.clamp(0.8 + path.getLength() * 0.16, 1, 2.4);
    flight = gsap.timeline({ onComplete: arrive })
      .to(progress, { share: 1, duration, ease: 'power2.inOut', onUpdate: () => move(progress.share) }, 0)
      .to(frame, { ...away, duration, ease: 'power2.inOut' }, 0);
  }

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

  // Arrow keys turn the car. Plus and minus zoom.
  root.addEventListener('keydown', ({ key, target }) => {
    const turn = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    const zoom = { '+': 0.85, '=': 0.85, '-': 1.18 }[key];
    if (flight || (!turn && !zoom) || (turn?.[1] && target.closest('.stage-card'))) return;
    const way = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (turn) {
      way.theta += turn[0] * 0.2;
      way.phi += turn[1] * 0.1;
    } else way.radius *= zoom;
    camera.position.setFromSpherical(way.makeSafe()).add(controls.target);
    controls.update();
    stage.redraw();
  });

  stage.resize();
  await stage.renderer.compileAsync(stage.scene, camera);

  const scene = {
    start(index) {
      stage.resize();
      stage.start();
      if (index !== null) scene.show(index);
    },
    stop() {
      flight?.kill();
      flight = null;
      view = whole;
      camera.position.copy(whole.camera);
      controls.target.copy(whole.target);
      Object.assign(frame, { x: 0, y: 0, lens: whole.lens });
      controls.enabled = true;
      limit();
      stage.stop();
    },
    show(index) {
      const next = views[index] ?? whole;
      if (next !== view || flight) fly(next);
    },
  };
  if (new URLSearchParams(location.search).has('edit')) {
    const { startEditing } = await import('./edit.js');
    startEditing({ root, canvas, camera, controls, car, stage, scene, lenses: { wide: WIDE, tall: TALL } });
  }
  return scene;
}
