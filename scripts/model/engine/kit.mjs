// Tools for building the engine: parts that hold shapes by material, ready-made pieces (bolts,
// hoses, pulleys, lettering) and the model file. Sizes in metres. The engine's own axes: x along
// the crankshaft towards the gearbox (the car's left), y up, z forward (the exhaust side).

import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Matrix4, Quaternion,
  ShapePath, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh as triangles } from './sdf.mjs';

export const v3 = (x, y, z) => new Vector3(x, y, z);

// ---- Placing things

/** Moves to x, y, z. */
export const at = (x, y, z) => new Matrix4().makeTranslation(x, y, z);

/** Stands a piece made along +y on point p, pointing the way given. spin turns it round that way first. */
export function aim(p, way, spin = 0) {
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...way).normalize());
  const m = new Matrix4().makeRotationY(spin);
  return new Matrix4().compose(new Vector3(...p), q, new Vector3(1, 1, 1)).multiply(m);
}

/** Turns round x, y or z by an angle in radians, about point p. */
export function turn(axis, angle, p = [0, 0, 0]) {
  const r = new Matrix4()[`makeRotation${axis.toUpperCase()}`](angle);
  return at(...p).multiply(r).multiply(at(-p[0], -p[1], -p[2]));
}

export const chain = (...matrices) => matrices.reduce((all, m) => all.multiply(m), new Matrix4());

// ---- The model

export class Model {
  constructor() {
    this.parts = [];
  }

  /**
   * A part of its own in the file. pivot: the point it turns round, if it moves. way: where its own
   * y axis points, if not up, so that it can be stretched along that. extras: kept in the file for
   * the site, such as { inside: true } for the parts that only show when the engine is seen through.
   */
  part(name, pivot = null, { way = null, extras = null } = {}) {
    const part = new Part(name, pivot, way, extras);
    this.parts.push(part);
    return part;
  }
}

export class Part {
  constructor(name, pivot, way = null, extras = null) {
    this.name = name;
    this.pivot = pivot;
    this.turned = way && new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...way).normalize());
    this.extras = extras;
    this.pieces = new Map(); // material name -> geometries
  }

  /** Adds a three.js geometry, in engine axes (or round the pivot), after moving it by m. */
  add(material, geometry, m = null) {
    const g = plain(geometry);
    if (m) g.applyMatrix4(m);
    if (this.pivot) g.translate(-this.pivot[0], -this.pivot[1], -this.pivot[2]);
    if (this.turned) g.applyQuaternion(this.turned.clone().invert());
    if (!this.pieces.has(material)) this.pieces.set(material, []);
    this.pieces.get(material).push(g);
    return this;
  }

  /** Adds a shape from sdf.mjs, turned into triangles cell metres apart. */
  cast(material, shape, cell = 0.002, m = null) {
    const { positions, normals, indices } = triangles(shape, cell);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(positions, 3));
    g.setAttribute('normal', new BufferAttribute(normals, 3));
    g.setIndex(new BufferAttribute(indices, 1));
    return this.add(material, g, m);
  }

  /** Each material's pieces as one geometry. */
  merged() {
    return [...this.pieces].map(([material, list]) => [material, mergeGeometries(list, false)]);
  }
}

/** Only positions, normals and corners, always indexed, so that pieces can be merged. */
function plain(geometry) {
  let g = new BufferGeometry();
  g.setAttribute('position', geometry.getAttribute('position').clone());
  if (geometry.index) g.setIndex(geometry.index.clone());
  if (geometry.getAttribute('normal')) g.setAttribute('normal', geometry.getAttribute('normal').clone());
  else {
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals();
  }
  if (!g.index) g = mergeVertices(g, 1e-7);
  g.setIndex(new BufferAttribute(Uint32Array.from(g.index.array), 1));
  return g;
}

/** Several pieces as one geometry. */
export function merge(list) {
  return mergeGeometries(list.map(plain));
}

/** Smooth across gentle bends, sharp across creases steeper than the angle in degrees. */
export function creased(geometry, angle = 35) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  return mergeVertices(toCreasedNormals(g, (angle * Math.PI) / 180), 1e-7);
}

// ---- Ready-made pieces. Each is made along +y unless it says otherwise.

