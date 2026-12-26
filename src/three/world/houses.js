import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { FAR_SHADOW, REFLECTED } from '../layers.js';
import { breathe } from './air.js';
import { BOARDS, BRICK, FIBRO, RENDER } from './lots.js';
import { hash } from './noise.js';

// The town's houses, like those built along the NSW coast from the 1950s on: brick veneer under
// terracotta or concrete tiles; weatherboard and fibro cottages up on piers, with verandahs and steel
// roofs; and newer rendered houses, some of two storeys. Each is a few blocks: the house, sometimes
// a wing towards the street, and a garage or a carport, under hipped or gabled roofs with eaves,
// gutters and downpipes, some with a chimney or solar panels. The bricks, boards, windows and
// doors are drawn on the walls, and the tiles and the steel's ribs on the roofs, so that the whole
// town is a few draws.

export const PLAIN = 4; // added to the style: no windows
export const RAISED = 8; // up on piers
const GARAGE = 16; // a garage door across the wall

const TERRACOTTA = 0;
const TILES = 1; // concrete
export const RIBBED = 2; // steel with ribs, Colorbond
const CORRUGATED = 3;
const GALVANISED = 4;

const STOREY = 2.9; // floor to floor

const colours = (list) => list.map((hex) => new Color(hex).toArray());
const WALLS = {
  [BRICK]: colours(['#8c4a37', '#7a3f31', '#9b5a3f', '#6b4a3f', '#a87a5a', '#c9a77a', '#d6c39b', '#8a6a5a', '#5e4038', '#a0503a']),
  [BOARDS]: colours(['#ece8dc', '#e3d9be', '#c9d3cc', '#b9c7cf', '#d8cfb9', '#a8b39b', '#e6dcc6', '#8e9a8f', '#c4b59a']),
  [FIBRO]: colours(['#d9dfd6', '#d8cdb5', '#c2d0d6', '#e8e2d0', '#cfd6c0', '#e0c9b0', '#b8c4b0']),
  [RENDER]: colours(['#ebe8e1', '#dedad2', '#cfcac0', '#b9b5ac', '#e8e1d3', '#a9a59d', '#d8d0c0']),
};
const ROOFS = {
  [TERRACOTTA]: colours(['#a5523a', '#b45f3e', '#93452f', '#a0603f', '#8a3f2c']),
  [TILES]: colours(['#4f4c4a', '#6c5c4f', '#857e75', '#7a4a38', '#3f4245']),
  // Colorbond: Woodland Grey, Monument, Surfmist, Basalt, Pale Eucalypt, Windspray, Dune, Shale Grey, Jasper, Deep Ocean, Paperbark, Ironstone, Manor Red, Cottage Green
  [RIBBED]: colours(['#4b4f4a', '#323233', '#e3e2da', '#6d6c6e', '#7c846a', '#888b8a', '#b1ada3', '#bdbfba', '#6c6153', '#364152', '#cabfa4', '#3e434c', '#5e1d0e', '#304c3c']),
  [GALVANISED]: colours(['#9ea4a4']),
};
const CREAM = new Color('#e6dfcc').toArray();
const WHITE = new Color('#eeeee8').toArray();
const BRICK_RED = new Color('#8a4634').toArray();
const TIMBER = new Color('#8a6a4a').toArray();
const DECK = new Color('#7a5f45').toArray();
export const CONCRETE = new Color('#a9a59c').toArray();
// The window frames, by number: white, aluminium, bronze, black, cream.
const FRAMES = ['#eeeeea', '#b8bcbe', '#4a3e33', '#1e1f21', '#e3dccb'];

/**
 * land: see land.js. lots: from layLots in lots.js. obstacles: see obstacles.js; each house goes in
 * it. Returns the houses, and their parts, to which more can be added (see gardens.js) before
 * houseMeshes() makes them into meshes.
 */
export function createHouses(land, lots, obstacles) {
  const out = {
    walls: new Mesher({ colour: 3, wall: 4, kind: 4 }),
    roofs: new Mesher({ colour: 3, roof: 3, along: 2 }),
    trims: new Mesher({ color: 3 }),
    panels: new Mesher({ panel: 2 }),
  };
  const houses = lots.map((lot) => build(lot, land, out, obstacles));
  return { houses, out };
}

