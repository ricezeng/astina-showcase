import { BRIDGE, BUSH, CLIFF, FOREST, MAP, PADS, TOWN, layRoads, raise } from './network.js';
import { escarpment, rise } from './escarpment.js';
import { fbm, hash, noise, smoothstep } from './noise.js';

// The land: a long beach in front of the town, sandstone cliffs and a cove under the bridge,
// rolling hills behind the coast, and the escarpment: a wooded slope that climbs about 170 m,
// capped by cliffs, with a forested top. The roads are cut into it, with flat verges, and the town's
// streets have kerbs and footpaths. Plain numbers only: the worker that builds the land's tiles
// and the handling both use it, so the car drives on exactly what is drawn.

export const VERGE = 1.2; // gravel and grass beside the road, level with it
export const FOOTPATH = 3.8; // in town, from the road's edge to the gardens: the gutter, the kerb, the nature strip and the footpath
export const KERB = 0.12; // how high the kerb is
export const KERB_FACE = 0.42; // how far from the road's surface the kerb rises: the gutter is in front of it
export const KERB_BACK = 0.55; // and where it ends, and the nature strip begins
export const PATH = [2, 3.2]; // the footpath, from and to
const REACH = 46; // how far from a road its cuttings and embankments can go
const SLOPES = {
  [CLIFF]: { cut: 2.6, fill: 2.4 }, // rock walls above the cliff road, a steep drop below
  [BRIDGE]: { cut: 2.6, fill: 0 },
  [BUSH]: { cut: 1.1, fill: 0.75 }, // earth cuttings and embankments
  [FOREST]: { cut: 1.1, fill: 0.75 },
  [TOWN]: { cut: 0.4, fill: 0.35 },
};
const PAD_CUT = 0.9;

/** What the ground is, for the grip and the sounds. */
export const GROUND = { asphalt: 0, gravel: 1, grass: 2, dirt: 3, sand: 4, rock: 5, water: 6, concrete: 7 };

/** The land around the roads from network.js, with the roads finished: their heights and bridges. */
export function createLand() {
  const laid = layRoads();
  const shoreX = coastline(laid.roads);
  const natural = (x, z) => ground(x, z, shoreX(z));
  const network = raise(laid, natural);
  const pads = PADS.map((pad) => {
    const road = network.byName[pad.join];
    const near = {};
    network.nearest(pad.x, pad.z, 400, near);
    return { ...pad, y: road ? near.y : natural(pad.x, pad.z) + 0.3 };
  });

  const list = [];
  const order = [];
  /** The land as built, at (x, z): the roads cut in and the car parks levelled. */
  function height(x, z) {
    return built(x, z, natural(x, z), network.nearby(x, z, REACH, list));
  }
  /** beneath: the land's own surface, which in town is out of sight under the kerbs, nature strips and footpaths (see streets.js). */
  function built(x, z, h, count, beneath = false) {
    // The nearest road last, so that on it, it wins.
    order.length = 0;
    for (let i = 0; i < count; i++) order.push(list[i]);
    order.sort((a, b) => b.distance - a.distance);
    for (const near of order) h = carve(h, near, x, z, beneath);
    for (const pad of pads) h = level(h, pad, x, z);
    return h;
  }

  /** What covers the ground at (x, z), from the road or car park there, or how the land lies. near: the nearest road within reach, if found already. */
  function groundAt(x, z, h, up, near) {
    if (near && near.kind !== BRIDGE && near.edge < 0) return GROUND.asphalt;
    if (near?.road.kerbs && (near.edge < KERB_BACK || (near.edge >= PATH[0] && near.edge < PATH[1]))) return GROUND.concrete;
    if (pads.some((pad) => inside(pad, x, z) < 0.5)) return GROUND.gravel;
    if (h < -0.35) return GROUND.water;
    if (near && near.kind !== BRIDGE && near.edge < VERGE + 0.3) return GROUND.gravel;
    if (up < 0.6) return GROUND.rock;
    const inland = shoreX(z) - x;
    if (h < 4.6 && inland < 26 + 50 * beachness(z)) return GROUND.sand;
    return noise(x / 31 + 7.7, z / 31) > 0.35 && townness(x, z) < 0.5 ? GROUND.dirt : GROUND.grass; // the lawns in town are mown
  }

  return { network, pads, natural, height, built, groundAt, shoreX, beachness, list, REACH };
}

