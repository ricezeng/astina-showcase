// What the car drives on, as the handling sees it. Each kind of ground offers:
//   at(x, z, out)   height y, slopes slopeX and slopeZ, grip (1 is dry asphalt), and what the sounds
//                   need: s, d and kind. Null where there is nothing.
//   start(s, out)   a place to begin: x, y, z and heading.
//   keep(state, dt) takes the car out of walls, and sets state.scrape and state.knock.

const HALF_CAR = 0.9; // from the middle of the car to its side, mirrors included
const REACH = 30; // metres from the road within which it is looked for
const LANE = 0.5; // of half the road: the middle of the left lane
const VERGE = 0.72; // grip on grass and gravel

const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * Takes the car out of a wall. (nx, nz) points into the wall, over is how deep the car is in it.
 * It loses speed as it scrapes along, and its nose is turned to run beside the wall.
 */
export function against(state, nx, nz, over, dt) {
  state.x -= nx * over;
  state.z -= nz * over;
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  let wx = sin * state.vx + cos * state.vy;
  let wz = cos * state.vx - sin * state.vy;
  const into = wx * nx + wz * nz;
  if (into > 0) {
    wx -= nx * into * 1.15;
    wz -= nz * into * 1.15;
    const along = wz * nx - wx * nz;
    const kept = Math.max(0, Math.abs(along) - into * 0.35 - 2.5 * dt) / (Math.abs(along) || 1);
    wx *= kept;
    wz *= kept;
    state.knock = Math.max(state.knock, into);
  }
  state.scrape = Math.hypot(wx, wz);
  state.vx = sin * wx + cos * wz;
  state.vy = cos * wx - sin * wz;
  // Along the wall, whichever way is nearer to where the car points.
  const wall = Math.atan2(nz, -nx);
  const facing = wall + (Math.cos(state.heading - wall) < 0 ? Math.PI : 0);
  const turn = angleTo(state.heading, facing);
  const away = Math.sin(state.heading) * nx + Math.cos(state.heading) * nz < 0;
  if (away !== state.vx < 0) return; // already on its way out
  state.heading += turn * (1 - Math.exp(-dt * Math.min(8, Math.abs(state.vx) * 0.6)));
  state.yawRate *= Math.exp(-dt * 10);
}

/**
 * The road and its verges. road: from createRoad(). edges(s): how far the barriers or the end of
 * the verge are to the left and right of the road's centre line at s, as [left, right] in metres.
 */
export function roadGround(road, edges) {
  const near = {};
  return {
    at(x, z, out) {
      if (!road.nearest(x, z, REACH, near)) return null;
      const { s, d, kind, y, grade, tx, tz } = near;
      const verge = Math.abs(d) > road.half - 0.4;
      return Object.assign(out, { s, d, kind, y, slopeX: grade * tx, slopeZ: grade * tz, grip: verge ? VERGE : 1 });
    },
    start(s, out) {
      const lane = road.half * LANE;
      road.at(((s % road.length) + road.length) % road.length, near);
      const { tx, tz } = near;
      return Object.assign(out, { x: near.x + tz * lane, y: near.y, z: near.z - tx * lane, heading: Math.atan2(tx, tz), s: near.s, d: lane, kind: near.kind, slopeX: near.grade * tx, slopeZ: near.grade * tz });
    },
    keep(state, dt) {
      state.scrape = 0;
      if (!road.nearest(state.x, state.z, REACH, near)) return;
      const [left, right] = edges(near.s);
      const { d, tx, tz } = near;
      const over = d > left - HALF_CAR ? d - left + HALF_CAR : d < HALF_CAR - right ? d + right - HALF_CAR : 0;
      Object.assign(state, { s: near.s, d: d - over, kind: near.kind });
      const side = Math.sign(over);
      if (over) against(state, tz * side, -tx * side, Math.abs(over), dt);
    },
  };
}

/** The battlefield as the car drives on it. plan: see battle/plan.js. */
export function openGround(plan) {
  const E = 1.4;
  const spot = { x: 0, y: 0, z: 0 };
  return {
    at(x, z, out) {
      const { ground } = plan;
      const loose = plan.road(x, z, near).edge > 0.5;
      return Object.assign(out, {
        s: 0, d: 0, kind: 2, y: ground(x, z), grip: loose ? 0.82 : 0.95,
        slopeX: (ground(x + E, z) - ground(x - E, z)) / (2 * E), slopeZ: (ground(x, z + E) - ground(x, z - E)) / (2 * E),
      });
    },
    start: (s, out) => Object.assign(out, { ...plan.start, y: plan.ground(plan.start.x, plan.start.z), s: 0, d: 0, kind: 2, slopeX: 0, slopeZ: 0 }),
    keep(state, dt) {
      state.scrape = 0;
      const [sin, cos] = [Math.sin(state.heading), Math.cos(state.heading)];
      for (const end of [1.25, -1.25]) { // the front and the back half of the car, each as something round
        const [x, z] = [state.x + sin * end, state.z + cos * end];
        Object.assign(spot, { x, y: state.y - 0.9, z });
        const hit = plan.keepOut(spot, 0.95, 1.4);
        if (hit) against(state, -hit.x, -hit.z, Math.hypot(spot.x - x, spot.z - z), dt);
      }
    },
  };
}
const near = {};

/** Ground that can be swapped for another under the car. */
export function swappable(first) {
  let now = first;
  return { at: (...a) => now.at(...a), start: (...a) => now.start(...a), keep: (...a) => now.keep(...a), use: (next) => (now = next) };
}