/** The houses' parts as meshes: walls, roofs, gutters and posts, and solar panels. */
export function houseMeshes(out) {
  const group = new Group();
  group.name = 'houses';
  const meshes = [
    [out.walls, wallMaterial(), 'houses', true],
    [out.roofs, roofMaterial(), 'roofs', true],
    [out.trims, breathe(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), 'gutters and posts', false],
    [out.panels, panelMaterial(), 'solar panels', false],
  ];
  for (const [mesher, material, name, big] of meshes) {
    const mesh = new Mesh(mesher.geometry(), material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = name !== 'solar panels';
    if (big) {
      mesh.layers.enable(FAR_SHADOW);
      mesh.layers.enable(REFLECTED);
    }
    group.add(mesh);
  }
  return group;
}

/** One house on its lot. Returns where it is, for the map, and where its power comes in. */
function build(lot, land, out, obstacles) {
  const r = (k) => hash(lot.seed, 100 + k);
  const f = frame(lot);
  const { along, front, wide, deep, drive, style, storeys, wing, garage, carport, porch, door } = lot.house;
  const old = style === BOARDS || style === FIBRO;
  const roofKind = old ? (r(2) < 0.2 ? GALVANISED : r(2) < 0.35 ? TERRACOTTA : CORRUGATED) : style === BRICK ? (r(2) < 0.55 ? TERRACOTTA : r(2) < 0.85 ? TILES : RIBBED) : r(2) < 0.8 ? RIBBED : TILES;
  const tiled = roofKind === TERRACOTTA || roofKind === TILES;
  const roofColours = ROOFS[roofKind === CORRUGATED ? RIBBED : roofKind];
  const roofColour = roofColours[Math.floor(r(3) * roofColours.length)];
  const pitch = ((tiled ? 22.5 : old ? 17 : 15) + 4 * r(4)) * (Math.PI / 180);
  const hip = style === FIBRO ? r(5) < 0.3 : style === BOARDS ? r(5) < 0.45 : r(5) < 0.85;
  const over = old ? 0.45 : 0.6;
  const fascia = !tiled && r(6) < 0.6 ? roofColour : r(6) < 0.8 ? CREAM : WHITE;
  const frameIndex = old ? (r(7) < 0.75 ? 0 : 4) : style === BRICK ? (r(7) < 0.6 ? 1 : r(7) < 0.85 ? 2 : 0) : r(7) < 0.55 ? 3 : 1;

  // The ground under it: the floor clears the highest corner.
  const u0 = along - wide / 2;
  const u1 = along + wide / 2;
  const w0 = front;
  const w1 = front + deep;
  const grounds = [[u0, w0], [u1, w0], [u1, w1], [u0, w1]].map(([u, w]) => land.height(...f.xz(u, w)));
  const low = Math.min(...grounds) - 0.3;
  const high = Math.max(...grounds);
  const floor = high + (old ? 0.5 + 0.35 * r(8) : 0.2);
  const plate = floor + storeys * STOREY - 0.25; // where the walls meet the roof
  const wallColours = WALLS[style];
  const look = { style, flags: old ? RAISED : 0, colour: wallColours[Math.floor(r(9) * wallColours.length)], top: plate - floor, frame: frameIndex, seed: lot.seed, floor };
  const roof = { pitch, over, kind: roofKind, colour: roofColour, fascia, gutter: r(10) < 0.5 ? fascia : roofColour, tiled, ground: low };

  // The house: its walls, then its roof.
  walls(out, f, { uA: u0, uB: u1, wA: w0, wB: w1, bottom: low, top: plate, look, door });
  const main = { uA: u0, uB: u1, wA: w0, wB: w1, plate, ...roof };
  let ridge;
  if (hip) ridge = hipRoof(out, f, main);
  else ridge = gableRoof(out, f, { ...main, along: (wide >= deep) === (r(17) < 0.7) ? 'u' : 'w', look }); // mostly along the longer side
  // A wing towards the street, on the side away from the driveway.
  if (wing) {
    walls(out, f, { ...wing, bottom: low, top: plate, look: { ...look, seed: lot.seed + 7 } });
    const wingRoof = { ...roof, ...wing, plate };
    if (hip && r(18) < 0.6) hipRoof(out, f, wingRoof);
    else gableRoof(out, f, { ...wingRoof, along: 'w', look: { ...look, seed: lot.seed + 7 } });
  }

  // The driveway's side: a garage at the end of it, or a carport over it.
  const side = drive > 0 ? u1 : u0;
  if (garage) {
    const { uA, uB, wA, wB } = garage;
    const ground = land.height(...f.xz((uA + uB) / 2, wA)) + 0.05;
    const top = Math.max(ground + 2.55, Math.min(plate, ground + 2.9));
    walls(out, f, { ...garage, bottom: low, top, look: { ...look, flags: PLAIN, floor: ground, top: top - ground }, front: GARAGE });
    hipRoof(out, f, { ...roof, ...garage, plate: top });
    obstacles.box(...f.xz((uA + uB) / 2, (wA + wB) / 2), (wB - wA) / 2, (uB - uA) / 2, f.heading, low, top + 1.5);
  } else if (carport) {
    carportOver(out, f, land, { ...carport, colour: roofColours[Math.floor(r(19) * roofColours.length)], post: fascia }, obstacles);
  }

  // A verandah across the front, up at the floor, with steps down from the door.
  if (porch) {
    const [pa, pb] = [u0 + 0.2, u1 - 0.2];
    verandah(out, f, { uA: pa, uB: pb, w: w0, depth: porch, floor, ground: high, low, plate, door, look, roof: { ...roof, kind: roofKind === TERRACOTTA ? CORRUGATED : roofKind === TILES ? RIBBED : roofKind }, posts: r(21) < 0.6 ? WHITE : TIMBER });
    obstacles.box(...f.xz((pa + pb) / 2, w0 - 1.1), 1.2, (pb - pa) / 2, f.heading, low, plate);
  } else if (old || floor - high > 0.3) {
    // Steps up to the front door, the lowest out furthest.
    const steps = Math.max(1, Math.round((floor - high) / 0.18) - 1);
    const rise = (floor - high) / (steps + 1);
    for (let k = 0; k < steps; k++) {
      box(out.trims, f, { uA: door - 0.6, uB: door + 0.6, wA: w0 - (steps - k) * 0.28, wB: w0 + 0.02, bottom: low, top: high + (k + 1) * rise }, old ? DECK : CONCRETE);
    }
  }

  // A chimney through the roof of some older houses.
  if (ridge && (style === BRICK || style === BOARDS) && r(22) < 0.22) {
    const t = 0.25 + 0.15 * r(23);
    const cu = ridge.u0 + (ridge.u1 - ridge.u0) * t;
    const cw = ridge.w0 + (ridge.w1 - ridge.w0) * t;
    const chimney = { uA: cu - 0.35, uB: cu + 0.35, wA: cw - 0.28, wB: cw + 0.28, bottom: plate - 0.5, top: ridge.y + 0.8 };
    walls(out, f, { ...chimney, look: { ...look, style: BRICK, colour: style === BRICK ? look.colour : BRICK_RED, flags: PLAIN } });
    box(out.trims, f, { uA: cu - 0.42, uB: cu + 0.42, wA: cw - 0.35, wB: cw + 0.35, bottom: chimney.top, top: chimney.top + 0.08 }, CONCRETE);
  }

  // Solar panels on the slope facing most nearly north.
  if (ridge && r(24) < 0.38) solar(out, f, ridge.faces, r(25));

  obstacles.box(...f.xz(along, (w0 + w1) / 2), deep / 2, wide / 2, f.heading, low, ridge ? ridge.y : plate + 3);
  if (wing) obstacles.box(...f.xz((wing.uA + wing.uB) / 2, (wing.wA + wing.wB) / 2), (wing.wB - wing.wA) / 2, (wing.uB - wing.uA) / 2, f.heading, low, plate + 2);
  const [cx, cz] = f.xz(along, (w0 + w1) / 2);
  // The power comes in under the eaves at the front, near the driveway.
  const service = f.at(side - drive * 0.6, w0 - 0.1, plate - 0.35);
  return { x: cx, z: cz, heading: f.heading, wide, deep, lot, service, colour: look.colour, floor, plate, low };
}

// ---------------------------------------------------------------- the parts

/** Directions and places on a lot: u along the street, w into the lot. */
export function frame(lot) {
  const { x, z, ax, az, bx, bz } = lot;
  return {
    at: (u, w, y) => [x + ax * u + bx * w, y, z + az * u + bz * w],
    xz: (u, w) => [x + ax * u + bx * w, z + az * u + bz * w],
    /** The way (du, dw) points, flat. */
    way: (du, dw) => {
      const v = [ax * du + bx * dw, 0, az * du + bz * dw];
      const size = Math.hypot(v[0], v[2]) || 1;
      return [v[0] / size, 0, v[2] / size];
    },
    heading: Math.atan2(ax, az),
  };
}

/** The four walls of a block from uA to uB along the street and wA to wB into the lot, from bottom to top; the front one with a door at u = door, or a garage door. */
export function walls(out, f, { uA, uB, wA, wB, bottom, top, look, door = null, front = 0 }) {
  const sides = [
    [[uA, wA], [uB, wA], f.way(0, -1), true],
    [[uB, wA], [uB, wB], f.way(1, 0), false],
    [[uB, wB], [uA, wB], f.way(0, 1), false],
    [[uA, wB], [uA, wA], f.way(-1, 0), false],
  ];
  sides.forEach(([from, to, n, facing], k) => {
    const p = f.at(...from, 0);
    const q = f.at(...to, 0);
    const length = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const flags = look.flags | (facing ? front : 0);
    const at = facing && door !== null ? door - uA : -1;
    const seed = hash(look.seed, k + 1);
    out.walls.face([[p[0], bottom, p[2]], [q[0], bottom, q[2]], [q[0], top, q[2]], [p[0], top, p[2]]], n, (c) => [
      look.colour,
      [Math.hypot(c[0] - p[0], c[2] - p[2]), c[1] - look.floor, length, seed],
      [look.style + flags, at, look.top, look.frame],
    ]);
  });
}

/** A gable end: the triangle of wall from the plate up to under the ridge, on the wall from (u, w) a to b. */
function gableEnd(out, f, a, b, n, plate, ridge, look) {
  const p = f.at(...a, plate);
  const q = f.at(...b, plate);
  const m = f.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ridge);
  const length = Math.hypot(q[0] - p[0], q[2] - p[2]);
  out.walls.face([p, q, m], n, (c) => [look.colour, [Math.hypot(c[0] - p[0], c[2] - p[2]), c[1] - look.floor, length, 0.5], [look.style + (look.flags | PLAIN), -1, look.top, look.frame]]);
}

