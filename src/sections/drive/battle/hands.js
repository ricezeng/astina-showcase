// The robot in someone's hands, and the car when it flies. Keyboard and mouse: WASD to move, the
// mouse or the arrow keys to look, the left button or F to fire, the right button to aim, Shift to
// skate, Space to jump and to fly, and the wheel, Q and E or 1 to 3 for the weapons. Touch: a stick
// for the left thumb, and the right one looks and has the buttons. What they mean in the air is up
// to wings.js.

const GO = { KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, -1], KeyD: [0, 1] };
const LOOK = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const HOLD = { Space: 'jump', ShiftLeft: 'fast', ShiftRight: 'fast', KeyF: 'fire' };
const MOUSE = 0.0022; // radians for each pixel
const FINGER = 0.0052;
const REACH = 56; // pixels from where the thumb went down to a full run
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * onTurn(across, up): radians. once: what single keys and buttons do, by the key's code or the
 * button's data-robot. onWheel(step): 1 or -1. onUse(): something was pressed.
 */
export function createHands(root, { onTurn, once = {}, onWheel = () => {}, onUse = () => {} }) {
  const canvas = root.querySelector('.drive-canvas');
  const stick = root.querySelector('.robot-stick');
  const keys = new Set();
  const held = new Set(); // what buttons on the screen and the mouse hold down
  const tapped = new Set(); // what was pressed since the last frame, however briefly: a quick tap still counts
  const out = { ahead: 0, right: 0, fast: false, jump: false, fire: false, aim: false };
  const glide = { across: 0, up: 0 };
  let on = false;
  let thumb = null;
  let drag = null; // the finger, or the mouse without a lock, that turns the view

  function keydown(event) {
    if (!on || event.metaKey || event.ctrlKey || event.altKey) return;
    const { code } = event;
    if (GO[code] || LOOK[code] || HOLD[code]) {
      if (HOLD[code] && !event.repeat) tapped.add(HOLD[code]);
      keys.add(code);
      event.preventDefault();
    } else if (event.repeat || !once[code]) return;
    else once[code]();
    onUse();
  }
  const keyup = ({ code }) => keys.delete(code);

  // ---------------------------------------------------------------- mouse, and a finger on the picture
  const locked = () => document.pointerLockElement === canvas;
  /** Which mouse buttons are down: a second one pressed while the first is held only moves the pointer. */
  function buttons(event) {
    if (event.pointerType !== 'mouse') return;
    for (const [bit, name] of [[1, 'fire'], [2, 'aim']]) {
      if (!(event.buttons & bit)) held.delete(name);
      else if (!held.has(name)) {
        held.add(name);
        tapped.add(name);
      }
    }
  }
  function down(event) {
    if (!on) return;
    onUse();
    if (event.pointerType === 'mouse') {
      buttons(event);
      if (!locked()) lock();
    }
    if (locked() || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rate: event.pointerType === 'mouse' ? MOUSE : FINGER };
    try {
      event.target.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is locked, or gone already.
    }
  }
  function lock() {
    // Some browsers return a promise, and refuse when it is asked for too soon after Escape.
    Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
  }
  function move(event) {
    if (!on) return;
    buttons(event);
    if (locked()) onTurn(event.movementX * MOUSE, -event.movementY * MOUSE);
    else if (drag?.id === event.pointerId) {
      onTurn((event.clientX - drag.x) * drag.rate, -(event.clientY - drag.y) * drag.rate);
      Object.assign(drag, { x: event.clientX, y: event.clientY });
    }
  }
  function up(event) {
    buttons(event);
    if (drag?.id === event.pointerId) drag = null;
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, up);
  canvas.addEventListener('contextmenu', (event) => on && event.preventDefault());
  let rolled = 0; // a wheel that turns smoothly sends many small steps: one change for each notch or so
  canvas.addEventListener('wheel', (event) => {
    if (!on) return;
    event.preventDefault();
    rolled += event.deltaMode ? event.deltaY * 40 : event.deltaY;
    if (Math.abs(rolled) < 40) return;
    onWheel(Math.sign(rolled));
    rolled = 0;
    onUse();
  }, { passive: false });
  document.addEventListener('pointerlockchange', () => {
    if (locked()) return;
    held.delete('fire');
    held.delete('aim');
  });

  // ---------------------------------------------------------------- the left thumb
  const knob = stick?.querySelector('.robot-knob');
  stick?.addEventListener('pointerdown', (event) => {
    if (thumb || event.button > 0) return;
    const box = stick.getBoundingClientRect();
    thumb = { id: event.pointerId, x: event.clientX, y: event.clientY, right: 0, ahead: 0 };
    stick.setPointerCapture(event.pointerId);
    stick.classList.add('is-held');
    stick.style.setProperty('--x', `${event.clientX - box.left}px`);
    stick.style.setProperty('--y', `${event.clientY - box.top}px`);
    onUse();
  });
  stick?.addEventListener('pointermove', (event) => {
    if (event.pointerId !== thumb?.id) return;
    const [x, y] = [event.clientX - thumb.x, event.clientY - thumb.y];
    const far = Math.hypot(x, y);
    const share = Math.min(1, far / REACH) / (far || 1);
    Object.assign(thumb, { right: x * share, ahead: -y * share });
    knob.style.translate = `${thumb.right * REACH}px ${-thumb.ahead * REACH}px`;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stick?.addEventListener(type, (event) => event.pointerId === thumb?.id && letGo());
  function letGo() {
    thumb = null;
    stick?.classList.remove('is-held');
    if (knob) knob.style.translate = '';
  }

  // ---------------------------------------------------------------- the buttons for the right one
  for (const button of root.querySelectorAll('[data-robot]')) {
    const name = button.dataset.robot;
    let last = null;
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      button.classList.add('is-pressed');
      last = [event.clientX, event.clientY];
      held.add(name);
      tapped.add(name);
      once[name]?.();
      onUse();
    });
    // The thumb that fires can turn the view as well.
    button.addEventListener('pointermove', (event) => {
      if (!last) return;
      onTurn((event.clientX - last[0]) * FINGER, -(event.clientY - last[1]) * FINGER);
      last = [event.clientX, event.clientY];
    });
    const end = () => {
      last = null;
      held.delete(name);
      button.classList.remove('is-pressed');
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, end);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  /** What the hands want now. ahead and right: how fast to go which way, seen from the camera, -1 to 1. */
  function update(seconds) {
    let [ahead, right, across, turnUp] = [thumb?.ahead ?? 0, thumb?.right ?? 0, 0, 0];
    for (const code of keys) {
      if (GO[code]) [ahead, right] = [ahead + GO[code][0], right + GO[code][1]];
      if (LOOK[code]) [across, turnUp] = [across + LOOK[code][0], turnUp + LOOK[code][1]];
    }
    const length = Math.max(1, Math.hypot(ahead, right));
    const name = (what) => held.has(what) || tapped.has(what) || [...keys].some((code) => HOLD[code] === what);
    // The arrow keys turn it slowly at first, then faster.
    const share = 1 - Math.exp(-seconds * 7);
    glide.across += (clamp(across, -1, 1) * 2.3 - glide.across) * share;
    glide.up += (clamp(turnUp, -1, 1) * 1.1 - glide.up) * share;
    if (Math.abs(glide.across) + Math.abs(glide.up) > 0.002) onTurn(glide.across * seconds, glide.up * seconds);
    Object.assign(out, { ahead: ahead / length, right: right / length, fast: name('fast'), jump: name('jump'), fire: name('fire'), aim: name('aim') });
    tapped.clear();
    return out;
  }

  function release() {
    keys.clear();
    held.clear();
    tapped.clear();
    letGo();
    drag = null;
  }
  addEventListener('keyup', keyup);
  addEventListener('blur', release);
  root.addEventListener('keydown', keydown);

  /** Whether it is the robot that the hands move now. */
  function listen(now) {
    if (now === on) return;
    on = now;
    release();
    if (!on && locked()) document.exitPointerLock();
  }

  return { update, listen, keys, held, get on() { return on; } };
}
