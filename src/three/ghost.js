import {
  AddEquation, BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, OneFactor, Points,
  ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { randomFrom } from './random.js';

// Ways to show a car that isn't quite there, for the film in the studio (studio.js): as a
// hologram that you look right through, as a cloud of flecks that gathers into its shape, and the
// gate of light that turns one into the other. The studio's cutting plane says where each
// begins: on one side of it the car is solid, on the other it is a hologram.

const LIGHT = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, toneMapped: false };

/**
 * A hologram of some of the car's meshes, each a copy beside the original that shares its shape.
 * studio: the uniforms with the cutting plane. Returns look, its uniforms: level is how bright it
 * is, slices how clearly it shows the lines of a scanner, and solid is 1 to leave the plane out.
 */
export function createGhost(meshes, studio, colour) {
  const look = {
    studioCut: studio.studioCut,
    colour: { value: new Color(colour) },
    level: { value: 0 },
    slices: { value: 1 },
    inside: { value: 1 }, // how much of the haze between its edges shows
    scroll: { value: 0 }, // metres that the lines have run on
    free: { value: 0 },
  };
  const material = new ShaderMaterial({
    ...LIGHT,
    side: DoubleSide,
    uniforms: look,
    vertexShader: `
      varying vec3 vWorld, vFacing;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vFacing = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform vec4 studioCut; uniform vec3 colour; uniform float level, slices, inside, scroll, free;
      varying vec3 vWorld, vFacing;
      void main() {
        float cutAt = dot(vWorld, studioCut.xyz) + studioCut.w;
        if (cutAt >= 0.0 && free < 0.5) discard;
        vec3 eye = normalize(cameraPosition - vWorld);
        float facing = min(1.0, abs(dot(normalize(vFacing), eye)));
        float rim = pow(1.0 - facing, 3.0);
        // The lines of a scanner: one every four centimetres along the car. Too fine to see, they even out.
        float at = (vWorld.z + scroll) * 25.0;
        float fine = fwidth(at);
        float line = mix(1.0 - smoothstep(0.03, 0.03 + 1.5 * fine, abs(fract(at) - 0.5) ), 0.09, smoothstep(0.25, 0.7, fine));
        float near = free > 0.5 ? 0.0 : exp(cutAt * 9.0);
        vec3 light = colour * (inside * 0.007 + 0.3 * rim + slices * line * (0.07 + 0.25 * near)) + vec3(0.8, 0.95, 1.0) * near * near * 0.12;
        gl_FragColor = vec4(light * level, 0.0);
      }`,
  });
  const copies = meshes.map((mesh) => {
    const copy = new Mesh(mesh.geometry, material);
    copy.position.copy(mesh.position);
    copy.quaternion.copy(mesh.quaternion);
    copy.scale.copy(mesh.scale);
    copy.renderOrder = 4; // after everything solid and the glass
    copy.visible = false;
    copy.userData.ghost = true;
    mesh.parent.add(copy);
    return copy;
  });
  return {
    look,
    show(visible) {
      for (const copy of copies) copy.visible = visible;
    },
  };
}

/**
 * The flecks of the paint, on their own: count points spread evenly over the meshes of the car. They
 * drift about, gather into its shape as gather goes from 0 to 1, and are swept off when the
 * cutting plane reaches them. rest() is called between two meshes, so that the page can go on.
 */
