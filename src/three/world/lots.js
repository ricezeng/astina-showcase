import { FOOTPATH } from './land.js';
import { hash } from './noise.js';

// The town's lots: along both sides of each street, 15 to 20 m wide and up to 36 m deep, or 50 m
// along the streets across the town, where they meet back to back in the middle of each block. The
// ring and the avenue are laid out first, then the streets fill in between. Each lot has a house set
// back behind its front garden, to one side, and a driveway down the other. Plain numbers only: the
// workers lay them out too, for the gardens' plants.

const SHALLOWEST = 27;
const DRIVE = 3; // how wide a driveway is
const STEP = 2; // metres between the places along a lot's sides looked at for a road

/**
 * The lots, nearest first along each street. Each: its road, side (1 on the left of the way the road
 * runs) and s; x, z, the middle of its front, on the street's boundary; ax, az along the street, the
 * way the road runs; bx, bz into the lot; width and depth; a seed; and its house: along, how far its
 * middle is from the lot's middle along the street; front, how far back from the street it is; wide,
 * along the street; deep; drive, the side its driveway is on along the street (1 or -1); and
 * driveAt and driveWidth, where the middle of the driveway is along the street, and how wide it is.
 */
export function layLots(land) {
  const { network } = land;
  const lots = [];
  const near = {};
  const p = {};
  /** Whether (x, z) is more than room from any road's footpath, and away from the beach and the car parks. */
  const clear = (x, z, room) => {
    const road = network.nearest(x, z, 60, near);
    if (road && road.edge < FOOTPATH + room) return false;
    if (land.shoreX(z) - x < 100) return false;
    return !land.pads.some((pad) => Math.abs(x - pad.x) < pad.half[0] + 12 && Math.abs(z - pad.z) < pad.half[1] + 12);
  };
  const taken = (x, z) => lots.some((lot) => {
    const [dx, dz] = [x - lot.x, z - lot.z];
    const along = dx * lot.ax + dz * lot.az;
    const into = dx * lot.bx + dz * lot.bz;
    return Math.abs(along) < lot.width / 2 && into > 0 && into < lot.depth;
  });
  const roads = network.roads.filter((road) => road.kerbs);
  // The ring and the avenue first, then the streets across the town between them.
  roads.sort((a, b) => Number(a.name.startsWith('street')) - Number(b.name.startsWith('street')));
  for (const road of roads) {
    const deepest = road.name.startsWith('street') ? 50 : 36;
    const out = road.half + FOOTPATH;
    for (const side of [1, -1]) {
      // The stretches of this side with room in front: between the streets that come in, and
      // the lots already laid out.
      const open = (s) => {
        road.at(s, p);
        const [x, z] = [p.x + p.tz * side * (out + 1.5), p.z - p.tx * side * (out + 1.5)];
        return clear(x, z, 0.3) && !taken(x, z);
      };
      const stretches = [];
      let start = -1;
      for (let s = 0; s <= road.length; s++) {
        const ok = open(s);
        if (ok && start < 0) start = s;
        if (start >= 0 && (!ok || s + 1 > road.length)) {
          stretches.push([start, ok ? s : s - 1]);
          start = -1;
        }
      }
      if (road.closed && stretches.length > 1 && stretches[0][0] === 0 && stretches.at(-1)[1] >= Math.floor(road.length)) {
        const last = stretches.pop();
        stretches[0][0] = last[0] - road.length;
      }
      for (const [from, to] of stretches) {
        const count = Math.floor((to - from) / 15);
        const width = (to - from) / Math.max(1, count);
        for (let k = 0; k < count; k++) {
          const s = from + width * (k + 0.5);
          road.at(s, p);
          const [ax, az] = [p.tx, p.tz];
          const [bx, bz] = [p.tz * side, -p.tx * side];
          const seed = road.index * 7919 + Math.round(road.wrap(s)) * 31 + (side > 0 ? 0 : 17);
          const lot = { road, side, s: road.wrap(s), x: p.x + bx * out, z: p.z + bz * out, ax, az, bx, bz, width, depth: 0, seed };
          const at = (along, into) => [lot.x + ax * along + bx * into, lot.z + az * along + bz * into];
          // As deep as the roads round about let it be, looking down both sides and the middle.
          let depth = 0;
          for (let into = 0.8; into <= deepest + 0.01; into += STEP) {
            if (![-width / 2 + 0.3, 0, width / 2 - 0.3].every((along) => clear(...at(along, into), 0.3))) break;
            depth = into;
          }
          depth = Math.min(depth + 0.2, deepest);
          // And not into the lots already laid out.
          for (const other of lots) {
            if ((other.x - lot.x) ** 2 + (other.z - lot.z) ** 2 > (40 + 2 * 50) ** 2) continue;
            if (!overlaps(lot, depth, other)) continue;
            let [low, high] = [0, depth];
            for (let i = 0; i < 12; i++) {
              const middle = (low + high) / 2;
              if (overlaps(lot, middle, other)) high = middle;
              else low = middle;
            }
            depth = low;
          }
          if (depth < SHALLOWEST) continue;
          if (hash(seed, 4) < 0.04) continue; // an empty lot
          lot.depth = depth;
          lot.house = house(lot);
          lots.push(lot);
        }
      }
    }
  }
  return lots;
}