/**
 * A hipped roof over the block from uA to uB and wA to wB, its eaves over beyond the walls, rising
 * at pitch from the plate at the walls. Its fascias, gutters and the caps along its ridge and hips.
 * Returns the ridge's ends in (u, w), its height, and the slopes, for a chimney and solar panels.
 */
function hipRoof(out, f, { uA, uB, wA, wB, plate, pitch, over, kind, colour, fascia, gutter, tiled, ground }) {
  const t = Math.tan(pitch);
  const [U0, U1, W0, W1] = [uA - over, uB + over, wA - over, wB + over];
  const eave = plate - over * t;
  const [L, D] = [U1 - U0, W1 - W0];
  const top = eave + (Math.min(L, D) / 2) * t;
  const c00 = [U0, W0];
  const c10 = [U1, W0];
  const c11 = [U1, W1];
  const c01 = [U0, W1];
  let r0;
  let r1;
  let faces;
  if (L >= D) {
    r0 = [U0 + D / 2, (W0 + W1) / 2];
    r1 = [U1 - D / 2, (W0 + W1) / 2];
    faces = [[c00, c10, r1, r0], [c11, c01, r0, r1], [c01, c00, r0], [c10, c11, r1]];
  } else {
    r0 = [(U0 + U1) / 2, W0 + L / 2];
    r1 = [(U0 + U1) / 2, W1 - L / 2];
    faces = [[c00, c10, r0], [c11, c01, r1], [c01, c00, r0, r1], [c10, c11, r1, r0]];
  }
  const slopes = faces.map((corners) => slope(out, f, corners.map((c, i) => f.at(...c, i < 2 ? eave : top)), pitch, kind, colour));
  for (const face of slopes) eaveTrim(out, face, fascia, gutter);
  if (tiled) {
    const cap = colour.map((c) => c * 0.85);
    ridgeCap(out, f.at(...r0, top), f.at(...r1, top), cap);
    for (const [c, r] of [[c00, r0], [c01, r0], [c10, r1], [c11, r1]]) ridgeCap(out, f.at(...c, eave), f.at(...r, top), cap);
  }
  downpipes(out, f, uA, uB, wA, wB, eave, ground, gutter);
  return { u0: r0[0], w0: r0[1], u1: r1[0], w1: r1[1], y: top, faces: slopes };
}

