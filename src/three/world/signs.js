import { CanvasTexture, DoubleSide, Group, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { breathe } from './air.js';
import { Mesher } from './houses.js';
import { BRIDGE } from './network.js';
import { VERGE } from './land.js';

// The road signs: a give way sign where each street comes out, with the street's name and the
// name of the one it meets on blades on top; stop signs where the roads come out onto the coast
// road; 50 km/h on the way into town and 80 on the way out; a warning before each bend, with how
// fast to take it if slower than that, and before each hairpin; and brown signs to the lookout
// and the beach. They are worked out from the roads, wherever they go, and drawn on a sheet of
// pictures; their words are the site's (see content.json). Their posts stop the car.

const SHEET = 1024; // pixels along each side of the sheet of signs
const RED = '#c8102e';
const YELLOW = '#f6c700';
const BLACK = '#141414';
const WHITE = '#f6f6f2';
const BROWN = '#7a4a2a';
const BLUE = '#1d4b8f';
const FONT = 'Arial, Helvetica, sans-serif';
const GALVANISED = [0.55, 0.57, 0.58];
const CLUTTER = 30; // metres along the road within which another sign on the same side is too many
const BOTTOM = 2; // how high a sign's lower edge is

/**
 * land: see land.js. words: { streets, places }, the names on the signs, by road and place (see
 * content.json). obstacles: see obstacles.js. Built after a moment: ready resolves once it is.
 */
export function createSigns(land, words, obstacles) {
  const group = new Group();
  group.name = 'signs';
  const ready = new Promise((resolve) => setTimeout(() => {
    build(land, words, obstacles, group);
    resolve();
  }, 0));
  return { group, ready };
}

function build(land, { streets = {}, places = {} } = {}, obstacles, group) {
  const { network } = land;
  const kinds = [];
  const add = (name, px, metres, draw) => kinds.push({ name, px, metres, draw });
  add('stop', [128, 128], [0.75, 0.75], stop);
  add('giveWay', [128, 128], [0.75, 0.75], giveWay);
  for (const limit of [50, 80]) add(`limit${limit}`, [96, 128], [0.45, 0.6], (g, x, y, w, h) => speedLimit(g, x, y, w, h, limit, false));
  add('area50', [96, 160], [0.45, 0.75], (g, x, y, w, h) => speedLimit(g, x, y, w, h, 50, true));
  for (const [name, bend] of [['curveLeft', -1], ['curveRight', 1], ['hairpinLeft', -2], ['hairpinRight', 2]]) add(name, [128, 128], [0.75, 0.75], (g, x, y, w, h) => warning(g, x, y, w, h, bend));
  for (const speed of [15, 25, 35, 45, 55, 65]) add(`advise${speed}`, [128, 48], [0.6, 0.225], (g, x, y, w, h) => advisory(g, x, y, w, h, speed));
  for (const [road, name] of Object.entries(streets)) add(`street:${road}`, [512, 72], [1.3, 0.18], (g, x, y, w, h) => blade(g, x, y, w, h, name));
  for (const [place, name] of Object.entries(places)) {
    for (const side of [-1, 1]) add(`place:${place}:${side}`, [384, 112], [1.4, 0.41], (g, x, y, w, h) => tourist(g, x, y, w, h, name, side));
  }
  const sheet = drawSheet(kinds);
  const byName = Object.fromEntries(kinds.map((kind) => [kind.name, kind]));

  const plates = new Mesher({ uv: 2 });
  const posts = new Mesher({ color: 3 });
  const placed = [];
  const p = {};

  /**
   * A post at s along road, side (1 is left of the way it runs), e metres out from its surface,
   * with signs on it facing the way traffic comes: toward s's way if facing > 0. Each sign
   * [name, how high its lower edge is, turned]. Left out if too near another, or where the
   * ground drops away or another road's land is.
   */
  function post(road, s, side, e, facing, signs, { crowd = true } = {}) {
    if (!road.closed && (s < 3 || s > road.length - 3)) return false;
    road.at(s, p);
    if (p.kind === BRIDGE) return false;
    const d = side * (road.half + e);
    const [x, z] = [p.x + p.tz * d, p.z - p.tx * d];
    const near = network.nearest(x, z, 30);
    if (near?.road !== road || near.edge < 0.3) return false;
    const ground = land.height(x, z);
    if (Math.abs(ground - p.y) > 0.8) return false;
    if (crowd && placed.some((other) => (other.x - x) ** 2 + (other.z - z) ** 2 < CLUTTER ** 2 && other.side === side && other.road === road)) return false;
    placed.push({ x, z, side, road, s, facing, names: signs.map(([name]) => name) });
    const heading = Math.atan2(p.tx * facing, p.tz * facing); // the way the signs' faces look
    let top = ground;
    for (const [name, bottom, turned = 0] of signs) {
      const kind = byName[name];
      if (!kind) continue;
      plate(plates, sheet, kind, x, ground + bottom, z, heading + turned);
      top = Math.max(top, ground + bottom + kind.metres[1]);
    }
    pipe(posts, x, z, ground - 0.3, top - 0.03);
    obstacles.circle(x, z, 0.05);
    return true;
  }

  const base = (name) => name.replace(/(east|west)$/, '');
  // Where each road comes out onto another: a give way sign on its left, or a stop sign onto the coast road, with the streets' names on top.
  for (const road of network.roads) {
    for (const end of ['start', 'end']) {
      const other = network.byName[road.joins[end]] ?? null;
      if (!other) continue;
      const way = end === 'end' ? 1 : -1; // the way traffic runs toward the junction
      const s = end === 'end' ? road.length - (other.half + 1.6) : other.half + 1.6;
      const e = road.kerbs ? 1 : VERGE - 0.2;
      const signs = [[other.name === 'loop' ? 'stop' : 'giveWay', BOTTOM]];
      if (streets[base(road.name)]) signs.push([`street:${base(road.name)}`, BOTTOM + 0.95, Math.PI / 2]);
      if (streets[base(other.name)]) signs.push([`street:${base(other.name)}`, BOTTOM + 0.75, 0]);
      post(road, s, way, e, -way, signs, { crowd: false });
    }
  }

  // Into town, 50 km/h; out of it, 80.
  for (const road of network.roads) {
    if (road.kerbs) continue;
    for (const end of ['start', 'end']) {
      if (road.joins[end] !== 'ring') continue;
      const s = end === 'end' ? road.length - 70 : 70;
      const inward = end === 'end' ? 1 : -1;
      post(road, s, inward, VERGE - 0.2, -inward, [['area50', BOTTOM]]);
      post(road, s, -inward, VERGE - 0.2, inward, [['limit80', BOTTOM]]);
    }
  }

  // The places: brown signs on the road that goes past where the way to each turns off.
  for (const place of Object.keys(places)) {
    const turn = turnOff(land, place);
    if (!turn) continue;
    const { road, s, left } = turn;
    for (const way of [1, -1]) {
      const at = s - way * 110;
      const side = left * way > 0 ? -1 : 1; // the arrow points the way to turn, for traffic running way
      post(road, road.closed ? road.wrap(at) : at, way, VERGE - 0.2, -way, [[`place:${place}:${side}`, BOTTOM]]);
    }
  }

  // Before each bend in the roads out of town, a warning, and how fast to take it.
  for (const road of network.roads) {
    if (road.kerbs || road.length < 200) continue;
    for (const bend of bendsOf(road)) {
      for (const way of [1, -1]) {
        const at = way > 0 ? bend.from - 80 : bend.to + 80;
        const s = road.closed ? road.wrap(at) : at;
        const left = bend.turn * way > 0;
        const hairpin = Math.abs(bend.turn) > 2.2 && bend.radius < 45;
        const name = `${hairpin ? 'hairpin' : 'curve'}${left ? 'Left' : 'Right'}`;
        // As fast as it can be taken with a little to spare (see AS 1742.2), down to the 15, 25, 35 and so on of the plates.
        const speed = Math.max(15, Math.min(65, Math.floor((Math.sqrt(31.75 * bend.radius) - 5) / 10) * 10 + 5));
        const signs = [[name, BOTTOM + 0.3]];
        if (Math.sqrt(31.75 * bend.radius) < 70) signs.push([`advise${speed}`, BOTTOM]);
        post(road, s, way, VERGE - 0.2, -way, signs);
      }
    }
  }

  const material = new MeshStandardMaterial({ map: sheet, alphaTest: 0.5, side: DoubleSide, roughness: 0.42, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    // Their backs are bare galvanised steel.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.3, 0.31, 0.31);');
  };
  material.customProgramCacheKey = () => 'signs';
  const faces = new Mesh(plates.geometry(), breathe(material));
  faces.name = 'road signs';
  const poles = new Mesh(posts.geometry(), breathe(new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 })));
  poles.name = 'sign posts';
  for (const mesh of [faces, poles]) {
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }
  group.userData.places = placed.map(({ road, ...rest }) => ({ ...rest, road: road.name })); // for trying things out
}

