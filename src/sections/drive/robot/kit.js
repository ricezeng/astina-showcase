import { atOnce } from '../../../lib/slowly.js';
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Euler, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';

// Builds machines out of bevelled blocks, turned parts, plates, pipes and bolts. Everything ends
// up in one geometry. Each vertex knows which moving part it belongs to and what it is made of.
// Metres. In an outline or a ring the points run anticlockwise, seen from outside.

/** What a surface is made of. The colours are up to the machine: see machine.js. */
export const FINISH = { frame: 0, armour: 1, accent: 2, chrome: 3, rubber: 4, glow: 5, brass: 6, dark: 7 };

const RAD = Math.PI / 180;

/** tile: metres of surface in one tile of the textures. */
export function createKit({ tile = 1.7 } = {}) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const looks = [];
  const parts = [];
  const indices = [];
  const stack = [new Matrix4()];
  let mirrored = false;
  let part = 0;
  let shift = 0; // moves the texture, so that no two parts look alike
  const p = new Vector3();
  const n = new Vector3();
  const [e1, e2] = [new Vector3(), new Vector3()];

  function vertex(at, normal, finish, wear) {
    const matrix = stack.at(-1);
    p.set(...at).applyMatrix4(matrix);
    n.set(...normal).transformDirection(matrix);
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    if (ay > ax && ay > az) uvs.push(p.x / tile + shift, p.z / tile);
    else if (ax > az) uvs.push(p.z / tile + shift, p.y / tile);
    else uvs.push(p.x / tile + shift, p.y / tile);
    looks.push(finish, 255, Math.round(wear * 255), Math.round(((shift * 7.3) % 1) * 255));
    parts.push(part);
    return parts.length - 1;
  }
  const triangle = (a, b, c) => (mirrored ? indices.push(a, c, b) : indices.push(a, b, c));

  /** A flat face with any number of corners. */
  function face(points, finish, wear = 0) {
    e1.set(points[1][0] - points[0][0], points[1][1] - points[0][1], points[1][2] - points[0][2]);
    e2.set(points[2][0] - points[0][0], points[2][1] - points[0][1], points[2][2] - points[0][2]);
    e1.cross(e2);
    if (e1.lengthSq() < 1e-14 && points.length > 3) {
      e1.set(points[2][0] - points[0][0], points[2][1] - points[0][1], points[2][2] - points[0][2]);
      e2.set(points[3][0] - points[0][0], points[3][1] - points[0][1], points[3][2] - points[0][2]);
      e1.cross(e2);
    }
    if (e1.lengthSq() < 1e-14) return;
    e1.normalize();
    const normal = [e1.x, e1.y, e1.z];
    const ids = points.map((point) => vertex(point, normal, finish, wear));
    for (let i = 2; i < ids.length; i++) triangle(ids[0], ids[i - 1], ids[i]);
  }

  /** Runs fn with everything moved. at in metres, turn in degrees about x, y and z, in the order y, x, z. mirror swaps left and right. */
  function within({ at = [0, 0, 0], turn = [0, 0, 0], scale = 1, mirror = false }, fn) {
    const matrix = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(turn[0] * RAD, turn[1] * RAD, turn[2] * RAD, 'YXZ')), new Vector3(scale * (mirror ? -1 : 1), scale, scale));
    stack.push(stack.at(-1).clone().multiply(matrix));
    if (mirror) mirrored = !mirrored;
    fn();
    if (mirror) mirrored = !mirrored;
    stack.pop();
  }

  /** From here on, what is made belongs to this moving part. */
  function begin(index) {
    part = index;
    shift = (index * 0.37 + 0.11) % 1;
  }

  /**
   * A block whose cross-section changes on the way up. sections: [y, width, depth, corner, x, z]
   * from the bottom to the top. Its corners are cut off, and so are the edges of its ends.
   */
  function loft(sections, { finish = FINISH.frame, bevel = 0.018, open = false } = {}) {
    const list = sections.map(([y, w, d, corner = bevel, x = 0, z = 0]) => ({ y, w, d, corner: Math.min(corner, w * 0.49, d * 0.49), x, z }));
    if (!open) {
      const inset = (s, y) => ({ ...s, y, w: Math.max(0.001, s.w - 2 * bevel), d: Math.max(0.001, s.d - 2 * bevel), corner: Math.max(0.0005, s.corner - bevel * 0.6) });
      const [first, last] = [list[0], list.at(-1)];
      list[0] = { ...first, y: first.y + bevel, edge: true };
      list[list.length - 1] = { ...last, y: last.y - bevel };
      list.unshift(inset(first, first.y));
      list.push({ ...inset(last, last.y), edge: true });
    }
    const ring = ({ y, w, d, corner: c, x, z }) => {
      const [a, b] = [w / 2, d / 2];
      return [[a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b]].map(([u, v]) => [x + u, y, z + v]);
    };
    const rings = list.map(ring);
    for (let i = 1; i < rings.length; i++) {
      const [low, high] = [rings[i - 1], rings[i]];
      for (let k = 0; k < 8; k++) {
        const next = (k + 1) % 8;
        const cut = k % 2 === 0; // the cut corners
        face([low[k], high[k], high[next], low[next]], finish, list[i].edge ? 1 : cut && list[i].corner < 0.05 ? 1 : 0);
      }
    }
    face(rings[0].slice(), finish);
    face(rings.at(-1).slice().reverse(), finish);
  }

  /** A block round its middle. taper: how much smaller the top is in width and depth, slant: how far it is moved. */
  function block([w, h, d], { at, turn, bevel = 0.018, taper = [1, 1], slant = [0, 0], corner = bevel, finish = FINISH.frame } = {}) {
    within({ at, turn }, () => loft([[-h / 2, w, d, corner], [h / 2, w * taper[0], d * taper[1], corner, slant[0], slant[1]]], { finish, bevel: Math.min(bevel, h * 0.3) }));
  }

  /** A plain box round its middle, without cut edges: twelve triangles, for the many and the far. */
  function box([w, h, d], { at, turn, taper = [1, 1], slant = [0, 0], finish = FINISH.frame } = {}) {
    const ring = (y, a, b, x, z) => [[a, y, -b], [a, y, b], [-a, y, b], [-a, y, -b]].map(([u, v, t]) => [u + x, v, t + z]);
    within({ at, turn }, () => {
      const [low, high] = [ring(-h / 2, w / 2, d / 2, 0, 0), ring(h / 2, (w / 2) * taper[0], (d / 2) * taper[1], ...slant)];
      for (let i = 0; i < 4; i++) face([low[i], high[i], high[(i + 1) % 4], low[(i + 1) % 4]], finish);
      face(low, finish);
      face(high.slice().reverse(), finish);
    });
  }

  /** Armour plate: an outline in x and y, its face towards +z, with a bevelled edge. bend: how far the sides are bent back, in metres. */
  function plate(outline, thick, { at, turn, bevel = 0.015, bend = 0, finish = FINISH.armour } = {}) {
    const count = outline.length;
    const inner = outline.map((point, i) => {
      const [before, after] = [outline[(i + count - 1) % count], outline[(i + 1) % count]];
      const a = [point[0] - before[0], point[1] - before[1]];
      const b = [after[0] - point[0], after[1] - point[1]];
      const [la, lb] = [Math.hypot(...a), Math.hypot(...b)];
      const na = [-a[1] / la, a[0] / la];
      const nb = [-b[1] / lb, b[0] / lb];
      const k = bevel / Math.max(0.35, 1 + na[0] * nb[0] + na[1] * nb[1]);
      return [point[0] + (na[0] + nb[0]) * k, point[1] + (na[1] + nb[1]) * k];
    });
    const wide = Math.max(...outline.map(([x]) => Math.abs(x))) || 1;
    const back = (x) => -bend * (Math.abs(x) / wide) ** 1.5;
    const put = ([x, y], z) => [x, y, z + back(x)];
    within({ at, turn }, () => {
      const triangles = ShapeUtils.triangulateShape(outline.map(([x, y]) => new Vector2(x, y)), []);
      for (const [a, b, c] of triangles) {
        face([put(inner[a], thick), put(inner[b], thick), put(inner[c], thick)], finish);
        face([put(outline[a], 0), put(outline[c], 0), put(outline[b], 0)], finish);
      }
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        face([put(outline[i], 0), put(outline[next], 0), put(outline[next], thick - bevel), put(outline[i], thick - bevel)], finish);
        face([put(outline[i], thick - bevel), put(outline[next], thick - bevel), put(inner[next], thick), put(inner[i], thick)], finish, 1);
      }
    });
  }

  /** Something turned on a lathe, round the y axis. outline: [radius, y] from the bottom to the top. */
  function turned(outline, { at, turn, sides = 20, finish = FINISH.frame, finishes = null } = {}) {
    const slopes = outline.slice(1).map(([r, y], i) => {
      const [dr, dy] = [r - outline[i][0], y - outline[i][1]];
      const l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l, l];
    });
    const blend = (i, k) => {
      const [a, b] = [slopes[i], slopes[k]];
      return b && a[0] * b[0] + a[1] * b[1] > 0.8 ? [a[0] + b[0], a[1] + b[1]] : a; // smooth over shallow angles only
    };
    within({ at, turn }, () => {
      slopes.forEach((slope, i) => {
        const [r0, y0] = outline[i];
        const [r1, y1] = outline[i + 1];
        if (r0 < 1e-5 && r1 < 1e-5) return;
        const wear = slope[2] < 0.03 && Math.abs(slope[0] * slope[1]) > 0.2 ? 1 : 0;
        const material = finishes?.[i] ?? finish;
        const [low, high] = [blend(i, i - 1), blend(i, i + 1)];
        const rows = [];
        for (let s = 0; s <= sides; s++) {
          const angle = (s / sides) * Math.PI * 2;
          const [c, d] = [Math.cos(angle), -Math.sin(angle)];
          rows.push([vertex([r0 * c, y0, r0 * d], [low[0] * c, low[1], low[0] * d], material, wear), vertex([r1 * c, y1, r1 * d], [high[0] * c, high[1], high[0] * d], material, wear)]);
        }
        for (let s = 0; s < sides; s++) {
          const [[a, b], [c, d]] = [rows[s], rows[s + 1]];
          if (r0 > 1e-5) triangle(a, c, d);
          if (r1 > 1e-5) triangle(a, d, b);
        }
      });
    });
  }

  /** A disc or a drum with bevelled edges, round the y axis. */
  function drum(radius, height, { bevel = 0.012, ...rest } = {}) {
    const h = height / 2;
    turned([[0, -h], [radius - bevel, -h], [radius, -h + bevel], [radius, h - bevel], [radius - bevel, h], [0, h]], rest);
  }

  /** A joint with its axis along x: a drum with a step and a ring of bolts on both sides. */
  function hinge(radius, width, { at = [0, 0, 0], finish = FINISH.frame, cap = FINISH.accent, bolts = 6 } = {}) {
    within({ at, turn: [0, 0, 90] }, () => {
      const h = width / 2;
      const r = radius;
      const half = [[0, 0], [r, 0], [r, h - 0.03], [r - 0.02, h - 0.012], [r * 0.8, h - 0.012], [r * 0.76, h - 0.03], [r * 0.6, h - 0.03], [r * 0.56, h + 0.006], [r * 0.3, h + 0.012], [r * 0.24, h - 0.004], [0, h - 0.004]];
      const kinds = [finish, finish, finish, finish, finish, FINISH.dark, cap, cap, cap, FINISH.dark];
      turned(half.slice(1), { finishes: kinds.slice(1) });
      within({ turn: [180, 0, 0] }, () => turned(half.slice(1), { finishes: kinds.slice(1) }));
      for (const side of [1, -1]) {
        for (let i = 0; i < bolts; i++) {
          const angle = (i / bolts) * Math.PI * 2;
          drum(0.013, 0.02, { at: [Math.cos(angle) * r * 0.9, side * (h - 0.008), Math.sin(angle) * r * 0.9], sides: 6, bevel: 0.003, finish: FINISH.chrome });
        }
      }
    });
  }

  /** A pipe or cable through these points. */
  function pipe(points, radius, { finish = FINISH.rubber, sides = 7, steps = points.length * 4, rings = 0 } = {}) {
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)), false, 'centripetal');
    const frames = curve.computeFrenetFrames(steps, false);
    const rows = [];
    const at = new Vector3();
    for (let i = 0; i <= steps; i++) {
      curve.getPointAt(i / steps, at);
      const r = radius * (rings ? 1 + 0.16 * Math.cos((i / steps) * rings * Math.PI * 2) : 1);
      const row = [];
      for (let s = 0; s <= sides; s++) {
        const angle = (s / sides) * Math.PI * 2;
        const [c, d] = [Math.cos(angle), Math.sin(angle)];
        const [a, b] = [frames.normals[i], frames.binormals[i]];
        const out = [a.x * c + b.x * d, a.y * c + b.y * d, a.z * c + b.z * d];
        row.push(vertex([at.x + out[0] * r, at.y + out[1] * r, at.z + out[2] * r], out, finish, 0));
      }
      rows.push(row);
    }
    for (let i = 0; i < steps; i++) {
      for (let s = 0; s < sides; s++) {
        const [a, b, c, d] = [rows[i][s], rows[i][s + 1], rows[i + 1][s], rows[i + 1][s + 1]];
        triangle(a, b, d);
        triangle(a, d, c);
      }
    }
  }

  /** Cooling slats in a dark opening, facing +z. */
  function vent(w, h, count, { at, turn, deep = 0.04, finish = FINISH.dark, slat = FINISH.frame } = {}) {
    within({ at, turn }, () => {
      block([w, h, deep], { at: [0, 0, -deep / 2], bevel: 0.006, finish });
      for (let i = 0; i < count; i++) block([w * 0.92, (h / count) * 0.5, deep * 0.8], { at: [0, ((i + 0.5) / count - 0.5) * h, 0.004], turn: [28, 0, 0], bevel: 0.004, finish: slat });
    });
  }

  /** Small things scattered over a flat area that faces +z, for the look of machinery. random: 0 to 1. */
  function clutter(w, h, count, random, { at, turn, high = 0.05, finishes = [FINISH.frame, FINISH.dark, FINISH.accent] } = {}) {
    within({ at, turn }, () => {
      for (let i = 0; i < count; i++) {
        const [a, b] = [(0.08 + random() ** 2 * 0.3) * w, (0.08 + random() ** 2 * 0.3) * h];
        const [x, y] = [(random() - 0.5) * (w - a), (random() - 0.5) * (h - b)];
        const finish = finishes[Math.floor(random() * finishes.length)];
        const z = high * (0.3 + 0.7 * random());
        if (random() < 0.18) drum(Math.min(a, b) * 0.5, z * 1.6, { at: [x, y, z * 0.5], turn: [90, 0, 0], sides: 12, bevel: 0.005, finish });
        else block([a, b, z], { at: [x, y, z / 2], bevel: 0.006, finish });
      }
    });
  }

  function build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    const packed = new Int8Array((normals.length / 3) * 4);
    for (let i = 0, k = 0; i < normals.length; i += 3, k += 4) for (let c = 0; c < 3; c++) packed[k + c] = Math.round(normals[i + c] * 127);
    geometry.setAttribute('normal', new BufferAttribute(packed, 4, true));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setAttribute('look', new BufferAttribute(new Uint8Array(looks), 4));
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(parts), 1));
    geometry.setIndex(new BufferAttribute(parts.length > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), 1));
    return geometry;
  }

  return {
    within, begin, face, loft, block, box, plate, turned, drum, hinge, pipe, vent, clutter, build,
    /** Left (side 1) and right (side -1), built the same way and mirrored. */
    both(fn) {
      for (const side of [1, -1]) within({ mirror: side < 0 }, () => fn(side));
    },
  };
}