/** How much of the place is the town's beach rather than cliffs, from 0 to 1, by how far north it is. */
export function beachness(z) {
  return 1 - smoothstep(-990, -880, z);
}

/**
 * x of the water's edge for each z, from the coast roads: east of them by the width of the beach in
 * front of the town, a little east of them along the cliffs, out round a rocky point, and set back in
 * a cove under the bridge.
 */
function coastline(roads) {
  const coast = [];
  for (const road of roads) {
    for (let i = 0; i < road.count; i++) {
      const facing = Math.abs(road.tz[i]) > 0.85; // running north and south
      if (road.kind[i] === CLIFF || road.kind[i] === BRIDGE || (road.name === 'ring' && road.x[i] > 0 && facing)) coast.push([road.z[i], road.x[i]]);
    }
  }
  coast.sort((a, b) => a[0] - b[0]);
  const first = coast[0][0];
  const last = coast.at(-1)[0];
  const table = [];
  for (let z = first, k = 0; z <= last; z += 2) {
    while (k < coast.length - 2 && coast[k + 1][0] < z) k++;
    const [za, xa] = coast[k];
    const [zb, xb] = coast[k + 1];
    table.push(xa + (xb - xa) * Math.min(1, Math.max(0, (z - za) / (zb - za || 1))));
  }
  const roadX = (z) => {
    const f = (Math.min(last, Math.max(first, z)) - first) / 2;
    const i = Math.min(Math.floor(f), table.length - 2);
    return table[i] + (table[i + 1] - table[i]) * (f - i);
  };
  const away = (z) => {
    const cove = 18 - 63 * smoothstep(-275, -185, z) * (1 - smoothstep(175, 265, z));
    const point = 30 + 75 * Math.exp(-(((z + 720) / 105) ** 2)); // the rocky point between the beach and the cliffs
    const south = 22 + 10 * Math.sin(z / 170);
    let x = z < -470 ? point + (cove - point) * smoothstep(-560, -470, z) : z < 470 ? cove : cove + (south - cove) * smoothstep(470, 560, z);
    x += (95 - x) * beachness(z); // the beach
    return x;
  };
  const far = (z) => 55 + 70 * Math.sin(z / 600 + 0.4) + 35 * Math.sin(z / 260 + 1.3);
  return (z) => {
    const near = roadX(z) + away(z);
    const beyond = Math.max(first - z, z - last, 0);
    return near + (far(z) - near) * smoothstep(0, 400, beyond) + 5 * noise(z / 45, 3.7) * (1 - 0.7 * beachness(z));
  };
}

/** How high the cliffs along the coast are. */
function cliffTop(z) {
  return 30 + 26 * (1 - smoothstep(230, 440, Math.abs(z))) + 12 * smoothstep(520, 900, z) - 8 * smoothstep(-520, -720, z);
}

/** Height of the land before the roads were built. */
function ground(x, z, shore) {
  const inland = shore - x;
  const beach = beachness(z);
  const detail = fbm(x / 80, z / 80);
  if (inland < 0) {
    // Under the sea: off the cliffs it drops fast among rocks, off the beach slowly over sand.
    const rocks = (1 - beach) * Math.max(0, noise(x / 7, z / 7) - 0.3) * 6 * smoothstep(-18, -3, inland);
    return Math.max(-12, inland * (0.45 - 0.42 * beach)) + detail * (2.5 - 2 * beach) + rocks;
  }
  // The coast: cliffs, steep from the water and rounding off at the top, then a dip; or a beach
  // rising to the dunes, and the flat land the town is on.
  const top = cliffTop(z);
  const t = Math.min(inland / 50, 1);
  const cliff = top * (1 - (1 - t) ** 1.6) - 8 * smoothstep(50, 230, inland);
  const sandy = 3.4 * smoothstep(0, 60, inland) + 2.4 * smoothstep(60, 90, inland) + 4 * smoothstep(150, 750, inland);
  let h = cliff + (sandy - cliff) * beach;
  // Hills between the coast and the escarpment, low behind the town, and no hollows below the sea inland.
  const open = 1 - 0.85 * beach * (1 - smoothstep(500, 900, inland));
  h += detail * (2 + 7 * smoothstep(10, 120, inland)) * open;
  h += 22 * fbm(x / 300 + 3.3, z / 300) * smoothstep(150, 420, inland) * open;
  if (inland > 100) h = Math.max(h, 1.6 * smoothstep(100, 160, inland) + h * (1 - smoothstep(100, 160, inland)));
  return h + rise(x, z);
}