/** A gabled roof: its ridge along u or w, with gable ends on the walls under it and barge boards on the rakes. */
function gableRoof(out, f, { uA, uB, wA, wB, plate, pitch, over, kind, colour, fascia, gutter, tiled, ground, along, look }) {
  const t = Math.tan(pitch);
  const rake = 0.35;
  const eave = plate - over * t;
  // In terms of the ridge: s along it, c across it.
  const swap = along === 'w';
  const P = (s, c, y) => (swap ? f.at(c, s, y) : f.at(s, c, y));
  const [s0, s1, c0, c1] = swap ? [wA, wB, uA, uB] : [uA, uB, wA, wB];
  const cm = (c0 + c1) / 2;
  const top = plate + ((c1 - c0) / 2) * t;
  const [S0, S1, C0, C1] = [s0 - rake, s1 + rake, c0 - over, c1 + over];
  const slopes = [
    slope(out, f, [P(S0, C0, eave), P(S1, C0, eave), P(S1, cm, top), P(S0, cm, top)], pitch, kind, colour),
    slope(out, f, [P(S1, C1, eave), P(S0, C1, eave), P(S0, cm, top), P(S1, cm, top)], pitch, kind, colour),
  ];
  for (const face of slopes) eaveTrim(out, face, fascia, gutter);
  // The gable ends, and the barge boards along the rakes.
  const way = (ds) => (swap ? f.way(0, ds) : f.way(ds, 0));
  for (const [s, S, sign] of [[s0, S0, -1], [s1, S1, 1]]) {
    const at = (c) => (swap ? [c, s] : [s, c]);
    gableEnd(out, f, at(c0), at(c1), way(sign), plate, top - 0.02, look);
    for (const C of [C0, C1]) {
      const lowEnd = P(S, C, eave);
      const highEnd = P(S, cm, top);
      out.trims.face([[lowEnd[0], lowEnd[1] - 0.22, lowEnd[2]], [highEnd[0], highEnd[1] - 0.22, highEnd[2]], [highEnd[0], highEnd[1] + 0.02, highEnd[2]], [lowEnd[0], lowEnd[1] + 0.02, lowEnd[2]]], way(sign), () => [fascia]);
    }
  }
  if (tiled) ridgeCap(out, P(S0, cm, top), P(S1, cm, top), colour.map((c) => c * 0.85));
  downpipes(out, f, uA, uB, wA, wB, eave, ground, gutter);
  const ends = swap ? [[cm, s0], [cm, s1]] : [[s0, cm], [s1, cm]];
  return { u0: ends[0][0], w0: ends[0][1], u1: ends[1][0], w1: ends[1][1], y: top, faces: slopes };
}

/** One slope of a roof: its first two corners are its eave. Returns its plane, for solar panels. */
function slope(out, f, corners, pitch, kind, colour) {
  const [e0, e1] = corners;
  const along = norm([e1[0] - e0[0], 0, e1[2] - e0[2]]);
  // Up the slope, flat: towards the corners that aren't the eave.
  const rest = corners[2];
  let up = [-along[2], 0, along[0]];
  if ((rest[0] - e0[0]) * up[0] + (rest[2] - e0[2]) * up[2] < 0) up = [-up[0], 0, -up[2]];
  const n = norm([-up[0] * Math.sin(pitch), Math.cos(pitch), -up[2] * Math.sin(pitch)]);
  const cos = Math.cos(pitch);
  out.roofs.face(corners, n, (c) => [colour, [(c[0] - e0[0]) * along[0] + (c[2] - e0[2]) * along[2], ((c[0] - e0[0]) * up[0] + (c[2] - e0[2]) * up[2]) / cos, kind], [along[0], along[2]]]);
  return { e0, along, up, n, pitch, corners };
}

/** The fascia board along the eave of a slope, and the gutter in front of it. */
function eaveTrim(out, { corners, up }, fascia, gutter) {
  const [a, b] = corners;
  const n = [-up[0], 0, -up[2]];
  const y = a[1];
  const g = 0.12;
  const A = (d, dy) => [a[0] + n[0] * d, y + dy, a[2] + n[2] * d];
  const B = (d, dy) => [b[0] + n[0] * d, y + dy, b[2] + n[2] * d];
  out.trims.face([A(0, -0.22), B(0, -0.22), B(0, 0.01), A(0, 0.01)], n, () => [fascia]);
  out.trims.face([A(g, -0.2), B(g, -0.2), B(g, -0.04), A(g, -0.04)], n, () => [gutter]);
  out.trims.face([A(0, -0.2), B(0, -0.2), B(g, -0.2), A(g, -0.2)], [0, -1, 0], () => [gutter]);
  out.trims.face([A(g * 0.6, -0.04), B(g * 0.6, -0.04), B(g, -0.04), A(g, -0.04)], [0, 1, 0], () => [gutter.map((c) => c * 0.4)]);
}

/** A cap of half-round tiles along a ridge or hip from a to b. */
function ridgeCap(out, a, b, colour) {
  const d = norm([b[0] - a[0], 0, b[2] - a[2]]);
  const side = [-d[2], 0, d[0]];
  const w = 0.13;
  for (const s of [1, -1]) {
    const A = [a[0] + side[0] * w * s, a[1] - 0.01, a[2] + side[2] * w * s];
    const B = [b[0] + side[0] * w * s, b[1] - 0.01, b[2] + side[2] * w * s];
    const n = norm([side[0] * s, 1.2, side[2] * s]);
    out.trims.face([A, B, [b[0], b[1] + 0.07, b[2]], [a[0], a[1] + 0.07, a[2]]], n, () => [colour]);
  }
}

/** Downpipes from the gutter at two of the block's corners down to the ground. */
function downpipes(out, f, uA, uB, wA, wB, eave, ground, colour) {
  for (const [u, w, du, dw] of [[uA, wA, -1, -1], [uB, wB, 1, 1]]) {
    const cu = u + du * 0.08;
    const cw = w + dw * 0.08;
    box(out.trims, f, { uA: cu - 0.045, uB: cu + 0.045, wA: cw - 0.035, wB: cw + 0.035, bottom: ground, top: eave - 0.15 }, colour, false);
  }
}

/** A box from uA to uB and wA to wB, from bottom to top, of one colour; without its top or bottom if lid is false. */
export function box(mesher, f, { uA, uB, wA, wB, bottom, top }, colour, lid = true) {
  const c = [[uA, wA], [uB, wA], [uB, wB], [uA, wB]].map(([u, w]) => [f.at(u, w, bottom), f.at(u, w, top)]);
  const ways = [f.way(0, -1), f.way(1, 0), f.way(0, 1), f.way(-1, 0)];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [c[k], c[(k + 1) % 4]];
    mesher.face([a[0], b[0], b[1], a[1]], ways[k], () => [colour]);
  }
  if (lid) mesher.face(c.map((p) => p[1]), [0, 1, 0], () => [colour]);
}

/** A carport over the driveway: four steel posts and a flat steel roof. */
function carportOver(out, f, land, { uA, uB, wA, wB, colour, post }, obstacles) {
  const ground = land.height(...f.xz((uA + uB) / 2, (wA + wB) / 2));
  const top = ground + 2.5;
  for (const [u, w] of [[uA + 0.1, wA + 0.1], [uB - 0.1, wA + 0.1], [uA + 0.1, wB - 0.1], [uB - 0.1, wB - 0.1]]) {
    box(out.trims, f, { uA: u - 0.045, uB: u + 0.045, wA: w - 0.045, wB: w + 0.045, bottom: land.height(...f.xz(u, w)) - 0.2, top }, post, false);
    obstacles.circle(...f.xz(u, w), 0.08);
  }
  // Falling a little to the back.
  const corners = [f.at(uA - 0.15, wA - 0.15, top + 0.2), f.at(uB + 0.15, wA - 0.15, top + 0.2), f.at(uB + 0.15, wB + 0.15, top + 0.05), f.at(uA - 0.15, wB + 0.15, top + 0.05)];
  eaveTrim(out, slope(out, f, corners, Math.atan2(0.15, wB - wA + 0.3), RIBBED, colour), post, post);
}