/**
 * Turned round the y axis: points are [radius, height], going round anticlockwise: outwards along the
 * bottom, up the outside, inwards along the top. Listed the other way, the part would be inside out,
 * drawn from within and shaded black, so the build stops.
 */
export function lathe(profile, segments = 48) {
  let area = 0;
  profile.forEach(([r0, y0], i) => {
    const [r1, y1] = profile[(i + 1) % profile.length];
    area += r0 * y1 - r1 * y0;
  });
  if (area < -1e-9) throw new Error(`lathe: this outline goes round clockwise, which would turn the part inside out. List its points the other way round: ${JSON.stringify(profile)}`);
  return creased(new LatheGeometry(profile.map(([r, y]) => new Vector2(Math.max(r, 1e-5), y)), segments), 40);
}

/** A cylinder from height 0 to h. */
export function cylinder(radius, h, segments = 32, top = radius) {
  return new CylinderGeometry(top, radius, h, segments, Math.max(1, Math.round(h / 0.01)), false).translate(0, h / 2, 0);
}

/** A box with rounded edges, its middle at the origin. Long faces get extra rows, for the soft shading. */
export function roundBox(w, h, d, r = 0.002, step = 0.012) {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
  return subdivide(g, step);
}

/** A tube through the points (smoothly bent): radius r. */
export function tube(points, r, { radial = 12, step = 0.006, closed = false } = {}) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed, 'centripetal');
  const g = new TubeGeometry(curve, Math.max(4, Math.ceil(curve.getLength() / step)), r, radial, closed);
  return closed ? g : capped(g, curve, r, radial);
}

/** A rubber hose: like a tube, with ribs if it is a corrugated one. ribs: metres between them. */
export function hose(points, r, { ribs = 0, depth = 0.08, radial = 16 } = {}) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'centripetal');
  const length = curve.getLength();
  const steps = Math.ceil(length / (ribs ? ribs / 6 : 0.006));
  const frames = curve.computeFrenetFrames(steps, false);
  const positions = [];
  const normals = [];
  const index = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const p = curve.getPointAt(u);
    const wave = ribs ? 1 + depth * Math.cos((u * length * 2 * Math.PI) / ribs) : 1;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).add(frames.binormals[i].clone().multiplyScalar(Math.sin(a)));
      positions.push(...p.clone().addScaledVector(n, r * wave).toArray());
      normals.push(...n.toArray());
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return capped(g, curve, r, radial);
}

/** Closes both ends of a tube with flat caps. */
function capped(g, curve, r, radial) {
  const caps = [0, 1].map((u) => {
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).multiplyScalar(u === 0 ? -1 : 1);
    return new CylinderGeometry(r, r, 0.0001, radial, 1, false).applyMatrix4(aim(p.toArray(), t.toArray()));
  });
  return mergeGeometries([plain(g), ...caps.map(plain)]);
}

/** A hexagon-headed bolt with a flange, the head on y = 0 to h, for thread size m in metres. */
export function bolt(m = 0.008, { flange = true, length = 0 } = {}) {
  const s = m * 1.55; // across the flats
  const h = m * 0.62;
  const parts = [];
  const head = new CylinderGeometry(s / Math.sqrt(3), s / Math.sqrt(3), h, 6, 1).translate(0, h / 2 + (flange ? m * 0.22 : 0), 0);
  parts.push(head.toNonIndexed());
  // A small chamfer on top
  parts.push(new CylinderGeometry(s * 0.42, s * 0.5, m * 0.08, 24, 1).translate(0, h + (flange ? m * 0.22 : 0) + m * 0.04, 0).toNonIndexed());
  if (flange) parts.push(lathe([[0, 0], [s * 0.95, 0], [s * 1.0, m * 0.08], [s * 0.98, m * 0.18], [s * 0.6, m * 0.24], [0, m * 0.24]], 24).toNonIndexed());
  if (length) parts.push(cylinder(m / 2, length, 12).translate(0, -length, 0).toNonIndexed());
  return creased(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; })), 30);
}

/** A nut on a stud end, like bolt(). */
export function nut(m = 0.008) {
  const s = m * 1.55, h = m * 0.8;
  const body = new CylinderGeometry(s / Math.sqrt(3), s / Math.sqrt(3), h, 6, 1).translate(0, h / 2, 0).toNonIndexed();
  const stud = cylinder(m * 0.45, h + m * 0.5, 12).toNonIndexed();
  return creased(mergeGeometries([body, stud].map((g) => { g.deleteAttribute('uv'); return g; })), 30);
}

