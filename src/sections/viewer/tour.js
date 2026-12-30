import { MathUtils, Spherical, Vector3 } from 'three';
import { gsap } from '../../lib/motion.js';

// What a 3D view does by itself when it has opened, until someone touches it: the camera goes round the
// car or the engine once, or the driver looks round the cabin. Both end where they began, and come to
// rest there. Each returns its tween, for whoever takes over to stop.

const WAIT = 0.9; // seconds until it sets off: first the still goes over into the live picture
const ROUND = 32; // seconds once round
const RISE = 0.12; // radians that the camera is higher on the far side
const STEPS = 72; // places on the way round where it is worked out how far back the camera has to be
const FILL = 0.92; // of the picture's width that the thing may take on the way

/**
 * Once round what is in the box, with that in the middle of the picture, and further back where it looks
 * wider. target: what the camera looks at, which moves along. onUpdate: after each step.
 */
export function goRound(camera, target, box, onUpdate) {
  const start = target.clone();
  const middle = box.getCenter(new Vector3()).setY(start.y);
  const from = new Spherical().setFromVector3(camera.position.clone().sub(start));
  const corners = [box.min, box.max].flatMap(({ x }) => [box.min, box.max].flatMap(({ y }) => [box.min, box.max].map(({ z }) => new Vector3(x, y, z))));
  const half = Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const way = (turn, radius) => new Spherical(radius, from.phi - RISE * (0.5 - 0.5 * Math.cos(turn)), from.theta + turn);
  const aim = (turn) => start.clone().lerp(middle, MathUtils.smoothstep(Math.sin(turn / 2), 0, 0.55));
  /** How much of the picture's width it takes from there. */
  const wide = (turn, radius) => {
    const back = new Vector3().setFromSpherical(way(turn, 1));
    const right = new Vector3(back.z, 0, -back.x).normalize();
    const centre = aim(turn);
    return Math.max(...corners.map((corner) => corner.clone().sub(centre)).map((corner) => Math.abs(corner.dot(right)) / (radius - corner.dot(back)))) / half;
  };

  const needed = Array.from({ length: STEPS }, (_, i) => {
    let radius = from.radius;
    if (i) for (let pass = 0; pass < 6; pass++) radius *= Math.max(1, wide((i / STEPS) * 2 * Math.PI, radius) / FILL);
    return radius;
  });
  // Evened out, so that it doesn't start to go back all at once
  const reach = 8;
  const radii = needed.map((_, i) => {
    let [sum, share] = [0, 0];
    for (let k = -reach; k <= reach; k++) {
      const weight = 1 + Math.cos((Math.PI * k) / (reach + 1));
      sum += needed[(i + k + STEPS) % STEPS] * weight;
      share += weight;
    }
    return sum / share;
  });
  const first = radii[0] - from.radius;

  const progress = { turn: 0 };
  return gsap.to(progress, {
    turn: 2 * Math.PI,
    delay: WAIT,
    duration: ROUND,
    ease: 'sine.inOut',
    onUpdate() {
      const { turn } = progress;
      const at = (turn / (2 * Math.PI)) * STEPS;
      const i = Math.floor(at);
      const radius = MathUtils.lerp(radii[i % STEPS], radii[(i + 1) % STEPS], at - i) - first * Math.cos(turn / 2) ** 8; // it sets off from where it is
      target.copy(aim(turn));
      camera.position.setFromSpherical(way(turn, radius)).add(target);
      onUpdate();
    },
  });
}

/** From the seat: a look over to the other side of the cabin, then to the driver's own window, and back. side: 1 if the other side is on the left. */
export function lookRound(look, side, onUpdate) {
  const { yaw, pitch } = look;
  return gsap.timeline({ delay: WAIT, defaults: { ease: 'sine.inOut', onUpdate } })
    .to(look, { yaw: yaw + side * 0.85, pitch: pitch + 0.08, duration: 6 })
    .to(look, { yaw: yaw - side * 0.5, pitch: pitch + 0.1, duration: 8 })
    .to(look, { yaw, pitch, duration: 5 });
}
