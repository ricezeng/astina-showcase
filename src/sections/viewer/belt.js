import { BufferAttribute, DataTexture, FloatType, Matrix4, NearestFilter, RGBAFormat, Vector3 } from 'three';

// The timing belt of the engine cut open runs round its pulleys as the crankshaft turns. The model
// has it standing still, at the place where the crankshaft is at the top for cylinder 1; here each
// point of it is moved on along the belt's path, as far as the teeth of the crankshaft's sprocket
// have gone. The path is the tightest loop round the pulleys, as the model makes it (see
// toothedBelt() in scripts/model/engine/parts/inside.mjs), kept in a picture for the graphics card.

const SAMPLES = 1024; // points along the path in the picture
const PER_CIRCLE = 400; // points round each pulley, as the model's maker takes them

/**
 * mesh: the belt, with the finish it was given. circles: the pulleys it runs round, { y, z, r } in
 * the engine's axes, the crankshaft's sprocket first. part: the node it belongs to, in those axes.
 * Returns turn(angle), which runs it on to the crankshaft's angle.
 */
export function runBelt(mesh, part, circles) {
  const loop = beltPath(circles);
  const { total } = loop;
  const path = new Float32Array(SAMPLES * 4);
  for (let k = 0; k < SAMPLES; k++) {
    const [z, y, outZ, outY] = loop.at((k / SAMPLES) * total);
    path.set([z, y, outZ, outY], k * 4);
  }
  const picture = new DataTexture(path, SAMPLES, 1, RGBAFormat, FloatType);
  picture.minFilter = picture.magFilter = NearestFilter;
  picture.needsUpdate = true;

  // Where each point of the belt is along the path, and how far out from it.
  mesh.updateWorldMatrix(true, false);
  const toPart = new Matrix4().copy(part.matrixWorld).invert().multiply(mesh.matrixWorld);
  const { position } = mesh.geometry.attributes;
  const along = new Float32Array(position.count * 2);
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(toPart);
    const [s, out] = loop.nearest(point.z, point.y);
    along[i * 2] = s;
    along[i * 2 + 1] = out;
  }
  mesh.geometry.setAttribute('beltAt', new BufferAttribute(along, 2));

  // The crankshaft turns the other way round the path than the path goes, if it goes anticlockwise.
  const way = loop.anticlockwise ? -1 : 1;
  const uniforms = {
    beltPath: { value: picture },
    beltShift: { value: 0 },
    beltLength: { value: total },
    beltTo: { value: toPart },
    beltFrom: { value: toPart.clone().invert() },
  };
  const { material } = mesh;
  const finish = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    finish.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 beltAt;
        uniform sampler2D beltPath;
        uniform float beltShift, beltLength;
        uniform mat4 beltTo, beltFrom;
        // The path where it is s metres along: its point (z, y), and the way out from it.
        vec4 beltLook(float s) {
          float t = mod(s, beltLength) / beltLength * ${SAMPLES}.0;
          int k = int(floor(t));
          vec4 a = texelFetch(beltPath, ivec2(k % ${SAMPLES}, 0), 0);
          vec4 b = texelFetch(beltPath, ivec2((k + 1) % ${SAMPLES}, 0), 0);
          vec4 here = mix(a, b, fract(t));
          return vec4(here.xy, normalize(here.zw));
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec4 beltWas = beltLook(beltAt.x);
        vec4 beltNow = beltLook(beltAt.x + beltShift);
        // Turned as the path turns between where it was and where it is now
        float beltCos = dot(beltWas.zw, beltNow.zw);
        float beltSin = beltWas.z * beltNow.w - beltWas.w * beltNow.z;
        objectNormal.zy = vec2(beltCos * objectNormal.z - beltSin * objectNormal.y, beltSin * objectNormal.z + beltCos * objectNormal.y);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 onPart = (beltTo * vec4(transformed, 1.0)).xyz;
          onPart.zy = beltNow.xy + beltNow.zw * beltAt.y;
          transformed = (beltFrom * vec4(onPart, 1.0)).xyz;
        }`);
  };
  material.customProgramCacheKey = () => `${key.call(material)}belt`;
  material.needsUpdate = true;

  // How far the crankshaft has turned altogether: the angle starts again every two turns, which
  // isn't a whole number of the belt's teeth.
  let last = null;
  let turned = 0;
  return {
    /** Runs the belt on to where it is with the crankshaft at angle, in radians, the shorter way from where it was. */
    turn(angle) {
      turned += last === null ? angle : mod(angle - last + CYCLE / 2, CYCLE) - CYCLE / 2;
      last = angle;
      uniforms.beltShift.value = mod(way * turned * circles[0].r, total);
    },
  };
}

const CYCLE = 4 * Math.PI; // the engine's angle goes round in two turns
const mod = (value, size) => ((value % size) + size) % size;

/**
 * The belt's path: the tightest loop round the circles, as points (z, y) going round anticlockwise.
 * at(s): the point s metres along, and the way out from it. nearest(z, y): how far along the loop
 * the nearest point to (z, y) is, and how far out from it (z, y) is.
 */
export function beltPath(circles) {
  const points = [];
  for (const { y, z, r } of circles) for (let k = 0; k < PER_CIRCLE; k++) points.push([z + r * Math.cos((k / PER_CIRCLE) * Math.PI * 2), y + r * Math.sin((k / PER_CIRCLE) * Math.PI * 2)]);
  const hull = convexHull(points);
  const lengths = [0];
  for (let i = 1; i <= hull.length; i++) lengths.push(lengths[i - 1] + Math.hypot(hull[i % hull.length][0] - hull[i - 1][0], hull[i % hull.length][1] - hull[i - 1][1]));
  const total = lengths[hull.length];
  let area = 0;
  for (let i = 0; i < hull.length; i++) {
    const [az, ay] = hull[i];
    const [bz, by] = hull[(i + 1) % hull.length];
    area += az * by - bz * ay;
  }
  // The way out at a corner is between the ways out of the sides either side of it.
  const outs = hull.map((_, i) => {
    const [az, ay] = hull[(i - 1 + hull.length) % hull.length];
    const [bz, by] = hull[(i + 1) % hull.length];
    const [tz, ty] = [bz - az, by - ay];
    const length = Math.hypot(tz, ty);
    return [ty / length, -tz / length];
  });
  // A middle, to find the nearest corners quickly: the loop is round, so the angle from the middle grows along it
  const middle = hull.reduce(([z, y], [pz, py]) => [z + pz / hull.length, y + py / hull.length], [0, 0]);
  const angles = hull.map(([z, y]) => Math.atan2(y - middle[1], z - middle[0]));

  function at(s) {
    const d = mod(s, total);
    let low = 0;
    let high = hull.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (lengths[mid] <= d) low = mid;
      else high = mid - 1;
    }
    const i = low;
    const t = (d - lengths[i]) / (lengths[i + 1] - lengths[i]);
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const oa = outs[i];
    const ob = outs[(i + 1) % hull.length];
    const out = [oa[0] + (ob[0] - oa[0]) * t, oa[1] + (ob[1] - oa[1]) * t];
    const length = Math.hypot(...out);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, out[0] / length, out[1] / length];
  }

  function nearest(z, y) {
    // The corner at about the same angle from the middle, then the sides near it
    const angle = Math.atan2(y - middle[1], z - middle[0]);
    let start = 0;
    let best = Infinity;
    for (let i = 0; i < hull.length; i += 4) {
      const gap = Math.abs(mod(angles[i] - angle + Math.PI, 2 * Math.PI) - Math.PI);
      if (gap < best) [best, start] = [gap, i];
    }
    let found = [0, 0];
    let closest = Infinity;
    for (let j = start - 40; j <= start + 40; j++) {
      const i = mod(j, hull.length);
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      const [tz, ty] = [b[0] - a[0], b[1] - a[1]];
      const length2 = tz * tz + ty * ty;
      const t = Math.min(1, Math.max(0, ((z - a[0]) * tz + (y - a[1]) * ty) / length2));
      const [pz, py] = [a[0] + tz * t, a[1] + ty * t];
      const distance = Math.hypot(z - pz, y - py);
      if (distance < closest) {
        closest = distance;
        const length = Math.sqrt(length2);
        found = [lengths[i] + length * t, ((z - pz) * ty - (y - py) * tz) / length];
      }
    }
    return found;
  }

  return { total, at, nearest, anticlockwise: area > 0 };
}

/** The smallest convex outline round 2D points, anticlockwise (Andrew's monotone chain). */
function convexHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
