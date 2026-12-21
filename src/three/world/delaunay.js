// Delaunay triangulation of points on a plane, after Delaunator by Mapbox (ISC licence).
// A hull grows outwards from the middle, one point at a time, and edges are flipped
// until no point lies inside the circle through any triangle's corners.

const STACK = new Uint32Array(512);

/** coords: x0, y0, x1, y1, … Returns the corner indices of each triangle, three at a time. */
export function triangulate(coords) {
  const n = coords.length >> 1;
  if (n < 3) return new Uint32Array(0);
  const most = Math.max(2 * n - 5, 0);
  const triangles = new Uint32Array(most * 3);
  const halfedges = new Int32Array(most * 3);
  const hashSize = Math.ceil(Math.sqrt(n));
  const hullPrev = new Uint32Array(n);
  const hullNext = new Uint32Array(n);
  const hullTri = new Uint32Array(n);
  const hullHash = new Int32Array(hashSize).fill(-1);
  const ids = new Uint32Array(n);
  const dists = new Float64Array(n);
  const X = (i) => coords[2 * i];
  const Y = (i) => coords[2 * i + 1];
  let length = 0;
  let hullStart = 0;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, X(i));
    minY = Math.min(minY, Y(i));
    maxX = Math.max(maxX, X(i));
    maxY = Math.max(maxY, Y(i));
    ids[i] = i;
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  // The first triangle: the point nearest the middle, its nearest neighbour, and the
  // point that makes the smallest circle with them.
  let i0 = 0, i1 = 0, i2 = 0;
  for (let i = 0, best = Infinity; i < n; i++) {
    const d = distance(midX, midY, X(i), Y(i));
    if (d < best) [i0, best] = [i, d];
  }
  for (let i = 0, best = Infinity; i < n; i++) {
    const d = distance(X(i0), Y(i0), X(i), Y(i));
    if (i !== i0 && d > 0 && d < best) [i1, best] = [i, d];
  }
  let smallest = Infinity;
  for (let i = 0; i < n; i++) {
    if (i === i0 || i === i1) continue;
    const r = circumradius(X(i0), Y(i0), X(i1), Y(i1), X(i), Y(i));
    if (r < smallest) [i2, smallest] = [i, r];
  }
  if (smallest === Infinity) return new Uint32Array(0); // all in one line
  if (orient(X(i0), Y(i0), X(i1), Y(i1), X(i2), Y(i2))) [i1, i2] = [i2, i1];

  const [cx, cy] = circumcentre(X(i0), Y(i0), X(i1), Y(i1), X(i2), Y(i2));
  for (let i = 0; i < n; i++) dists[i] = distance(X(i), Y(i), cx, cy);
  ids.sort((a, b) => dists[a] - dists[b]);
  const hashKey = (x, y) => Math.floor(pseudoAngle(x - cx, y - cy) * hashSize) % hashSize;

  hullStart = i0;
  hullNext[i0] = hullPrev[i2] = i1;
  hullNext[i1] = hullPrev[i0] = i2;
  hullNext[i2] = hullPrev[i1] = i0;
  hullTri[i0] = 0;
  hullTri[i1] = 1;
  hullTri[i2] = 2;
  hullHash[hashKey(X(i0), Y(i0))] = i0;
  hullHash[hashKey(X(i1), Y(i1))] = i1;
  hullHash[hashKey(X(i2), Y(i2))] = i2;
  add(i0, i1, i2, -1, -1, -1);

  for (let k = 0, xp = 0, yp = 0; k < n; k++) {
    const i = ids[k];
    const x = X(i);
    const y = Y(i);
    if (k > 0 && Math.abs(x - xp) <= 1e-9 && Math.abs(y - yp) <= 1e-9) continue; // the same point twice
    xp = x;
    yp = y;
    if (i === i0 || i === i1 || i === i2) continue;

    // An edge of the hull that this point can see.
    let start = 0;
    for (let j = 0, key = hashKey(x, y); j < hashSize; j++) {
      start = hullHash[(key + j) % hashSize];
      if (start !== -1 && start !== hullNext[start]) break;
    }
    start = hullPrev[start];
    let e = start;
    let q = hullNext[e];
    while (!orient(x, y, X(e), Y(e), X(q), Y(q))) {
      e = q;
      if (e === start) {
        e = -1;
        break;
      }
      q = hullNext[e];
    }
    if (e === -1) continue; // almost the same as a point already in

    let t = add(e, i, hullNext[e], -1, -1, hullTri[e]);
    hullTri[i] = legalize(t + 2);
    hullTri[e] = t;

    // Join the point to more of the hull, forwards…
    let next = hullNext[e];
    q = hullNext[next];
    while (orient(x, y, X(next), Y(next), X(q), Y(q))) {
      t = add(next, i, q, hullTri[i], -1, hullTri[next]);
      hullTri[i] = legalize(t + 2);
      hullNext[next] = next; // no longer on the hull
      next = q;
      q = hullNext[next];
    }
    // …and backwards.
    if (e === start) {
      q = hullPrev[e];
      while (orient(x, y, X(q), Y(q), X(e), Y(e))) {
        t = add(q, i, e, -1, hullTri[e], hullTri[q]);
        legalize(t + 2);
        hullTri[q] = t;
        hullNext[e] = e;
        e = q;
        q = hullPrev[e];
      }
    }
    hullStart = hullPrev[i] = e;
    hullNext[e] = hullPrev[next] = i;
    hullNext[i] = next;
    hullHash[hashKey(x, y)] = i;
    hullHash[hashKey(X(e), Y(e))] = e;
  }
  return triangles.slice(0, length);

  function add(a, b, c, ha, hb, hc) {
    const t = length;
    triangles[t] = a;
    triangles[t + 1] = b;
    triangles[t + 2] = c;
    link(t, ha);
    link(t + 1, hb);
    link(t + 2, hc);
    length += 3;
    return t;
  }

  function link(a, b) {
    halfedges[a] = b;
    if (b !== -1) halfedges[b] = a;
  }

  /** Flips edges until the triangles round edge a pass the circle test. */
  function legalize(a) {
    let i = 0;
    let ar = 0;
    for (;;) {
      const b = halfedges[a];
      const a0 = a - (a % 3);
      ar = a0 + ((a + 2) % 3);
      if (b === -1) {
        if (i === 0) break;
        a = STACK[--i];
        continue;
      }
      const b0 = b - (b % 3);
      const al = a0 + ((a + 1) % 3);
      const bl = b0 + ((b + 2) % 3);
      const p0 = triangles[ar];
      const pr = triangles[a];
      const pl = triangles[al];
      const p1 = triangles[bl];
      if (inCircle(X(p0), Y(p0), X(pr), Y(pr), X(pl), Y(pl), X(p1), Y(p1))) {
        triangles[a] = p1;
        triangles[b] = p0;
        const hbl = halfedges[bl];
        if (hbl === -1) {
          // The flipped edge was on the hull, on the far side: keep the hull's note of it right.
          let e = hullStart;
          do {
            if (hullTri[e] === bl) {
              hullTri[e] = a;
              break;
            }
            e = hullPrev[e];
          } while (e !== hullStart);
        }
        link(a, hbl);
        link(b, halfedges[ar]);
        link(ar, bl);
        if (i < STACK.length) STACK[i++] = b0 + ((b + 1) % 3);
      } else {
        if (i === 0) break;
        a = STACK[--i];
      }
    }
    return ar;
  }
}