/** A verandah: a timber deck at the floor with a lattice under it, posts, and a steel roof falling away from the wall below the eaves. */
function verandah(out, f, { uA, uB, w, depth, floor, ground, low, plate, door, look, roof, posts }) {
  walls(out, f, { uA, uB, wA: w - depth, wB: w, bottom: low, top: floor - 0.18, look: { ...look, flags: RAISED | PLAIN, floor: floor + 0.01 } });
  box(out.trims, f, { uA: uA - 0.02, uB: uB + 0.02, wA: w - depth - 0.02, wB: w, bottom: floor - 0.2, top: floor }, posts, false);
  out.trims.face([f.at(uA, w - depth, floor), f.at(uB, w - depth, floor), f.at(uB, w, floor), f.at(uA, w, floor)], [0, 1, 0], () => [DECK]);
  const high = plate - 0.25;
  const lowY = high - (depth + 0.25) * 0.24;
  const count = Math.max(2, Math.ceil((uB - uA) / 2.8) + 1);
  for (let k = 0; k < count; k++) {
    const u = uA + 0.1 + ((uB - uA - 0.2) * k) / (count - 1);
    box(out.trims, f, { uA: u - 0.05, uB: u + 0.05, wA: w - depth + 0.08, wB: w - depth + 0.18, bottom: floor, top: lowY + 0.02 }, posts, false);
  }
  const corners = [f.at(uB + 0.1, w - depth - 0.25, lowY), f.at(uA - 0.1, w - depth - 0.25, lowY), f.at(uA - 0.1, w, high), f.at(uB + 0.1, w, high)];
  const pitch = Math.atan2(high - lowY, depth + 0.25);
  eaveTrim(out, slope(out, f, corners, pitch, roof.kind, roof.colour), roof.fascia, roof.gutter);
  // Steps down from the door, the lowest out furthest.
  const steps = Math.max(1, Math.round((floor - ground) / 0.18) - 1);
  const rise = (floor - ground) / (steps + 1);
  for (let k = 0; k < steps; k++) {
    box(out.trims, f, { uA: door - 0.7, uB: door + 0.7, wA: w - depth - (steps - k) * 0.28, wB: w - depth + 0.02, bottom: low, top: ground + (k + 1) * rise }, DECK);
  }
}

/** Solar panels on the slope that faces most nearly north, in rows up from its eave. */
function solar(out, f, faces, chance) {
  let best = null;
  for (const face of faces) if (face.n[2] < -0.15 && (!best || face.n[2] < best.n[2])) best = face;
  if (!best) return;
  const { e0, along, up, n, pitch } = best;
  const cos = Math.cos(pitch);
  // The slope's corners in (along, up the slope) from e0.
  const flat = best.corners.map((c) => [(c[0] - e0[0]) * along[0] + (c[2] - e0[2]) * along[2], ((c[0] - e0[0]) * up[0] + (c[2] - e0[2]) * up[2]) / cos]);
  const rows = chance < 0.5 ? 1 : 2;
  const [pw, ph] = [1.0, 1.7]; // each panel, along and up the slope
  for (let row = 0; row < rows; row++) {
    const v0 = 0.8 + row * (ph + 0.05);
    const v1 = v0 + ph;
    // How far along the slope is roof at this height: the slope narrows towards a hipped ridge.
    const [left, right] = span(flat, v1);
    if (right - left < pw * 2 + 0.8) continue;
    const count = Math.min(8, Math.floor((right - left - 0.8) / (pw + 0.03)));
    const start = (left + right) / 2 - (count * (pw + 0.03)) / 2;
    for (let k = 0; k < count; k++) {
      const a0 = start + k * (pw + 0.03);
      const at = (a, v) => [e0[0] + along[0] * a + up[0] * v * cos + n[0] * 0.12, e0[1] + v * Math.sin(pitch) + n[1] * 0.12, e0[2] + along[2] * a + up[2] * v * cos + n[2] * 0.12];
      const corners = [at(a0, v0), at(a0 + pw, v0), at(a0 + pw, v1), at(a0, v1)];
      out.panels.face(corners, n, (c) => {
        const i = corners.indexOf(c);
        return [[i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0]];
      });
    }
  }
}

/** Where a slope of corners flat (along, up) holds roof at height v up it: from left to right along. */
function span(flat, v) {
  let left = Infinity;
  let right = -Infinity;
  for (let i = 0; i < flat.length; i++) {
    const [a, b] = [flat[i], flat[(i + 1) % flat.length]];
    if ((a[1] - v) * (b[1] - v) > 0 || a[1] === b[1]) {
      if (a[1] === v) [left, right] = [Math.min(left, a[0]), Math.max(right, a[0])];
      continue;
    }
    const x = a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return [left, right];
}

function norm(v) {
  const size = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / size, v[1] / size, v[2] / size];
}

// ---------------------------------------------------------------- triangles for the GPU

/** Flat faces as triangles, each corner with its normal and whatever else it carries. */
const QUAD = [0, 1, 2, 0, 2, 3];
const QUAD_BACK = [0, 2, 1, 0, 3, 2];
const TRIANGLE = [0, 1, 2];
const TRIANGLE_BACK = [0, 2, 1];
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];

/** Numbers added one by one, into a typed array that grows as it fills. */
class Numbers {
  constructor() {
    this.array = new Float32Array(1024);
    this.length = 0;
  }

  room(count) {
    if (this.length + count <= this.array.length) return;
    const bigger = new Float32Array(Math.max(this.array.length * 2, this.length + count));
    bigger.set(this.array.subarray(0, this.length));
    this.array = bigger;
  }

  done() {
    return this.array.slice(0, this.length);
  }
}