export async function createFlecks(car, meshes, studio, { count, colour, rest = async () => {} }) {
  const places = new Float32Array(count * 3);
  const facings = new Int8Array(count * 4);
  const chances = new Uint8Array(count * 4);
  car.updateWorldMatrix(true, true);
  const areas = [];
  let total = 0;
  for (const mesh of meshes) {
    const area = spread(mesh, null);
    areas.push(area);
    total += area;
    await rest();
  }
  let made = 0;
  let over = 0.5; // the area still to go to the next point
  const step = total / count;
  for (const mesh of meshes) {
    over = spread(mesh, { step, over, take(x, y, z, nx, ny, nz) {
      if (made === count) return;
      places.set([x, y, z], made * 3);
      facings.set([nx * 127, ny * 127, nz * 127], made * 4);
      made++;
    } });
    await rest();
  }
  const random = randomFrom(97);
  for (let i = 0; i < chances.length; i++) chances[i] = random() * 256;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(places, 3));
  geometry.setAttribute('facing', new BufferAttribute(facings, 4, true));
  geometry.setAttribute('chance', new BufferAttribute(chances, 4, true));
  geometry.setDrawRange(0, made);

  const look = {
    studioCut: studio.studioCut,
    colour: { value: new Color(colour) },
    gather: { value: 0 },
    level: { value: 1 },
    time: { value: 0 },
    size: { value: 2 }, // of one that is four metres away, in pixels of the picture
  };
  const points = new Points(geometry, new ShaderMaterial({
    ...LIGHT,
    uniforms: look,
    vertexShader: `
      attribute vec3 facing; attribute vec4 chance;
      uniform vec4 studioCut; uniform float gather, time, size, level;
      varying float vBright;
      void main() {
        vec3 home = (modelMatrix * vec4(position, 1.0)).xyz;
        // Each has a place of its own out in the dark, and its own moment to leave it: the nose first
        vec3 away = normalize(chance.xyz - 0.5 + 0.001) * (0.6 + 2.6 * chance.w * chance.w);
        float wait = 0.55 * (0.5 - home.z / 4.4) + 0.3 * chance.x;
        float come = smoothstep(0.0, 1.0, clamp((gather * 1.95 - wait) / 0.95, 0.0, 1.0));
        float loose = 1.0 - come;
        float turn = time * (0.06 + 0.1 * chance.y) + 6.2831853 * chance.z;
        vec3 drift = vec3(sin(turn), cos(turn * 1.3), sin(turn * 0.7 + 2.0)) * 0.22;
        vec3 at = home + loose * (away * vec3(1.0, 0.75, 1.15) + drift);
        // They come round the car, not straight at it
        float round = loose * loose * 1.4;
        at.xz = mat2(cos(round), sin(round), -sin(round), cos(round)) * at.xz;
        at.y = mix(at.y, abs(at.y) + 0.02, loose);
        // Swept off as the light goes over them
        float cutAt = dot(home, studioCut.xyz) + studioCut.w;
        float gone = clamp(cutAt / (0.1 + 0.5 * chance.w), 0.0, 1.0);
        vec3 out0 = normalize((modelMatrix * vec4(facing, 0.0)).xyz);
        at += out0 * gone * (0.05 + 0.35 * chance.y) + vec3(0.0, 0.12 * gone * gone * chance.z, 0.0);
        vec4 seen = viewMatrix * vec4(at, 1.0);
        gl_Position = projectionMatrix * seen;
        float distance0 = max(0.2, -seen.z);
        // A fleck is a tiny mirror: it glints as it turns, and on the car it faces the way the paint does
        vec3 eye = normalize(cameraPosition - at);
        float glint = pow(0.5 + 0.5 * sin(turn * 9.0 + 40.0 * chance.x), 14.0);
        float seenFrom = mix(1.0, 0.12 + 0.88 * smoothstep(-0.05, 0.35, dot(out0, eye)), come);
        float edge = pow(1.0 - min(1.0, abs(dot(out0, eye))), 2.0);
        vBright = level * (1.0 - gone) * seenFrom * (0.2 + 0.4 * chance.y + 2.2 * glint * (0.4 + loose) + 0.9 * edge * come);
        float wide = size * (0.65 + 0.8 * chance.w) * 4.0 / distance0;
        gl_PointSize = max(1.0, wide);
        vBright *= min(1.0, wide * wide); // smaller than a pixel: fainter instead
        if (vBright < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 colour; varying float vBright;
      void main() {
        vec2 off = gl_PointCoord - 0.5;
        float round = smoothstep(0.5, 0.15, length(off));
        gl_FragColor = vec4(colour * vBright * round, 0.0);
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, look };
}

/**
 * Goes over the triangles of a mesh. Without sow it returns their area, in square metres. With it, take
 * is called with a place and a facing, in the car's axes, each time another step of area has gone by.
 */
function spread({ geometry, matrixWorld: { elements: m } }, sow) {
  const { position, normal } = geometry.attributes;
  const index = geometry.index.array;
  const at = new Float64Array(9);
  let area = 0;
  let over = sow ? sow.over * sow.step : 0;
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = index[t + k];
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      at[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      at[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      at[k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    const [ax, ay, az, bx, by, bz] = [at[3] - at[0], at[4] - at[1], at[5] - at[2], at[6] - at[0], at[7] - at[1], at[8] - at[2]];
    const [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const twice = Math.hypot(nx, ny, nz);
    if (!sow) {
      area += twice / 2;
      continue;
    }
    over -= twice / 2;
    while (over <= 0) {
      over += sow.step;
      // A place in the triangle that looks random, but is the same each time
      const r = Math.sqrt(fraction(t * 0.754877 + over * 911.7));
      const s = fraction(t * 0.569840 + over * 353.3);
      const [u, v] = [r * (1 - s), r * s];
      const i = index[t];
      const f = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      const w = [m[0] * f[0] + m[4] * f[1] + m[8] * f[2], m[1] * f[0] + m[5] * f[1] + m[9] * f[2], m[2] * f[0] + m[6] * f[1] + m[10] * f[2]];
      const long = Math.hypot(...w) || 1;
      sow.take(at[0] + ax * u + bx * v, at[1] + ay * u + by * v, at[2] + az * u + bz * v, w[0] / long, w[1] / long, w[2] / long);
    }
  }
  return sow ? over / sow.step : area;
}
const fraction = (x) => x - Math.floor(x);

/** The gate of light that goes over the car: a thin bright frame that stands on the floor. Its lamps, for the studio, light the car as it passes. */
export function createGate({ wide, high, colour = '#cfeaff' }) {
  const thick = 0.012;
  const material = new MeshBasicMaterial({ color: colour, toneMapped: false });
  const bars = [
    new BoxGeometry(2 * wide + thick, thick, thick).translate(0, high, 0),
    new BoxGeometry(thick, high, thick).translate(-wide, high / 2, 0),
    new BoxGeometry(thick, high, thick).translate(wide, high / 2, 0),
  ];
  const frame = new Mesh(mergeGeometries(bars), material);
  const tint = new Color(colour);
  const group = new Group();
  group.add(frame);
  group.visible = false;
  return {
    group,
    /** z: where it stands along the car. power: how bright it is. Returns the lamps it makes. */
    set(z, power) {
      group.visible = power > 0.01;
      group.position.z = z;
      material.color.copy(tint).multiplyScalar(power * 1.4);
      if (!group.visible) return [];
      const lamp = { wide: 0.02, power: power * 9, colour: tint };
      return [
        { ...lamp, at: [0, high, z], along: [1, 0, 0], long: wide },
        { ...lamp, at: [-wide, high / 2, z], along: [0, 1, 0], long: high / 2 },
        { ...lamp, at: [wide, high / 2, z], along: [0, 1, 0], long: high / 2 },
      ];
    },
  };
}

/** Thin lines of light that rush past, for a car on the move: count of them, each somewhere beside or above it. */
export function createRush({ count, length = 34, colour = '#cfe4ff' }) {
  const random = randomFrom(31);
  const pieces = Array.from({ length: count }, (_, i) => {
    const long = 1.2 + 3.6 * random() ** 2;
    const beside = random() < 0.72;
    const side = i % 2 ? 1 : -1;
    const x = beside ? side * (1.9 + 5.5 * random() ** 1.5) : (random() - 0.5) * 7;
    const y = beside ? 0.05 + 2.6 * random() ** 1.6 : 2.9 + 1.4 * random();
    const thin = 0.004 + 0.01 * random() ** 3;
    const box = new BoxGeometry(thin, thin, long, 1, 1, 6).translate(x, y, 0);
    const { position } = box.attributes;
    const extra = new Float32Array(position.count * 4);
    const [start, speed, bright] = [random() * length, 0.8 + 0.5 * random(), 0.25 + 0.75 * random() ** 2];
    for (let k = 0; k < position.count; k++) extra.set([start, speed, bright, position.getZ(k) / long + 0.5], k * 4);
    box.setAttribute('course', new BufferAttribute(extra, 4));
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    return box;
  });
  const look = { gone: { value: 0 }, level: { value: 0 }, length: { value: length }, colour: { value: new Color(colour) }, stretch: { value: 1 } };
  const mesh = new Mesh(mergeGeometries(pieces), new ShaderMaterial({
    ...LIGHT,
    uniforms: look,
    vertexShader: `
      attribute vec4 course; uniform float gone, length, stretch;
      varying float vLight;
      void main() {
        float z = length * 0.5 - mod(course.x + gone * course.y, length);
        vec3 at = vec3(position.xy, position.z * stretch + z);
        vLight = course.z * smoothstep(0.0, 0.35, course.w) * smoothstep(1.0, 0.75, course.w) * smoothstep(length * 0.5, length * 0.3, abs(z));
        vec4 seen = viewMatrix * vec4(at, 1.0);
        vLight *= smoothstep(1.2, 3.5, -seen.z); // right before the lens it would be a wide bar
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: 'uniform vec3 colour; uniform float level; varying float vLight; void main() { gl_FragColor = vec4(colour * level * max(0.0, vLight), 0.0); }',
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  return { mesh, look };
}

/** A few flecks that drift through the room, for a sense of depth as the camera moves. box: how far they reach from the middle, and how high. */
export function createDust({ count, colour, box = [7, 3.2, 8] }) {
  const random = randomFrom(53);
  const places = new Float32Array(count * 3);
  const chances = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    places.set([(2 * random() - 1) * box[0], random() ** 1.4 * box[1], (2 * random() - 1) * box[2]], i * 3);
    chances.set([random(), random(), random(), random()], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(places, 3));
  geometry.setAttribute('chance', new BufferAttribute(chances, 4));
  const look = { colour: { value: new Color(colour) }, level: { value: 1 }, time: { value: 0 }, gone: { value: 0 }, length: { value: 2 * box[2] } };
  const points = new Points(geometry, new ShaderMaterial({
    ...LIGHT,
    uniforms: look,
    vertexShader: `
      attribute vec4 chance; uniform float level, time, gone, length;
      varying float vBright;
      void main() {
        float turn = time * (0.05 + 0.12 * chance.x) + 6.2831853 * chance.y;
        vec3 at = position + vec3(sin(turn), 0.5 * cos(turn * 1.3), sin(turn * 0.7 + 2.0)) * 0.3;
        at.z = mod(at.z - gone + 0.5 * length, length) - 0.5 * length;
        at.y = abs(at.y);
        vec4 seen = viewMatrix * vec4(at, 1.0);
        gl_Position = projectionMatrix * seen;
        float away = max(0.3, -seen.z);
        float glint = pow(0.5 + 0.5 * sin(turn * 11.0 + 40.0 * chance.z), 10.0);
        float wide = (1.2 + 1.8 * chance.w) * 4.0 / away;
        gl_PointSize = max(1.0, min(wide, 7.0));
        vBright = level * (0.05 + 0.75 * glint) * min(1.0, wide * wide) * smoothstep(0.4, 1.6, away) * smoothstep(0.5, 0.35, abs(at.z) / length);
      }`,
    fragmentShader: `
      uniform vec3 colour; varying float vBright;
      void main() { gl_FragColor = vec4(colour * vBright * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)), 0.0); }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, look };
}

/** The beams of a car's headlights in the haze: a cone for each, brightest at the lamp. places: the middles of the lamps. */
export function createBeams(places, { long = 7, colour = '#ffeccc' } = {}) {
  const look = { level: { value: 0 }, colour: { value: new Color(colour) } };
  const sides = 40;
  const [positions, shares, index] = [[], [], []];
  const FLAT = 0.075 / 0.2; // how much less it opens up and down than across
  for (const { x, y, z } of places) {
    const base = positions.length / 3;
    for (let i = 0; i <= sides; i++) {
      const turn = (i / sides) * 2 * Math.PI;
      for (const share of [0, 1]) {
        const wide = 0.07 + share * long * 0.2;
        const high = 0.055 + share * long * 0.075;
        positions.push(x * (1 + 0.12 * share) + wide * Math.cos(turn), y - share * long * 0.045 + high * Math.sin(turn), z + share * long);
        shares.push(share);
      }
      if (i < sides) index.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('share', new BufferAttribute(new Float32Array(shares), 1));
  geometry.setIndex(index);
  // Which way its surface faces, worked out for a round beam: that is what makes it soft all the way to its edge
  geometry.scale(1, 1 / FLAT, 1).computeVertexNormals();
  const facings = geometry.attributes.normal.clone();
  geometry.scale(1, FLAT, 1).setAttribute('normal', facings);
  const mesh = new Mesh(geometry, new ShaderMaterial({
    ...LIGHT,
    side: DoubleSide,
    uniforms: look,
    vertexShader: `
      attribute float share; varying float vShare; varying vec3 vFacing, vWorld;
      void main() {
        vShare = share;
        vFacing = normal;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float level; uniform vec3 colour; varying float vShare; varying vec3 vFacing, vWorld;
      void main() {
        // How far the line of sight goes through the beam: nothing at its edge, most in the middle
        float through = abs(dot(normalize(vFacing), normalize((cameraPosition - vWorld) * vec3(1.0, ${(1 / FLAT).toFixed(4)}, 1.0))));
        float fade = pow(max(0.0, 1.0 - vShare), 2.2) / (1.0 + 9.0 * vShare); // at a smoothed edge, vShare can be a little past 1
        gl_FragColor = vec4(colour * level * fade * through * through * 0.2, 0.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  return { mesh, look, set(level) { look.level.value = level; mesh.visible = level > 0.01; } };
}

/** The middles of the lamps that some meshes make up, the car's left ones beside the right ones: on the right side, x is below 0. */
export function lampPlaces(meshes) {
  const [low, high, at] = [new Vector3(9, 9, 9), new Vector3(-9, -9, -9), new Vector3()];
  for (const { geometry: { attributes: { position } }, matrixWorld } of meshes) {
    for (let i = 0; i < position.count; i += 3) {
      at.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
      at.x = -Math.abs(at.x);
      low.min(at);
      high.max(at);
    }
  }
  const right = low.add(high).multiplyScalar(0.5);
  return [right, new Vector3(-right.x, right.y, right.z)];
}