/** The bends in a road: from, to along it, how far it turns (left of its way is +), and its tightest radius. */
function bendsOf(road) {
  const p = {};
  const count = Math.floor(road.length);
  const heading = new Float64Array(count + 1);
  for (let i = 0; i <= count; i++) {
    road.at(Math.min(i, road.length), p);
    heading[i] = Math.atan2(p.tx, p.tz);
  }
  const turnBetween = (a, b) => {
    const t = heading[b] - heading[a];
    return Math.atan2(Math.sin(t), Math.cos(t));
  };
  const bends = [];
  let start = -1;
  let tight = 0;
  for (let i = 5; i <= count - 5; i++) {
    const curve = Math.abs(turnBetween(i - 5, i + 5)) / 10; // radians a metre
    if (curve > 1 / 220) {
      if (start < 0) start = i;
      tight = Math.max(tight, curve);
    } else if (start >= 0) {
      let turn = 0;
      for (let k = start; k < i; k++) turn += turnBetween(k, k + 1);
      if (Math.abs(turn) > 0.4) bends.push({ from: start, to: i, turn, radius: 1 / tight });
      start = -1;
      tight = 0;
    }
  }
  // Bends close together: only the first of each run gets its warning from either side.
  return bends.filter((bend, k) => k === 0 || bend.from - bends[k - 1].to > 60);
}