/** A spring-band hose clamp round a hose of radius r: a band and its two ears. Made round +y. */
export function clamp(r, width = 0.008) {
  const band = lathe([[r + 0.0003, -width / 2], [r + 0.0012, -width / 2], [r + 0.0012, width / 2], [r + 0.0003, width / 2]], 40);
  const ear = roundBox(0.003, width * 0.8, 0.012, 0.0008);
  return mergeGeometries([band, ear.clone().translate(-0.0035, 0, r + 0.005), ear.translate(0.0035, 0, r + 0.005)].map(plain));
}

/** Adds extra rows to long flat faces, so the baked shading has corners to sit on. */
export function subdivide(geometry, step) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (let pass = 0; pass < 6; pass++) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const out = [];
    const outN = [];
    let split = false;
    for (let t = 0; t < p.count; t += 3) {
      const a = new Vector3().fromBufferAttribute(p, t), b = new Vector3().fromBufferAttribute(p, t + 1), c = new Vector3().fromBufferAttribute(p, t + 2);
      const na = new Vector3().fromBufferAttribute(n, t), nb = new Vector3().fromBufferAttribute(n, t + 1), nc = new Vector3().fromBufferAttribute(n, t + 2);
      const edges = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
      const longest = Math.max(...edges);
      if (longest <= step) {
        out.push(a, b, c);
        outN.push(na, nb, nc);
        continue;
      }
      split = true;
      const k = edges.indexOf(longest);
      const [p0, p1, p2] = [[a, b, c], [b, c, a], [c, a, b]][k];
      const [n0, n1, n2] = [[na, nb, nc], [nb, nc, na], [nc, na, nb]][k];
      const m = p0.clone().lerp(p1, 0.5), nm = n0.clone().lerp(n1, 0.5).normalize();
      out.push(p0, m, p2, m, p1, p2);
      outN.push(n0, nm, n2, nm, n1, n2);
    }
    g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(out.flatMap((v) => v.toArray())), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(outN.flatMap((v) => v.toArray())), 3));
    if (!split) break;
  }
  return mergeVertices(g, 1e-7);
}

// ---- Lettering

/**
 * Raised lettering from letters.json (made by letters.py from the site's own font). Lies in the x-y
 * plane, reading along +x, standing up +y, raised along +z from 0 to depth. height: of the capitals
 * (or of the small letters, with small: true). track: extra space between letters, as a share of the height.
 */
export function lettering(letters, text, { height, depth = 0.0012, small = false, bevel = 0.0004, wide = 1 }) {
  const entry = letters.texts[text];
  if (!entry) throw new Error(`letters.json has no "${text}": run letters.py with it`);
  const scale = height / (small ? letters.x : letters.cap);
  const path = new ShapePath();
  for (const op of entry.ops) {
    const [kind, ...n] = op;
    const p = n.map((value, i) => value * scale * (i % 2 === 0 ? wide : 1));
    if (kind === 'M') path.moveTo(p[0], p[1]);
    else if (kind === 'L') path.lineTo(p[0], p[1]);
    else if (kind === 'Q') path.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else if (kind === 'C') path.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
  }
  const shapes = path.toShapes(false);
  const g = new ExtrudeGeometry(shapes, { depth: Math.max(depth - bevel, 0.0001), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelOffset: -bevel * 0.7, bevelSegments: 2, curveSegments: 5 });
  g.translate(-(entry.width * scale * wide) / 2, 0, 0);
  return creased(g, 50);
}

/**
 * The outline of some lettering as flat polylines in metres, read along +x, centred on x = 0 with
 * the baseline on y = 0. inside(x, y) gives the signed distance to it, negative inside the letters.
 */
export function outline(letters, text, { height, small = false }) {
  const entry = letters.texts[text];
  const scale = height / (small ? letters.x : letters.cap);
  const shift = (entry.width * scale) / 2;
  const path = new ShapePath();
  for (const [kind, ...n] of entry.ops) {
    const p = n.map((value, i) => value * scale - (i % 2 === 0 ? shift : 0));
    if (kind === 'M') path.moveTo(p[0], p[1]);
    else if (kind === 'L') path.lineTo(p[0], p[1]);
    else if (kind === 'Q') path.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else if (kind === 'C') path.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
  }
  const loops = path.subPaths.map((sub) => sub.getPoints(6).map((v) => [v.x, v.y]));
  return { loops, inside: (x, y) => signedDistance(loops, x, y) };
}

