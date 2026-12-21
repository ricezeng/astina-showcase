import { MathUtils, Vector3 } from 'three';

const UP_DOWN = 1.35; // how far up or down you can look, in radians (about 77°)
const DRIFT = 220; // milliseconds for a flick to lose most of its speed
const FASTEST = 0.0025; // radians per millisecond, about 140° a second: a flick glides 30° at most

/**
 * Looking around from one spot, as in a 360° photo. Drag to turn your head: the
 * picture follows your finger. Two fingers or the mouse wheel zoom, through onZoom.
 * yaw 0 looks along +Z, and more yaw turns to the left. pitch is up and down.
 * perPixel() is the angle one pixel covers in the middle of the picture.
 */
export function createLook(element, { perPixel, onZoom, onStart, calm = false }) {
  const pointers = new Map();
  const speed = { yaw: 0, pitch: 0 };
  const recent = []; // [time, yaw, pitch] of the moves in the last tenth of a second
  let spread = 0;
  let changed = true;

  const look = {
    yaw: 0,
    pitch: 0,
    enabled: false,
    /** Applies the drift after a flick. Returns true if the view moved since last time. */
    update(milliseconds) {
      if (!pointers.size && (speed.yaw || speed.pitch)) {
        turnBy(speed.yaw * milliseconds, speed.pitch * milliseconds);
        const keep = Math.exp(-milliseconds / DRIFT);
        speed.yaw *= keep;
        speed.pitch *= keep;
        if (Math.hypot(speed.yaw, speed.pitch) < 2e-5) look.stop();
      }
      const moved = changed;
      changed = false;
      return moved;
    },
    turnBy,
    stop() {
      speed.yaw = speed.pitch = 0;
    },
    /** The yaw and pitch that face a direction, with the yaw the short way round from now. */
    angles(direction) {
      const way = direction.clone().normalize();
      const yaw = Math.atan2(way.x, way.z);
      return {
        yaw: look.yaw + MathUtils.euclideanModulo(yaw - look.yaw + Math.PI, Math.PI * 2) - Math.PI,
        pitch: MathUtils.clamp(Math.asin(way.y), -UP_DOWN, UP_DOWN),
      };
    },
    face(direction) {
      Object.assign(look, look.angles(direction));
      look.stop();
      changed = true;
    },
    direction(target = new Vector3()) {
      const across = Math.cos(look.pitch);
      return target.set(Math.sin(look.yaw) * across, Math.sin(look.pitch), Math.cos(look.yaw) * across);
    },
  };

  function turnBy(yaw, pitch) {
    look.yaw += yaw;
    look.pitch = MathUtils.clamp(look.pitch + pitch, -UP_DOWN, UP_DOWN);
    changed = true;
  }

  const distance = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };

  element.addEventListener('pointerdown', (event) => {
    if (!look.enabled || event.button > 0) return;
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // The pointer may already be gone, as with a drag passed on from a pin.
    }
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    spread = pointers.size === 2 ? distance() : 0;
    recent.length = 0;
    look.stop();
    onStart?.();
  });

  element.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!look.enabled || !last) return;
    const now = [event.clientX, event.clientY];
    pointers.set(event.pointerId, now);
    if (pointers.size === 2) {
      const next = distance();
      if (spread && next) onZoom(spread / next);
      spread = next;
      return;
    }
    const step = perPixel();
    // Looking up or down, a turn sweeps less of the picture, so it takes a little more.
    const yaw = ((now[0] - last[0]) * step) / Math.max(0.3, Math.cos(look.pitch));
    const pitch = (now[1] - last[1]) * step;
    turnBy(yaw, pitch);
    recent.push([event.timeStamp, yaw, pitch]);
    while (event.timeStamp - recent[0][0] > 100) recent.shift();
  });

  /** A flick: the speed over the last moves, so a burst of quick events can't send the view spinning. */
  const release = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    spread = 0;
    const still = !recent.length || event.timeStamp - recent.at(-1)[0] > 80; // a finger that rests before letting go
    if (calm || pointers.size || still || recent.length < 2 || event.type !== 'pointerup') {
      look.stop();
      recent.length = 0;
      return;
    }
    const time = Math.max(24, recent.at(-1)[0] - recent[0][0]);
    const sum = (k) => recent.slice(1).reduce((total, move) => total + move[k], 0) / time;
    speed.yaw = MathUtils.clamp(sum(1), -FASTEST, FASTEST);
    speed.pitch = MathUtils.clamp(sum(2), -FASTEST, FASTEST) * 0.5;
    recent.length = 0;
  };
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  element.addEventListener('lostpointercapture', release);

  element.addEventListener(
    'wheel',
    (event) => {
      if (!look.enabled) return;
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 16 : 1;
      onZoom(Math.exp(MathUtils.clamp(event.deltaY * lines, -120, 120) * 0.0015));
    },
    { passive: false },
  );

  return look;
}
