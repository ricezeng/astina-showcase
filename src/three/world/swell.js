import { DataTexture, HalfFloatType, LinearFilter, RGBAFormat, RGFormat, Vector4 } from 'three';
import { SEABEDS, SWELL } from './seabed.js';

// The sea bed and the swell, for the materials that show the sea and the beach: the maps of the
// sea bed once they are made (see seabed.js), and when each wave of the swell gets to a place, so
// that a wave breaks, rolls in and runs up the sand at the same moment wherever it is seen.

function blank(format = RGBAFormat) {
  const texture = new DataTexture(new Uint16Array(4), 1, 1, format, HalfFloatType);
  texture.needsUpdate = true;
  return texture;
}
const area = ({ x0, z0, step, width, height }) => new Vector4(x0, z0, width * step, height * step);

/** For the materials: the two maps and where they are, the swell on the open sea and how much of the maps is shown, and the time. */
export const SEA = {
  seaNear: { value: blank() },
  seaFar: { value: blank() },
  seaNearWay: { value: blank(RGFormat) },
  seaFarWay: { value: blank(RGFormat) },
  seaNearArea: { value: area(SEABEDS.near) },
  seaFarArea: { value: area(SEABEDS.far) },
  seaHow: { value: new Vector4(SWELL.way[0], SWELL.way[1], SWELL.speed, 0) }, // which way the swell goes, how fast, and how much of the maps is shown
  seaTime: { value: 0 },
};

/** GLSL: the time, and the swell's waves: when they get to a place, how often they come, and how big each one is. */
export const WAVES = /* glsl */ `
  uniform float seaTime;
  uniform vec4 seaHow;
  const float PERIOD = 11.0; // s from one wave of the swell to the next
  const float SWELL_HEIGHT = 1.0; // m from trough to crest out at sea, for a wave of size 1
  // How big wave n of the swell is at p: sets of bigger waves come now and then, and each wave is
  // a little bigger in some places along its crest than in others. From about 0.55 to 1.3.
  float waveSize(float n, vec2 p) {
    float set = 0.5 + 0.5 * sin(n * 0.83 + 1.3);
    float own = fract(sin(n * 12.9898 + 4.1) * 43758.5453);
    float along = 0.5 + 0.5 * sin(dot(p, vec2(0.0023, 0.0149)) + n * 2.4);
    return 0.55 + 0.3 * set + 0.25 * own + 0.2 * along;
  }
  // When the swell's crests pass a place, in seconds: on the open sea, along straight lines; late,
  // how much later than that they get there (see seabed.js).
  float swellTime(vec2 p, float late) { return dot(p, seaHow.xy) / seaHow.z + late; }
`;

/** GLSL, after WAVES: the sea bed at a place, from the maps. */
export const SEABED = /* glsl */ `
  uniform sampler2D seaNear, seaFar, seaNearWay, seaFarWay;
  uniform vec4 seaNearArea, seaFarArea;
  const vec4 OPEN_SEA = vec4(-14.0, 100.0, 0.0, 0.0);
  // At a place: the height of the bottom (below 0 under the water), how far it is to dry land (on
  // land, how far to the water, below 0), how late the swell gets there (s), and how rocky it is.
  // Into slow, which way the swell goes there and how slowly: s a metre, along x and z.
  vec4 seabed(vec2 p, out vec2 slow) {
    vec4 bed = OPEN_SEA;
    vec2 open = seaHow.xy / seaHow.z;
    slow = open;
    vec2 at = (p - seaFarArea.xy) / seaFarArea.zw;
    if (all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) {
      vec2 edge = min(at, 1.0 - at) * seaFarArea.zw;
      float inside = smoothstep(0.0, 200.0, min(edge.x, edge.y));
      bed = mix(OPEN_SEA, textureLod(seaFar, at, 0.0), inside);
      slow = mix(open, textureLod(seaFarWay, at, 0.0).xy, inside);
      at = (p - seaNearArea.xy) / seaNearArea.zw;
      if (all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) {
        edge = min(at, 1.0 - at) * seaNearArea.zw;
        inside = smoothstep(0.0, 50.0, min(edge.x, edge.y));
        bed = mix(bed, textureLod(seaNear, at, 0.0), inside);
        slow = mix(slow, textureLod(seaNearWay, at, 0.0).xy, inside);
      }
    }
    slow = mix(open, slow, seaHow.w);
    return mix(OPEN_SEA, bed, seaHow.w);
  }
`;

const arrived = new Set();

/** A map of the sea bed from bakeSeabed in seabed.js, onto the graphics card. Once both are there, the sea and the beach fade them in over a second and a half. */
export function useSeabed({ name, width, height, data, slow }) {
  const near = name === 'near';
  for (const [uniform, numbers, format] of [[near ? SEA.seaNear : SEA.seaFar, data, RGBAFormat], [near ? SEA.seaNearWay : SEA.seaFarWay, slow, RGFormat]]) {
    const texture = new DataTexture(numbers, width, height, format, HalfFloatType);
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.name = `seabed ${name}`;
    texture.needsUpdate = true;
    uniform.value.dispose();
    uniform.value = texture;
  }
  arrived.add(name);
  if (arrived.size < 2) return;
  const start = performance.now();
  const fade = () => {
    SEA.seaHow.value.w = Math.min(1, (performance.now() - start) / 1500);
    if (SEA.seaHow.value.w < 1) requestAnimationFrame(fade);
  };
  fade();
}