export const BRICK = 0;
export const BOARDS = 1; // weatherboard
export const FIBRO = 2;
export const RENDER = 3;

/**
 * The house on a lot, set back behind its front garden, with room for the driveway down one side:
 * what it is built of and how many storeys; a wing towards the street, a garage or a carport, a
 * verandah (porch, how deep), and where its front door is; and its garden.
 */
function house(lot) {
  const { seed, width, depth } = lot;
  const r = (k) => hash(seed, 100 + k);
  const drive = hash(seed, 10) < 0.5 ? 1 : -1;
  const front = 5.5 + 3 * hash(seed, 3);
  // Its side away from the driveway 1.2 to 2 m from the boundary, and room down the other for the driveway.
  const away = 1.2 + 0.8 * hash(seed, 11);
  const wide = Math.min(9.5 + 4 * hash(seed, 1), width - away - DRIVE - 0.7);
  const deep = Math.min(10 + 6 * hash(seed, 2), depth - front - 7);
  const along = -drive * (width / 2 - away - wide / 2);
  const [u0, u1] = [along - wide / 2, along + wide / 2];
  // The driveway: down the gap between the house and the boundary.
  const gap = width / 2 - drive * (drive > 0 ? u1 : u0);
  const driveWidth = Math.min(DRIVE, gap - 0.5);
  const driveAt = drive * (width / 2 - gap / 2);

  const pick = r(0);
  const style = pick < 0.42 ? BRICK : pick < 0.66 ? BOARDS : pick < 0.8 ? FIBRO : RENDER;
  const storeys = (style === RENDER && r(1) < 0.45) || (style === BRICK && r(1) < 0.1) ? 2 : 1;
  const modern = style === BRICK || style === RENDER;
  let wing = null;
  if (modern && r(11) < 0.55 && wide > 9) {
    const size = Math.min(5.5, Math.max(3.6, wide * (0.36 + 0.14 * r(12))));
    const [uA, uB] = drive > 0 ? [u0, u0 + size] : [u1 - size, u1];
    wing = { uA, uB, wA: front - 1.6 - 1.6 * r(13), wB: front + Math.min(4, deep / 2) };
  }
  const room = Math.min(3.4, gap - 0.25);
  const [ga, gb] = drive > 0 ? [u1, u1 + room] : [u0 - room, u0];
  const garage = modern && r(14) < 0.5 && room > 2.8 ? { uA: ga, uB: gb, wA: front + 0.6, wB: front + 6.8 } : null;
  const carport = !garage && r(14) < 0.85 && room > 2.6 ? { uA: ga, uB: gb, wA: front + 0.2, wB: front + 6.8 } : null;
  const porch = !wing && (style === BOARDS ? r(15) < 0.75 : style === FIBRO ? r(15) < 0.4 : r(15) < 0.12) ? 2 + 0.4 * r(20) : 0;
  const door = wing ? (drive > 0 ? wing.uB + 0.9 : wing.uA - 0.9) : along + (r(16) - 0.5) * wide * 0.4;
  const plan = { along, front, wide, deep, drive, driveAt, driveWidth, style, storeys, wing, garage, carport, porch, door };
  plan.garden = garden(lot, plan, r);
  return plan;
}

/**
 * Its garden: the front fence (none, a low brick wall, a picket fence or a hedge), the fences down
 * the sides and across the back (steel or timber palings), the beds by the house, and its plants,
 * each [u, w, kind, size, turn] in the lot.
 */
