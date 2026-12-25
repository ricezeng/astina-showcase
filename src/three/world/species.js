import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FROND_CELLS, GRASS_CELLS } from './leaf-art.js';

// The shapes of the coast's plants, each made once from a source of random numbers (next) and
// drawn many times over: tall forest gums with pale trunks and high, open crowns; crooked woodland
// gums that fork low; rainforest trees with dense, dark, round crowns; tree ferns; scrub; ground
// ferns; and clumps of grass. Each returns its bark and its leaves (see foliage.js), and how tall it
// is. Their leaves are cards with sprays of leaves on them, lit as if each crown were round.
// flex: how far each point moves in the wind (see WIND in foliage.js). low: the same plant in fewer
// pieces, to be drawn far off and in the far shadows: from the same numbers, it has the same shape.

const UP = new Vector3(0, 1, 0);

/** Tall and straight, with a pale trunk that branches only near the top. About 25 m. */
export function forestGum(next, { low = false } = {}) {
  const trunkHeight = 15 + next() * 3;
  const lean = 0.3 + next() * 0.5;
  const sway = 0.2;
  const trunk = new CylinderGeometry(0.12, 0.38, trunkHeight, low ? 5 : 9, low ? 3 : 10, true).translate(0, trunkHeight / 2, 0);
  flare(trunk, 0.5, 2.6);
  bend(trunk, lean, sway);
  const at = (y) => onBend(y, trunkHeight, lean, sway);
  const parts = [trunk];
  const clusters = [];
  for (let k = 0; k < 6; k++) {
    const turn = (k / 6) * Math.PI * 2 + next() * 0.8;
    const rise = 0.3 + next() * 0.45; // from upright
    const long = 4.5 + next() * 3;
    const from = at(trunkHeight * (0.62 + 0.36 * next()));
    const way = heading(turn, rise);
    parts.push(limb(from, way, long, 0.13, 0.045, low ? 3 : 6));
    const fork = from.clone().addScaledVector(way, long * 0.55);
    const side = way.clone().applyAxisAngle(UP, (next() < 0.5 ? -1 : 1) * (0.5 + next() * 0.5)).add(new Vector3(0, 0.25, 0)).normalize();
    if (!low) parts.push(limb(fork, side, long * 0.55, 0.07, 0.03, 5));
    clusters.push([from.clone().addScaledVector(way, long), 3.2 + next() * 1.2], [fork.clone().addScaledVector(side, long * 0.55), 2.8 + next() * 0.8]);
    if (next() < 0.6) clusters.push([from.clone().addScaledVector(way, long * 0.4).add(new Vector3(0, 0.7, 0)), 2.4]);
  }
  clusters.push([at(trunkHeight).add(new Vector3(0, 1.6, 0)), 3.4]);
  return tree(parts, clusters, next, { height: trunkHeight + 7, top: 0.55, bark: '#d2c9b6', foot: '#8e8576', footUp: 3.5, low });
}

/** Shorter, leaning and crooked, forking low into a few wide limbs. About 13 m. */
export function woodlandGum(next, { low = false } = {}) {
  const trunkHeight = 3.5 + next() * 2.5;
  const lean = 0.4 + next() * 0.8;
  const sway = 0.3;
  const trunk = new CylinderGeometry(0.2, 0.32, trunkHeight, low ? 5 : 8, low ? 2 : 5, true).translate(0, trunkHeight / 2, 0);
  flare(trunk, 0.35, 1.4);
  bend(trunk, lean, sway);
  const top = onBend(trunkHeight, trunkHeight, lean, sway);
  const parts = [trunk];
  const clusters = [];
  const limbs = 3 + (next() < 0.5 ? 1 : 0);
  for (let k = 0; k < limbs; k++) {
    const turn = (k / limbs) * Math.PI * 2 + next() * 1.0;
    const long = 3.5 + next() * 2.5;
    const way = heading(turn, 0.45 + next() * 0.5);
    parts.push(limb(top, way, long, 0.17, 0.08, low ? 4 : 7));
    const end = top.clone().addScaledVector(way, long);
    clusters.push([top.clone().addScaledVector(way, long * 0.6).add(new Vector3(0, 0.6, 0)), 2.4 + next() * 0.6]);
    for (const hand of [-1, 1]) {
      const side = way.clone().applyAxisAngle(UP, hand * (0.4 + next() * 0.5)).add(new Vector3(0, 0.2, 0)).normalize();
      const reach = 2.5 + next() * 2;
      if (!low) parts.push(limb(end, side, reach, 0.08, 0.03, 5));
      clusters.push([end.clone().addScaledVector(side, reach), 2.6 + next() * 0.8], [end.clone().addScaledVector(side, reach * 0.5).add(new Vector3(0, 0.45, 0)), 2.2]);
    }
    clusters.push([end.clone().add(new Vector3(0, 0.8, 0)), 2.6]);
  }
  return tree(parts, clusters, next, { height: top.y + 6, top: 0.35, bark: '#cfb9a2', foot: '#978877', footUp: 1.2, low });
}

