import { Vector3 } from 'three';
import { SPARK, STROKES, strokeOf } from './engine.js';

// Turning the engine by hand, cut open: a chart of the four strokes in each cylinder over the two
// turns of the crankshaft they take, with a line where it is now, which can be dragged; buttons to
// turn it on a stroke or back, and to let the show stand's motor turn it; and a numbered tag over
// each cylinder, in the colour of its stroke, to pick which one the words under the chart follow.
// Running, the chart only follows it.

const TURN = 4 * Math.PI; // the four strokes take two turns of the crankshaft
const DEGREES = 720;
const NUDGE = 5; // degrees an arrow key turns it

/**
 * root: the stage, with the panel (.engine-hand) and a place for the tags (.hand-tags). engine:
 * from createEngine(). redraw: asks for a new picture.
 */
export function createHand(root, engine, { redraw }) {
  const panel = root.querySelector('.engine-hand');
  if (!panel) return null;
  const chart = panel.querySelector('.hand-chart');
  const rows = panel.querySelector('.hand-rows');
  const readout = panel.querySelector('.hand-angle');
  const now = panel.querySelector('.hand-now');
  const about = panel.querySelector('.hand-about');
  const text = panel.querySelector('.hand-text');
  const [back, motor, on] = ['back', 'motor', 'on'].map((name) => panel.querySelector(`[data-hand="${name}"]`));
  const tagPlace = root.querySelector('.hand-tags');
  // The tags keep below the buttons along the top: on a low screen the cylinders come up close to them
  const buttons = root.querySelector('.engine-controls');
  let below = 0;
  const measure = () => {
    below = buttons ? buttons.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 18 : 0;
  };
  if (buttons) {
    const watch = new ResizeObserver(measure);
    watch.observe(buttons);
    watch.observe(root);
  }
  const words = JSON.parse(panel.dataset.strokes); // { intake: { name, text }, ... }
  const cylinderWord = panel.dataset.cylinder;
  const spot = new Vector3();
  let cylinders = [];
  let names = []; // the stroke's name at the end of each row
  let tags = [];
  let followed = 0; // the cylinder the words follow
  let drawn = {}; // what the panel shows, so that it is only changed when that changes
  let dragging = null;

  /** The rows of the chart and the tags, once the engine has been cut open and its cylinders are known. */
  function build() {
    cylinders = engine.cylinders;
    rows.replaceChildren(...cylinders.map((cylinder, i) => {
      const row = element('div', 'hand-row');
      row.dataset.cylinder = i;
      const number = element('span', 'hand-number', String(i + 1));
      const track = element('span', 'hand-track');
      // Its strokes from when it fires, each half a turn, round from the end to the start
      const start = degrees(cylinder.fires);
      STROKES.forEach((stroke, k) => {
        const from = (start + 180 * k) % DEGREES;
        for (const [left, width] of from + 180 > DEGREES ? [[from, DEGREES - from], [0, from + 180 - DEGREES]] : [[from, 180]]) {
          const piece = element('span', 'hand-piece');
          piece.dataset.stroke = stroke;
          piece.style.left = `${(left / DEGREES) * 100}%`;
          piece.style.width = `${(width / DEGREES) * 100}%`;
          track.append(piece);
        }
      });
      const spark = element('span', 'hand-spark');
      spark.style.left = `${((((start - degrees(SPARK)) % DEGREES) + DEGREES) % DEGREES / DEGREES) * 100}%`;
      track.append(spark, element('span', 'hand-tick'));
      const name = element('span', 'hand-name');
      row.append(number, track, name);
      return row;
    }));
    names = [...rows.querySelectorAll('.hand-name')];
    tags = cylinders.map((_, i) => {
      const tag = element('button', 'hand-tag', String(i + 1));
      tag.type = 'button';
      tag.tabIndex = -1;
      tag.dataset.cylinder = i;
      return tag;
    });
    tagPlace?.replaceChildren(...tags);
    drawn = {};
  }

  /** Follows cylinder i in the words under the chart. */
  function follow(i) {
    followed = i;
    drawn.followed = null;
    update();
  }

  /** Turns it by hand to an angle, in radians. */
  function turn(to) {
    if (engine.turnTo(to)) {
      redraw();
      update({ told: true });
    }
  }

  /** Turns it on a stroke, or back. */
  function step(way) {
    if (engine.step(way)) redraw();
  }

  /** The angle the chart is at, at a pointer's place across it. */
  function angleAt(event) {
    const track = rows.querySelector('.hand-track');
    const { left, width } = track.getBoundingClientRect();
    return Math.min(0.9999, Math.max(0, (event.clientX - left) / width)) * TURN;
  }

  chart.addEventListener('pointerdown', (event) => {
    const row = event.target.closest('.hand-row');
    if (row && !event.target.closest('.hand-track')) return follow(Number(row.dataset.cylinder)); // its number or name
    if (!engine.turnable || !event.isPrimary) return;
    event.preventDefault();
    chart.setPointerCapture(event.pointerId);
    dragging = event.pointerId;
    chart.focus({ preventScroll: true });
    turn(angleAt(event));
  });
  chart.addEventListener('pointermove', (event) => event.pointerId === dragging && turn(angleAt(event)));
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) chart.addEventListener(end, () => (dragging = null));
  chart.addEventListener('keydown', (event) => {
    const { key } = event;
    if (/^[1-9]$/.test(key) && Number(key) <= cylinders.length) follow(Number(key) - 1);
    else if (!engine.turnable) return;
    else if (key === 'ArrowLeft' || key === 'ArrowDown') turn(engine.angle - (NUDGE * Math.PI) / 180);
    else if (key === 'ArrowRight' || key === 'ArrowUp') turn(engine.angle + (NUDGE * Math.PI) / 180);
    else if (key === 'PageDown') step(-1);
    else if (key === 'PageUp') step(1);
    else if (key === 'Home') turn(0);
    else if (key === 'End') turn(TURN - (NUDGE * Math.PI) / 180);
    else return;
    event.preventDefault();
    event.stopPropagation(); // the arrows would turn the view as well
  });
  back.addEventListener('click', () => step(-1));
  on.addEventListener('click', () => step(1));
  motor.addEventListener('click', () => {
    engine.motor = !engine.motor;
    redraw();
    update();
  });
  tagPlace?.addEventListener('click', (event) => {
    const tag = event.target.closest('.hand-tag');
    if (tag) follow(Number(tag.dataset.cylinder));
  });

  /**
   * Shows where it is now: on the chart, in the words and on the tags. told: the angle changed by
   * hand, so a screen reader hears it; while it turns by itself it isn't told every frame.
   */
  function update({ told = false } = {}) {
    if (!cylinders.length) {
      if (!engine.cylinders.length) return;
      build();
    }
    const angle = engine.angle;
    const turnable = engine.turnable;
    const strokes = cylinders.map((cylinder) => strokeOf(angle, cylinder.fires).stroke);
    const degree = Math.round(degrees(angle)) % DEGREES;
    chart.style.setProperty('--at', String(angle / TURN));
    if (degree !== drawn.degree) readout.textContent = `${degree}°`;
    const key = strokes.join();
    if (key !== drawn.strokes) {
      strokes.forEach((stroke, i) => {
        names[i].textContent = words[stroke].name;
        names[i].dataset.stroke = stroke;
        tags[i].dataset.stroke = stroke;
      });
    }
    if (key !== drawn.strokes || followed !== drawn.followed) {
      const stroke = strokes[followed];
      now.textContent = `${cylinderWord} ${followed + 1} · ${words[stroke].name}`;
      about.textContent = words[stroke].text;
      rows.querySelectorAll('.hand-row').forEach((row, i) => row.classList.toggle('is-followed', i === followed));
      tags.forEach((tag, i) => tag.classList.toggle('is-followed', i === followed));
    }
    // Moving by itself, a screen reader is only told once it stops, or when it is turned by hand
    const still = !engine.motor && engine.state === 'off';
    if (still !== drawn.still) text.setAttribute('aria-live', still ? 'polite' : 'off');
    if (told || (still && `${degree}${key}` !== drawn.told)) {
      chart.setAttribute('aria-valuenow', String(degree));
      chart.setAttribute('aria-valuetext', `${degree}°. ${strokes.map((stroke, i) => `${cylinderWord} ${i + 1}: ${words[stroke].name}`).join(', ')}`);
      drawn.told = `${degree}${key}`;
    }
    if (turnable !== drawn.turnable || engine.motor !== drawn.motor) {
      panel.classList.toggle('is-running', !turnable); // running, or not yet still
      chart.setAttribute('aria-disabled', String(!turnable));
      back.disabled = on.disabled = motor.disabled = !turnable;
      motor.setAttribute('aria-pressed', String(engine.motor));
    }
    Object.assign(drawn, { degree, strokes: key, followed, turnable, motor: engine.motor, still });
  }

  /** Puts each tag over its cylinder, as the camera sees it. */
  function place(camera, width, height) {
    cylinders.forEach((cylinder, i) => {
      spot.copy(cylinder.tag).applyMatrix4(cylinder.part.matrixWorld).project(camera);
      tags[i].classList.toggle('is-hidden', spot.z > 1 || Math.abs(spot.x) > 1.05 || Math.abs(spot.y) > 1.05);
      tags[i].style.transform = `translate(${((spot.x + 1) / 2) * width}px, ${Math.max(((1 - spot.y) / 2) * height, below)}px)`;
    });
  }

  return {
    /** Each frame, cut open. */
    update(camera, width, height) {
      update();
      if (cylinders.length) place(camera, width, height);
    },
  };
}

const degrees = (radians) => (((radians * 180) / Math.PI) % DEGREES + DEGREES) % DEGREES;

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