function garden(lot, plan, r) {
  const { width, depth } = lot;
  const { along, front, wide, deep, drive, driveAt, driveWidth, porch, wing, door } = plan;
  const kinds = ['none', 'none', 'none', 'none', 'brick', 'brick', 'brick', 'pickets', 'pickets', 'hedge', 'hedge'];
  const fence = kinds[Math.floor(r(30) * kinds.length)];
  const sides = r(31) < 0.55 ? 'steel' : 'palings';
  const gaps = [[driveAt - driveWidth / 2 - 0.2, driveAt + driveWidth / 2 + 0.2], [door - 0.6, door + 0.6]];
  const open = (u) => gaps.some(([a, b]) => u > a && u < b);
  // The bed along the front of the house, or of its verandah or wing, but not across the way to the door.
  const beds = [];
  const face = front - porch - (porch ? 0.35 : 0);
  if (r(33) < 0.65) {
    const [u0, u1] = [along - wide / 2 - 0.2, along + wide / 2 + 0.2];
    // With a wing, in front of it, and of the rest of the front beside it.
    const rest = wing && wing.uA <= u0 + 0.3 ? [wing.uB, u1] : wing ? [u0, wing.uA] : [u0, u1];
    const parts = wing ? [[wing.uA - 0.2, wing.uB + 0.2, wing.wA], [...rest, face]] : [[u0, u1, face]];
    for (const [a, b, w] of parts) {
      for (const [x, y] of [[a, door - 0.75], [door + 0.75, b]]) if (y - x > 1) beds.push([Math.max(x, a), Math.min(y, b), w - 1.3, w - 0.15]);
    }
  }
  // A bed down the fence on the side away from the driveway, out the back.
  if (r(34) < 0.4) beds.push(drive > 0 ? [-width / 2 + 0.2, -width / 2 + 1.3, front + deep + 2, depth - 1.5] : [width / 2 - 1.3, width / 2 - 0.2, front + deep + 2, depth - 1.5]);
  const plants = [];
  const k = (n) => hash(lot.seed, 300 + n);
  let n = 0;
  for (const [uA, uB, wA, wB] of beds) {
    const longways = uB - uA > wB - wA;
    const length = longways ? uB - uA : wB - wA;
    const count = Math.max(1, Math.floor(length / 1.5));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const [u, w] = longways ? [uA + (uB - uA) * t, (wA + wB) / 2] : [(uA + uB) / 2, wA + (wB - wA) * t];
      plants.push([u, w, 'scrub', 0.1 + 0.4 * k(n++), k(n++)]);
    }
  }
  if (fence === 'hedge') {
    for (let u = -width / 2 + 0.5; u < width / 2 - 0.4; u += 0.7) if (!open(u)) plants.push([u, 0.75, 'scrub', 0.12 + 0.1 * k(n++), k(n++)]);
  }
  // A tree in the front garden of some, on the side away from the driveway; one or two out the back.
  if (r(35) < 0.35 && front > 5.5) plants.push([-drive * (width / 2 - 2.6), front * 0.45, 'rain', 0.25 * k(n++), k(n++)]);
  const back = Math.floor(r(36) * 2.6);
  for (let i = 0; i < back; i++) {
    const w = front + deep + 4 + (depth - front - deep - 7) * k(n++);
    if (w > depth - 2.5) continue;
    plants.push([(k(n++) - 0.5) * (width - 5), w, k(n++) < 0.25 ? 'woodland' : 'rain', 0.3 * k(n++), k(n++)]);
  }
  return { fence, sides, steel: Math.floor(r(32) * 1000), beds, plants, letterbox: r(37) < 0.5 ? 'brick' : 'post', line: r(38) < 0.6, shed: r(39) < 0.3, bins: r(40) < 0.25 };
}

/** The garden plants of the lots, as growth.js lists plants: for each kind, x, y, z, size, turn. */
export function gardenPlants(land, lots, x0, z0, size) {
  const result = { scrub: [], rain: [], woodland: [] };
  const p = {};
  for (const lot of lots) {
    if (Math.abs(lot.x - (x0 + size / 2)) > size / 2 + 60 || Math.abs(lot.z - (z0 + size / 2)) > size / 2 + 60) continue;
    for (const [u, w, kind, grow, turn] of lot.house.garden.plants) {
      onLot(lot, u, w, p);
      if (p.x < x0 || p.x >= x0 + size || p.z < z0 || p.z >= z0 + size) continue;
      result[kind].push(p.x, land.height(p.x, p.z), p.z, grow, turn);
    }
  }
  return result;
}

/** Whether a lot as deep as depth would overlap another lot. */
function overlaps(lot, depth, other) {
  const a = box(lot, depth);
  const b = box(other, other.depth);
  for (const [nx, nz] of [[lot.ax, lot.az], [lot.bx, lot.bz], [other.ax, other.az], [other.bx, other.bz]]) {
    const gap = Math.abs((b.cx - a.cx) * nx + (b.cz - a.cz) * nz);
    const reach = (box) => box.hw * Math.abs(box.ax * nx + box.az * nz) + box.hd * Math.abs(box.bx * nx + box.bz * nz);
    if (gap >= reach(a) + reach(b) - 0.05) return false;
  }
  return true;
}

/** A lot as a box, a little narrower than it is, so that neighbours along a bend may overlap at the back by a little. */
function box(lot, depth) {
  return { cx: lot.x + lot.bx * depth / 2, cz: lot.z + lot.bz * depth / 2, hw: lot.width / 2 - 0.6, hd: depth / 2, ax: lot.ax, az: lot.az, bx: lot.bx, bz: lot.bz };
}

/** Where a place on a lot is: along the street from its middle, and into it from the front. */
export function onLot(lot, along, into, out = {}) {
  out.x = lot.x + lot.ax * along + lot.bx * into;
  out.z = lot.z + lot.az * along + lot.bz * into;
  return out;
}
