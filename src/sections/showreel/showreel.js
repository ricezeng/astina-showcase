import { calm } from '../../lib/motion.js';
import { sweepWith } from '../../lib/sweep.js';
import { createHud } from './hud.js';

// Runs the film. On the page it follows the scrolling, forwards and back. One tap plays it from start
// to end over the whole window, with sound: the same picture then moves into a dialog, and follows a
// clock. The 3D scene and the sounds are only downloaded when they are about to be needed.

const AWAKE = 20000; // milliseconds that the picture stays alive after the last scroll. Then it comes to rest, and sharpens
const IDLE = 2600; // milliseconds without a touch before the player's buttons go away
const TUNING = 1500; // milliseconds that the player waits at most for its first sounds
const OPENING = 1200; // milliseconds that the opening of the page has to itself, once that has loaded
const SEEN = 0.01; // the film only runs while this much of the picture is in the window
const FAR = 14; // seconds: a jump further than this, from a link, doesn't run through what is in between
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));

export function startShowreel(root) {
  if (calm || navigator.connection?.saveData || !window.WebGL2RenderingContext) return;
  const find = (name) => root.querySelector(`.reel-${name}`);
  const [place, screen, canvas, status, progress, player, toggle, soundButton] = ['place', 'screen', 'canvas', 'status', 'progress', 'player', 'toggle', 'sound'].map(find);
  const words = [...root.querySelectorAll('.reel-shot')];
  const bars = [...progress.children];
  const { shots } = JSON.parse(root.dataset.film);
  const longs = shots.map(({ seconds }) => seconds);
  const starts = longs.map((_, i) => longs.slice(0, i).reduce((sum, long) => sum + long, 0));
  const length = starts.at(-1) + longs.at(-1);
  const hud = createHud(screen, longs);
  const sweep = sweepWith(screen); // the car is drawn as far as the film has loaded
  let scene = null;
  let loading = null;
  let near = false;
  let last = 0; // when the last frame was
  let shown = 0; // the moment of the film on the page, and the one that the scrolling asks for
  let wanted = 0;
  let touched = 0; // when that last changed
  let clock = 0; // the player's
  let paused = false;
  let waiting = false; // for the first sounds
  let sound = null;
  let held = null; // a moment that the film is kept at, only with ?edit
  root.classList.add('is-live');

  // ---------------------------------------------------------------- what moment it is

  /** How far the visitor has scrolled through the film, 0 to 1. */
  function scrolled() {
    const { top, height } = root.getBoundingClientRect();
    return clamp((parseFloat(getComputedStyle(place).top) - top) / (height - place.offsetHeight));
  }

  /** Called for each frame. moving: whether there is anything new to draw. */
  function time(now) {
    const dt = Math.min(100, now - (last || now)) / 1000;
    last = now;
    if (held !== null) return { t: held, dt, moving: true };
    if (player.open) {
      if (paused) return { t: clock, dt: 0, moving: false };
      if (waiting) return { t: clock, dt, moving: true };
      clock = Math.min(length, clock + dt);
      if (clock === length) player.classList.add('is-over');
      return { t: clock, dt, moving: true };
    }
    const next = scrolled() * length;
    if (Math.abs(next - wanted) > 0.002) touched = now;
    wanted = next;
    if (Math.abs(wanted - shown) > FAR) shown = wanted;
    shown += (wanted - shown) * (1 - Math.exp(-dt * 7));
    const covered = document.documentElement.classList.contains('is-locked'); // by a 3D view
    return { t: shown, dt, moving: !covered && now - touched < AWAKE };
  }

  /** The words and the line at the bottom. */
  function write(t) {
    words.forEach((element, i) => {
      const u = t - starts[i];
      element.classList.toggle('is-on', (!i || u > 0.5) && (i === words.length - 1 || u < longs[i] - 0.45));
      bars[i].style.setProperty('--done', clamp(u / longs[i]).toFixed(4));
    });
    progress.setAttribute('aria-valuenow', Math.round(t));
  }

  function onShow(picture) {
    write(picture.t);
    hud.draw({ ...picture, starts });
    sound?.update(picture, player.open && !paused);
  }

  // ---------------------------------------------------------------- the 3D scene

  function onProgress(share) {
    status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`;
    sweep.to(share);
  }

  function load() {
    loading ??= import('./scene.js')
      .then(({ createScene }) => createScene(root, canvas, { onProgress, time, onShow }))
      .then((ready) => {
        scene = ready;
        shown = wanted = scrolled() * length;
        touched = performance.now();
        sweep.done();
        root.classList.add('is-ready');
        if (near) scene.start();
        return scene.loadEngine();
      })
      .then(async () => {
        if (!new URLSearchParams(location.search).has('edit')) return;
        const { startEditing } = await import('./edit.js');
        startEditing({ root, canvas, scene, shots, starts, hold: (t) => (held = t) });
      })
      .catch((error) => {
        console.error(error);
        if (scene) return; // only the engine is missing
        if (player.open) player.close();
        root.classList.remove('is-live');
      });
    return loading;
  }

  // Several entries can come at once: the last one says how it is now
  const opened = new Promise((done) => {
    if (document.readyState === 'complete') done();
    else addEventListener('load', done, { once: true });
  }).then(() => new Promise((done) => setTimeout(done, OPENING)));
  opened.then(() => new IntersectionObserver((entries) => entries.at(-1).isIntersecting && load(), { rootMargin: '60% 0px' }).observe(root));
  new IntersectionObserver((entries) => {
    near = entries.at(-1).intersectionRatio >= SEEN;
    touched = performance.now();
    last = 0;
    if (near) scene?.start();
    else scene?.stop();
  }, { threshold: SEEN }).observe(screen);
  new ResizeObserver(hud.resized).observe(screen);
  addEventListener('scroll', () => !scene && near && write(scrolled() * length), { passive: true });
  write(0);

  // ---------------------------------------------------------------- the player

  let idle = 0;
  function stir() {
    player.classList.remove('is-idle');
    clearTimeout(idle);
    idle = setTimeout(() => player.classList.add('is-idle'), IDLE);
  }

  function pause(wish = !paused) {
    if (player.classList.contains('is-over')) {
      seek(0);
      wish = false;
    }
    paused = wish;
    player.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-label', paused ? toggle.dataset.resume : toggle.dataset.pause);
    if (paused) sound?.pause();
    else sound?.resume();
  }

  function seek(t) {
    clock = clamp(t, 0, length);
    player.classList.remove('is-over');
    sound?.jump(clock);
    if (paused && scene) scene.redraw(clock);
  }

  function open() {
    clock = 0;
    player.append(screen);
    player.classList.remove('is-over', 'is-idle');
    player.showModal();
    document.documentElement.classList.add('is-locked');
    // A browser only lets a page make sound from a tap on, so it starts here
    if (!sound && window.AudioContext) {
      const context = new AudioContext({ latencyHint: 'playback' });
      import('./sound.js').then(({ createFilmSound }) => {
        sound = createFilmSound(context, { shots, starts });
        sound.mute(player.classList.contains('is-silent'));
        if (player.open && !paused) sound.resume();
        return sound.first;
      }).catch(console.error).then(() => (waiting = false));
      waiting = true;
      setTimeout(() => (waiting = false), TUNING);
    }
    load();
    pause(false);
    stir();
    toggle.focus({ preventScroll: true });
  }

  /** The picture goes back into the page. */
  function shut() {
    if (screen.parentElement === place) return;
    place.append(screen);
    if (player.open) player.close();
    document.documentElement.classList.remove('is-locked');
    clearTimeout(idle);
    sound?.pause();
    shown = wanted = scrolled() * length;
    touched = performance.now();
    if (scene) scene.redraw(shown);
    find('play').focus({ preventScroll: true });
  }

  find('play').addEventListener('click', open);
  find('close').addEventListener('click', shut);
  player.addEventListener('close', shut);
  toggle.addEventListener('click', () => pause());
  find('explore')?.addEventListener('click', shut, { capture: true }); // ahead of the 3D view that it opens
  soundButton.addEventListener('click', () => {
    const silent = player.classList.toggle('is-silent');
    soundButton.setAttribute('aria-label', silent ? soundButton.dataset.on : soundButton.dataset.off);
    sound?.mute(silent);
  });
  for (const event of ['pointermove', 'pointerdown', 'keydown']) player.addEventListener(event, stir);
  screen.addEventListener('click', ({ target }) => player.open && !target.closest('button, .reel-progress, .stage-edit') && pause());
  document.addEventListener('visibilitychange', () => document.hidden && player.open && !paused && pause(true));
  player.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -5, ArrowRight: 5 }[event.key];
    if (step) seek(clock + step);
    else if (event.key === ' ' && !event.target.closest('button')) pause();
    else return;
    event.preventDefault();
  });

  // The line at the bottom: in the player it goes to that moment, on the page it scrolls there
  function momentAt(x) {
    const boxes = bars.map((bar) => bar.getBoundingClientRect());
    const i = Math.max(0, boxes.findLastIndex(({ left }) => x >= left));
    return starts[i] + clamp((x - boxes[i].left) / boxes[i].width) * longs[i];
  }
  progress.addEventListener('pointerdown', (event) => {
    if (!player.open) return;
    progress.setPointerCapture(event.pointerId);
    seek(momentAt(event.clientX));
  });
  progress.addEventListener('pointermove', (event) => progress.hasPointerCapture(event.pointerId) && seek(momentAt(event.clientX)));
  progress.addEventListener('click', (event) => {
    if (player.open) return;
    const { top, height } = root.getBoundingClientRect();
    const start = scrollY + top - parseFloat(getComputedStyle(place).top);
    scrollTo({ top: start + (momentAt(event.clientX) / length) * (height - place.offsetHeight) });
  });
}