/** Where the way to a place turns off the road that goes past: that road, how far along, and whether the turn is to its left. */
function turnOff(land, place) {
  const { network } = land;
  const p = {};
  if (place === 'lookout') {
    const spur = network.byName.lookout;
    const main = network.byName[spur?.joins.start];
    if (!spur || !main) return null;
    // Where along the road it leaves its middle.
    let [best, s] = [Infinity, 0];
    for (let i = 0; i < main.count; i++) {
      const distance = (main.x[i] - spur.x[0]) ** 2 + (main.z[i] - spur.z[0]) ** 2;
      if (distance < best) [best, s] = [distance, i * main.step];
    }
    spur.at(12, p);
    const ahead = main.at(s, {});
    const left = (p.x - ahead.x) * ahead.tz - (p.z - ahead.z) * ahead.tx > 0 ? 1 : -1;
    return { road: main, s, left };
  }
  if (place === 'beach') {
    const pad = land.pads.find((other) => other.name === 'beach');
    if (!pad) return null;
    const near = network.nearest(pad.x, pad.z, 200);
    if (!near) return null;
    return { road: near.road, s: near.s, left: near.d > 0 ? 1 : -1 };
  }
  return null;
}

/** One sign's face, centred across at (x, z), its lower edge at bottom, looking the way heading points. */
function plate(mesher, sheet, kind, x, bottom, z, heading) {
  const [w, h] = kind.metres;
  const n = [Math.sin(heading), 0, Math.cos(heading)];
  const right = [n[2], 0, -n[0]]; // as seen from in front
  const { u0, v0, u1, v1 } = kind.uv;
  const corner = (a, b, u, v) => Object.assign([x + right[0] * a + n[0] * 0.03, bottom + b, z + right[2] * a + n[2] * 0.03], { uv: [u, v] });
  mesher.face([corner(-w / 2, 0, u0, v0), corner(w / 2, 0, u1, v0), corner(w / 2, h, u1, v1), corner(-w / 2, h, u0, v1)], n, (c) => [c.uv]);
}

