import { Color, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { FAR_SHADOW } from '../layers.js';
import { breathe } from './air.js';
import { CONCRETE, Mesher, PATTERNS, PLAIN, RIBBED, box, frame, walls } from './houses.js';
import { FOOTPATH, KERB_BACK } from './land.js';
import { BOARDS, BRICK, FIBRO } from './lots.js';
import { hash } from './noise.js';

// The gardens round the houses: a concrete driveway to the garage or carport, or two strips of it
// at the older houses; a path to the front door; a low brick wall, a picket fence or a hedge along
// the front of some, and steel or timber paling fences down the sides and across the back; beds of
// mulch by the house; a letterbox at the gate, and out the back a rotary clothes line and a garden
// shed. The bins are out on the nature strip at some. The plants in the beds and the gardens' trees
// are among the plants (see gardenPlants in lots.js). The fences and walls stop the car.

const colours = (list) => list.map((hex) => new Color(hex).toArray());
// Steel fences, in Colorbond's colours: Woodland Grey, Monument, Basalt, Pale Eucalypt, Dune, Paperbark, Windspray, Shale Grey.
const STEEL = colours(['#4b4f4a', '#323233', '#6d6c6e', '#7c846a', '#b1ada3', '#cabfa4', '#888b8a', '#bdbfba']);
const PALINGS = colours(['#8a7f70', '#7b7166', '#968a78', '#6f665c', '#857463']);
const WHITE = new Color('#eeeee8').toArray();
const RED_BRICK = new Color('#8a4634').toArray();
const GALVANISED = new Color('#9ea4a4').toArray();
const BIN = new Color('#2f4a36').toArray();
const LIDS = colours(['#a8322a', '#d9b62f', '#4f8a3a']);
const LETTERBOXES = colours(['#a8322a', '#2f4f3e', '#1e1f21', '#c9c4b8']);
const TIMBER = new Color('#6e5a45').toArray();

const STEEL_FENCE = 0;
const PALING_FENCE = 1;
const PICKET_FENCE = 2;
const HEIGHT = { [STEEL_FENCE]: 1.8, [PALING_FENCE]: 1.8, [PICKET_FENCE]: 0.95 };

/**
 * land: see land.js. houses: from createHouses in houses.js, and out, its parts, which the low brick
 * walls, letterboxes, sheds and so on are added to. obstacles: see obstacles.js. paving: the
 * concrete's material (see structures.js).
 */
export function createGardens(land, houses, out, obstacles, paving) {
  const fences = new Mesher({ colour: 3, fence: 4 });
  const ground = new Mesher({});
  const beds = new Mesher({});
  const backs = [];
  /** Flat ground, from uA to uB and wA to wB on a lot, lift metres over the land, following it every 3 m or so. */
  const flat = (mesher, f, uA, uB, wA, wB, lift) => {
    const nu = Math.max(1, Math.ceil((uB - uA) / 3));
    const nw = Math.max(1, Math.ceil((wB - wA) / 3));
    const corners = [];
    for (let j = 0; j <= nw; j++) {
      for (let i = 0; i <= nu; i++) {
        const [x, z] = f.xz(uA + ((uB - uA) * i) / nu, wA + ((wB - wA) * j) / nw);
        corners.push([x, land.height(x, z) + lift, z]);
      }
    }
    const at = (i, j) => corners[j * (nu + 1) + i];
    for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) mesher.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], [0, 1, 0], () => []);
  };
  /** A fence from (u, w) a to b on a lot. */
  const run = (f, a, b, kind, colour, seed) => fence(fences, land, f.xz(...a), f.xz(...b), kind, colour, seed, obstacles);

  // Each lot's neighbour before it along its street, if they share a boundary.
  const before = new Map();
  const byStreet = new Map();
  for (const house of houses) {
    const key = `${house.lot.road.index} ${house.lot.side}`;
    if (!byStreet.has(key)) byStreet.set(key, []);
    byStreet.get(key).push(house);
  }
  for (const list of byStreet.values()) {
    list.sort((a, b) => a.lot.s - b.lot.s);
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1].lot, list[i].lot];
      if (Math.abs(b.s - b.width / 2 - (a.s + a.width / 2)) < 0.6) before.set(list[i], list[i - 1]);
    }
  }

  for (const house of houses) {
    const { lot } = house;
    const plan = lot.house;
    const { garden, front, drive, driveAt, driveWidth, porch, door, garage, carport, along, wide, deep, style } = plan;
    const f = frame(lot);
    const r = (k) => hash(lot.seed, 500 + k);
    const W = lot.width;
    const old = style === BOARDS || style === FIBRO;

    // The driveway, to the garage or under the carport; two strips of concrete at some older houses.
    const end = garage ? garage.wA : carport ? carport.wB : front + 6;
    if (old && r(0) < 0.4) for (const side of [-1, 1]) flat(ground, f, driveAt + side * 0.75 - 0.32, driveAt + side * 0.75 + 0.32, 0.05, end, 0.03);
    else flat(ground, f, driveAt - driveWidth / 2, driveAt + driveWidth / 2, 0.05, end, 0.03);
    // The path from the front door, or the verandah's steps, to the street, or across to the driveway.
    const doorstep = porch ? front - porch - 1.3 : plan.wing ? front - 0.6 : front - (old ? 0.9 : 0.4);
    if (r(1) < 0.7) flat(ground, f, door - 0.55, door + 0.55, 0.05, doorstep, 0.03);
    else {
      flat(ground, f, door - 0.55, door + 0.55, doorstep - 1.6, doorstep, 0.03);
      const [a, b] = drive > 0 ? [door + 0.55, driveAt - driveWidth / 2] : [driveAt + driveWidth / 2, door - 0.55];
      if (b > a) flat(ground, f, a, b, doorstep - 1.6, doorstep - 0.5, 0.03);
    }
    for (const [uA, uB, wA, wB] of garden.beds) flat(beds, f, uA, uB, wA, wB, 0.05);

    // The front fence, with gaps for the driveway and the path.
    const gaps = [[driveAt - driveWidth / 2 - 0.25, driveAt + driveWidth / 2 + 0.25], [door - 0.65, door + 0.65]].sort((a, b) => a[0] - b[0]);
    const pieces = [];
    let from = -W / 2 + 0.1;
    for (const [a, b] of gaps) {
      if (a > from + 0.3) pieces.push([from, a]);
      from = Math.max(from, b);
    }
    if (W / 2 - 0.1 > from + 0.3) pieces.push([from, W / 2 - 0.1]);
    const wall = style === BRICK ? house.colour : RED_BRICK;
    for (const [a, b] of pieces) {
      if (garden.fence === 'brick') {
        lowWall(out, f, land, a, b, 0.25, wall, lot.seed);
        obstacles.segment(...f.xz(a, 0.25), ...f.xz(b, 0.25), 0.12, -Infinity, Infinity);
      } else if (garden.fence === 'pickets') run(f, [a, 0.2], [b, 0.2], PICKET_FENCE, WHITE, lot.seed);
    }

    // Down the sides from just behind the front of the house, and across the back.
    const kind = garden.sides === 'steel' ? STEEL_FENCE : PALING_FENCE;
    const colour = kind === STEEL_FENCE ? STEEL[garden.steel % STEEL.length] : PALINGS[garden.steel % PALINGS.length];
    const start = Math.max(front + 1, 1);
    run(f, [W / 2, start], [W / 2, lot.depth], kind, colour, lot.seed);
    const last = before.get(house);
    if (!last) run(f, [-W / 2, start], [-W / 2, lot.depth], kind, colour, lot.seed + 1);
    else if (last.lot.depth < lot.depth - 0.5) run(f, [-W / 2, last.lot.depth], [-W / 2, lot.depth], kind, colour, lot.seed + 1);
    backs.push({ a: f.xz(-W / 2, lot.depth), b: f.xz(W / 2, lot.depth), kind, colour, seed: lot.seed + 2 });
    // Across from the house to the side fences: a gate on the side away from the driveway, and behind the carport.
    const [u0, u1] = [along - wide / 2, along + wide / 2];
    if (drive > 0) run(f, [-W / 2, start], [u0, start], kind, colour, lot.seed + 3);
    else run(f, [u1, start], [W / 2, start], kind, colour, lot.seed + 3);
    if (!garage) {
      const gate = carport ? carport.wB + 0.3 : front + 6.5;
      if (drive > 0) run(f, [u1, gate], [W / 2, gate], kind, colour, lot.seed + 4);
      else run(f, [-W / 2, gate], [u0, gate], kind, colour, lot.seed + 4);
    }

    // The letterbox, at the front beside the driveway.
    const lu = driveAt - drive * (driveWidth / 2 + 0.45);
    const lg = land.height(...f.xz(lu, 0.35));
    if (garden.letterbox === 'brick') {
      walls(out, f, { uA: lu - 0.21, uB: lu + 0.21, wA: 0.14, wB: 0.56, bottom: lg - 0.2, top: lg + 1.05, look: { style: BRICK, flags: PLAIN, colour: wall, top: 1.05, frame: 0, seed: lot.seed + 5, floor: lg } });
      box(out.trims, f, { uA: lu - 0.25, uB: lu + 0.25, wA: 0.1, wB: 0.6, bottom: lg + 1.05, top: lg + 1.11 }, CONCRETE);
      box(out.trims, f, { uA: lu - 0.12, uB: lu + 0.12, wA: 0.12, wB: 0.14, bottom: lg + 0.78, top: lg + 0.84 }, [0.01, 0.01, 0.01], false);
      obstacles.circle(...f.xz(lu, 0.35), 0.3);
    } else {
      box(out.trims, f, { uA: lu - 0.045, uB: lu + 0.045, wA: 0.31, wB: 0.4, bottom: lg - 0.2, top: lg + 0.95 }, TIMBER, false);
      box(out.trims, f, { uA: lu - 0.16, uB: lu + 0.16, wA: 0.15, wB: 0.58, bottom: lg + 0.95, top: lg + 1.22 }, LETTERBOXES[Math.floor(r(2) * LETTERBOXES.length)]);
      obstacles.circle(...f.xz(lu, 0.35), 0.12);
    }

    // Out the back: a rotary clothes line, and a garden shed in the far corner on the driveway's side.
    const yard = front + deep + 1.5;
    if (garden.line && lot.depth - yard > 6) {
      const [cu, cw] = [along + (r(3) - 0.5) * 3, yard + (lot.depth - yard) * 0.45];
      const g = land.height(...f.xz(cu, cw));
      box(out.trims, f, { uA: cu - 0.03, uB: cu + 0.03, wA: cw - 0.03, wB: cw + 0.03, bottom: g - 0.2, top: g + 2.25 }, GALVANISED, false);
      const turn = r(4) * Math.PI;
      for (const angle of [turn, turn + Math.PI / 2]) {
        const [du, dw] = [Math.cos(angle) * 1.35, Math.sin(angle) * 1.35];
        arm(out.trims, f, [cu - du, cw - dw], [cu + du, cw + dw], g + 2.1, GALVANISED);
      }
      obstacles.circle(...f.xz(cu, cw), 0.06);
    }
    if (garden.shed && lot.depth - yard > 5) {
      const su = drive * (W / 2 - 1.5);
      const sw = lot.depth - 1.2;
      shed(out, f, land, su - 1.15, su + 1.15, sw - 0.8, sw + 0.8, colour, obstacles);
    }
    // Bins out on the nature strip by the kerb, beside the driveway's crossing.
    // On the far side of the crossing from the house, unless that is past the end of the lot; and only on this street's own strip, not round a corner.
    const way = Math.abs(driveAt + drive * (driveWidth / 2 + 2.3)) < W / 2 - 0.4 ? drive : -drive;
    const bu = driveAt + way * (driveWidth / 2 + 1.2);
    const w = -(FOOTPATH - KERB_BACK) + 0.5;
    const kerbside = land.network.nearest(...f.xz(bu + way * 0.4, w), 30);
    if (garden.bins && kerbside?.road === lot.road && kerbside.edge > KERB_BACK) {
      for (let k = 0; k < 2; k++) {
        const u = bu + way * k * 0.75;
        const g = land.height(...f.xz(u, w));
        box(out.trims, f, { uA: u - 0.29, uB: u + 0.29, wA: w - 0.35, wB: w + 0.35, bottom: g - 0.05, top: g + 0.95 }, BIN);
        box(out.trims, f, { uA: u - 0.31, uB: u + 0.31, wA: w - 0.38, wB: w + 0.38, bottom: g + 0.95, top: g + 1.02 }, LIDS[(k + Math.floor(r(5) * 3)) % 3]);
      }
    }
  }

  // The back fences, without the doubled parts where two lots back onto each other.
  for (let i = 0; i < backs.length; i++) backs[i].keep = [[0, Math.hypot(backs[i].b[0] - backs[i].a[0], backs[i].b[1] - backs[i].a[1])]];
  for (let i = 0; i < backs.length; i++) {
    for (let j = i + 1; j < backs.length; j++) {
      const [p, q] = [backs[i], backs[j]];
      const length = q.keep.length ? Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) : 0;
      if (!length || Math.abs(p.a[0] - q.a[0]) > 60 || Math.abs(p.a[1] - q.a[1]) > 60) continue;
      const [ux, uz] = [(q.b[0] - q.a[0]) / length, (q.b[1] - q.a[1]) / length];
      const across = (x, z) => Math.abs((x - q.a[0]) * uz - (z - q.a[1]) * ux);
      if (across(...p.a) > 0.9 || across(...p.b) > 0.9) continue;
      const t = [p.a, p.b].map(([x, z]) => (x - q.a[0]) * ux + (z - q.a[1]) * uz).sort((a, b) => a - b);
      q.keep = q.keep.flatMap(([a, b]) => [[a, Math.min(b, t[0])], [Math.max(a, t[1]), b]]).filter(([a, b]) => b - a > 0.3);
    }
  }
  for (const back of backs) {
    const length = Math.hypot(back.b[0] - back.a[0], back.b[1] - back.a[1]);
    for (const [a, b] of back.keep) {
      const at = (t) => [back.a[0] + ((back.b[0] - back.a[0]) * t) / length, back.a[1] + ((back.b[1] - back.a[1]) * t) / length];
      fence(fences, land, at(a), at(b), back.kind, back.colour, back.seed, obstacles);
    }
  }

  const group = new Group();
  group.name = 'gardens';
  for (const [mesher, material, name, shadows] of [[fences, fenceMaterial(), 'fences', true], [ground, paving, 'driveways and paths', false], [beds, mulchMaterial(), 'garden beds', false]]) {
    const mesh = new Mesh(mesher.geometry(), material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = shadows;
    if (shadows) mesh.layers.enable(FAR_SHADOW);
    group.add(mesh);
  }
  return { group };
}

