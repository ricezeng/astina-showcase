// Shapes given by their distance to the surface, turned into triangles. The castings are made
// this way: their parts blend into each other with rounded fillets, the way cast metal does.
// Sizes are in metres. A shape is { d(x, y, z), lo, hi }: d is negative inside, and lo and hi
// are the corners of a box round it.

const { abs, min, max, sqrt, ceil } = Math;

export const shape = (d, lo, hi) => ({ d, lo, hi });

/** How far a point is from a shape's box. Never more than its distance to the shape itself. */
function away(s, x, y, z) {
  const dx = max(s.lo[0] - x, 0, x - s.hi[0]);
  const dy = max(s.lo[1] - y, 0, y - s.hi[1]);
  const dz = max(s.lo[2] - z, 0, z - s.hi[2]);
  return sqrt(dx * dx + dy * dy + dz * dz);
}

/** Where two shapes meet, a fillet of about radius k. */
export function smin(a, b, k) {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
}
const smax = (a, b, k) => -smin(-a, -b, k);
const grow = (lo, hi, by) => [lo.map((v) => v - by), hi.map((v) => v + by)];

// ---- Shapes

/** A box: its middle, half its size, and how round its edges are. */
export function box([cx, cy, cz], [hx, hy, hz], round = 0) {
  const r = min(round, hx, hy, hz);
  const [ax, ay, az] = [hx - r, hy - r, hz - r];
  return shape((x, y, z) => {
    const qx = abs(x - cx) - ax, qy = abs(y - cy) - ay, qz = abs(z - cz) - az;
    const ox = max(qx, 0), oy = max(qy, 0), oz = max(qz, 0);
    return sqrt(ox * ox + oy * oy + oz * oz) + min(max(qx, qy, qz), 0) - r;
  }, [cx - hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz + hz]);
}

/** A cylinder from a to b, with rounded rims. */
export function cylinder(a, b, radius, round = 0) {
  const r = min(round, radius * 0.99);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const way = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
  const half = length / 2 - r, wide = radius - r;
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const [lo, hi] = segmentBox(a, b, radius);
  return shape((x, y, z) => {
    const px = x - mid[0], py = y - mid[1], pz = z - mid[2];
    const along = px * way[0] + py * way[1] + pz * way[2];
    const rx = px - along * way[0], ry = py - along * way[1], rz = pz - along * way[2];
    const dx = sqrt(rx * rx + ry * ry + rz * rz) - wide, dy = abs(along) - max(half, 0);
    const ox = max(dx, 0), oy = max(dy, 0);
    return min(max(dx, dy), 0) + sqrt(ox * ox + oy * oy) - r;
  }, lo, hi);
}

/** A rod from a to b with rounded ends, its radius changing from ra to rb. */
export function rod(a, b, ra, rb = ra) {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
  const rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  const [lo, hi] = segmentBox(a, b, max(ra, rb));
  return shape((x, y, z) => {
    const pa = [x - a[0], y - a[1], z - a[2]];
    const yy = pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2];
    const zz = yy - l2;
    const cx = pa[0] * l2 - ba[0] * yy, cy = pa[1] * l2 - ba[1] * yy, cz = pa[2] * l2 - ba[2] * yy;
    const x2 = cx * cx + cy * cy + cz * cz;
    const y2 = yy * yy * l2, z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(yy) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra;
    return (sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
  }, lo, hi);
}

/** A bent pipe or runner through the points, with a radius at each point (or one for all). */
export function pipe(points, radii) {
  const r = (i) => (Array.isArray(radii) ? radii[i] : radii);
  const pieces = points.slice(1).map((p, i) => rod(points[i], p, r(i), r(i + 1)));
  return union(0, ...pieces);
}

/** A ring round an axis: its middle, the way the axis points, the radius to the middle of the tube, and the tube's. */
export function torus(c, way, big, small) {
  const [u, v, w] = basis(way);
  const reach = big + small;
  return shape((x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const a = px * u[0] + py * u[1] + pz * u[2], b = px * v[0] + py * v[1] + pz * v[2], h = px * w[0] + py * w[1] + pz * w[2];
    const q = sqrt(a * a + b * b) - big;
    return sqrt(q * q + h * h) - small;
  }, c.map((v) => v - reach), c.map((v) => v + reach));
}

