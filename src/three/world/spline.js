// A smooth line through points: a centripetal Catmull-Rom spline, which never loops or
// overshoots at sharp corners. Plain numbers only, so the worker that builds the land can use it
// without three.js.

const FINE = 0.25; // metres between the points the length is measured with

/**
 * Points every step metres along the line through points ([x, y, z] each), the last one where the
 * line ends, or where it started again if closed. Returns { x, y, z, length, step }.
 */
export function sampleSpline(points, { closed = false, step = 1 } = {}) {
  const n = points.length;
  const get = (i) => {
    if (closed) return points[((i % n) + n) % n];
    if (i < 0) return points[0].map((v, k) => 2 * v - points[1][k]); // a point beyond each end, in line
    if (i >= n) return points[n - 1].map((v, k) => 2 * v - points[n - 2][k]);
    return points[i];
  };
  const segments = closed ? n : n - 1;

  // Each segment drawn finely, with how far along the line each fine point is.
  const fine = [];
  const along = [];
  let total = 0;
  for (let i = 0; i < segments; i++) {
    const [p0, p1, p2, p3] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    const count = Math.max(2, Math.ceil(distance(p1, p2) / FINE));
    for (let k = i ? 1 : 0; k <= count; k++) {
      const point = catmullRom(p0, p1, p2, p3, k / count);
      if (fine.length) total += distance(fine.at(-1), point);
      fine.push(point);
      along.push(total);
    }
  }

  // The same line, every step metres.
  const count = Math.max(2, Math.round(total / step));
  const spacing = total / count;
  const kept = closed ? count : count + 1;
  const x = new Float64Array(kept);
  const y = new Float64Array(kept);
  const z = new Float64Array(kept);
  for (let i = 0, j = 0; i < kept; i++) {
    const want = i * spacing;
    while (j < along.length - 2 && along[j + 1] < want) j++;
    const t = Math.min(1, Math.max(0, (want - along[j]) / (along[j + 1] - along[j] || 1)));
    x[i] = fine[j][0] + (fine[j + 1][0] - fine[j][0]) * t;
    y[i] = fine[j][1] + (fine[j + 1][1] - fine[j][1]) * t;
    z[i] = fine[j][2] + (fine[j + 1][2] - fine[j][2]) * t;
  }
  return { x, y, z, length: total, step: spacing };
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The point a share t of the way from p1 to p2, with p0 and p3 beyond them. */
function catmullRom(p0, p1, p2, p3, t) {
  // Knots spaced by the square root of the distance between the points (Barry and Goldman's form).
  const k1 = Math.sqrt(distance(p0, p1)) || 1e-4;
  const k2 = k1 + (Math.sqrt(distance(p1, p2)) || 1e-4);
  const k3 = k2 + (Math.sqrt(distance(p2, p3)) || 1e-4);
  const u = k1 + (k2 - k1) * t;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a1 = ((k1 - u) * p0[c] + u * p1[c]) / k1;
    const a2 = ((k2 - u) * p1[c] + (u - k1) * p2[c]) / (k2 - k1);
    const a3 = ((k3 - u) * p2[c] + (u - k2) * p3[c]) / (k3 - k2);
    const b1 = ((k2 - u) * a1 + u * a2) / k2;
    const b2 = ((k3 - u) * a2 + (u - k1) * a3) / (k3 - k1);
    out[c] = ((k2 - u) * b1 + (u - k1) * b2) / (k2 - k1);
  }
  return out;
}