/** A rainforest tree: a dark trunk, buttressed at its foot, and a dense, round crown. About 18 m. */
export function rainTree(next, { low = false } = {}) {
  const trunkHeight = 8 + next() * 2;
  const lean = 0.25;
  const sway = 0.15;
  const trunk = new CylinderGeometry(0.18, 0.34, trunkHeight, low ? 5 : 8, low ? 2 : 6, true).translate(0, trunkHeight / 2, 0);
  flare(trunk, 0.8, 1.8);
  bend(trunk, lean, sway);
  const top = onBend(trunkHeight, trunkHeight, lean, sway);
  const middle = top.clone().add(new Vector3(0, 4, 0));
  const parts = [trunk];
  for (let k = 0; k < 6; k++) parts.push(limb(top, heading((k / 6) * Math.PI * 2 + next() * 0.6, 0.5 + next() * 0.4), 3.5 + next() * 1.5, 0.12, 0.05, low ? 3 : 6));
  const clusters = [];
  const count = 30;
  for (let k = 0; k < count; k++) {
    const y = 1 - 1.7 * ((k + 0.5) / count); // the upper part of a ball
    const across = Math.sqrt(Math.max(0, 1 - y * y));
    const turn = k * 2.39996 + next() * 0.3;
    clusters.push([middle.clone().add(new Vector3(Math.cos(turn) * across * 4.6, y * 3.6, Math.sin(turn) * across * 4.6)), 3.4 + next() * 0.9]);
  }
  return tree(parts, clusters, next, { height: middle.y + 3.6, top: 0.25, bark: '#7a7066', foot: '#5d554c', footUp: 2, middle, low });
}

/** A tree fern: a dark, furry trunk and a crown of long arching fronds. About 4 m. */
export function treeFern(next, { low = false } = {}) {
  const trunkHeight = 2.4 + next() * 1.6;
  const trunk = new CylinderGeometry(0.13, 0.17, trunkHeight, low ? 4 : 7, low ? 1 : 3, true).translate(0, trunkHeight / 2, 0);
  bend(trunk, 0.2, 0.1);
  const top = onBend(trunkHeight, trunkHeight, 0.2, 0.1);
  const fronds = [];
  for (let k = 0; k < 13; k++) {
    fronds.push(frond(top, (k / 13) * Math.PI * 2 + next() * 0.4, 2.2 + next() * 0.6, 0.62, 0.85 + next() * 0.3, -0.7, FROND_CELLS[k % 4], 0.12, next, low ? 3 : 5));
  }
  const height = trunkHeight + 1.2;
  return { bark: finishBark([trunk], height, 0.12, '#3d3027', '#2f251e', 1), leaves: mergeGeometries(fronds), height };
}

/** Ferns on the forest floor, fronds arching out from one spot. About 1 m. */
export function groundFern(next, { low = false } = {}) {
  const fronds = [];
  for (let k = 0; k < 9; k++) {
    fronds.push(frond(new Vector3(0, 0.03, 0), (k / 9) * Math.PI * 2 + next() * 0.5, 0.8 + next() * 0.4, 0.32, 1.0 + next() * 0.3, -0.25, FROND_CELLS[k % 4], 0.05, next, low ? 3 : 5));
  }
  return { leaves: mergeGeometries(fronds), height: 1 };
}

