// Keyboard: arrows or WASD, Space for the handbrake, E and Q or 1 to 5 for the gears, X for the
// clutch, Shift for the boost, C camera, M sound, R back on the road, G garage, N map, T robot, and
// in the battle V for the wings.
// Touch: slide sideways anywhere on the left half to steer; pedals, gears and boost have buttons.

const HELD_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyX', 'ShiftLeft', 'ShiftRight']);
const toward = (value, target, most) => value + Math.min(most, Math.max(-most, target - value));

export function createControls(root, { onCamera, onMute, onReset, onGarage, onMap = () => {}, onTransform, onWings = () => {}, onShift, onSelect, onUse }) {
  const keys = new Set();
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: false, clutch: false, boost: false };
  const touch = { steer: null, gas: false, brake: false, clutch: false, boost: false };
  const once = { KeyC: onCamera, KeyM: onMute, KeyR: () => onReset(), KeyG: onGarage, KeyN: onMap, KeyT: onTransform, KeyV: onWings, KeyE: () => onShift(1), KeyQ: () => onShift(-1) };
  for (let gear = 1; gear <= 8; gear++) once[`Digit${gear}`] = () => onSelect(gear);
  const wheel = root.querySelector('.drive-steer');
  const knob = root.querySelector('.drive-knob');
  const pedals = [...root.querySelectorAll('[data-hold]')];

  function keydown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.('.drive-garage') && event.code !== 'KeyG') return; // there the keys choose
    if (HELD_KEYS.has(event.code)) {
      keys.add(event.code);
      event.preventDefault(); // no scrolling, and Space doesn't press a focused button
    } else if (event.repeat || !once[event.code]) return;
    else once[event.code]();
    onUse();
  }
  const keyup = (event) => keys.delete(event.code);

  // Steering: the finger's sideways distance from where it first touched.
  function steerStart(event) {
    if (touch.steer || event.button > 0) return;
    touch.steer = { id: event.pointerId, from: event.clientX, value: 0 };
    wheel.setPointerCapture(event.pointerId);
    wheel.classList.add('is-held');
    knob.style.setProperty('--from', `${event.clientX - wheel.getBoundingClientRect().left}px`);
    onUse();
  }
  function steerMove(event) {
    if (event.pointerId !== touch.steer?.id) return;
    const reach = Math.min(90, innerWidth * 0.12);
    touch.steer.value = Math.max(-1, Math.min(1, (event.clientX - touch.steer.from) / reach));
    knob.style.setProperty('--steer', touch.steer.value);
  }
  function steerEnd(event) {
    if (event.pointerId !== touch.steer?.id) return;
    touch.steer = null;
    wheel.classList.remove('is-held');
    knob.style.setProperty('--steer', 0);
  }
  wheel.addEventListener('pointerdown', steerStart);
  wheel.addEventListener('pointermove', steerMove);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) wheel.addEventListener(type, steerEnd);

  for (const pedal of pedals) {
    const name = pedal.dataset.hold;
    const press = (down) => (event) => {
      if (down) {
        pedal.setPointerCapture(event.pointerId);
        onUse();
      }
      touch[name] = down;
      pedal.classList.toggle('is-pressed', down);
    };
    pedal.addEventListener('pointerdown', press(true));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) pedal.addEventListener(type, press(false));
    pedal.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press on a phone
  }
  for (const paddle of root.querySelectorAll('[data-shift]')) {
    paddle.addEventListener('pointerdown', () => {
      onShift(Number(paddle.dataset.shift));
      onUse();
    });
  }

  /** The driver's input now, eased as feet and hands would: steer -1 (left) to 1 (right). */
  function update(seconds) {
    const held = (...codes) => codes.some((code) => keys.has(code));
    const gas = held('ArrowUp', 'KeyW') || touch.gas;
    const brake = held('ArrowDown', 'KeyS') || touch.brake;
    input.throttle = toward(input.throttle, gas ? 1 : 0, seconds * (gas ? 6 : 10));
    input.brake = toward(input.brake, brake ? 1 : 0, seconds * 10);
    input.handbrake = held('Space');
    input.clutch = held('KeyX') || touch.clutch;
    input.boost = held('ShiftLeft', 'ShiftRight') || touch.boost;
    if (touch.steer) input.steer = touch.steer.value;
    else {
      const target = (held('ArrowRight', 'KeyD') ? 1 : 0) - (held('ArrowLeft', 'KeyA') ? 1 : 0);
      const back = !target || Math.sign(target) !== Math.sign(input.steer);
      input.steer = toward(input.steer, target, seconds * (back ? 7 : 3.2));
    }
    return input;
  }

  /** Lets go of everything: when the window loses focus a key can be let go of unseen. */
  function release() {
    keys.clear();
    touch.gas = touch.brake = touch.clutch = touch.boost = false;
    touch.steer = null;
    wheel.classList.remove('is-held');
    knob.style.setProperty('--steer', 0);
    for (const pedal of pedals) pedal.classList.remove('is-pressed');
  }

  function listen(on) {
    const method = on ? 'addEventListener' : 'removeEventListener';
    root[method]('keydown', keydown);
    root[method]('keyup', keyup);
    window[method]('blur', release);
    if (!on) release();
  }

  return { update, listen, release };
}
