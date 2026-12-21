import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

// Early morning: the sun low over the sea in the east-north-east, a warm haze along the
// horizon. The fog fades the land into the same colour as the sky behind it.

export const LIGHT = {
  zenith: new Color('#4a78ad'),
  horizon: new Color('#ead8c0'),
  sun: new Color('#ffd9ad'),
  sea: new Color('#123f5a'),
  direction: new Vector3(0.8, 0.3, -0.52).normalize(), // towards the sun
  haze: 0.00034, // how quickly the distance fades into the horizon colour
};

/** The sky's colour in a direction, shared with the sea, which mirrors it. */
export const SKY_COLOUR = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 sunColour;
  uniform vec3 sunDirection;
  vec3 skyColour(vec3 direction, float disc) {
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
});

/** A dome always round the camera and behind everything else. */
export function createSky() {
  const material = new ShaderMaterial({
    uniforms: skyUniforms(),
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
      ${SKY_COLOUR}
      void main() {
        gl_FragColor = vec4(skyColour(normalize(vDirection), 1.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(100, 32, 16), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** The sky as light and reflections for every surface. */
export function skyLight(renderer) {
  const scene = new Scene();
  scene.add(createSky());
  const maker = new PMREMGenerator(renderer);
  const { texture } = maker.fromScene(scene, 0.02, 0.1, 1000);
  maker.dispose();
  return texture;
}