/**
 * A flat outline pushed out into a solid. The outline is in a plane: origin, and the directions of
 * its x and y. It is pushed from depth 0 to depth along the plane's normal. round: the rim is rounded
 * and the outline grows by that much.
 */
export function prism(outline, { origin = [0, 0, 0], x = [1, 0, 0], y = [0, 0, -1], from = 0, to, round = 0 }) {
  const n = cross(x, y);
  const mid = (from + to) / 2, half = abs(to - from) / 2 - round;
  const corners = [];
  for (const [u, v] of outline) for (const h of [from - round, to + round]) for (const s of [-round, round]) corners.push(add(origin, x, u + s, y, v + s, n, h));
  const lo = [0, 1, 2].map((a) => min(...corners.map((p) => p[a])));
  const hi = [0, 1, 2].map((a) => max(...corners.map((p) => p[a])));
  const flat = polygon(outline);
  return shape((px, py, pz) => {
    const qx = px - origin[0], qy = py - origin[1], qz = pz - origin[2];
    const u = qx * x[0] + qy * x[1] + qz * x[2], v = qx * y[0] + qy * y[1] + qz * y[2], h = qx * n[0] + qy * n[1] + qz * n[2];
    const dx = flat(u, v), dy = abs(h - mid) - half;
    const ox = max(dx, 0), oy = max(dy, 0);
    return min(max(dx, dy), 0) + sqrt(ox * ox + oy * oy) - round;
  }, lo, hi);
}

/** Distance to a flat outline: negative inside. */
export function polygon(points) {
  const n = points.length;
  const xs = Float64Array.from(points, (p) => p[0]), ys = Float64Array.from(points, (p) => p[1]);
  return (px, py) => {
    let d = (px - xs[0]) ** 2 + (py - ys[0]) ** 2, s = 1;
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
      const ex = xs[j] - xs[i], ey = ys[j] - ys[i], wx = px - xs[i], wy = py - ys[i];
      const t = Math.min(Math.max((wx * ex + wy * ey) / (ex * ex + ey * ey), 0), 1);
      const bx = wx - ex * t, by = wy - ey * t;
      d = min(d, bx * bx + by * by);
      const c1 = py >= ys[i], c2 = py < ys[j], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * sqrt(d);
  };
}

