// What the car can't drive through: tree trunks and poles (circles), houses (boxes, turned any way)
// and barriers (segments with a thickness), each from one height to another. They are kept in
// squares of the map, so that only the few near the car are looked at. Plain numbers only.

const CELL = 16; // metres
const CIRCLE = 0;
const BOX = 1;
const SEGMENT = 2;

export function createObstacles() {
  const cells = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  let count = 0;

  function add(thing, minX, minZ, maxX, maxZ) {
    for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
      for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
        const k = key(cx, cz);
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(thing);
      }
    }
    count++;
    return thing;
  }

  /** How far a round thing at (x, z) of radius r is into this one: sets hit.nx, hit.nz (into it) and returns the depth, or 0. */
  function depth(thing, x, z, r, hit) {
    let dx;
    let dz;
    let reach;
    if (thing.type === CIRCLE) {
      dx = thing.x - x;
      dz = thing.z - z;
      reach = r + thing.r;
    } else if (thing.type === SEGMENT) {
      const { ax, az, ux, uz, length } = thing;
      const t = Math.max(0, Math.min(length, (x - ax) * ux + (z - az) * uz));
      dx = ax + ux * t - x;
      dz = az + uz * t - z;
      reach = r + thing.r;
    } else {
      // Into the box's own directions, to its nearest point, and back.
      const { cos, sin, hx, hz } = thing;
      const lx = (x - thing.x) * cos - (z - thing.z) * sin;
      const lz = (x - thing.x) * sin + (z - thing.z) * cos;
      const cx = Math.max(-hx, Math.min(hx, lx));
      const cz = Math.max(-hz, Math.min(hz, lz));
      if (cx === lx && cz === lz) {
        // Inside: out by the nearest side.
        const outX = hx - Math.abs(lx);
        const outZ = hz - Math.abs(lz);
        const [nx, nz, over] = outX < outZ ? [-Math.sign(lx) || 1, 0, outX] : [0, -Math.sign(lz) || 1, outZ];
        hit.nx = nx * cos + nz * sin;
        hit.nz = -nx * sin + nz * cos;
        return over + r;
      }
      const ex = cx - lx;
      const ez = cz - lz;
      dx = ex * cos + ez * sin;
      dz = -ex * sin + ez * cos;
      reach = r;
    }
    const distance = Math.hypot(dx, dz);
    if (distance >= reach) return 0;
    if (distance < 1e-6) {
      hit.nx = 1;
      hit.nz = 0;
    } else {
      hit.nx = dx / distance;
      hit.nz = dz / distance;
    }
    return reach - distance;
  }

  const probe = { nx: 0, nz: 0 };
  return {
    /** Something round, such as a trunk or a pole, from height low to high. */
    circle(x, z, r, low = -Infinity, high = Infinity) {
      return add({ type: CIRCLE, x, z, r, low, high }, x - r, z - r, x + r, z + r);
    },
    /** A box with its middle at (x, z), half as long as it is along x and along z before it is turned by angle (as the car's heading is). */
    box(x, z, hx, hz, angle, low = -Infinity, high = Infinity) {
      const reach = Math.hypot(hx, hz);
      return add({ type: BOX, x, z, hx, hz, cos: Math.cos(angle), sin: Math.sin(angle), low, high }, x - reach, z - reach, x + reach, z + reach);
    },
    /** A barrier from (ax, az) to (bx, bz), r thick on each side. */
    segment(ax, az, bx, bz, r, low = -Infinity, high = Infinity) {
      const length = Math.hypot(bx - ax, bz - az) || 1e-6;
      const thing = { type: SEGMENT, ax, az, ux: (bx - ax) / length, uz: (bz - az) / length, length, r, low, high };
      return add(thing, Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r);
    },
    /**
     * The deepest that a round thing at (x, z) of radius r, standing from height y to y + tall, is
     * into anything: sets hit.nx and hit.nz, pointing into it, and returns how deep, or 0.
     */
    hit(x, z, r, y, tall, hit) {
      let deepest = 0;
      const seen = new Set();
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
          const list = cells.get(key(cx, cz));
          if (!list) continue;
          for (const thing of list) {
            if (seen.has(thing) || thing.low > y + tall || thing.high < y) continue;
            seen.add(thing);
            const over = depth(thing, x, z, r, probe);
            if (over > deepest) {
              deepest = over;
              hit.nx = probe.nx;
              hit.nz = probe.nz;
            }
          }
        }
      }
      return deepest;
    },
    /** Whether anything at all stands within r of (x, z). */
    near(x, z, r) {
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
          for (const thing of cells.get(key(cx, cz)) ?? []) if (depth(thing, x, z, r, probe) > 0) return true;
        }
      }
      return false;
    },
    get count() {
      return count;
    },
  };
}
