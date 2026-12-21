import { Color, Vector3, Vector4 } from 'three';
import { SUN } from './plan.js';

// The air over the battlefield: smoke and dust, thick on the ground and thinner above, lit by the
// low sun. And the maps that say how high the ground is and where the sun gets to. Every
// material there uses these.

/** Shared by all materials of the battlefield. */
export const AIR = {
  airWarm: { value: new Color(0.86, 0.4, 0.16) }, // towards the sun
  airCool: { value: new Color(0.082, 0.09, 0.118) }, // away from it
  airHow: { value: new Vector4(0.0042, 0.011, 0.97, 0) }, // how thick on the ground (for each metre), how it thins out with height, the most, distant flashes
  sunWay: { value: new Vector3(SUN.x, SUN.y, SUN.z) },
  heightMap: { value: null }, // how high the ground is
  landMap: { value: null }, // the height the shadows reach to, how built up it is, the distance from the road's edge
  sunEven: { value: 1 }, // the sun is dimmed when the robot walks in the shade; this makes up for it
  skyEven: { value: 1 },
  clock: { value: 0 },
};

/** GLSL: through(colour, place) puts the air between a place and the eye. Needs cameraPosition. */
export const THROUGH = `
  uniform vec3 airWarm, airCool, sunWay; uniform vec4 airHow;
  vec3 airColour(vec3 way) {
    float toward = max(0.0, dot(way, sunWay));
    return mix(airCool, airWarm, 0.16 * toward + 0.5 * pow(toward, 5.0)) + airWarm * (0.55 * pow(toward, 22.0) + 0.8 * pow(toward, 160.0)) + vec3(1.0, 0.5, 0.25) * airHow.w * (0.4 + 0.6 * max(0.0, -toward));
  }
  float airShare(vec3 way, float far) {
    float drop = airHow.y * way.y * far;
    float thick = airHow.x * exp(-airHow.y * max(cameraPosition.y, 0.0)) * far * (abs(drop) < 0.001 ? 1.0 : (1.0 - exp(-drop)) / drop);
    return airHow.z * (1.0 - exp(-thick));
  }
  vec3 through(vec3 colour, vec3 place) {
    vec3 way = place - cameraPosition; float far = length(way); way /= far;
    return mix(colour, airColour(way), airShare(way, far));
  }`;

/** GLSL: what the maps say about a place in the city. */
export const PLACE = `
  uniform sampler2D heightMap, landMap; uniform float sunEven, skyEven, clock;
  const float MAP = 1200.0;
  vec4 landAt(vec2 place) { return texture2D(landMap, place / MAP + 0.5); }
  float groundAt(vec2 place) { return texture2D(heightMap, place / MAP + 0.5).r; }
  /** How much of the sun gets there. */
  float sunAt(vec4 land, float y) { return smoothstep(-0.7, 1.1, y - land.r); }
  /** How much of the sky can be seen from there, between the buildings. */
  float skyAt(vec4 land, float y) { return 1.0 - 0.58 * clamp((land.g - max(0.0, y) * 0.7) / 14.0, 0.0, 1.0); }`;