/** A fence from (x, z) a to b, in panels that follow the ground every 4.8 m or so; its posts are drawn on, every 2.4 m. */
function fence(mesher, land, a, b, kind, colour, seed, obstacles) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.3) return;
  const height = HEIGHT[kind];
  const n = [(b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length];
  const count = Math.ceil(length / 4.8);
  let gq = land.height(...a);
  for (let k = 0; k < count; k++) {
    const [t0, t1] = [k / count, (k + 1) / count];
    const p = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
    const q = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
    const gp = gq;
    gq = land.height(...q);
    mesher.face([[p[0], gp - 0.08, p[1]], [q[0], gq - 0.08, q[1]], [q[0], gq + height, q[1]], [p[0], gp + height, p[1]]], n, (c) => {
      const atP = Math.abs(c[0] - p[0]) + Math.abs(c[2] - p[1]) < 1e-6;
      return [colour, [length * (atP ? t0 : t1), c[1] - (atP ? gp : gq), kind, hash(seed, 9)]];
    });
  }
  obstacles.segment(a[0], a[1], b[0], b[1], 0.06);
}

/** A low wall of brick along the front, with a pier at each end and every 2.4 m, capped. */
function lowWall(out, f, land, a, b, w, colour, seed) {
  const g = (u) => land.height(...f.xz(u, w));
  const look = (floor) => ({ style: BRICK, flags: PLAIN, colour, top: 1, frame: 0, seed, floor });
  const count = Math.max(1, Math.round((b - a) / 2.4));
  for (let k = 0; k < count; k++) {
    const [u0, u1] = [a + ((b - a) * k) / count, a + ((b - a) * (k + 1)) / count];
    const ground = Math.min(g(u0), g(u1));
    walls(out, f, { uA: u0, uB: u1, wA: w - 0.06, wB: w + 0.06, bottom: ground - 0.2, top: ground + 0.62, look: look(ground) });
    box(out.trims, f, { uA: u0, uB: u1, wA: w - 0.09, wB: w + 0.09, bottom: ground + 0.62, top: ground + 0.67 }, CONCRETE);
  }
  for (let k = 0; k <= count; k++) {
    const u = a + ((b - a) * k) / count;
    const ground = g(u);
    walls(out, f, { uA: u - 0.17, uB: u + 0.17, wA: w - 0.17, wB: w + 0.17, bottom: ground - 0.2, top: ground + 0.8, look: look(ground) });
    box(out.trims, f, { uA: u - 0.2, uB: u + 0.2, wA: w - 0.2, wB: w + 0.2, bottom: ground + 0.8, top: ground + 0.86 }, CONCRETE);
  }
}