/**
 * The road's cuttings and embankments, and its flat verges. Rock faces are left rough. In town, up
 * the kerb to the nature strip and the footpath; or beneath, the land under them, kept down out of
 * sight and rising under the footpath to the gardens.
 */
function carve(h, near, x, z, beneath) {
  const { cut, fill } = SLOPES[near.kind];
  const kerbs = near.road.kerbs;
  const side = kerbs ? FOOTPATH : VERGE;
  const lateral = Math.abs(near.d) - near.half - side;
  const beyond = near.past > 0 ? Math.hypot(Math.max(0, lateral), near.past) : lateral; // past the end of a road, round it
  let top = near.y - 0.03 + (kerbs && near.edge > KERB_FACE ? KERB : 0);
  if (kerbs && beneath && near.edge > 0 && near.edge < PATH[1]) top = near.y - 0.1 + (KERB + 0.07) * Math.max(0, (near.edge - PATH[0]) / (PATH[1] - PATH[0]));
  const rough = kerbs ? 0 : (noise(x / 7, z / 7) * 1.4 + noise(x / 19, z / 19) * 2.6) * smoothstep(0.5, 7, beyond);
  const wall = top + Math.max(beyond, 0) * cut * (0.8 + 0.35 * noise(x / 45, z / 45)) + rough;
  if (near.kind === BRIDGE) {
    const under = near.y - 3.4 + Math.max(0, Math.abs(near.d) - near.half - 6) * cut; // room for the deck
    return Math.min(h, under, wall);
  }
  if (beyond <= 0) return top;
  return Math.min(Math.max(h, top - beyond * fill + rough * 0.4), wall);
}

/** How far outside a car park (x, z) is, in metres: less than 0 inside. */
function inside(pad, x, z) {
  return Math.max(Math.abs(x - pad.x) - pad.half[0], Math.abs(z - pad.z) - pad.half[1]);
}

/** A car park levelled into the land, with banks round it. */
function level(h, pad, x, z) {
  const out = inside(pad, x, z);
  if (out > 40) return h;
  if (out <= 0) return pad.y - 0.03;
  return Math.min(Math.max(h, pad.y - out * pad.fill), pad.y + out * PAD_CUT);
}

/** Whether (x, z) is on the map, where the car may go. */
export function onMap(x, z, margin = 0) {
  return x > MAP.west + margin && x < MAP.east - margin && z > MAP.north + margin && z < MAP.south - margin;
}

// ---------------------------------------------------------------- what covers each corner of the land

const PALETTE = Object.fromEntries(
  Object.entries({
    deep: '#2e4a4c', foam: '#d3d1c6', sand: '#d6c094', rock: '#6f6457', stone: '#b68a62', stoneLight: '#cbac85', stoneDark: '#8f6c52', stoneGrey: '#9a9086',
    scrub: '#6a6c3d', scrubLight: '#7f7a4a', bush: '#4b5b2f', bushLight: '#5a6a38', bushDark: '#3d4a26', verge: '#8e8a5e', lawn: '#5f7a35', lawnDry: '#7d8a45',
  }).map(([name, hex]) => [name, hexToRgb(hex)]),
);

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  // As three.js would have it: the colour in linear light, from sRGB.
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

/** Whether (x, z) is among the town's houses and gardens, from 0 to 1: to the back of the lots outside its ring of streets. */
export function townness(x, z) {
  const across = Math.max(-275 - 52 - x, x - 12 - 6, -1430 - 50 - z, z - (-1000 + 50));
  return 1 - smoothstep(-10, 10, across);
}

