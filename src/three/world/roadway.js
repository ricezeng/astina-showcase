import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, RepeatWrapping } from 'three';
import { randomFrom } from '../random.js';
import { canvas, texture } from '../textures.js';
import { breathe } from './air.js';
import { SURFACE } from './cover.js';
import { meet } from './network.js';

// The road surface: worn asphalt, darker and smoother where the wheels run. The coast roads have
// a white line along each edge and a double white line down the middle, as on the real bridge, with
// gaps in the edge lines where side roads come in; the town's streets a broken line down the middle;
// the lookout's lane none. The asphalt is a photo (see pictures.js), laid down in hexagons that are
// each shifted a little, so that its cracks don't repeat. The lines are painted on it, and worn where
// the stones show through. Where a road joins another, it ends under it: the road it joins is drawn
// over it.

const ALONG = { coast: 16, town: 12, none: 16 }; // metres of road in one tile of the markings

/** network: from network.js. */
export function createRoadway(network, renderer) {
  const group = new Group();
  group.name = 'roadway';
  const depth = new Map();
  const depthOf = (road) => {
    if (!depth.has(road)) depth.set(road, Object.values(road.ends).reduce((most, end) => Math.max(most, depthOf(end.road) + 1), 0));
    return depth.get(road);
  };
  const uniforms = { asphalt: { value: null }, asphaltRelief: { value: null }, textured: { value: 0 } };
  const materials = new Map();
  for (const road of network.roads) {
    const level = depthOf(road);
    const key = `${road.paint} ${level}`;
    if (!materials.has(key)) materials.set(key, surface(road.paint, level, uniforms, renderer));
    const mesh = new Mesh(ribbon(network, road), materials.get(key));
    mesh.name = `roadway: ${road.name}`;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  /** surfaces: from pictures.js. The photo fades in over a second. */
  function dress(surfaces) {
    uniforms.asphalt.value = surfaces.asphalt.colour;
    uniforms.asphaltRelief.value = surfaces.asphalt.relief;
    const start = performance.now();
    const fade = () => {
      uniforms.textured.value = Math.min(1, (performance.now() - start) / 1000);
      if (uniforms.textured.value < 1) requestAnimationFrame(fade);
    };
    fade();
  }
  return { group, dress };
}

/** The distance from (px, pz) to the middle of a road, looking at its samples from first to last. */
function distanceTo(road, px, pz, first, last) {
  let best = Infinity;
  for (let i = Math.max(0, first); i <= Math.min(road.count - 1, last); i++) best = Math.min(best, (road.x[i] - px) ** 2 + (road.z[i] - pz) ** 2);
  return Math.sqrt(best);
}

/**
 * A road's surface: two corners every two metres, from where it comes out from under the road it
 * joins to where it goes under the next. Each corner knows whether the edge line beside it has a
 * gap for a side road.
 */
function ribbon(network, road) {
  const corner = (i, side) => [road.x[i] + road.tz[i] * road.half * side, road.z[i] - road.tx[i] * road.half * side];
  // Where it comes out from under the road it joins: the last sample with both corners still on it.
  const under = (end) => {
    const join = road.ends[end];
    if (!join) return end === 'start' ? 0 : road.count - 1;
    const other = join.road;
    const way = end === 'start' ? 1 : -1;
    let i = end === 'start' ? 0 : road.count - 1;
    const inside = (k) => [1, -1].every((side) => distanceTo(other, ...corner(k, side), join.index - 90, join.index + 90) < other.half - 0.05);
    while (inside(i + way) && Math.abs(i - (end === 'start' ? 0 : road.count - 1)) < 60) i += way;
    return i;
  };
  const first = under('start');
  const last = under('end');
  // Gaps in the edge lines where other roads come in.
  const gaps = [new Uint8Array(road.count), new Uint8Array(road.count)];
  if (road.paint === 'coast') {
    for (const other of network.roads) {
      for (const end of ['start', 'end']) {
        const join = other.ends[end];
        if (join?.road !== road) continue;
        const near = end === 'start' ? [0, 45] : [other.count - 46, other.count - 1];
        for (let k = join.index - 40; k <= join.index + 40; k++) {
          const i = road.closed ? (k + road.count) % road.count : k;
          if (i < 0 || i >= road.count) continue;
          [1, -1].forEach((side, n) => {
            const [x, z] = [road.x[i] + road.tz[i] * (road.half - 0.2) * side, road.z[i] - road.tx[i] * (road.half - 0.2) * side];
            if (distanceTo(other, x, z, ...near) < other.half + 0.8) gaps[n][i] = 1;
          });
        }
      }
    }
  }
  const positions = [];
  const uvs = [];
  const gap = [];
  const indices = [];
  const along = ALONG[road.paint];
  const span = road.closed ? road.count : last - first;
  const rings = Math.ceil(span / 2);
  for (let k = 0; k <= rings; k++) {
    let i = first + Math.min(span, k * 2);
    if (road.closed) i %= road.count;
    for (const side of [1, -1]) {
      const [x, z] = corner(i, side);
      positions.push(x, meet(road, i * road.step, x, z, road.y[i]), z); // tilted where it meets another road
    }
    const s = (first + Math.min(span, k * 2)) * road.step;
    uvs.push(0, s / along, 1, s / along);
    gap.push(gaps[0][i], gaps[1][i], gaps[0][i], gaps[1][i]);
    if (k) {
      const a = 2 * k - 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); // facing up
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('gap', new Float32BufferAttribute(gap, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The material for roads with this paint, drawn over roads that join them: level is how many joins away from a road that joins none. */
function surface(paint, level, uniforms, renderer) {
  const shift = -4 + level;
  const marks = markings(paint);
  marks.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: shift, polygonOffsetUnits: shift });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { marks: { value: marks } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 gap; varying vec2 vMarkAt, vGap; varying vec3 vPlace, vFacing;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarkAt = uv; vGap = gap; vPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D marks, asphalt, asphaltRelief; uniform float textured;
        varying vec2 vMarkAt, vGap; varying vec3 vPlace, vFacing;
        ${SURFACE}
        // Hexagons (after Mikkelsen, 2022): the picture is laid down in overlapping hexagons, each
        // shifted by its own random amount, and blended where they meet.
        vec2 shift(vec2 cell) { return fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453); }
        void hexagons(sampler2D colourMap, sampler2D reliefMap, vec2 at, out vec3 colour, out vec4 relief) {
          vec2 skewed = mat2(1.0, -0.57735027, 0.0, 1.15470054) * at * 3.4641016;
          vec2 base = floor(skewed);
          vec3 t = vec3(fract(skewed), 0.0); t.z = 1.0 - t.x - t.y;
          float s = step(0.0, -t.z), s2 = 2.0 * s - 1.0;
          vec3 w = vec3(-t.z * s2, s - t.y * s2, s - t.x * s2);
          vec2 a = at + shift(base + vec2(s)), b = at + shift(base + vec2(s, 1.0 - s)), c = at + shift(base + vec2(1.0 - s, s));
          vec2 dx = dFdx(at), dy = dFdy(at);
          vec3 ca = textureGrad(colourMap, a, dx, dy).rgb, cb = textureGrad(colourMap, b, dx, dy).rgb, cc = textureGrad(colourMap, c, dx, dy).rgb;
          // Sharp joins that favour the lighter picture, so the blend doesn't turn grey.
          vec3 k = mix(vec3(1.0), vec3(dot(ca, LUMA), dot(cb, LUMA), dot(cc, LUMA)), 0.6) * pow(w, vec3(7.0));
          k /= k.x + k.y + k.z;
          colour = ca * k.x + cb * k.y + cc * k.z;
          relief = textureGrad(reliefMap, a, dx, dy) * k.x + textureGrad(reliefMap, b, dx, dy) * k.y + textureGrad(reliefMap, c, dx, dy) * k.z;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 facing = normalize(vFacing);
        vec4 mark = texture2D(marks, vMarkAt); // red: paint, green: where the wheels run
        // No edge line where a side road comes in.
        mark.r *= 1.0 - step(0.5, vMarkAt.x < 0.15 ? vGap.x : vMarkAt.x > 0.85 ? vGap.y : 0.0);
        vec3 colour = vec3(0.042, 0.045, 0.05) * (1.0 - 0.3 * mark.g); vec3 roadNormal = facing; float roadRough = 0.9;
        float worn = 1.0;
        if (textured > 0.0) {
          vec3 stones; vec4 relief;
          hexagons(asphalt, asphaltRelief, vPlace.xz / 3.0, stones, relief);
          vec3 tilt = tilted(relief) * vec3(0.75, 0.75, 1.0);
          colour = mix(colour, stones * 0.92 * (1.0 - 0.22 * mark.g), textured);
          roadNormal = normalize(mix(facing, normalize(vec3(tilt.x + facing.x, abs(tilt.z) * facing.y, tilt.y + facing.z)), textured));
          roadRough = mix(roadRough, relief.b * (1.0 - 0.15 * mark.g), textured);
          worn = mix(worn, dot(stones, LUMA) / 0.104, textured);
        }
        // The paint, thin where the stones stand up through it.
        float paint = mark.r * smoothstep(0.35, 0.85, worn * 0.55 + mark.b * 0.6);
        diffuseColor.rgb = mix(colour, vec3(0.7, 0.7, 0.67), paint);
        roadRough = mix(roadRough, 0.6, paint);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roadRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * roadNormal);');
  };
  material.customProgramCacheKey = () => 'roadway';
  return breathe(material);
}

/**
 * Where the road is painted (red) and where the wheels run (green), with how fresh the paint
 * is (blue): 8 m across and one tile along (see ALONG), 64 pixels a metre across.
 */
function markings(paint) {
  const across = 512;
  const along = 256;
  const metre = across / 8;
  const [element, g] = canvas(across, along);
  g.fillStyle = '#000';
  g.fillRect(0, 0, across, along);

  // The wheel paths, in the middle of each lane.
  g.globalCompositeOperation = 'lighter';
  for (const lane of [2.05, 5.95]) {
    for (const wheel of [-0.8, 0.8]) {
      const middle = (lane + wheel) * metre;
      const band = g.createLinearGradient(middle - 0.5 * metre, 0, middle + 0.5 * metre, 0);
      band.addColorStop(0, 'rgba(0, 255, 0, 0)');
      band.addColorStop(0.5, 'rgba(0, 255, 0, 1)');
      band.addColorStop(1, 'rgba(0, 255, 0, 0)');
      g.fillStyle = band;
      g.fillRect(middle - 0.5 * metre, 0, metre, along);
    }
  }

  // How fresh the paint is, changing slowly along the road.
  const random = randomFrom(4242);
  for (let y = 0; y < along; y += 16) {
    g.fillStyle = `rgb(0, 0, ${Math.round(110 + random() * 120)})`;
    g.fillRect(0, y, across, 16);
  }
  const line = (from, width) => {
    g.fillStyle = 'rgb(255, 0, 0)';
    g.fillRect(from * metre, 0, width * metre, along);
  };
  if (paint === 'coast') {
    line(0.3, 0.12); // edges
    line(8 - 0.42, 0.12);
    line(4 - 0.17, 0.1); // the double line in the middle
    line(4 + 0.07, 0.1);
  } else if (paint === 'town') {
    // A broken line down the middle: 3 m of paint in every 12.
    g.fillStyle = 'rgb(255, 0, 0)';
    g.fillRect((4 - 0.05) * metre, 0, 0.1 * metre, along / 4);
  }
  const result = texture(element, { colour: false });
  result.wrapS = result.wrapT = RepeatWrapping;
  return result;
}