/** One arm of a rotary clothes line, from (u, w) a to b at height y. */
function arm(mesher, f, a, b, y, colour) {
  const [pa, pb] = [f.at(...a, y), f.at(...b, y)];
  const d = [pb[0] - pa[0], pb[2] - pa[2]];
  const size = Math.hypot(...d);
  const side = [(-d[1] / size) * 0.02, (d[0] / size) * 0.02];
  const at = (p, s, dy) => [p[0] + side[0] * s, p[1] + dy, p[2] + side[1] * s];
  mesher.face([at(pa, -1, 0.02), at(pb, -1, 0.02), at(pb, 1, 0.02), at(pa, 1, 0.02)], [0, 1, 0], () => [colour]);
  mesher.face([at(pa, 1, -0.02), at(pb, 1, -0.02), at(pb, 1, 0.02), at(pa, 1, 0.02)], [side[0] * 50, 0, side[1] * 50], () => [colour]);
  mesher.face([at(pa, -1, -0.02), at(pb, -1, -0.02), at(pb, -1, 0.02), at(pa, -1, 0.02)], [-side[0] * 50, 0, -side[1] * 50], () => [colour]);
}

/** A garden shed of ribbed steel, with a roof falling to the back. */
function shed(out, f, land, uA, uB, wA, wB, colour, obstacles) {
  const ground = land.height(...f.xz((uA + uB) / 2, (wA + wB) / 2));
  const [low, front, back] = [ground - 0.2, ground + 2.1, ground + 1.9];
  const corners = [[uA, wA, front], [uB, wA, front], [uB, wB, back], [uA, wB, back]];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [corners[k], corners[(k + 1) % 4]];
    const [pa, pb] = [f.at(a[0], a[1], 0), f.at(b[0], b[1], 0)];
    const along = [(pb[0] - pa[0]), (pb[2] - pa[2])];
    const size = Math.hypot(...along);
    const n = [along[1] / size, 0, -along[0] / size];
    const quad = [[pa[0], low, pa[2]], [pb[0], low, pb[2]], [pb[0], b[2], pb[2]], [pa[0], a[2], pa[2]]];
    const outward = (quad[0][0] - f.at((uA + uB) / 2, (wA + wB) / 2, 0)[0]) * n[0] + (quad[0][2] - f.at((uA + uB) / 2, (wA + wB) / 2, 0)[2]) * n[2] > 0 ? n : [-n[0], 0, -n[2]];
    out.roofs.face(quad, outward, (c) => [colour, [Math.hypot(c[0] - pa[0], c[2] - pa[2]), c[1] - low, RIBBED], [along[0] / size, along[1] / size]]);
  }
  const top = corners.map(([u, w, y]) => f.at(u + (u > (uA + uB) / 2 ? 0.08 : -0.08), w + (w > (wA + wB) / 2 ? 0.08 : -0.08), y + 0.02));
  const way = f.way(1, 0);
  out.roofs.face(top, [0, 1, 0], (c) => [colour, [(c[0] - top[0][0]) * way[0] + (c[2] - top[0][2]) * way[2], 0, RIBBED], [way[0], way[2]]]);
  obstacles.box(...f.xz((uA + uB) / 2, (wA + wB) / 2), (wB - wA) / 2, (uB - uA) / 2, f.heading, low, front);
}