/** An outline with rounded corners: a rectangle w by h, corner radius r, centred on cx, cy. */
export function roundRect(cx, cy, w, h, r, steps = 6) {
  const out = [];
  const corner = (x, y, start) => {
    for (let i = 0; i <= steps; i++) {
      const a = start + (i / steps) * (Math.PI / 2);
      out.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  };
  corner(cx + w / 2 - r, cy + h / 2 - r, 0);
  corner(cx - w / 2 + r, cy + h / 2 - r, Math.PI / 2);
  corner(cx - w / 2 + r, cy - h / 2 + r, Math.PI);
  corner(cx + w / 2 - r, cy - h / 2 + r, (3 * Math.PI) / 2);
  return out;
}

/** Everything on one side of a plane through a point: the side its normal points away from. */
export function below(point, normal, reach = 2) {
  const [nx, ny, nz] = normalize(normal);
  return shape((x, y, z) => (x - point[0]) * nx + (y - point[1]) * ny + (z - point[2]) * nz, point.map((v) => v - reach), point.map((v) => v + reach));
}

// ---- Putting shapes together

/** All the shapes as one, with fillets of radius k where they meet (0 for sharp corners). */
export function union(k, ...shapes) {
  shapes = shapes.filter(Boolean);
  const lo = [0, 1, 2].map((a) => min(...shapes.map((s) => s.lo[a])));
  const hi = [0, 1, 2].map((a) => max(...shapes.map((s) => s.hi[a])));
  return shape((x, y, z) => {
    let d = 1e9;
    for (const s of shapes) {
      if (away(s, x, y, z) > d + k) continue; // too far off to change anything here
      const e = s.d(x, y, z);
      d = k > 0 ? smin(d, e, k) : min(d, e);
    }
    return d;
  }, ...grow(lo, hi, k * 0.25));
}

/** The first shape with the others cut out of it, the cut edges rounded by k. */
export function subtract(k, solid, ...cuts) {
  cuts = cuts.filter(Boolean);
  return shape((x, y, z) => {
    let d = solid.d(x, y, z);
    for (const c of cuts) {
      const far = away(c, x, y, z);
      if (far > k + 1e-9) {
        d = max(d, -far); // a bound with the right sign, so that no surface is ever skipped
        continue;
      }
      const e = c.d(x, y, z);
      d = k > 0 ? smax(d, -e, k) : max(d, -e);
    }
    return d;
  }, solid.lo, solid.hi);
}

/** Only what is inside both. */
export function intersect(k, a, b) {
  const lo = [0, 1, 2].map((i) => max(a.lo[i], b.lo[i]));
  const hi = [0, 1, 2].map((i) => min(a.hi[i], b.hi[i]));
  return shape((x, y, z) => (k > 0 ? smax(a.d(x, y, z), b.d(x, y, z), k) : max(a.d(x, y, z), b.d(x, y, z))), lo, hi);
}

/** A hollow skin of a shape, thickness t on each side of its surface. */
export function shell(s, t) {
  return shape((x, y, z) => abs(s.d(x, y, z)) - t, ...grow(s.lo, s.hi, t));
}

/** A shape grown (or shrunk, for negative r) by r all round. */
export function offset(s, r) {
  return shape((x, y, z) => s.d(x, y, z) - r, ...grow(s.lo, s.hi, max(r, 0)));
}

/** A shape moved and turned: m is a three.js Matrix4 that only moves and turns. */
export function place(s, m) {
  const e = m.elements;
  // The inverse of a turn is its transpose.
  const [r00, r10, r20, r01, r11, r21, r02, r12, r22, tx, ty, tz] = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14]];
  const corners = [];
  for (const cx of [s.lo[0], s.hi[0]]) for (const cy of [s.lo[1], s.hi[1]]) for (const cz of [s.lo[2], s.hi[2]]) {
    corners.push([r00 * cx + r01 * cy + r02 * cz + tx, r10 * cx + r11 * cy + r12 * cz + ty, r20 * cx + r21 * cy + r22 * cz + tz]);
  }
  return shape((x, y, z) => {
    const px = x - tx, py = y - ty, pz = z - tz;
    return s.d(r00 * px + r10 * py + r20 * pz, r01 * px + r11 * py + r21 * pz, r02 * px + r12 * py + r22 * pz);
  }, [0, 1, 2].map((a) => min(...corners.map((p) => p[a]))), [0, 1, 2].map((a) => max(...corners.map((p) => p[a]))));
}

/** The same shape again at each of the offsets. */
export function copies(k, s, offsets) {
  return union(k, ...offsets.map(([dx, dy, dz]) => shape((x, y, z) => s.d(x - dx, y - dy, z - dz), [s.lo[0] + dx, s.lo[1] + dy, s.lo[2] + dz], [s.hi[0] + dx, s.hi[1] + dy, s.hi[2] + dz])));
}

// ---- Into triangles

/**
 * The surface of a shape as triangles, from a grid of points cell metres apart. Each grid cell the
 * surface passes through gets one corner, moved onto the surface, and the corners of neighbouring
 * cells are joined. Only cells near the surface are measured. Returns positions, normals and the
 * corners of each triangle, as typed arrays.
 */
