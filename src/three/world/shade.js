import { DirectionalLight, Matrix4, OrthographicCamera, Scene, ShaderChunk, Vector3, Vector4 } from 'three';
import { FAR_SHADOW } from '../layers.js';
import { LIGHT } from './sky.js';

// The sun's shadows away from the car: of the cliffs and hills, the trees, the bridge and the
// houses, over a few hundred metres round and ahead of the camera. They are drawn from the sun as
// how far each point is from it, by a second sun that is not in the scene, and drawn again only
// once the camera has gone a good way or more has been built round it, so they cost little. Close
// round the car the sun's own sharp shadow adds the car's (see index.js); a place is lit only
// where both let the sun through. The world's materials and the car's look them up.

/** For the materials that take the far shadows. */
export const FAR = {
  farShadowMap: { value: null },
  farShadowMatrix: { value: new Matrix4() },
  farHow: { value: new Vector4(0, 1 / 2048, 0.15, 0) }, // whether there are any, a texel's size in the picture, how far off a surface it is looked up from (m), how much nearer the sun a surface counts as
};

/** GLSL: farLit(place, facing) is how much of the sun gets to a place in the world, 0 to 1, as the far shadows have it. */
export const FAR_SHADE = /* glsl */ `
  uniform sampler2DShadow farShadowMap; uniform mat4 farShadowMatrix; uniform vec4 farHow;
  float farLit(vec3 place, vec3 facing) {
    if (farHow.x < 0.5) return 1.0;
    vec3 at = (farShadowMatrix * vec4(place + facing * farHow.z, 1.0)).xyz;
    vec2 edge = min(at.xy, 1.0 - at.xy);
    float inside = min(edge.x, edge.y);
    if (inside <= 0.0 || at.z >= 1.0) return 1.0;
    float t = 0.5 * farHow.y, z = at.z - farHow.w;
    float lit = texture(farShadowMap, vec3(at.xy + vec2(-t, -t), z)) + texture(farShadowMap, vec3(at.xy + vec2(t, -t), z))
      + texture(farShadowMap, vec3(at.xy + vec2(-t, t), z)) + texture(farShadowMap, vec3(at.xy + vec2(t, t), z));
    return mix(1.0, 0.25 * lit, smoothstep(0.0, 0.05, inside)); // fading out towards the edges of the picture
  }`;

/**
 * three.js's lights, with the far shadows on the sun, the first directional light. place: the
 * point in the world, in the fragment shader. takes: whether this surface takes them.
 */
export function farLights(place, takes = 'true') {
  return ShaderChunk.lights_fragment_begin
    .replace('DirectionalLight directionalLight;', `$&\n\tfloat farLitHere = ${takes} ? farLit(${place}, inverseTransformDirection(geometryNormal, viewMatrix)) : 1.0;`)
    .replace('getDirectionalLightInfo( directionalLight, directLight );', '$&\n\t\tif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= farLitHere;');
}

/** Lets a material of three.js take the far shadows, though it is not one of the world's: the car's. Keeps whatever it already does to its shaders. */
export function shaded(material) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, FAR);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFarPlace;').replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
      vec4 farPlace = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        farPlace = instanceMatrix * farPlace;
      #endif
      vFarPlace = (modelMatrix * farPlace).xyz;`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFarPlace;\n${FAR_SHADE}`)
      .replace('#include <lights_fragment_begin>', farLights('vFarPlace'));
  };
  material.customProgramCacheKey = () => `far ${key}`;
  return material;
}

const AWAY = 900; // m from the middle of the shadows back towards the sun, where the second sun's view of them starts
const SOON = 1.5; // seconds after which they are drawn again if more has been built
const ALONE = 31; // a layer nothing else is on

/** phone: a smaller picture over less ground. */
export function createFarShade(renderer, { phone = false } = {}) {
  const size = phone ? 1024 : 2048;
  const span = phone ? 420 : 600; // metres across
  const texel = span / size;
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -span / 2, right: span / 2, top: span / 2, bottom: -span / 2, near: 1, far: 2 * AWAY });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.camera.layers.set(FAR_SHADOW);
  // It is drawn in a scene of its own, which the world joins while it is, so that three.js keeps the
  // coast's lights as they are. Its camera sees only the second sun, so draws nothing itself.
  const stage = new Scene();
  const lens = new OrthographicCamera();
  sun.layers.set(ALONE);
  lens.layers.set(ALONE);
  stage.add(sun, sun.target);
  // three.js draws a scene's shadows before it takes in its lights, so the first time it would make
  // the programs that draw them for a stage without the second sun, and make them again the next.
  renderer.compile(stage, lens);
  // The second sun looks from where the sun is, with up as near up as can be: these are the picture's sides, along the ground.
  const across = new Vector3();
  const up = new Vector3();
  const facing = new Vector3();
  const centre = new Vector3();
  const last = new Vector3(Infinity, 0, 0);
  const way = new Vector3();
  const casters = [];
  let since = Infinity;
  let built = -1;
  FAR.farHow.value.set(0, 1 / size, texel * 0.5, 0.15 / (2 * AWAY - 1));

  /** Draws them round centre: what group holds that is on the FAR_SHADOW layer casts them. */
  function draw(group) {
    facing.copy(LIGHT.direction);
    across.crossVectors(sun.shadow.camera.up, facing).normalize();
    up.crossVectors(facing, across);
    // On whole texels of the picture, so that drawn again its shadows stay where they were.
    const [a, b] = [centre.dot(across), centre.dot(up)];
    centre.addScaledVector(across, Math.round(a / texel) * texel - a).addScaledVector(up, Math.round(b / texel) * texel - b);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(facing, AWAY);

    // Only now do they cast shadows: the sun's own shadow, drawn every frame, leaves them out.
    group.traverseVisible((object) => {
      if (object.isMesh && !object.castShadow && object.layers.isEnabled(FAR_SHADOW)) {
        object.castShadow = true;
        casters.push(object);
      }
    });
    const home = group.parent;
    const before = { clear: renderer.autoClear, wanted: renderer.shadowMap.needsUpdate };
    renderer.autoClear = false;
    renderer.shadowMap.needsUpdate = true;
    stage.add(group);
    renderer.render(stage, lens);
    home?.add(group);
    renderer.autoClear = before.clear;
    renderer.shadowMap.needsUpdate = before.wanted;
    for (const object of casters) object.castShadow = false;
    casters.length = 0;

    FAR.farShadowMap.value = sun.shadow.map.depthTexture;
    FAR.farShadowMatrix.value.copy(sun.shadow.matrix);
    FAR.farHow.value.x = 1;
    last.copy(centre);
    since = 0;
  }

  return {
    /**
     * Each frame on the coast. group: what casts them. camera: they are mostly ahead of it.
     * changes: goes up when more of the world round it has been built.
     */
    update(group, camera, seconds, changes) {
      camera.getWorldDirection(way);
      way.y = 0;
      if (way.lengthSq() < 1e-4) way.set(0, 0, 1);
      centre.copy(camera.position).addScaledVector(way.normalize(), span * 0.25);
      centre.y = camera.position.y - 20;
      since += seconds;
      const moved = Math.hypot(centre.x - last.x, centre.z - last.z) > span / 8;
      if (moved || (changes !== built && since > SOON) || !facing.equals(LIGHT.direction)) {
        built = changes;
        draw(group);
      }
    },
    /** None, as in the battle, where the coast is put away. */
    off() {
      FAR.farHow.value.x = 0;
      last.set(Infinity, 0, 0);
    },
    dispose() {
      sun.shadow.dispose();
    },
  };
}