/** Low, round clumps of small leaves on a few thin stems. About 1.6 m. */
export function scrub(next, { low = false } = {}) {
  const clusters = [];
  for (let k = 0; k < 6; k++) {
    const turn = (k / 6) * Math.PI * 2 + next();
    clusters.push([new Vector3(Math.cos(turn) * 0.5, 0.55 + next() * 0.45, Math.sin(turn) * 0.5), 1.0 + next() * 0.45]);
  }
  clusters.push([new Vector3(0, 1.15, 0), 1.2]);
  const stems = [0, 1, 2].map((k) => limb(new Vector3(0, 0, 0), heading(k * 2.1 + next(), 0.3 + next() * 0.3), 0.9, 0.04, 0.02, 4));
  return tree(low ? [] : stems, clusters, next, { height: 1.6, top: 0.06, bark: '#6d6250', foot: '#5a5042', footUp: 0.3, middle: new Vector3(0, 0.75, 0), low });
}

/** A clump of grass: a few tufts and stems on cards round one spot, lit like the ground under them. */
export function grassClump(next) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colours = [];
  const flexes = [];
  for (let card = 0; card < 5; card++) {
    const turn = (card / 5) * Math.PI + next() * 0.5;
    const [u0, v0, u1, v1] = GRASS_CELLS[Math.floor(next() * GRASS_CELLS.length)];
    const tall = 0.45 + next() * 0.3;
    const wide = (tall * (u1 - u0)) / (v1 - v0); // as wide for its height as its cell
    const centre = new Vector3((next() - 0.5) * 0.5, -0.03, (next() - 0.5) * 0.5);
    const across = new Vector3(Math.cos(turn), 0, Math.sin(turn));
    const shade = 0.85 + next() * 0.25;
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
      const point = centre.clone().addScaledVector(across, (s * wide) / 2).add(new Vector3(0, t * tall, 0));
      positions.push(point.x, point.y, point.z);
      normals.push(0, 1, 0);
      uvs.push(s < 0 ? u0 : u1, t ? v0 : v1);
      colours.push(shade, shade, shade);
      flexes.push(0.05 * t, 0.025 * t);
    }
  }
  return { leaves: geometryOf({ positions, normals, uvs, colours, flexes }), height: 0.6 };
}

// ---------------------------------------------------------------- parts

/** A way to grow: turned round the upright by turn, and leaning rise from it. */
function heading(turn, rise) {
  return new Vector3(Math.sin(rise) * Math.cos(turn), Math.cos(rise), Math.sin(rise) * Math.sin(turn));
}

/** A branch from from along way, long metres, thinning from r0 to r1. */
function limb(from, way, long, r0, r1, sides) {
  const branch = new CylinderGeometry(r1, r0, long, sides, sides > 4 ? 2 : 1, true).translate(0, long / 2, 0);
  branch.applyQuaternion(new Quaternion().setFromUnitVectors(UP, way)).translate(from.x, from.y, from.z);
  return branch;
}

/** Leans a cylinder over by lean metres at its top, curving as it goes, and wavers it by sway. */
function bend(geometry, lean, sway) {
  const { position } = geometry.attributes;
  let top = 0;
  for (let i = 0; i < position.count; i++) top = Math.max(top, position.getY(i));
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i) / top;
    position.setX(i, position.getX(i) + lean * t * t);
    position.setZ(i, position.getZ(i) + sway * Math.sin(t * 3));
  }
}

/** Where the middle of a bent trunk is at height y. */
function onBend(y, height, lean, sway) {
  const t = y / height;
  return new Vector3(lean * t * t, y, sway * Math.sin(t * 3));
}

/** Widens a trunk towards its foot, by up to amount of itself, over its lowest over metres. */
function flare(geometry, amount, over) {
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y >= over) continue;
    const grow = 1 + amount * (1 - y / over) ** 2;
    position.setX(i, position.getX(i) * grow);
    position.setZ(i, position.getZ(i) * grow);
  }
}

/** The bark's parts as one shape, coloured foot to top, moving more the higher it is. */
function finishBark(parts, height, top, colour, footColour, footUp) {
  const merged = mergeGeometries(parts.map((part) => {
    part.deleteAttribute('uv');
    return part;
  }));
  const { position } = merged.attributes;
  const [main, foot] = [new Color(colour), new Color(footColour)];
  const colours = new Float32Array(position.count * 3);
  const flexes = new Float32Array(position.count * 2);
  const mixed = new Color();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    mixed.copy(foot).lerp(main, Math.min(1, Math.max(0, y / footUp)));
    colours.set([mixed.r, mixed.g, mixed.b], i * 3);
    flexes[i * 2] = top * Math.min(1, Math.max(0, y / height)) ** 2;
  }
  merged.setAttribute('color', new Float32BufferAttribute(colours, 3));
  merged.setAttribute('flex', new Float32BufferAttribute(flexes, 2));
  return merged;
}

