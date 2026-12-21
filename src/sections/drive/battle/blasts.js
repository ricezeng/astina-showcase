import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';

// Explosions: a flash, a ball of fire, smoke, sparks, and pieces of metal that fly, bounce and come
// to rest. And wrecks that go on burning. The fire, smoke and sparks are puffs: see puffs.js.

const GRAVITY = 18;
const any = (most) => (Math.random() - 0.5) * 2 * most;
const between = (low, high) => low + Math.random() * (high - low);

/** dust: the puffs. plan: the city, for the ground. metal: a tile of worn metal for the pieces. */
export function createBlasts(dust, plan, { metal, phone = false }) {
  const most = phone ? 60 : 140;
  const material = new MeshStandardMaterial({ color: '#5a524b', map: metal, metalness: 0.7, roughness: 0.5 });
  const pieces = new InstancedMesh(new BoxGeometry(1, 1, 1), material, most);
  pieces.instanceMatrix.setUsage(DynamicDrawUsage);
  pieces.count = 0;
  pieces.frustumCulled = false;
  pieces.visible = false;
  const list = Array.from({ length: most }, () => ({ live: false, at: new Vector3(), speed: new Vector3(), axis: new Vector3(), size: new Vector3(), angle: 0, spin: 0, age: 0, life: 0, hot: 0, trail: 0, resting: false }));
  const fires = [];
  const [at, speed, spot] = [new Vector3(), new Vector3(), new Vector3()];
  const [matrix, turn] = [new Matrix4(), new Quaternion()];
  let next = 0;

  /** size: 0.3 for a small machine, 1 for a walker, 2 for something big. */
  function explode(where, size = 1) {
    at.copy(where);
    const big = Math.sqrt(size);
    // A flash, then a ball of fire that rolls up out of itself, then smoke.
    dust.add({ at, speed: speed.set(0, 0, 0), life: 0.16, size: 4.2 * big, grow: 3, colour: [10, 6.4, 3.2], solid: 1, glow: 1, drag: 0, lift: 0 });
    dust.add({ at, speed, life: 0.3, size: 2.6 * big, grow: 2.2, colour: [6, 3.2, 1.2], solid: 1, glow: 1, drag: 0, lift: 2 });
    for (let i = 0; i < 9 + 12 * size; i++) {
      speed.set(any(1), any(0.7) + 0.35, any(1)).normalize().multiplyScalar(between(1.5, 7) * big);
      spot.copy(at).addScaledVector(speed, 0.1);
      const hot = between(0.7, 1.2);
      dust.add({ at: spot, speed, life: between(0.4, 1), size: between(1.1, 2.1) * big, grow: 1.6, colour: [3.6 * hot, 1.45 * hot, 0.4 * hot], solid: 0.9, glow: 1, drag: 3.2, lift: 3.5 });
    }
    for (let i = 0; i < 8 + 10 * size; i++) {
      speed.set(any(1), between(0.25, 1.1), any(1)).normalize().multiplyScalar(between(1, 3.6) * big);
      spot.copy(at).addScaledVector(speed, 0.25);
      const shade = between(0.045, 0.09);
      dust.add({ at: spot, speed, life: between(2.6, 4.4), size: between(1.3, 2) * big, grow: 1.2, colour: [shade, shade * 0.93, shade * 0.86], solid: 0.55, drag: 1.5, lift: 1.6 });
    }
    for (let i = 0; i < 14 + 26 * size; i++) spark(at, 11 * big);
    for (let i = 0; i < Math.round(5 + 9 * size); i++) fling(at, size);
  }

  function spark(where, fast) {
    const angle = Math.random() * 6.28;
    speed.set(Math.cos(angle) * fast * Math.random(), (0.2 + Math.random()) * fast * 0.85, Math.sin(angle) * fast * Math.random());
    dust.add({ at: where, speed, life: between(0.4, 1.1), size: 0.07, grow: 0, colour: [1.6, 0.85, 0.35], solid: 1, glow: 1, drag: 0.5, lift: -GRAVITY });
  }

  /** A piece of metal thrown out. */
  function fling(where, size) {
    const piece = list[next];
    next = (next + 1) % most;
    const fast = between(5, 15) * Math.sqrt(size);
    piece.at.copy(where).add(spot.set(any(0.5), any(0.3), any(0.5)));
    piece.speed.set(any(1), between(0.4, 1.3), any(1)).normalize().multiplyScalar(fast);
    piece.axis.set(any(1), any(1), any(1)).normalize();
    piece.size.set(between(0.1, 0.45), between(0.05, 0.25), between(0.12, 0.6)).multiplyScalar(Math.min(1.4, 0.6 + size * 0.5));
    Object.assign(piece, { live: true, angle: Math.random() * 6.28, spin: between(4, 14), age: 0, life: between(7, 11), hot: Math.random() < 0.35 ? between(1, 2.2) : 0, trail: 0, resting: false });
  }

  /** A little smoke from something damaged. */
  function smoke(where) {
    const shade = between(0.06, 0.1);
    dust.add({ at: where, speed: speed.set(any(0.4), between(1, 2), any(0.4)), life: between(1.4, 2.2), size: 0.5, grow: 1.3, colour: [shade, shade * 0.95, shade * 0.9], solid: 0.35, drag: 1, lift: 0.8 });
  }

  /** Something that burns where it is, for this many seconds. */
  function burn(where, seconds, size = 1) {
    fires.push({ x: where.x, y: where.y, z: where.z, left: seconds, long: seconds, size, smoke: 0, flame: 0 });
  }

  function update(seconds) {
    let shown = 0;
    for (const piece of list) {
      if (!piece.live) continue;
      piece.age += seconds;
      if (piece.age > piece.life) {
        piece.live = false;
        continue;
      }
      if (!piece.resting) {
        piece.speed.y -= GRAVITY * seconds;
        piece.at.addScaledVector(piece.speed, seconds);
        piece.angle += piece.spin * seconds;
        const floor = plan.floorAt(piece.at.x, piece.at.z, piece.at.y + 0.5) + piece.size.y * 0.5;
        if (piece.at.y < floor) {
          piece.at.y = floor;
          piece.speed.y = Math.abs(piece.speed.y) * 0.32;
          piece.speed.x *= 0.55;
          piece.speed.z *= 0.55;
          piece.spin *= 0.5;
          if (piece.speed.lengthSq() < 1.2) piece.resting = true;
        }
      }
      // Burning pieces trail fire for a moment, then smoke: a puff each fifth of a metre, so that
      // they join up, or now and then once it lies still.
      if (piece.hot > 0) {
        piece.hot -= seconds;
        piece.trail += piece.resting ? seconds * 3 : piece.speed.length() * seconds;
        if (piece.trail > 0.2) {
          piece.trail = 0;
          const flame = piece.hot > 0.7;
          dust.add({ at: piece.at, speed: spot.set(0, 0.6, 0), life: flame ? between(0.3, 0.45) : between(1.2, 1.8), size: flame ? 0.7 : 0.65, grow: flame ? 1.2 : 1.8, colour: flame ? [2.8, 1.1, 0.3] : [0.08, 0.075, 0.07], solid: flame ? 0.75 : 0.28, glow: flame ? 1 : 0, drag: 2, lift: 0.8 });
        }
      }
      const sink = Math.max(0, piece.age - (piece.life - 1.5)) * 0.25; // into the ground at the end
      turn.setFromAxisAngle(piece.axis, piece.angle);
      matrix.compose(spot.copy(piece.at).setY(piece.at.y - sink), turn, piece.size);
      pieces.setMatrixAt(shown++, matrix);
    }
    pieces.count = shown;
    pieces.visible = shown > 0;
    if (shown) pieces.instanceMatrix.needsUpdate = true;

    for (let i = fires.length - 1; i >= 0; i--) {
      const fire = fires[i];
      fire.left -= seconds;
      if (fire.left <= 0) {
        fires.splice(i, 1);
        continue;
      }
      const strength = Math.min(1, fire.left / 4) * Math.min(1, (fire.long - fire.left) / 0.3 + 0.2);
      fire.smoke -= seconds;
      fire.flame -= seconds;
      if (fire.smoke < 0) {
        fire.smoke = 0.08 / strength;
        const shade = between(0.035, 0.07);
        dust.add({ at: spot.set(fire.x + any(0.6 * fire.size), fire.y + 0.6, fire.z + any(0.6 * fire.size)), speed: speed.set(any(0.5), between(1.8, 3), any(0.5)), life: between(3.4, 5), size: 1.1 * fire.size, grow: 1.15, colour: [shade, shade * 0.95, shade * 0.9], solid: 0.5 * strength, drag: 0.8, lift: 1 });
      }
      if (fire.flame < 0) {
        fire.flame = 0.045;
        dust.add({ at: spot.set(fire.x + any(0.7 * fire.size), fire.y + Math.random() * 0.6, fire.z + any(0.7 * fire.size)), speed: speed.set(any(0.4), between(1, 2.4), any(0.4)), life: between(0.35, 0.7), size: between(0.6, 1.1) * fire.size * Math.max(0.3, strength), grow: 0.7, colour: [3, 1.2, 0.32], solid: 0.85, glow: 1, drag: 1.5, lift: 2.8 });
        if (Math.random() < 0.2) spark(spot, 4);
      }
    }
  }

  /** Nothing burning or flying any more. */
  function clear() {
    for (const piece of list) piece.live = false;
    fires.length = 0;
    pieces.count = 0;
    pieces.visible = false;
  }

  return { pieces, explode, spark, smoke, burn, update, clear };
}