/** Distance to the nearest edge of some closed polylines, negative inside them (even-odd). */
export function signedDistance(loops, x, y) {
  let d = Infinity;
  let inside = false;
  for (const loop of loops) {
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [ax, ay] = loop[j], [bx, by] = loop[i];
      const ex = bx - ax, ey = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
      d = Math.min(d, Math.hypot(x - ax - ex * t, y - ay - ey * t));
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) * ex) / (ey || 1e-12)) inside = !inside;
    }
  }
  return inside ? -d : d;
}

/**
 * A thin stamped sheet over a grid: point(i, j) gives [position, outward normal, raised by] for
 * column i of columns and row j of rows. The sheet is thick metres, from the given surface inwards,
 * with its edges closed.
 */
export function sheet(columns, rows, point, thick) {
  const front = [];
  const back = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const [p, n, raised] = point(i, j);
      front.push(...[0, 1, 2].map((k) => p[k] + n[k] * raised));
      back.push(...[0, 1, 2].map((k) => p[k] + n[k] * (raised - thick)));
    }
  }
  const grid = (positions, flip) => {
    const index = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const a = j * (columns + 1) + i, b = a + columns + 1;
        if (flip) index.push(a, a + 1, b, a + 1, b + 1, b);
        else index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  // Round the rim: the corners where front and back meet
  const rim = [];
  const ring = [];
  for (let i = 0; i <= columns; i++) ring.push([i, 0]);
  for (let j = 1; j <= rows; j++) ring.push([columns, j]);
  for (let i = columns - 1; i >= 0; i--) ring.push([i, rows]);
  for (let j = rows - 1; j > 0; j--) ring.push([0, j]);
  const at = ([i, j], list) => list.slice((j * (columns + 1) + i) * 3, (j * (columns + 1) + i) * 3 + 3);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    rim.push(...at(a, front), ...at(b, back), ...at(a, back), ...at(a, front), ...at(b, front), ...at(b, back));
  }
  const edge = new BufferGeometry();
  edge.setAttribute('position', new BufferAttribute(new Float32Array(rim), 3));
  edge.computeVertexNormals();
  const g = mergeGeometries([plain(grid(front, false)), plain(grid(back, true)), plain(edge)]);
  return g;
}

// ---- The model file

/**
 * Writes the model as a glTF file with gltf-transform: one node per part (at its pivot) with its
 * mesh in a child node, one primitive per material. Materials carry only their names: their looks
 * are in the site's code. moved(part): how far to move a part besides, if at all. extras: kept on
 * the scene, for the site.
 */
export async function write(model, file, offset = [0, 0, 0], { moved = null, extras = null } = {}) {
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene('engine');
  if (extras) scene.setExtras(extras);
  const materials = new Map();
  const material = (name) => {
    if (!materials.has(name)) materials.set(name, document.createMaterial(name));
    return materials.get(name);
  };
  let count = 0;
  for (const part of model.parts) {
    const shift = moved?.(part) ?? [0, 0, 0];
    const node = document.createNode(part.name).setTranslation((part.pivot ?? [0, 0, 0]).map((v, i) => v + offset[i] + shift[i]));
    if (part.turned) node.setRotation(part.turned.toArray());
    if (part.extras) node.setExtras(part.extras);
    const mesh = document.createMesh(part.name);
    for (const [name, g] of part.merged()) {
      const accessor = (array, type) => document.createAccessor().setArray(array).setType(type).setBuffer(buffer);
      const primitive = document.createPrimitive()
        .setAttribute('POSITION', accessor(Float32Array.from(g.getAttribute('position').array), 'VEC3'))
        .setAttribute('NORMAL', accessor(Float32Array.from(g.getAttribute('normal').array), 'VEC3'))
        .setIndices(accessor(Uint32Array.from(g.index.array), 'SCALAR'))
        .setMaterial(material(name));
      mesh.addPrimitive(primitive);
      count += g.index.count / 3;
    }
    node.addChild(document.createNode(`${part.name}Mesh`).setMesh(mesh));
    scene.addChild(node);
  }
  await new NodeIO().write(file, document);
  return count;
}
