// What the car drives on, as the handling sees it. Each kind of ground offers:
//   at(x, z, out, y)  height y, slopes slopeX and slopeZ, grip (1 is dry asphalt), and what the
//                     sounds need: s, d and kind. Null where there is nothing. y: where the car is now.
//   start(where, out) a place to begin: x, y, z and heading.
//   keep(state, dt)   takes the car out of walls, and sets state.scrape and state.knock.

import { BRIDGE, BUSH, MAP } from '../../three/world/network.js';
import { FOOTPATH, GROUND, KERB } from '../../three/world/land.js';
import { onGrid } from '../../three/world/tile.js';

const HALF_CAR = 0.92; // the car as two round halves, front and back: how wide each is, mirrors included
const ENDS = [1.25, -1.25]; // where their middles are, along the car
const TALL = 1.4; // how tall the car is
const CORNERS = [[2.1, 0.85], [2.1, -0.85], [-2.1, 0.85], [-2.1, -0.85]]; // along and to the left
const REACH = 30; // metres from a road within which it is looked for
const LANE = 0.5; // of half the road: the middle of the left lane
const STEEP = 0.9; // the steepest the car can go onto: about 42°
const ROUND = 0.13; // m each side of a kerb over which a tyre rolls up it
// For each kind of ground (see GROUND in land.js): how well the tyres grip, and whether it is loose.
const GRIP = [1, 0.74, 0.64, 0.68, 0.56, 0.82, 0.45, 0.96];
const LOOSE = [0, 1, 1, 1, 1, 0.5, 1, 0];
const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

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
 * The open coast: the roads, and the land between them, as drawn. world: from three/world/index.js,
 * with its land, network of roads and obstacles. On a road the car is on the road's own surface;
 * off it, on the triangles of the finest squares of the land, worked out as the GPU draws them.
 * Barriers, trunks, poles and houses stop it, and so does ground too steep to drive on and the
 * edge of the map. In deep water it is lost: state.sunk says so, and the game puts it back on the road.
 */
