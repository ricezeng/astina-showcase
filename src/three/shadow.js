import { AddEquation, CustomBlending, DoubleSide, LessDepth, OneFactor, OrthographicCamera, Scene, ShaderMaterial, Vector3 } from 'three';

export const SHADE = 12; // metres across the car's shadow on the ground

/**
 * The car's shadow on the ground. Every light in the list stands for the same share of the
 * sky's light. The car is flattened onto the ground along each of them in turn, and the
 * covered places add up. Works for any car in any place.
 */
export function drawShadow(renderer, target, car, lights, angle) {
  const toLight = new Vector3();
  const up = new Vector3(0, 1, 0);
  const material = new ShaderMaterial({
    uniforms: { toLight: { value: toLight }, share: { value: 1 / lights.length } },
    vertexShader: `uniform vec3 toLight;
      void main() {
        vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
        vec2 at = world.xz - toLight.xz * max(0.0, world.y) / toLight.y;
        gl_Position = vec4(at / ${(SHADE / 2).toFixed(1)}, 0.0, 1.0);
      }`,
    fragmentShader: 'uniform float share; void main() { gl_FragColor = vec4(share); }',
    side: DoubleSide,
    depthFunc: LessDepth,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    toneMapped: false,
  });
  // Every spot is counted once for each light: the flattened car has the same depth everywhere,
  // so only the first of its surfaces there is drawn.
  const scene = new Scene();
  const camera = new OrthographicCamera(-SHADE, SHADE, SHADE, -SHADE, -50, 50);
  camera.position.y = 10;
  camera.lookAt(0, 0, 0);
  const parent = car.parent;
  const hidden = car.children.filter((part) => part.visible && /^(ground|cabin|dash|steering)/.test(part.name));
  for (const part of hidden) part.visible = false;
  scene.add(car);
  scene.overrideMaterial = material;
  const { autoClear } = renderer;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0, 0);
  renderer.clear();
  renderer.autoClear = false;
  target.texture.generateMipmaps = false;
  lights.forEach((light, i) => {
    toLight.set(...light).applyAxisAngle(up, angle);
    renderer.clearDepth();
    target.texture.generateMipmaps = i === lights.length - 1;
    renderer.render(scene, camera);
  });
  renderer.setRenderTarget(null);
  renderer.autoClear = autoClear;
  for (const part of hidden) part.visible = true;
  parent?.add(car);
  material.dispose();
}