export function mesh(s, cell) {
  const lo = s.lo.map((v) => v - 2 * cell);
  const [nx, ny, nz] = [0, 1, 2].map((a) => ceil((s.hi[a] + 2 * cell - lo[a]) / cell) + 1);
  const total = nx * ny * nz;
  if (total > 4e7) throw new Error(`grid too big: ${nx}×${ny}×${nz}`);
  const field = new Float32Array(total);
  const measured = new Uint8Array(total);
  const at = (i, j, k) => i + nx * (j + ny * k);
  const B = 4;
  for (let k0 = 0; k0 < nz - 1; k0 += B) {
    for (let j0 = 0; j0 < ny - 1; j0 += B) {
      for (let i0 = 0; i0 < nx - 1; i0 += B) {
        const i1 = min(i0 + B, nx - 1), j1 = min(j0 + B, ny - 1), k1 = min(k0 + B, nz - 1);
        const middle = s.d(lo[0] + ((i0 + i1) / 2) * cell, lo[1] + ((j0 + j1) / 2) * cell, lo[2] + ((k0 + k1) / 2) * cell);
        const reach = (Math.hypot(i1 - i0, j1 - j0, k1 - k0) / 2 + 1) * cell;
        const empty = abs(middle) > reach;
        for (let k = k0; k <= k1; k++) {
          for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
              const n = at(i, j, k);
              if (measured[n]) continue;
              if (empty) field[n] = middle;
              else {
                field[n] = s.d(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
                measured[n] = 1;
              }
            }
          }
        }
      }
    }
  }

  // One corner in each cell that the surface passes through.
  const cells = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cellAt = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const corners = [];
  const value = new Float32Array(8);
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          value[c] = field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
          if (value[c] < 0) inside |= 1 << c;
        }
        if (inside === 0 || inside === 255) continue;
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [a, b] of EDGES) {
          if (((inside >> a) & 1) === ((inside >> b) & 1)) continue;
          const t = value[a] / (value[a] - value[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          count++;
        }
        cells[cellAt(i, j, k)] = corners.length / 3;
        corners.push(lo[0] + (i + sx / count) * cell, lo[1] + (j + sy / count) * cell, lo[2] + (k + sz / count) * cell);
      }
    }
  }

  // Join the corners of the four cells round each edge of the grid that crosses the surface.
  const triangles = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) [b, d] = [d, b];
    const ac = dist2(corners, a, c), bd = dist2(corners, b, d);
    if (ac < bd) triangles.push(a, b, c, a, c, d);
    else triangles.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const here = field[at(i, j, k)] < 0;
        if (here !== field[at(i + 1, j, k)] < 0 && i < nx - 1) quad(cells[cellAt(i, j - 1, k - 1)], cells[cellAt(i, j, k - 1)], cells[cellAt(i, j, k)], cells[cellAt(i, j - 1, k)], !here);
        if (here !== field[at(i, j + 1, k)] < 0) quad(cells[cellAt(i - 1, j, k - 1)], cells[cellAt(i - 1, j, k)], cells[cellAt(i, j, k)], cells[cellAt(i, j, k - 1)], !here);
        if (here !== field[at(i, j, k + 1)] < 0) quad(cells[cellAt(i - 1, j - 1, k)], cells[cellAt(i, j - 1, k)], cells[cellAt(i, j, k)], cells[cellAt(i - 1, j, k)], !here);
      }
    }
  }

  // Move each corner onto the surface, and point its normal straight out of it.
  const count = corners.length / 3;
  const positions = new Float32Array(corners);
  const normals = new Float32Array(count * 3);
  const e = cell * 0.25;
  const slope = (x, y, z, out) => {
    out[0] = s.d(x + e, y, z) - s.d(x - e, y, z);
    out[1] = s.d(x, y + e, z) - s.d(x, y - e, z);
    out[2] = s.d(x, y, z + e) - s.d(x, y, z - e);
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
  };
  const g = [0, 0, 0];
  for (let v = 0; v < count; v++) {
    let x = positions[3 * v], y = positions[3 * v + 1], z = positions[3 * v + 2];
    slope(x, y, z, g);
    const d = Math.max(-0.6 * cell, Math.min(0.6 * cell, s.d(x, y, z)));
    x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    positions[3 * v] = x; positions[3 * v + 1] = y; positions[3 * v + 2] = z;
    slope(x, y, z, g);
    normals.set(g, 3 * v);
  }
  return { positions, normals, indices: Uint32Array.from(triangles) };
}

const dist2 = (p, a, b) => (p[3 * a] - p[3 * b]) ** 2 + (p[3 * a + 1] - p[3 * b + 1]) ** 2 + (p[3 * a + 2] - p[3 * b + 2]) ** 2;

// ---- Small vector helpers

export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function normalize(v) {
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
}
/** Two directions square to way and to each other, then way itself. */
export function basis(way) {
  const w = normalize(way);
  const u = normalize(cross(abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], w));
  return [u, cross(w, u), w];
}
const add = (o, a, s, b, t, c, h) => [0, 1, 2].map((i) => o[i] + a[i] * s + b[i] * t + c[i] * h);
function segmentBox(a, b, r) {
  return [[0, 1, 2].map((i) => min(a[i], b[i]) - r), [0, 1, 2].map((i) => max(a[i], b[i]) + r)];
}