export function landGround({ land, obstacles }) {
  const { network } = land;
  const near = {};
  const spot = {};
  const corner = (i, j) => land.height(i, j);
  const hit = { nx: 0, nz: 0 };
  const last = { x: NaN, z: NaN };
  const here = {};

  /** Where the car is, as at() gives it, with the road found there, if any. */
  function at(x, z, out, y) {
    const road = network.under(x, z, REACH, near);
    const onBridge = road?.kind === BRIDGE && road.edge < 0.7 && !(y < road.y - 2.5); // and not under it
    const onRoad = road && road.kind !== BRIDGE && road.edge < 0;
    let surface;
    if (onBridge || onRoad) {
      // Beside a kerb the tyres start up it before they reach it, as they are round.
      Object.assign(out, { y: road.y + (road.road.kerbs ? KERB * smooth(-ROUND, ROUND, road.edge) : 0), slopeX: road.grade * road.tx, slopeZ: road.grade * road.tz });
      surface = GROUND.asphalt;
    } else if (road?.road.kerbs && road.edge < FOOTPATH) {
      // The kerb and the footpath, where the squares of the land are too coarse to show the step.
      Object.assign(out, { y: road.y + KERB * smooth(-ROUND, ROUND, road.edge), slopeX: road.grade * road.tx, slopeZ: road.grade * road.tz });
      surface = GROUND.concrete;
    } else {
      onGrid(x, z, 1, corner, spot);
      Object.assign(out, { y: spot.y, slopeX: spot.slopeX, slopeZ: spot.slopeZ });
      surface = land.groundAt(x, z, spot.y, 1 / Math.hypot(spot.slopeX, 1, spot.slopeZ), road);
    }
    // How much the wheels are on loose ground: on the road, as the car nears its edge.
    const verge = onBridge ? 0 : onRoad ? smooth(-0.85, -0.3, road.edge) : LOOSE[surface];
    // On the road, less grip as the outer wheels go onto the verge.
    out.grip = onBridge ? 1 : onRoad ? 1 + (GRIP[GROUND.gravel] - 1) * smooth(-0.45, 0, road.edge) : GRIP[surface];
    out.surface = surface;
    out.verge = verge;
    out.s = road ? road.s : 0;
    out.d = road ? road.d : REACH;
    out.kind = road ? road.kind : BUSH;
    out.road = road ? road.road : null;
    out.sea = 1 - smooth(25, 280, land.shoreX(z) - x);
    return out;
  }

  /** Whether the ground at (x, z) is too steep to drive on, and if so which way it rises: into steep.nx, steep.nz. */
  function steepAt(x, z, from, steep) {
    if (network.under(x, z, 12, near) && near.edge < 0.6) return false; // a road, however it lies
    onGrid(x, z, 1, corner, spot);
    const slope = Math.hypot(spot.slopeX, spot.slopeZ);
    if (slope < STEEP) return false;
    // Into a wall that rises, or over a drop: either way, away from where the car is.
    const sign = spot.y > from ? 1 : -1;
    steep.nx = (spot.slopeX / slope) * sign;
    steep.nz = (spot.slopeZ / slope) * sign;
    return true;
  }

  return {
    at,
    /**
     * A place to begin. where: s metres along the loop; or a place on the map { x, z, heading },
     * taken to the nearest road, in the left lane for the way that is nearest to heading; or with
     * exact, that place itself.
     */
    start(where, out) {
      let road;
      let s;
      let back = false;
      if (typeof where === 'number') [road, s] = [network.byName.loop, where];
      else if (where.exact) {
        at(where.x, where.z, out);
        return Object.assign(out, { x: where.x, z: where.z, heading: where.heading });
      } else if (where.road) [road, s, back] = [where.road, where.s, Boolean(where.back)];
      else {
        const found = network.nearest(where.x, where.z, 1500, near);
        if (!found) return this.start(0, out);
        [road, s] = [found.road, found.s];
        back = Math.sin(where.heading) * found.tx + Math.cos(where.heading) * found.tz < 0;
      }
      // Away from the ends of a road, so that it doesn't start in the middle of another one.
      if (!road.closed) s = Math.min(road.length - 12, Math.max(12, s));
      road.at(s, here);
      const way = back ? -1 : 1;
      const lane = road.half * LANE * way; // the left lane
      const x = here.x + here.tz * lane;
      const z = here.z - here.tx * lane;
      at(x, z, out, here.y);
      return Object.assign(out, { x, y: here.y, z, heading: Math.atan2(here.tx * way, here.tz * way), s: here.s, d: lane, kind: here.kind });
    },
    keep(state, dt) {
      state.scrape = 0;
      const sin = Math.sin(state.heading);
      const cos = Math.cos(state.heading);
      if (Number.isNaN(last.x)) [last.x, last.z] = [state.x, state.z];
      // Ground too steep: the car's corners can't go onto it, but slide along its edge.
      for (const [along, across] of CORNERS) {
        const x = state.x + sin * along + cos * across;
        const z = state.z + cos * along - sin * across;
        if (!steepAt(x, z, state.y, hit)) continue;
        const into = (state.x - last.x) * hit.nx + (state.z - last.z) * hit.nz;
        if (into > 0) against(state, hit.nx, hit.nz, into + 0.002, dt);
      }
      // Barriers, trunks, poles and houses, for the front half of the car and the back.
      for (let round = 0; round < 2; round++) {
        let pushed = false;
        for (const end of ENDS) {
          const x = state.x + Math.sin(state.heading) * end;
          const z = state.z + Math.cos(state.heading) * end;
          const over = obstacles.hit(x, z, HALF_CAR, state.y, TALL, hit);
          if (over > 0.001) {
            against(state, hit.nx, hit.nz, over, dt);
            pushed = true;
          }
        }
        if (!pushed) break;
      }
      // The edge of the map.
      const { west, east, north, south } = MAP;
      if (state.x < west) against(state, -1, 0, west - state.x, dt);
      if (state.x > east) against(state, 1, 0, state.x - east, dt);
      if (state.z < north) against(state, 0, -1, north - state.z, dt);
      if (state.z > south) against(state, 0, 1, state.z - south, dt);
      [last.x, last.z] = [state.x, state.z];
      at(state.x, state.z, here, state.y);
      Object.assign(state, { s: here.s, d: here.d, kind: here.kind, verge: here.verge, sea: here.sea, surface: here.surface });
      state.sunk = here.surface === GROUND.water && here.y < -0.45;
    },
    /** Forgets where the car was, after it has been put somewhere else. */
    moved() {
      last.x = NaN;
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
  return { at: (...a) => now.at(...a), start: (...a) => now.start(...a), keep: (...a) => now.keep(...a), moved: () => now.moved?.(), use: (next) => (now = next) };
}
