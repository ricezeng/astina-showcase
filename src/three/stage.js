import { MathUtils, Scene, WebGLRenderer } from 'three';
import { createRest, slowly } from '../lib/slowly.js';
import { createFilm } from './film.js';
import { drawMirror } from './mirror.js';
import { createPlace, loadPlace } from './place.js';

const SLOW = 24; // milliseconds between frames, about 40 a second
const MOVING = [1.2e6, 0.8e6, 0.5e6]; // pixels while the view moves: the next number on devices that can't keep up
const STANDING = 3.75; // times as many once it stands still, if the screen has them
const SETTLE = matchMedia('(pointer: coarse)').matches ? 12 : 24; // pictures averaged once the view stops
const STILL = 150; // milliseconds without a change before that starts, so it never gets in the way of a drag

/**
 * Canvas, the place the car stands in, and the film it is taken on. It only draws when something
 * has changed: call redraw() after moving anything, or return true from onFrame to keep going.
 * place: the address of a place made by scripts/place.mjs, without the ending. turn: degrees to
 * turn it round the car. phone: with the smaller pictures. eye: where the driver's eyes are.
 * place can also be a function that makes one in code for a renderer, such as the studio (studio.js).
 * moving: how many pixels to draw while the view moves, instead of the usual. extras: for the film.
 */
export function createStage(canvas, camera, { place: address, turn = 0, phone = false, eye = null, moving = MOVING, extras = {} }) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking for them holds up the page
  const film = createFilm(renderer, { count: SETTLE, before: (k, count) => place.sun?.aim(k, count), ...extras });
  const scene = new Scene();
  scene.environmentRotation.y = MathUtils.degToRad(turn);
  const stage = { scene, renderer, film, place: null, onFrame: null, onResize: null, add, focus, redraw, start, stop, resize, drawSettled };
  const pace = { step: 0, times: [], last: 0, first: 0, settled: false };
  let place = null;
  let car = null;
  let loop = 0;
  let changed = true;
  let moved = 0; // when the picture last changed

  /** The place, as soon as its pictures are here. */
  const made = typeof address === 'function' ? Promise.resolve(address(renderer)) : loadPlace(address, { phone }).then((files) => createPlace(renderer, files, { turn, phone }));
  stage.place = made.then((result) => {
    place = result;
    scene.add(place.scenery);
    scene.environment = place.light.texture;
    return place;
  });

  /** Puts the car in its place, and gets everything ready to be drawn. onProgress(share): how far that has got. */
  async function add(model, onProgress) {
    car = model;
    scene.add(car);
    const ready = film.prepare(scene, camera, scene, onProgress);
    await slowly(place.shading(car), createRest());
    await ready;
    reflect();
  }

  /** The driver sees the same in the inside mirror all the time, so that is drawn once. */
  function reflect() {
    if (eye) drawMirror(renderer, scene, car, eye);
  }

  /**
   * The lens. open: how wide, and sharp: at what distance it is sharp, both in metres. wide: how wide
   * it is for a picture that moves, if the film has defocus.
   */
  function focus(open, sharp, wide = 0) {
    film.open = place.lens.x = open;
    film.sharp = place.lens.y = sharp;
    film.wide = wide;
  }

  function frame(now) {
    loop = requestAnimationFrame(frame);
    if (stage.onFrame?.(now)) changed = true;
    if (changed) {
      draw(now);
      moved = now;
      return;
    }
    pace.last = 0;
    if (film.busy && now - moved > STILL) film.step(scene, camera);
  }

  function draw(now) {
    changed = false;
    place?.sun?.aim();
    place?.before?.(scene, camera, film.pixels);
    film.draw(scene, camera);
    film.restart();
    if (!pace.settled) keepPace(now);
  }

  /** Takes all the pictures at once, for a still. */
  function drawSettled() {
    place.sun?.aim();
    place.before?.(scene, camera, film.pixels);
    film.draw(scene, camera);
    film.restart();
    while (film.busy) film.step(scene, camera);
    film.restart();
  }

  /** Lowers the resolution until most frames are on time. If that doesn't help, it goes back up. */
  function keepPace(now) {
    if (pace.last) pace.times.push(now - pace.last);
    pace.last = now;
    if (pace.times.length < 40) return;
    const typical = pace.times.sort((a, b) => a - b)[30];
    pace.times = [];
    pace.last = 0;
    if (typical <= SLOW) {
      pace.settled = pace.step > 0;
      return;
    }
    pace.first ||= typical;
    if (pace.step < moving.length - 1) pace.step++;
    else {
      pace.settled = true;
      if (typical < pace.first * 0.85) return;
      pace.step = 0;
    }
    resize();
  }

  function redraw() {
    changed = true;
  }

  function start() {
    if (loop) return;
    changed = true;
    loop = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(loop);
    loop = pace.last = 0;
  }

  /** A new size empties the canvas, so it is drawn again at once instead of in the next frame. */
  function resize(width = canvas.clientWidth, height = canvas.clientHeight) {
    if (!width || !height) return;
    film.pixels = moving[pace.step];
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt((film.pixels * STANDING) / (width * height))));
    renderer.setSize(width, height, false);
    stage.onResize?.(width, height);
    if (loop) film.draw(scene, camera);
    redraw();
  }
  new ResizeObserver(() => resize()).observe(canvas);

  // A phone can take the graphics memory back while the page is in the background. Three.js
  // restores the car and the pictures by itself, but not what was worked out from them.
  canvas.addEventListener('webglcontextrestored', () => {
    if (!car) return;
    place.refresh();
    place.shade(car);
    scene.environment = place.light.texture;
    reflect();
    redraw();
  });

  return stage;
}