/**
 * Soft shadows where parts are close together, worked out once for a machine that stands still.
 * matrices: where each part is. others: points on things that also take away light, as x, y, z.
 * CELL: how finely, in metres; it looks about ten times that far.
 */
export const shade = (...a) => atOnce(shading(...a));

/** The same, bit by bit: see lib/slowly.js. */
export function* shading(geometry, matrices, others = [], CELL = 0.055) {
  const { position, normal, look, skinIndex } = geometry.attributes;
  const index = geometry.index.array;
  const count = position.count;
  const place = new Float32Array(count * 3);
  const facing = new Float32Array(count * 3);
  const v = new Vector3();
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < count; i++) {
    const matrix = matrices[skinIndex.array[i]];
    v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(place, i * 3);
    low.min(v);
    high.max(v);
    v.fromBufferAttribute(normal, i).transformDirection(matrix).toArray(facing, i * 3);
  }
  const size = [0, 1, 2].map((k) => Math.ceil((high.getComponent(k) - low.getComponent(k)) / CELL) + 3);
  const cells = new Uint8Array(size[0] * size[1] * size[2]);
  const cell = (x, y, z) => {
    const [i, j, k] = [Math.floor((x - low.x) / CELL) + 1, Math.floor((y - low.y) / CELL) + 1, Math.floor((z - low.z) / CELL) + 1];
    return i < 0 || j < 0 || k < 0 || i >= size[0] || j >= size[1] || k >= size[2] ? -1 : (k * size[1] + j) * size[0] + i;
  };
  const fill = (x, y, z) => {
    const c = cell(x, y, z);
    if (c >= 0) cells[c] = 1;
  };
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const long = Math.max(Math.hypot(place[b] - place[a], place[b + 1] - place[a + 1], place[b + 2] - place[a + 2]), Math.hypot(place[c] - place[a], place[c + 1] - place[a + 1], place[c + 2] - place[a + 2]));
    const steps = Math.max(1, Math.min(44, Math.ceil(long / (CELL * 0.8))));
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; i + j <= steps; j++) {
        const [s, r] = [i / steps, j / steps];
        fill(...[0, 1, 2].map((k) => place[a + k] + (place[b + k] - place[a + k]) * s + (place[c + k] - place[a + k]) * r));
      }
    }
    if (t % 9000 === 0) yield;
  }
  for (let i = 0; i < others.length; i += 3) fill(others[i], others[i + 1], others[i + 2]);
  const WAYS = Array.from({ length: 22 }, (_, i) => {
    const y = 1 - ((i + 0.5) / 22) * 2;
    const r = Math.sqrt(1 - y * y);
    return [Math.cos(i * 2.399963) * r, y, Math.sin(i * 2.399963) * r];
  });
  const REACH = [1.7, 2.8, 4.3, 6.5, 9.5].map((s) => s * CELL);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [place[i * 3], place[i * 3 + 1], place[i * 3 + 2]];
    const [nx, ny, nz] = [facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]];
    let open = 0;
    let all = 0;
    for (const way of WAYS) {
      const toward = way[0] * nx + way[1] * ny + way[2] * nz;
      if (toward < 0.12) continue;
      all += toward;
      let seen = 1;
      for (let s = 0; s < REACH.length; s++) {
        const c = cell(x + nx * CELL * 0.9 + way[0] * REACH[s], y + ny * CELL * 0.9 + way[1] * REACH[s], z + nz * CELL * 0.9 + way[2] * REACH[s]);
        if (c >= 0 && cells[c]) {
          seen = s / (REACH.length + 1);
          break;
        }
      }
      open += toward * seen;
    }
    look.array[i * 4 + 1] = Math.round(255 * (0.12 + 0.88 * (open / all)));
    if (i % 1500 === 1499) yield;
  }
  look.needsUpdate = true;
}