export class Mesher {
  constructor(extras) {
    this.position = new Numbers();
    this.normal = new Numbers();
    this.extras = Object.entries(extras).map(([name, size]) => ({ name, size, data: new Numbers() }));
    this.looks = [];
  }

  /**
   * A flat face of three or four corners [x, y, z], facing n; values(corner) gives each extra for a
   * corner, in order. normals: the way each corner faces, for a face that is part of a curve.
   */
  face(corners, n, values, normals = null) {
    const quad = corners.length === 4;
    const [a, b, c] = corners;
    // Which way round: from the diagonals, so that a quad whose first triangle is a line still turns the right way.
    const [u, v] = quad ? [sub(c, a), sub(corners[3], b)] : [sub(b, a), sub(c, a)];
    const facing = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    const order = quad ? (facing >= 0 ? QUAD : QUAD_BACK) : facing >= 0 ? TRIANGLE : TRIANGLE_BACK;
    const looks = this.looks;
    for (let k = 0; k < corners.length; k++) looks[k] = values(corners[k]);
    const { position, normal, extras } = this;
    position.room(order.length * 3);
    normal.room(order.length * 3);
    for (const { size, data } of extras) data.room(order.length * size);
    for (let t = 0; t < order.length; t++) {
      const k = order[t];
      const p = corners[k];
      const at = position.length;
      position.array[at] = p[0];
      position.array[at + 1] = p[1];
      position.array[at + 2] = p[2];
      position.length += 3;
      const facing = normals ? normals[k] : n;
      normal.array[at] = facing[0];
      normal.array[at + 1] = facing[1];
      normal.array[at + 2] = facing[2];
      normal.length += 3;
      const look = looks[k];
      for (let e = 0; e < extras.length; e++) {
        const from = look[e];
        const { data } = extras[e];
        for (let i = 0; i < from.length; i++) data.array[data.length++] = from[i];
      }
    }
  }

  geometry() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position.done(), 3));
    geometry.setAttribute('normal', new BufferAttribute(this.normal.done(), 3));
    for (const { name, size, data } of this.extras) geometry.setAttribute(name, new BufferAttribute(data.done(), size));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

// ---------------------------------------------------------------- what the walls and roofs look like

/** GLSL: patterns that thin out evenly far off, instead of shimmering. */
export const PATTERNS = /* glsl */ `
  float houseHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float houseNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(houseHash(i), houseHash(i + vec2(1.0, 0.0)), f.x), mix(houseHash(i + vec2(0.0, 1.0)), houseHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // How much of a pixel fw wide round x has fract(x) < w: lines, as wide as w of each repeat.
  float pulses(float x, float w, float fw) {
    fw = max(fw, 1e-4);
    float a = x - 0.5 * fw, b = x + 0.5 * fw;
    return clamp((floor(b) * w + min(fract(b), w) - floor(a) * w - min(fract(a), w)) / fw, 0.0, 1.0);
  }
  // 1 within a box of half sizes h round its middle, d from it, with edges a pixel soft.
  float within(vec2 d, vec2 h, vec2 fw) {
    vec2 e = clamp((h - abs(d)) / max(fw, vec2(1e-4)) + 0.5, 0.0, 1.0);
    return e.x * e.y;
  }`;

