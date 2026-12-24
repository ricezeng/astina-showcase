import { CubeCamera, HalfFloatType, LinearMipmapLinearFilter, ShaderChunk, Vector2, Vector3, WebGLCubeRenderTarget } from 'three';
import { REFLECTED } from '../layers.js';
import { BRIGHT } from './sky.js';

// What the car's clear coat and glass mirror: the coast all round it, as six pictures from where
// it is, one made each frame, so that all six are new every tenth of a second. Only the big things
// are in them, on the REFLECTED layer: the land, the sea and sky, the roads, the bridge and the
// houses. Every light is on that layer too, as three.js would need other programs for other
// lights. Its smaller copies stand in for a rougher surface's blur; the rough paint under the coat,
// and the light from all round, still come from the sky (see skyLight in sky.js).

const JUMP = 30; // m: put further than this from where they were made, all six are made again at once

/** For the car's materials: the six pictures, and whether there are any yet and how sharp the sharpest copy is to be read. */
export const MIRROR = { carMirror: { value: null }, mirrorHow: { value: new Vector2(0, 0.5) } };

/** Lets a material of three.js mirror them in its clear coat. Keeps whatever it already does to its shaders. */
export function mirroring(material) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, MIRROR);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>
        uniform samplerCube carMirror; uniform vec2 mirrorHow;
        #ifdef USE_ENVMAP
          vec3 mirrored(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
            if (mirrorHow.x < 0.5) return getIBLRadiance(viewDir, normal, roughness);
            vec3 way = inverseTransformDirection(reflect(-viewDir, normal), viewMatrix);
            return textureLod(carMirror, way, mirrorHow.y + 14.0 * roughness).rgb * envMapIntensity;
          }
        #endif`)
      .replace(
        '#include <lights_fragment_maps>',
        ShaderChunk.lights_fragment_maps.replace(
          'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );',
          'clearcoatRadiance += mirrored( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );',
        ),
      );
  };
  material.customProgramCacheKey = () => `mirror ${key}`;
  return material;
}

/** sky: the dome, whose sun is left to the sunlight in what the car mirrors. size: pixels along each side of each picture. */
export function createReflections(renderer, { sky, size = 256 }) {
  const target = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  target.texture.name = 'reflections';
  const cube = new CubeCamera(0.2, 6000, target);
  cube.layers.set(REFLECTED); // its six cameras share these
  cube.coordinateSystem = renderer.coordinateSystem;
  cube.updateCoordinateSystem();
  const made = new Vector3(Infinity, 0, 0); // where the six being made are from
  let face = 0;

  /** Makes some of the six pictures, from first to before last; with the last, their smaller copies. */
  function make(scene, first, last) {
    const before = {
      target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), level: renderer.getActiveMipmapLevel(),
      shadows: renderer.shadowMap.autoUpdate, most: sky.material.uniforms.skyMost.value,
    };
    renderer.shadowMap.autoUpdate = false; // the sun's shadow was drawn with the frame
    sky.material.uniforms.skyMost.value = BRIGHT;
    for (let k = first; k < last; k++) {
      target.texture.generateMipmaps = k === 5;
      renderer.setRenderTarget(target, k);
      renderer.render(scene, cube.children[k]);
    }
    sky.material.uniforms.skyMost.value = before.most;
    renderer.shadowMap.autoUpdate = before.shadows;
    renderer.setRenderTarget(before.target, before.face, before.level);
    if (last === 6) {
      MIRROR.carMirror.value = target.texture;
      MIRROR.mirrorHow.value.x = 1;
    }
  }

  return {
    /** Each frame on the coast: place is the middle of the car. */
    update(scene, place) {
      if (made.distanceTo(place) > JUMP) {
        made.copy(place);
        cube.position.copy(place);
        cube.updateMatrixWorld();
        make(scene, 0, 6);
        face = 0;
        return;
      }
      if (face === 0) {
        made.copy(place);
        cube.position.copy(place);
        cube.updateMatrixWorld();
      }
      make(scene, face, face + 1);
      face = (face + 1) % 6;
    },
    /** None, as in the battle: the car mirrors the sky there. */
    off() {
      MIRROR.mirrorHow.value.x = 0;
      made.set(Infinity, 0, 0);
    },
    dispose() {
      target.dispose();
    },
  };
}
