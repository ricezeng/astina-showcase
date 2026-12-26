import { BufferGeometry, Color, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial } from 'three';
import { breathe } from './air.js';
import { Mesher } from './houses.js';

// The town's power poles: hardwood poles with a cross-arm for the high voltage lines on three
// insulators at the top, and one for the four low voltage lines below; a street light on every
// other pole, out over the road; a transformer on some. The lines sag between the poles, and from
// the nearest pole one comes down to the front of each house.

const colour = (hex) => new Color(hex).toArray();
const TIMBER = colour('#6d6255');
const ARM = colour('#5e5145');
const PORCELAIN = colour('#cfccc2');
const STEEL = colour('#8f9396');
const LAMP = colour('#b9bcba');
const TANK = colour('#7d8581');
/** Where the lines are held, across the pole (toward the road is less than 0) and up it. */
const HIGH = { y: 10.12, across: [-1.3, -0.3, 0.7] };
const LOW = { y: 8.72, across: [-1.15, -0.65, -0.15, 0.35] };
const SAG = { high: 0.012, low: 0.016, service: 0.02 }; // how far a line sags in its middle, for each metre of its span squared, over 100

/** poles: from town.js, each { x, y, z, heading, road, s }. houses: from houses.js. */
export function createPoles(poles, houses) {
  const group = new Group();
  group.name = 'poles';
  const parts = new Mesher({ color: 3 });
  // Along each road in turn: a street light on every other pole, a transformer on every sixth.
  const byRoad = new Map();
  for (const pole of poles) {
    if (!byRoad.has(pole.road)) byRoad.set(pole.road, []);
    byRoad.get(pole.road).push(pole);
  }
  for (const list of byRoad.values()) {
    list.sort((a, b) => a.s - b.s);
    list.forEach((pole, k) => build(parts, pole, { light: k % 2 === 0, transformer: k % 6 === 3 }));
  }
  const mesh = new Mesh(parts.geometry(), breathe(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
  mesh.name = 'power poles';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // The lines: from pole to pole along each road, and down to each house.
  const lines = [];
  for (const [road, list] of byRoad) {
    const spans = list.map((pole, k) => [pole, list[k + 1] ?? (road.closed ? list[0] : null)]).filter(([, next]) => next);
    for (const [a, b] of spans) {
      const span = Math.hypot(b.x - a.x, b.z - a.z);
      if (span > 85) continue;
      for (const across of HIGH.across) line(lines, held(a, across, HIGH.y), held(b, across, HIGH.y), SAG.high);
      for (const across of LOW.across) line(lines, held(a, across, LOW.y), held(b, across, LOW.y), SAG.low);
    }
  }
  for (const house of houses) {
    const [x, y, z] = house.service;
    let nearest = null;
    for (const pole of byRoad.get(house.lot.road) ?? []) {
      const distance = Math.hypot(pole.x - x, pole.z - z);
      if (distance < 48 && (!nearest || distance < nearest.distance)) nearest = { pole, distance };
    }
    if (nearest) line(lines, held(nearest.pole, LOW.across[1], LOW.y - 0.05), [x, y, z], SAG.service);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(lines, 3));
  const wires = new LineSegments(geometry, breathe(new LineBasicMaterial({ color: '#202020' })));
  wires.name = 'power lines';
  group.add(wires);
  return group;
}

/** Where on pole a line is held: across it, and y up it. */
function held(pole, across, y) {
  const [s, c] = [Math.sin(pole.heading), Math.cos(pole.heading)];
  return [pole.x + across * c, pole.y + y, pole.z - across * s];
}

/** A line from a to b, sagging, as short straight pieces into lines. */
function line(lines, a, b, sag) {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const drop = (sag * span * span) / 100;
  const pieces = Math.max(2, Math.ceil(span / 5));
  let last = a;
  for (let k = 1; k <= pieces; k++) {
    const t = k / pieces;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * drop * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    lines.push(...last, ...p);
    last = p;
  }
}

/** One pole, with its arms, insulators, and its street light or transformer if it has one. */
function build(mesher, pole, { light, transformer }) {
  const [s, c] = [Math.sin(pole.heading), Math.cos(pole.heading)];
  // Places on the pole: across it (toward the road is less than 0), up it, and along the road.
  const at = (across, up, along) => [pole.x + across * c + along * s, pole.y + up, pole.z - across * s + along * c];
  const way = (across, up, along) => [across * c + along * s, up, -across * s + along * c];
  column(mesher, at, way, 0, 0, -0.6, 10.3, 0.14, 0.1, 9, TIMBER);
  // The cross-arms, and the insulators on them.
  block(mesher, at, way, [-0.3, 9.95, 0], [2.6, 0.11, 0.1], ARM);
  for (const across of HIGH.across) column(mesher, at, way, across, 0, 10.0, HIGH.y, 0.05, 0.035, 6, PORCELAIN);
  block(mesher, at, way, [-0.4, 8.6, 0], [1.9, 0.1, 0.09], ARM);
  for (const across of LOW.across) column(mesher, at, way, across, 0, 8.64, LOW.y, 0.035, 0.025, 6, PORCELAIN);
  if (light) {
    // A steel arm out over the road, and the lamp at its end.
    beam(mesher, at, [-0.12, 7.75, 0], [-2.3, 8.25, 0], 0.035, STEEL);
    block(mesher, at, way, [-2.45, 8.24, 0], [0.62, 0.11, 0.26], LAMP);
  }
  if (transformer) {
    column(mesher, at, way, 0.48, 0, 6.0, 6.95, 0.3, 0.3, 10, TANK);
    for (const along of [-0.14, 0, 0.14]) column(mesher, at, way, 0.48, along, 6.95, 7.15, 0.03, 0.025, 5, PORCELAIN);
    block(mesher, at, way, [0.2, 6.5, 0], [0.3, 0.08, 0.08], STEEL);
  }
}

/** An upright round post from y0 to y1, radius r0 at the foot to r1 at the top, with sides sides, at (across, along). */
function column(mesher, at, way, across, along, y0, y1, r0, r1, sides, colour) {
  const ring = (y, r, k) => {
    const angle = (k / sides) * Math.PI * 2;
    return at(across + Math.cos(angle) * r, y, along + Math.sin(angle) * r);
  };
  const out = (k) => {
    const angle = (k / sides) * Math.PI * 2;
    return way(Math.cos(angle), 0, Math.sin(angle));
  };
  for (let k = 0; k < sides; k++) {
    const corners = [ring(y0, r0, k), ring(y0, r0, k + 1), ring(y1, r1, k + 1), ring(y1, r1, k)];
    mesher.face(corners, out(k + 0.5), () => [colour], [out(k), out(k + 1), out(k + 1), out(k)]);
  }
  const top = Array.from({ length: sides }, (_, k) => ring(y1, r1, k));
  for (let k = 1; k + 1 < sides; k++) mesher.face([top[0], top[k], top[k + 1]], [0, 1, 0], () => [colour]);
}

/** A box centred at centre (across, up, along), size big. */
function block(mesher, at, way, [x, y, z], [w, h, d], colour) {
  const corner = (i, j, k) => at(x + (i - 0.5) * w, y + (j - 0.5) * h, z + (k - 0.5) * d);
  const faces = [
    [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1], [-1, 0, 0]],
    [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0], [1, 0, 0]],
    [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1], [0, 1, 0]],
    [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0], [0, -1, 0]],
    [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, -1]],
    [[0, 0, 1], [0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]],
  ];
  for (const [a, b, c, d, n] of faces) mesher.face([corner(...a), corner(...b), corner(...c), corner(...d)], way(...n), () => [colour]);
}

/** A square bar of half-width r from a to b, each (across, up, along). */
function beam(mesher, at, a, b, r, colour) {
  const [pa, pb] = [at(...a), at(...b)];
  const d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
  const length = Math.hypot(...d);
  const t = d.map((v) => v / length);
  // Two directions square to it.
  const side = normalise([t[2], 0, -t[0]]);
  const up = [t[1] * side[2] - t[2] * side[1], t[2] * side[0] - t[0] * side[2], t[0] * side[1] - t[1] * side[0]];
  const corner = (p, i, j) => [p[0] + (side[0] * i + up[0] * j) * r, p[1] + (side[1] * i + up[1] * j) * r, p[2] + (side[2] * i + up[2] * j) * r];
  for (const [i0, j0, i1, j1, n] of [[-1, -1, 1, -1, up.map((v) => -v)], [1, -1, 1, 1, side], [1, 1, -1, 1, up], [-1, 1, -1, -1, side.map((v) => -v)]]) {
    mesher.face([corner(pa, i0, j0), corner(pa, i1, j1), corner(pb, i1, j1), corner(pb, i0, j0)], n, () => [colour]);
  }
}

function normalise(v) {
  const size = Math.hypot(...v) || 1;
  return v.map((x) => x / size);
}
