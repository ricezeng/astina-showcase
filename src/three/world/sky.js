import { BackSide, Color, HalfFloatType, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4, WebGLRenderTarget } from 'three';

// The sky over the coast. With its photo (see pictures.js): high cloud and a low sun, which casts
// long shadows, turned so that the sun stands over the sea in the east-north-east, early in the
// morning. Without the photo: a plain sky early in the morning, with the sun low over the sea.

export const LIGHT = {
  zenith: new Color('#4a78ad'),
  horizon: new Color('#ead8c0'),
  sun: new Color('#ffd9ad'),
  sea: new Color('#123f5a'),
  direction: new Vector3(0.8, 0.3, -0.52).normalize(), // towards the sun. With the photo: where its sun is
  strength: 2.7, // of the sunlight
  haze: 0.00034, // how quickly the distance fades into the horizon colour, for what doesn't look through the air (see air.js)
};
const OVER_THE_SEA = Math.atan2(LIGHT.direction.z, LIGHT.direction.x); // the photo is turned until its sun is this way
export const BRIGHT = 4; // the most a point of the sky gives as light, or shows in a reflection: the sun itself comes from the sunlight

/**
 * The photo, the same for everything that shows or mirrors the sky. skyHow: how many stops the
 * gain picture spans, the lowest angle in the photo (degrees), how far it is turned (radians),
 * and how bright it is shown, 0 while there is no photo.
 */
const PHOTO = { skyView: { value: null }, skyGain: { value: null }, skyHow: { value: new Vector4(1, -6, 0, 0) } };

/** The sky's colour in a direction, shared with the sea, which mirrors it, and with the air. */
export const SKY_COLOUR = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 sunColour;
  uniform vec3 sunDirection;
  uniform sampler2D skyView, skyGain;
  uniform vec4 skyHow;
  vec3 photo(vec3 way) {
    float up = degrees(asin(clamp(way.y, -1.0, 1.0)));
    vec2 at = vec2((atan(way.z, way.x) - skyHow.z) / 6.2831853 + 0.5, (90.0 - max(up, skyHow.y + 0.5)) / (90.0 - skyHow.y));
    return texture2D(skyView, at).rgb * exp2(texture2D(skyGain, at).r * skyHow.x) * skyHow.w;
  }
  vec3 skyColour(vec3 direction, float disc) {
    if (skyHow.w > 0.0) return photo(direction);
    float up = max(direction.y, 0.0);
    vec3 colour = mix(horizon, zenith, pow(up, 0.5));
    float toward = max(dot(direction, sunDirection), 0.0);
    colour += sunColour * (0.32 * pow(toward, 5.0) + 0.5 * pow(toward, 48.0));
    colour += sunColour * disc * smoothstep(0.99935, 0.9997, toward) * 30.0;
    return mix(colour, horizon * 0.9, smoothstep(0.0, -0.15, direction.y));
  }`;

export const skyUniforms = () => ({
  zenith: { value: LIGHT.zenith },
  horizon: { value: LIGHT.horizon },
  sunColour: { value: LIGHT.sun },
  sunDirection: { value: LIGHT.direction },
  ...PHOTO,
});

/**
 * Puts the photo in the sky: view and gain are its pictures, and the rest its settings (see
 * scripts/battle.mjs). The sun's way, colour and strength change with it, and the colour of the
 * horizon, for all that uses them.
 */
export function usePhoto({ view, gain, range, low, sun, light, horizon }) {
  const turn = OVER_THE_SEA - Math.atan2(sun[2], sun[0]);
  PHOTO.skyView.value = view;
  PHOTO.skyGain.value = gain;
  PHOTO.skyHow.value.set(range, low, turn, 1);
  LIGHT.direction.set(sun[0], sun[1], sun[2]).applyAxisAngle(new Vector3(0, 1, 0), -turn).normalize();
  LIGHT.strength = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
  LIGHT.sun.setRGB(light[0] / LIGHT.strength, light[1] / LIGHT.strength, light[2] / LIGHT.strength);
  LIGHT.horizon.setRGB(...horizon);
  LIGHT.haze = 0.00024;
}

/** A dome always round the camera and behind everything else. skyMost: the most it shows, for reflections (see reflect.js). */
export function createSky() {
  const material = new ShaderMaterial({
    uniforms: { ...skyUniforms(), skyMost: { value: 1e9 } },
    side: BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = (projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDirection;
      uniform float skyMost;
      ${SKY_COLOUR}
      void main() {
        gl_FragColor = vec4(min(skyColour(normalize(vDirection), 1.0), vec3(skyMost)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(100, 48, 24), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/**
 * The sky as light and reflections for every surface. Below the horizon it is the land and sea
 * as a car's paint sees them from close up: dark, and lighter towards the horizon.
 */
export function skyLight(renderer) {
  // The ground round about, lit by the sun and the sky: about as light as weathered asphalt and dry scrub.
  const ground = (0.12 * (LIGHT.strength * Math.max(LIGHT.direction.y, 0) + 1.4)) / Math.PI;
  const material = new ShaderMaterial({
    uniforms: skyUniforms(),
    side: BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDirection;
      ${SKY_COLOUR}
      void main() {
        vec3 way = normalize(vDirection);
        vec3 light = min(skyColour(vec3(way.x, max(way.y, 0.0), way.z), 0.0), vec3(${BRIGHT.toFixed(1)}));
        if (skyHow.w > 0.0) light = mix(light, mix(vec3(1.0, 0.94, 0.84) * ${ground.toFixed(4)}, horizon * 0.6, smoothstep(-0.3, 0.0, way.y)), smoothstep(0.0, -0.03, way.y));
        gl_FragColor = vec4(light, 1.0);
      }`,
  });
  const scene = new Scene().add(new Mesh(new SphereGeometry(10, 48, 24), material));
  const maker = new PMREMGenerator(renderer);
  const { texture } = maker.fromScene(scene, 0.02, 0.1, 100);
  maker.dispose();
  material.dispose();
  return texture;
}

/**
 * The sky, blurred, as a small picture all the way round: the colour of the air in each direction,
 * for the haze. x goes round as in the photo, y from straight up (0) to straight down (1).
 */
export function skyAround(renderer) {
  const target = new WebGLRenderTarget(128, 64, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, depthBuffer: false });
  target.texture.wrapS = RepeatWrapping;
  const material = new ShaderMaterial({
    uniforms: skyUniforms(),
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vAt;
      ${SKY_COLOUR}
      vec3 way(vec2 at) {
        float around = (at.x - 0.5) * 6.2831853, up = (0.5 - at.y) * 3.1415927;
        return vec3(cos(up) * cos(around), sin(up), cos(up) * sin(around));
      }
      void main() {
        // Each point gathers the sky round it, and the air near the ground is the colour of the horizon.
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 16; i++) {
          vec2 off = vec2(float(i % 4) - 1.5, float(i / 4) - 1.5) / vec2(128.0, 64.0) * 3.0;
          vec3 w = way(vAt + off);
          sum += min(skyColour(vec3(w.x, max(w.y, 0.02), w.z), 0.0), vec3(2.0));
        }
        gl_FragColor = vec4(sum / 16.0, 1.0);
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(was);
  quad.geometry.dispose();
  material.dispose();
  return target;
}