function distance(ax, ay, bx, by) {
  return (ax - bx) ** 2 + (ay - by) ** 2;
}

/** Sorts directions round a point without trigonometry: 0 to 1, in step with the angle. */
function pseudoAngle(dx, dy) {
  const p = dx / (Math.abs(dx) + Math.abs(dy));
  return (dy > 0 ? 3 - p : 1 + p) / 4;
}

/**
 * Delaunator's orientation test: true when a, b, c turn anticlockwise, with y up (clockwise
 * on a screen). Nearly straight lines are worked out again from another corner.
 */
function orient(ax, ay, bx, by, cx, cy) {
  return (sure(cx, cy, ax, ay, bx, by) || sure(ax, ay, bx, by, cx, cy) || sure(bx, by, cx, cy, ax, ay)) < 0;
}

function sure(px, py, rx, ry, qx, qy) {
  const l = (ry - py) * (qx - px);
  const r = (rx - px) * (qy - py);
  return Math.abs(l - r) >= 3.3306690738754716e-16 * Math.abs(l + r) ? l - r : 0;
}

function inCircle(ax, ay, bx, by, cx, cy, px, py) {
  const dx = ax - px, dy = ay - py, ex = bx - px, ey = by - py, fx = cx - px, fy = cy - py;
  const ap = dx * dx + dy * dy, bp = ex * ex + ey * ey, cp = fx * fx + fy * fy;
  return dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0;
}

function circumradius(ax, ay, bx, by, cx, cy) {
  const [x, y] = offset(ax, ay, bx, by, cx, cy);
  return x * x + y * y;
}

function circumcentre(ax, ay, bx, by, cx, cy) {
  const [x, y] = offset(ax, ay, bx, by, cx, cy);
  return [ax + x, ay + y];
}

function offset(ax, ay, bx, by, cx, cy) {
  const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
  const bl = dx * dx + dy * dy;
  const cl = ex * ex + ey * ey;
  const d = 0.5 / (dx * ey - dy * ex);
  return [(ey * bl - dy * cl) * d, (dx * cl - ex * bl) * d];
}