/** A tree from its bark and the clusters of leaves round its branches; low: their cards two by two, not three. */
function tree(parts, clusters, next, { height, top, bark, foot, footUp, middle, low }) {
  const centre = middle ?? clusters.reduce((sum, [point]) => sum.add(point), new Vector3()).divideScalar(clusters.length);
  return { bark: parts.length ? finishBark(parts, height, top, bark, foot, footUp) : null, leaves: crown(clusters, centre, next, height, top, low ? 2 : 3), height };
}

/**
 * Each cluster as three cards crossing each other, turned at random. Their normals point away
 * from the middle of the whole crown, so that it is lit as one round mass: lighter on the side of
 * the sun and darker on the other. A cluster moves with the branch it is on, and its leaves flutter.
 */
function crown(clusters, middle, next, height, top, cards) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colours = [];
  const flexes = [];
  const axis = new Vector3();
  const turn = new Quaternion();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  for (const [centre, size] of clusters) {
    const shade = 0.82 + next() * 0.3;
    const bend = top * Math.min(1, Math.max(0, centre.y / height)) ** 2;
    const tilt = new Quaternion().setFromAxisAngle(axis.set(next() - 0.5, 0, next() - 0.5).normalize(), (next() - 0.5) * 0.8);
    for (let card = 0; card < cards; card++) {
      turn.setFromAxisAngle(axis.set(0, 1, 0), (card / cards) * Math.PI + next() * 0.3).premultiply(tilt);
      for (const [u, v] of corners) {
        const point = new Vector3(u * size * 0.5, v * size * 0.5, 0).applyQuaternion(turn).add(centre);
        const out = point.clone().sub(middle).normalize().multiplyScalar(0.8).add(new Vector3(0, 0.45, 0)).normalize();
        positions.push(point.x, point.y, point.z);
        normals.push(out.x, out.y, out.z);
        uvs.push((u + 1) / 2, (1 - v) / 2);
        colours.push(shade, shade, shade);
        flexes.push(bend, 0.05 + 0.03 * size / 3);
      }
    }
  }
  return geometryOf({ positions, normals, uvs, colours, flexes });
}

/**
 * A frond from from, turned round the upright by turn: a strip long metres and wide across,
 * rising at first at angle rise and arching down to drop at its tip. cell: where its picture is.
 */
function frond(from, turn, long, wide, rise, drop, [u0, v0, u1, v1], flutter, next, steps) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colours = [];
  const flexes = [];
  const out = new Vector3(Math.cos(turn), 0, Math.sin(turn));
  const across = new Vector3(-Math.sin(turn), 0, Math.cos(turn));
  const facing = out.clone().multiplyScalar(0.35).add(new Vector3(0, 0.9, 0)).normalize();
  const spine = [from.clone()];
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) / steps;
    const angle = rise + (drop - rise) * s ** 1.4;
    spine.push(spine.at(-1).clone().addScaledVector(out, Math.cos(angle) * (long / steps)).addScaledVector(UP, Math.sin(angle) * (long / steps)));
  }
  const shade = 0.85 + next() * 0.25;
  const vertex = (i, side) => {
    const s = i / steps;
    const point = spine[i].clone().addScaledVector(across, (side * wide) / 2);
    positions.push(point.x, point.y, point.z);
    normals.push(facing.x, facing.y, facing.z);
    uvs.push(side < 0 ? u0 : u1, v1 + (v0 - v1) * s);
    colours.push(shade, shade, shade);
    flexes.push(0.04, flutter * s);
  };
  for (let i = 0; i < steps; i++) {
    for (const [k, side] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) vertex(i + k, side);
  }
  return geometryOf({ positions, normals, uvs, colours, flexes });
}

function geometryOf({ positions, normals, uvs, colours, flexes }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  geometry.setAttribute('flex', new Float32BufferAttribute(flexes, 2));
  return geometry;
}