/** The walls: bricks, weatherboards, fibro or render, with windows, doors and garage doors. */
function wallMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 colour; attribute vec4 wall, kind; varying vec3 vColour; varying vec4 vWall, vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvColour = colour; vWall = wall; vKind = kind;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vColour; varying vec4 vWall, vKind;
        ${PATTERNS}
        // The window frames: white, aluminium, bronze, black, cream.
        vec3 frameColour(float i) {
          return i < 0.5 ? vec3(0.85, 0.85, 0.82) : i < 1.5 ? vec3(0.48, 0.5, 0.51) : i < 2.5 ? vec3(0.068, 0.048, 0.033) : i < 3.5 ? vec3(0.013, 0.014, 0.015) : vec3(0.77, 0.72, 0.6);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 houseColour = vColour; float houseRough = 0.9;
        {
          float k = vKind.x;
          float garage = step(15.5, k); k -= 16.0 * garage;
          float raised = step(7.5, k); k -= 8.0 * raised;
          float plain = step(3.5, k); k -= 4.0 * plain;
          float style = k, door = vKind.y, top = vKind.z;
          float u = vWall.x, v = vWall.y, len = vWall.z, seed = vWall.w;
          vec2 fw = fwidth(vWall.xy);
          vec3 base = vColour, colour = base;
          float rough = 0.9;
          if (style < 0.5) {
            // Bricks, 230 by 76 mm with 10 mm joints, each course half a brick on from the last.
            vec2 b = vec2(u / 0.23, v / 0.086), fb = fw / vec2(0.23, 0.086);
            b.x += 0.5 * mod(floor(b.y), 2.0);
            float joint = 1.0 - (1.0 - pulses(b.x, 0.043, fb.x)) * (1.0 - pulses(b.y, 0.116, fb.y));
            float near = 1.0 - smoothstep(0.25, 0.7, max(fb.x, fb.y));
            vec2 cell = floor(b) + seed * 37.0;
            vec3 brick = base * (1.0 + near * (0.34 * houseHash(cell) - 0.17)) * mix(vec3(1.0), vec3(1.05, 0.97, 0.9), near * (houseHash(cell + 5.1) - 0.5));
            brick *= 0.93 + 0.14 * houseNoise(vec2(u, v) * 0.7 + seed * 11.0);
            colour = mix(brick, mix(vec3(0.42, 0.4, 0.36), base, 0.3), joint);
            rough = 0.92;
          } else if (style < 1.5) {
            // Weatherboards, 150 mm each, with a shadow under each one's lower edge.
            float board = v / 0.15, fb = fw.y / 0.15;
            colour = base * (1.0 - 0.32 * pulses(board + 0.15, 0.15, fb) + 0.06 * pulses(board, 0.06, fb)) * (0.97 + 0.05 * houseNoise(vec2(u * 0.4, v * 6.0)));
            rough = 0.78;
          } else if (style < 2.5) {
            // Fibro sheets, 1.2 m wide, with cover strips over the joints.
            float sheet = u / 1.2;
            float strip = max(pulses(sheet + 0.02, 0.04, fw.x / 1.2), pulses(v / 2.4 + 0.01, 0.02, fw.y / 2.4));
            colour = base * (1.0 + 0.05 * strip - 0.2 * pulses(sheet - 0.02, 0.012, fw.x / 1.2)) * (0.97 + 0.05 * houseNoise(vec2(u, v) * 0.9 + seed * 3.0));
            rough = 0.86;
          } else {
            // Render, painted, a little patchy.
            colour = base * (0.95 + 0.06 * houseNoise(vec2(u, v) * 1.1 + seed * 9.0) + 0.03 * houseNoise(vec2(u, v) * 6.0));
            rough = 0.93;
          }
          // In the shade of the eaves.
          colour *= 1.0 - 0.3 * smoothstep(top - 0.9, top, v) * step(v, top + 0.05) * (1.0 - plain);

          // Below the floor: a lattice between the piers of a house up off the ground, or the edge of a slab.
          if (v < 0.0) {
            if (raised > 0.5) {
              float f2 = (fw.x + fw.y) / 0.16;
              float lattice = max(pulses((u + v) / 0.16, 0.22, f2), pulses((u - v) / 0.16, 0.22, f2));
              vec3 slats = mix(vec3(0.72, 0.71, 0.67), vec3(0.05, 0.08, 0.05), step(0.5, houseHash(vec2(seed, 3.0))));
              colour = mix(vec3(0.01), slats, lattice);
              colour = mix(colour, base * 0.8, pulses(u / 1.8 + 0.06, 0.12, fw.x / 1.8));
            } else {
              colour = mix(vec3(0.36, 0.35, 0.33), vec3(0.1, 0.085, 0.07), step(v, -0.22));
            }
            rough = 0.9;
          }

          // Windows, in bays along the wall, a row to each storey, and none where the door is.
          if (plain + garage < 0.5 && v > 0.0 && v < top - 0.3) {
            float storey = floor(v / ${STOREY.toFixed(2)});
            float y = v - storey * ${STOREY.toFixed(2)};
            float bays = max(1.0, floor(len / 3.1));
            float bw = len / bays;
            float bay = clamp(floor(u / bw), 0.0, bays - 1.0);
            vec2 key = vec2(bay * 7.0 + storey * 31.0, seed * 113.0);
            float r1 = houseHash(key), r2 = houseHash(key + 3.7), r3 = houseHash(key + 9.1), r4 = houseHash(key + 5.3);
            float ww = mix(0.9, min(2.3, bw - 0.9), r1);
            float sill = 0.95, head = 2.12;
            if (r2 < 0.24) { ww = 0.62; sill = 1.5; } // a small one, high up: a bathroom
            float centre = (bay + 0.5) * bw + (r3 - 0.5) * max(0.0, bw - ww - 1.0);
            float keep = step(0.08, r2) * step(0.45 + ww * 0.5, centre) * step(centre, len - 0.45 - ww * 0.5);
            if (door > -0.5 && storey < 0.5 && abs(centre - door) < ww * 0.5 + 0.8) keep = 0.0;
            vec2 d = vec2(u - centre, y - (sill + head) * 0.5);
            vec2 h = vec2(ww * 0.5, (head - sill) * 0.5);
            float opening = within(d, h, fw) * keep;
            float glass = within(d, h - 0.055, fw) * keep;
            // Timber windows hang in two sashes, one over the other; aluminium ones slide.
            float timber = step(vKind.w, 0.5) + step(3.5, vKind.w);
            float bar = mix(within(d, vec2(0.025, h.y), fw), within(vec2(d.x, d.y + h.y * 0.1), vec2(h.x, 0.028), fw), timber);
            glass *= 1.0 - bar;
            // Inside: dark, or curtains drawn part of the way across.
            float drawn = step(0.42, r4) * step(r4 * 0.75 * h.x, abs(d.x));
            float folds = mix(0.82 + 0.18 * sin(d.x * 48.0), 0.91, smoothstep(0.008, 0.025, fw.x));
            vec3 inside = mix(vec3(0.01, 0.011, 0.013), vec3(0.5, 0.47, 0.42) * folds * (0.5 + 0.5 * houseHash(key + 2.0)), drawn * 0.8);
            float sillBand = within(vec2(d.x, y - sill + 0.035), vec2(h.x + 0.08, 0.04), fw) * keep;
            float lintel = within(vec2(d.x, y - head - 0.02), vec2(h.x + 0.06, 0.02), fw) * keep * step(style, 0.5);
            vec3 trim = frameColour(vKind.w);
            colour = mix(colour, style < 0.5 ? base * 0.72 : trim, sillBand * (1.0 - opening));
            colour = mix(colour, vec3(0.03), lintel * (1.0 - opening));
            colour = mix(colour, trim, opening);
            colour = mix(colour, inside, glass);
            colour *= 1.0 - 0.5 * glass * smoothstep(h.y - 0.25, h.y, d.y); // set back, in the shade of the head
            rough = mix(rough, 0.45, opening);
            rough = mix(rough, 0.05, glass);
          }
          if (door > -0.5 && v > -0.05 && v < 2.2) {
            vec2 d = vec2(u - door, v - 1.04);
            float frame = within(d, vec2(0.52, 1.08), fw);
            float leaf = within(d, vec2(0.45, 1.02), fw);
            float pick = houseHash(vec2(seed * 7.0, 1.0));
            vec3 paint = pick < 0.3 ? vec3(0.105, 0.042, 0.018) : pick < 0.45 ? vec3(0.8) : pick < 0.6 ? vec3(0.028, 0.078, 0.048) : pick < 0.72 ? vec3(0.195, 0.019, 0.014) : pick < 0.86 ? vec3(0.026, 0.042, 0.078) : vec3(0.254, 0.144, 0.069);
            // Panels, and on some a security screen door in front.
            paint *= 1.0 - 0.25 * (within(d - vec2(0.0, 0.42), vec2(0.32, 0.42), fw) - within(d - vec2(0.0, 0.42), vec2(0.28, 0.38), fw));
            paint = mix(paint, vec3(0.012), 0.75 * step(0.6, houseHash(vec2(seed * 3.0, 2.0))));
            colour = mix(colour, frameColour(vKind.w), frame);
            colour = mix(colour, paint, leaf);
            rough = mix(rough, 0.55, frame);
          }
          if (garage > 0.5 && v > -0.05 && v < 2.25) {
            vec2 d = vec2(u - len * 0.5, v - 1.08);
            float leaf = within(d, vec2(len * 0.5 - 0.2, 1.08), fw);
            vec3 paint = mix(vec3(0.75, 0.74, 0.7), vec3(0.06, 0.065, 0.06), step(0.5, houseHash(vec2(seed, 9.0))));
            colour = mix(colour, paint * (1.0 - 0.3 * pulses(v / 0.5, 0.05, fw.y / 0.5)), leaf);
            rough = mix(rough, 0.45, leaf);
          }
          houseColour = colour;
          houseRough = rough;
        }
        diffuseColor.rgb = houseColour;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = houseRough;');
  };
  material.customProgramCacheKey = () => 'house walls';
  return breathe(material);
}