/** A round steel post from bottom to top at (x, z), as eight sides. */
function pipe(mesher, x, z, bottom, top) {
  const r = 0.03;
  for (let k = 0; k < 8; k++) {
    const [a, b] = [(k / 8) * Math.PI * 2, ((k + 1) / 8) * Math.PI * 2];
    const mid = (a + b) / 2;
    const at = (angle, y) => [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r];
    mesher.face([at(a, bottom), at(b, bottom), at(b, top), at(a, top)], [Math.cos(mid), 0, Math.sin(mid)], () => [GALVANISED]);
  }
  mesher.face([[x - r, top, z - r], [x + r, top, z - r], [x + r, top, z + r], [x - r, top, z + r]], [0, 1, 0], () => [GALVANISED]);
}

// ---------------------------------------------------------------- the sheet of signs

/** Each kind of sign drawn on one sheet, a row at a time; each kind gets where it is on it, as uv. */
function drawSheet(kinds) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHEET;
  const g = canvas.getContext('2d');
  let [x, y, row] = [0, 0, 0];
  for (const kind of kinds) {
    const [w, h] = kind.px;
    if (x + w > SHEET) [x, y, row] = [0, y + row, 0];
    kind.draw(g, x + 3, y + 3, w - 6, h - 6);
    kind.uv = { u0: (x + 3) / SHEET, u1: (x + w - 3) / SHEET, v0: 1 - (y + h - 3) / SHEET, v1: 1 - (y + 3) / SHEET };
    x += w;
    row = Math.max(row, h);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function text(g, words, x, y, w, size, colour, align = 'center') {
  g.fillStyle = colour;
  g.textAlign = align;
  g.textBaseline = 'middle';
  let px = size;
  g.font = `bold ${px}px ${FONT}`;
  while (g.measureText(words).width > w && px > 8) g.font = `bold ${--px}px ${FONT}`;
  g.fillText(words, x, y);
}

function polygon(g, points, colour) {
  g.beginPath();
  points.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  g.fillStyle = colour;
  g.fill();
}

function stop(g, x, y, w, h) {
  const octagon = (inset) => Array.from({ length: 8 }, (_, k) => {
    const angle = Math.PI / 8 + (k * Math.PI) / 4;
    const r = (w / 2 - inset) / Math.cos(Math.PI / 8);
    return [x + w / 2 + Math.cos(angle) * r, y + h / 2 + Math.sin(angle) * r];
  });
  polygon(g, octagon(0), WHITE);
  polygon(g, octagon(w * 0.035), RED);
  text(g, 'STOP', x + w / 2, y + h / 2 + 1, w * 0.78, Math.round(h * 0.3), WHITE);
}

function giveWay(g, x, y, w, h) {
  const triangle = (inset) => [[x + inset * 1.7, y + inset], [x + w - inset * 1.7, y + inset], [x + w / 2, y + h * 0.9 - inset * 2]];
  polygon(g, triangle(0), RED);
  polygon(g, triangle(w * 0.13), WHITE);
  text(g, 'GIVE', x + w / 2, y + h * 0.27, w * 0.45, Math.round(h * 0.13), BLACK);
  text(g, 'WAY', x + w / 2, y + h * 0.42, w * 0.36, Math.round(h * 0.13), BLACK);
}

function speedLimit(g, x, y, w, h, limit, area) {
  g.fillStyle = BLACK;
  g.fillRect(x, y, w, h);
  g.fillStyle = WHITE;
  g.fillRect(x + 2, y + 2, w - 4, h - 4);
  const [cx, cy, r] = [x + w / 2, y + (area ? w / 2 + 4 : h / 2), w * 0.44];
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = RED;
  g.fill();
  g.beginPath();
  g.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
  g.fillStyle = WHITE;
  g.fill();
  text(g, String(limit), cx, cy + 1, r * 1.35, Math.round(r * 1.05), BLACK);
  if (area) text(g, 'AREA', cx, y + h - (h - w) / 2 + 2, w * 0.8, Math.round(w * 0.26), BLACK);
}

function warning(g, x, y, w, h, bend) {
  const diamond = (inset) => [[x + w / 2, y + inset], [x + w - inset, y + h / 2], [x + w / 2, y + h - inset], [x + inset, y + h / 2]];
  polygon(g, diamond(0), BLACK);
  polygon(g, diamond(w * 0.045), YELLOW);
  // The arrow: up from the bottom, bending one way, or right round as a hairpin.
  const side = Math.sign(bend);
  const [cx, cy] = [x + w / 2, y + h / 2];
  g.strokeStyle = BLACK;
  g.fillStyle = BLACK;
  g.lineWidth = w * 0.075;
  g.lineCap = 'butt';
  g.beginPath();
  let tip;
  let angle;
  if (Math.abs(bend) === 1) {
    g.moveTo(cx - side * w * 0.06, cy + h * 0.27);
    g.lineTo(cx - side * w * 0.06, cy + h * 0.02);
    g.quadraticCurveTo(cx - side * w * 0.06, cy - h * 0.12, cx + side * w * 0.1, cy - h * 0.15);
    tip = [cx + side * w * 0.24, cy - h * 0.17];
    angle = side > 0 ? -0.15 : Math.PI + 0.15;
  } else {
    const r = w * 0.11;
    g.moveTo(cx - side * r, cy + h * 0.26);
    g.lineTo(cx - side * r, cy - h * 0.05);
    g.arc(cx, cy - h * 0.05, r, side > 0 ? Math.PI : 0, side > 0 ? 0 : Math.PI, side < 0);
    g.lineTo(cx + side * r, cy + h * 0.02);
    tip = [cx + side * r, cy + h * 0.17];
    angle = Math.PI / 2;
  }
  g.stroke();
  const head = w * 0.13;
  polygon(g, [
    [tip[0] + Math.cos(angle) * head * 0.2, tip[1] + Math.sin(angle) * head * 0.2],
    [tip[0] - Math.cos(angle) * head + Math.cos(angle + Math.PI / 2) * head * 0.75, tip[1] - Math.sin(angle) * head + Math.sin(angle + Math.PI / 2) * head * 0.75],
    [tip[0] - Math.cos(angle) * head - Math.cos(angle + Math.PI / 2) * head * 0.75, tip[1] - Math.sin(angle) * head - Math.sin(angle + Math.PI / 2) * head * 0.75],
  ], BLACK);
}

function advisory(g, x, y, w, h, speed) {
  g.fillStyle = BLACK;
  g.fillRect(x, y, w, h);
  g.fillStyle = YELLOW;
  g.fillRect(x + 3, y + 3, w - 6, h - 6);
  text(g, `${speed} km/h`, x + w / 2, y + h / 2 + 1, w * 0.84, Math.round(h * 0.6), BLACK);
}

function blade(g, x, y, w, h, name) {
  g.fillStyle = BLUE;
  g.fillRect(x, y, w, h);
  g.strokeStyle = WHITE;
  g.lineWidth = 3;
  g.strokeRect(x + 5, y + 5, w - 10, h - 10);
  text(g, name.toUpperCase(), x + w / 2, y + h / 2 + 1, w - 40, Math.round(h * 0.55), WHITE);
}

function tourist(g, x, y, w, h, name, side) {
  g.fillStyle = BROWN;
  g.fillRect(x, y, w, h);
  g.strokeStyle = WHITE;
  g.lineWidth = 4;
  g.strokeRect(x + 7, y + 7, w - 14, h - 14);
  const arrow = h * 0.62;
  const ax = side > 0 ? x + w - 22 - arrow : x + 22;
  // The arrow, pointing the way to turn.
  const [cy, tipX, tailX] = [y + h / 2, side > 0 ? ax + arrow : ax, side > 0 ? ax : ax + arrow];
  g.fillStyle = WHITE;
  g.fillRect(Math.min(tipX, tailX) + (side > 0 ? 0 : arrow * 0.4), cy - arrow * 0.12, arrow * 0.6, arrow * 0.24);
  polygon(g, [[tipX, cy], [tipX - side * arrow * 0.45, cy - arrow * 0.38], [tipX - side * arrow * 0.45, cy + arrow * 0.38]], WHITE);
  const room = w - arrow - 60;
  text(g, name, side > 0 ? x + 24 + room / 2 : x + w - 24 - room / 2, cy + 1, room, Math.round(h * 0.42), WHITE);
}