/**
 * For corner i of the land: how much of it is rock, open ground, sand and verge, into cover (four
 * a corner, adding up to 1), the bed of its rock, its patches and how thick its bush is, or in
 * town less than 0, how much is lawn, into vary (three a corner), and its colour before the photos
 * come into tint (three a corner). up: 1 where
 * the land is level, 0 for a wall. near: the nearest road within reach, or null.
 */
export function dress(land, x, y, z, up, near, cover, vary, tint, i) {
  const inland = land.shoreX(z) - x;
  const beach = beachness(z);
  const town = townness(x, z);
  const patch = noise(x / 23, z / 23);
  const kerbs = near?.road.kerbs;
  const pad = land.pads.some((p) => inside(p, x, z) < 0.6);
  // Steep ground is bare rock, and so are the odd outcrops on the slopes.
  let rock = Math.min(1, smoothstep(0.8, 0.55, up) + 0.6 * smoothstep(0.35, 0.75, patch) * smoothstep(0.95, 0.8, up)) * (1 - town);
  let verge = 0;
  if (pad) verge = 1;
  else if (near && near.kind !== BRIDGE && !kerbs) verge = smoothstep(VERGE + 1, VERGE + 0.2, near.edge);
  verge *= 1 - rock;
  const sand = (1 - rock - verge) * smoothstep(4.8, 3.6, y) * smoothstep(32 + 50 * beach, 20 + 44 * beach, inland);
  cover[i * 4] = rock;
  cover[i * 4 + 1] = Math.max(0, 1 - rock - verge - sand);
  cover[i * 4 + 2] = sand;
  cover[i * 4 + 3] = verge;

  vary[i * 3] = fbm(x / 40, z / 40) * 2.4; // where the rock's beds lie
  vary[i * 3 + 1] = 0.5 + 0.5 * noise(x / 23, z / 23); // patches: weathered rock, lusher scrub
  // How thick the bush is: open along the road, in clearings and in town, dense on the escarpment.
  const off = near ? near.edge : 40;
  const { foot } = escarpment(z);
  const forest = smoothstep(0, 140, foot - x);
  const thick = smoothstep(3, 16, off) * Math.min(1, 0.45 + 0.75 * smoothstep(-0.5, 0.4, noise(x / 61 + 3.1, z / 61)) + forest * 0.6);
  // Below 0 in town: how much of it is lawn.
  vary[i * 3 + 2] = town > 0.01 ? -town : thick * (1 - 0.8 * beach * (1 - forest));

  const colour = paint(x, y, z, up, inland, near, town, kerbs);
  tint[i * 3] = colour[0];
  tint[i * 3 + 1] = colour[1];
  tint[i * 3 + 2] = colour[2];
}

/** The colour of one place before its photos come, by its height, steepness and what is near it. */
function paint(x, y, z, up, inland, near, town, kerbs) {
  const n = noise(x / 23, z / 23);
  const jitter = 0.94 + 0.12 * hash(Math.round(x * 7), Math.round(z * 7));
  let colour;
  if (y < -0.7) colour = PALETTE.deep;
  else if (y < 1.3 && inland < 30) colour = PALETTE.foam;
  else if (up < 0.5) {
    // Sandstone, in bands of slightly different colour.
    const band = Math.sin(y * 0.62 + fbm(x / 40, z / 40) * 2.4);
    colour = band > 0.45 ? PALETTE.stoneLight : band < -0.5 ? PALETTE.stoneDark : PALETTE.stone;
    if (n > 0.45) colour = mix(colour, PALETTE.stoneGrey, 0.6);
    if (y < 4 && inland < 40) colour = mix(colour, PALETTE.rock, 0.6);
  } else if (up < 0.8) colour = n > 0.1 ? PALETTE.scrub : n > -0.3 ? PALETTE.scrubLight : PALETTE.stoneGrey;
  else if (y < 4.6 && inland < 80) colour = PALETTE.sand;
  else colour = n > 0.3 ? PALETTE.bushDark : n > -0.2 ? PALETTE.bush : PALETTE.bushLight;
  if (town > 0.01 && up > 0.8) colour = mix(colour, n > 0 ? PALETTE.lawn : PALETTE.lawnDry, town);
  if (near && near.kind !== BRIDGE && !kerbs && near.edge < VERGE + 0.4 && up > 0.8) colour = PALETTE.verge;
  return colour.map((c) => c * jitter);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
