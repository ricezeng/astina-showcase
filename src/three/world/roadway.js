import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, RepeatWrapping } from 'three';
import { randomFrom } from '../random.js';
import { canvas, texture } from '../textures.js';
import { breathe } from './air.js';
import { SURFACE } from './cover.js';

// The road surface: worn asphalt, darker and smoother where the wheels run, with a white line
// along each edge and a double white line down the middle, as on the real bridge. The asphalt is
// a photo (see pictures.js), laid down in hexagons that are each shifted a little, so that its
// cracks don't repeat. The lines are painted on it, and worn where the stones show through.

const ALONG = 16; // metres of road in one tile of the markings

export function createRoadway(road, renderer) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = {};
  const rings = Math.ceil(road.length / 2);
  for (let k = 0; k <= rings; k++) {
    const s = (k / rings) * road.length;
    road.at(s, p);
    for (const side of [1, -1]) positions.push(p.x + p.tz * road.half * side, p.y, p.z - p.tx * road.half * side);
    uvs.push(0, s / ALONG, 1, s / ALONG);
    if (k) {
      const a = 2 * k - 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); // facing up
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const marks = markings();
  marks.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const uniforms = { marks: { value: marks }, asphalt: { value: null }, asphaltRelief: { value: null }, textured: { value: 0 } };
  const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMarkAt; varying vec3 vPlace, vFacing;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarkAt = uv; vPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D marks, asphalt, asphaltRelief; uniform float textured;
        varying vec2 vMarkAt; varying vec3 vPlace, vFacing;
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
  breathe(material);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'roadway';
  mesh.receiveShadow = true;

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
  return { mesh, dress };
}

/**
 * Where the road is painted (red) and where the wheels run (green), with how fresh the paint
 * is (blue): 8 m across and 16 m along, 64 pixels a metre across and 16 along.
 */
function markings() {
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
  line(0.3, 0.12); // edges
  line(8 - 0.42, 0.12);
  line(4 - 0.17, 0.1); // the double line in the middle
  line(4 + 0.07, 0.1);
  const result = texture(element, { colour: false });
  result.wrapS = result.wrapT = RepeatWrapping;
  return result;
}