/** The roofs: terracotta or concrete tiles, ribbed or corrugated steel; lined underneath. */
function roofMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.7, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 colour, roof; attribute vec2 along; varying vec3 vColour, vRoof, vRoofNormal; varying vec2 vAlong;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvColour = colour; vRoof = roof; vRoofNormal = normal; vAlong = along;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vColour, vRoof, vRoofNormal; varying vec2 vAlong;\n${PATTERNS}`)
      .replace(
        '#include <map_fragment>',
        `vec3 roofColour = vColour; float roofRough = 0.7, roofMetal = 0.0, roofTilt = 0.0;
        {
          float u = vRoof.x, v = vRoof.y, kind = vRoof.z;
          vec2 fw = fwidth(vRoof.xy);
          vec3 base = vColour;
          if (!gl_FrontFacing) {
            roofColour = vec3(0.6, 0.58, 0.53);
            roofRough = 0.85;
          } else if (kind < 1.5) {
            // Tiles in courses up the slope, each rolled across: terracotta, or concrete, wider and flatter.
            float concrete = step(0.5, kind);
            vec2 size = mix(vec2(0.22, 0.335), vec2(0.3, 0.345), concrete);
            vec2 t = vec2(u, v) / size, ft = fw / size;
            float near = 1.0 - smoothstep(0.2, 0.6, max(ft.x, ft.y));
            float roll = 6.2831853 * t.x;
            roofTilt = -mix(0.45, 0.28, concrete) * cos(roll) * near;
            vec3 tile = base * (1.0 + near * (0.3 * houseHash(floor(t) + 0.37) - 0.15));
            tile *= (1.0 - 0.36 * pulses(t.y + 0.1, 0.1, ft.y)) * mix(1.0, 0.9 + 0.1 * sin(roll), near);
            // Weathered: darker in patches, with lichen on the terracotta.
            tile *= 0.86 + 0.26 * houseNoise(vec2(u, v) * 0.5);
            tile = mix(tile, vec3(0.3, 0.29, 0.2), 0.5 * (1.0 - concrete) * smoothstep(0.78, 0.88, houseNoise(vec2(u, v) * 2.3 + 17.0)));
            roofColour = tile;
            roofRough = mix(0.72, 0.8, concrete);
          } else if (kind < 2.5) {
            // Ribbed steel: a rib every 190 mm, with flat pans between.
            float r = u / 0.19, fr = fw.x / 0.19, f = fract(r);
            float near = 1.0 - smoothstep(0.15, 0.5, fr);
            roofTilt = (smoothstep(0.0, 0.03, f) * (1.0 - smoothstep(0.03, 0.06, f)) - smoothstep(0.1, 0.13, f) * (1.0 - smoothstep(0.13, 0.16, f))) * 1.6 * near;
            roofColour = base * (1.0 - 0.06 * pulses(r, 0.16, fr)) * (0.95 + 0.08 * houseNoise(vec2(u, v) * 0.3));
            roofRough = 0.42;
            roofMetal = 0.2;
          } else {
            // Corrugated, the waves 76 mm apart: painted, or plain galvanised iron, dulled in patches.
            float r = u / 0.076, fr = fw.x / 0.076;
            roofTilt = 0.55 * sin(6.2831853 * r) * (1.0 - smoothstep(0.15, 0.5, fr));
            float galvanised = step(3.5, kind);
            float patchy = houseNoise(vec2(u, v) * 0.6);
            roofColour = base * (0.94 + 0.1 * patchy) * mix(1.0, 0.75 + 0.4 * houseNoise(vec2(u * 3.0, v * 0.5)), galvanised);
            roofRough = mix(0.45, 0.32 + 0.25 * patchy, galvanised);
            roofMetal = mix(0.2, 0.75, galvanised);
          }
        }
        diffuseColor.rgb = roofColour;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roofRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = roofMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        `if (gl_FrontFacing) {
          vec3 n = normalize(vRoofNormal);
          vec3 across = normalize(vec3(vAlong.x, 0.0, vAlong.y) + 1e-5);
          normal = normalize((viewMatrix * vec4(normalize(n + across * roofTilt), 0.0)).xyz);
        }`,
      );
  };
  material.customProgramCacheKey = () => 'house roofs';
  return breathe(material);
}

/** Solar panels: dark glass in a silver frame, in cells. */
function panelMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.15 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 panel; varying vec2 vPanel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPanel = panel;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vPanel;\n${PATTERNS}`)
      .replace(
        '#include <map_fragment>',
        `vec2 fw = fwidth(vPanel);
        vec2 cells = vPanel * vec2(6.0, 10.0);
        float lines = 1.0 - (1.0 - pulses(cells.x, 0.05, fw.x * 6.0)) * (1.0 - pulses(cells.y, 0.05, fw.y * 10.0));
        float rim = 1.0 - within(vPanel - 0.5, vec2(0.48, 0.488), fw);
        diffuseColor.rgb = mix(mix(vec3(0.012, 0.016, 0.035), vec3(0.2, 0.21, 0.23), lines * 0.5), vec3(0.55, 0.57, 0.58), rim);
        float panelRough = mix(0.1, 0.4, max(rim, lines * 0.5));`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = panelRough;');
  };
  material.customProgramCacheKey = () => 'solar panels';
  return breathe(material);
}