/** Fences: ribbed steel, timber palings, or white pickets with gaps between them. */
function fenceMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 colour; attribute vec4 fence; varying vec3 vColour; varying vec4 vFence;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvColour = colour; vFence = fence;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vColour; varying vec4 vFence;\n${PATTERNS}`)
      .replace(
        '#include <map_fragment>',
        `vec3 fenceColour = vColour; float fenceRough = 0.6, fenceMetal = 0.0, fenceTilt = 0.0;
        {
          float u = vFence.x, v = vFence.y, kind = vFence.z, seed = vFence.w;
          vec2 fw = fwidth(vFence.xy);
          vec3 base = vColour;
          if (kind < 0.5) {
            // Steel: a rib every 250 mm, a capping along the top, a post every 2.4 m.
            float r = u / 0.25, fr = fw.x / 0.25, f = fract(r);
            float near = 1.0 - smoothstep(0.15, 0.5, fr);
            fenceTilt = (smoothstep(0.0, 0.04, f) * (1.0 - smoothstep(0.04, 0.08, f)) - smoothstep(0.1, 0.14, f) * (1.0 - smoothstep(0.14, 0.18, f))) * 1.4 * near;
            float rail = max(within(vec2(0.0, v - 1.77), vec2(1.0, 0.035), fw), within(vec2(0.0, v - 0.03), vec2(1.0, 0.06), fw));
            float post = pulses(u / 2.4 + 0.01, 0.02, fw.x / 2.4);
            fenceColour = base * (1.0 - 0.05 * pulses(r, 0.18, fr)) * (1.0 - 0.12 * max(rail, post));
            fenceRough = 0.45;
            fenceMetal = 0.2;
          } else if (kind < 1.5) {
            // Timber palings, each 100 mm wide and weathered its own way, with rails behind.
            float p = u / 0.1, fp = fw.x / 0.1;
            float near = 1.0 - smoothstep(0.3, 0.8, fp);
            vec3 timber = base * (1.0 + near * (0.36 * houseHash(vec2(floor(p), seed * 17.0)) - 0.18));
            timber *= 0.9 + 0.2 * mix(0.5, houseNoise(vec2(p * 3.0, v * 1.5)), near);
            float rails = max(within(vec2(0.0, v - 0.3), vec2(1.0, 0.04), fw), within(vec2(0.0, v - 1.5), vec2(1.0, 0.04), fw));
            fenceColour = mix(timber, vec3(0.02), 0.75 * pulses(p, 0.05, fp)) * (1.0 - 0.15 * rails);
            fenceRough = 0.9;
          } else {
            // Pickets, 70 mm wide with gaps as wide, pointed, on two rails.
            float p = u / 0.14, f = fract(p), fp = fw.x / 0.14;
            float picket = clamp((0.25 - abs(f - 0.25)) / max(fp, 1e-4) + 0.5, 0.0, 1.0);
            picket *= step(v, 0.95 - abs(f - 0.25) * 0.28);
            float rails = max(within(vec2(0.0, v - 0.22), vec2(1.0, 0.035), fw), within(vec2(0.0, v - 0.7), vec2(1.0, 0.035), fw));
            if (max(picket, rails) < 0.5) discard;
            fenceColour = base * (0.92 + 0.08 * houseNoise(vec2(u * 2.0, v)));
            fenceRough = 0.7;
          }
        }
        diffuseColor.rgb = fenceColour;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fenceRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fenceMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + vec3(fenceTilt, 0.0, 0.0) * 0.5);');
  };
  material.customProgramCacheKey = () => 'fences';
  return breathe(material);
}

/** Beds of dark bark mulch. */
function mulchMaterial() {
  const material = new MeshStandardMaterial({ color: '#4a3526', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PATTERNS}`).replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        vec2 p = vAirPlace.xz;
        float near = 1.0 - smoothstep(0.004, 0.02, length(fwidth(p)));
        float chips = mix(0.5, houseNoise(p * 26.0) * 0.6 + houseNoise(p * 61.0) * 0.4, near);
        diffuseColor.rgb *= (0.55 + 0.8 * chips) * (0.85 + 0.3 * houseNoise(p * 2.3));
      }`,
    );
  };
  material.customProgramCacheKey = () => 'mulch';
  return breathe(material);
}
