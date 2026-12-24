import {
  AddEquation, BufferGeometry, ClampToEdgeWrapping, CustomBlending, DoubleSide, EquirectangularReflectionMapping, Float32BufferAttribute, Group, HalfFloatType,
  LessDepth, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, MathUtils, Mesh, NoBlending, NoColorSpace, OneFactor,
  OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, PMREMGenerator, RedFormat, RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace, Texture, Vector2,
  Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { lightCabin } from './daylight.js';
import { createSun } from './sun.js';

// The car stands in a real place: a 360° photo with its full range of light, prepared by
// scripts/place.mjs. The photo is laid over the ground and over what stands around it, it
// lights the car, and the paint and glass mirror it. The car's shadow is worked out from it too.
// The sun, if it shines, is a light of its own: see sun.js.

const SHADE = 12; // metres across the car's shadow on the ground

/** Fetches a place. phone: the smaller copy of the picture. */
export async function loadPlace(url, { phone = false } = {}) {
  const settings = fetched(`${url}.json`).then((response) => response.json());
  const inFront = (part, options) => settings.then((known) => known.front && picture(`${url}-${part}.webp`, options));
  const [view, gain, ground, grain, behind, shape] = await Promise.all([
    picture(`${url}${phone ? '-phone' : ''}.webp`, { colour: true, round: true }),
    picture(`${url}-gain.webp`, { round: true }),
    picture(`${url}-ground.webp`, { colour: true }),
    picture(`${url}-grain.webp`, { round: true, tiled: true }),
    inFront('behind', { colour: true }),
    inFront('shape'),
  ]);
  return { settings: await settings, view, gain, ground, grain, behind, shape };
}

async function fetched(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

/** round: its left edge joins its right one. tiled: its top edge joins the bottom one, too. */
async function picture(url, { colour = false, round = false, tiled = false } = {}) {
  const image = await createImageBitmap(await (await fetched(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const texture = new Texture(image);
  return Object.assign(texture, {
    colorSpace: colour ? SRGBColorSpace : NoColorSpace,
    flipY: false,
    wrapS: round ? RepeatWrapping : ClampToEdgeWrapping,
    wrapT: tiled ? RepeatWrapping : ClampToEdgeWrapping,
    minFilter: LinearMipmapLinearFilter,
    anisotropy: 8,
    needsUpdate: true,
  });
}

/**
 * Sets the place up for one renderer. turn: degrees to turn it round the car.
 * Returns its scenery with the sun, the soft light for rough surfaces, shade(car) for the car's shadow
 * and cabin, and what the car's own materials need to mirror it (uniforms and mirror, see materials.js).
 */
export function createPlace(renderer, { settings, view, gain, ground, grain, behind, shape }, { turn = 0, phone = false } = {}) {
  const lights = phone ? 64 : 128;
  const sun = settings.sun && createSun(renderer, settings.sun, MathUtils.degToRad(turn), phone ? { sharp: 1024, shadows: 16 } : {});
  const angle = MathUtils.degToRad(turn);
  const shadow = new WebGLRenderTarget(1024, 1024, { format: RedFormat, type: HalfFloatType, minFilter: LinearMipmapLinearFilter });
  const uniforms = {
    placeView: { value: view },
    placeGain: { value: gain },
    placeGround: { value: ground },
    placeShadow: { value: shadow.texture },
    placeTurn: { value: new Vector2(Math.cos(angle), Math.sin(angle)) },
    placeSizes: { value: new Vector4(settings.range, settings.height, settings.ground.size, settings.ground.white) },
    // The light on every corner of the cabin and where it comes from, and all the light there is outside.
    placeDay: { value: null },
    placeDayFrom: { value: null },
    placeDayAll: { value: settings.daylight.all + (settings.sun?.light[1] ?? 0) },
    // The lens: how wide it is open and how far away it is sharp, in metres. 0 is sharp everywhere.
    placeLens: { value: new Vector2(0, 6) },
    // Without a sun. These have to be there all the same, or the pictures get mixed up.
    sunShadow: { value: null },
    sunArea: { value: new Vector4(0, 0, 1, 0) },
  };

  if (sun) {
    Object.assign(uniforms, sun.uniforms);
    sun.uniforms.sunArea.value.w = settings.sun.share;
  }

  const scenery = new Group();
  scenery.name = 'place';
  if (sun) scenery.add(sun.lamp, sun.lamp.target);
  const cover = {
    frontBehind: { value: behind ?? null },
    frontShape: { value: shape ?? null },
    frontArea: { value: new Vector4(...(settings.front?.area ?? [0, 0, 0, 0])) },
  };
  scenery.add(...groundOf({ ...uniforms, ...cover }, grain, settings, angle), aroundOf({ ...uniforms, ...cover }, settings, angle));
  if (settings.front) scenery.add(frontOf({ ...uniforms, ...cover }, settings, angle));

  const place = {
    scenery,
    sun,
    uniforms,
    mirror: MIRROR,
    light: null,
    lens: uniforms.placeLens.value,
    shade,
    refresh,
  };

  /** Works out the car's shadow on the ground, and the daylight in its cabin. */
  function shade(car) {
    drawShadow(renderer, shadow, car, settings.lights.slice(0, lights), angle);
    sun?.shade(car);
    const cabin = [];
    car.traverse((mesh) => mesh.isMesh && mesh.userData.cabin && cabin.push(mesh));
    if (!cabin.length) return; // nothing has a cabin to light, such as an engine on its stand
    uniforms.placeDay.value?.renderTarget.dispose();
    const { all, ways } = settings.daylight;
    [uniforms.placeDay.value, uniforms.placeDayFrom.value] = lightCabin(renderer, car, { all, ways: ways.slice(0, lights) }, angle).textures;
  }

  /** Phones can take the graphics memory back while the page is in the background. */
  function refresh() {
    place.light?.dispose();
    place.light = softLight(renderer, uniforms);
  }
  refresh();
  return place;
}

// Shared by the scenery and the car: how to look things up in the photo.
const LOOKUP = `
  uniform sampler2D placeView, placeGain, placeGround, placeShadow, sunShadow;
  uniform vec2 placeTurn, placeLens;
  uniform vec4 placeSizes; // stops in the gain picture, height of the camera, metres across the ground picture, its white
  uniform vec4 sunArea; // see sun.js. Its last number is 0 without a sun

  vec2 placeTurned(vec2 world) {
    return mat2(placeTurn.x, placeTurn.y, -placeTurn.y, placeTurn.x) * world;
  }
  // Where a way in the world is in the photo: across, and down from the top.
  vec2 placeAt(vec3 way) {
    vec2 level = placeTurned(way.xz);
    return vec2(atan(level.y, level.x) * 0.15915494 + 0.5, acos(clamp(way.y, -1.0, 1.0)) * 0.31830989);
  }
  // Smooth between the pixels of a picture that is shown larger than it is, like something out of focus.
  vec3 placeSmooth(sampler2D map, vec2 at) {
    vec2 size = vec2(textureSize(map, 0));
    vec2 place = at * size - 0.5;
    vec2 f = fract(place), g = 1.0 - f;
    vec2 a = g * g * g / 6.0, d = f * f * f / 6.0;
    vec2 b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), c = 1.0 - a - b - d;
    vec2 low = a + b, high = c + d;
    vec4 where = (floor(place).xyxy + vec4(b / low - 0.5, d / high + 1.5)) / size.xyxy;
    return low.y * (low.x * textureLod(map, where.xy, 0.0).rgb + high.x * textureLod(map, where.zy, 0.0).rgb)
      + high.y * (low.x * textureLod(map, where.xw, 0.0).rgb + high.x * textureLod(map, where.zw, 0.0).rgb);
  }
  // Blurred over this many pixels of the picture.
  vec3 placeBlurred(sampler2D map, vec2 at, float over) {
    float level = log2(max(over, 0.001));
    if (level <= 0.0) return placeSmooth(map, at);
    vec3 soft = textureLod(map, at, level).rgb;
    return level < 1.0 ? mix(placeSmooth(map, at), soft, level) : soft;
  }
  // The light from one way, blurred over an angle.
  vec3 placeLight(vec3 way, float blur) {
    vec2 at = placeAt(way);
    float over = blur * float(textureSize(placeView, 0).x) * 0.15915494;
    return placeBlurred(placeView, at, over) * exp2(textureLod(placeGain, at, max(0.0, log2(max(over, 0.001)) - 2.0)).r * placeSizes.x);
  }
  // How much of the light the car keeps from a place on the ground, blurred over some metres.
  float placeShaded(vec2 world, float blur) {
    vec2 at = world / ${SHADE.toFixed(1)} + 0.5;
    vec2 edge = smoothstep(0.0, 0.08, at) * smoothstep(0.0, 0.08, 1.0 - at);
    float sky = textureLod(placeShadow, at, log2(max(1.0, blur / ${SHADE.toFixed(1)} * float(textureSize(placeShadow, 0).x)))).r * edge.x * edge.y;
    if (sunArea.w == 0.0) return sky;
    at = (world - sunArea.xy) / sunArea.z + 0.5;
    float sun = clamp(at, 0.0, 1.0) == at ? textureLod(sunShadow, at, log2(max(1.0, blur / sunArea.z * float(textureSize(sunShadow, 0).x)))).r : 0.0;
    return mix(sky, sun, sunArea.w);
  }
  // The ground seen from above, up to a few metres from the car. w is how much this picture counts here.
  vec4 placeGroundAt(vec2 world, float blur) {
    vec2 at = placeTurned(world) / placeSizes.z;
    float share = 1.0 - smoothstep(0.42, 0.485, max(abs(at.x), abs(at.y)));
    if (share <= 0.0) return vec4(0.0);
    return vec4(placeBlurred(placeGround, at + 0.5, blur / placeSizes.z * float(textureSize(placeGround, 0).x)) * placeSizes.w, share);
  }`;

// For the car's materials, in place of three.js's own reflections: what a shiny point mirrors.
// A way down meets the ground, which the car itself shades. A level one meets what stands
// around, a few metres away. A way up goes out into the sky.
const MIRROR = `
#ifdef USE_ENVMAP
  ${LOOKUP}
  varying vec3 vWorld;

  vec3 placeMirrored(vec3 way, float blur) {
    float reach = 12.0 + 300.0 * smoothstep(0.0, 0.2, way.y);
    if (way.y < 0.0) reach = min(reach, max(0.0, vWorld.y) / -way.y);
    vec3 hit = vWorld + way * reach;
    vec3 light = placeLight(normalize(hit - vec3(0.0, placeSizes.y, 0.0)), blur);
    if (hit.y < 0.01) {
      vec4 near = placeGroundAt(hit.xz, blur * reach);
      light = mix(light, near.rgb, near.w) * (1.0 - placeShaded(hit.xz, 0.02 + blur * reach));
    }
    return light;
  }

  vec3 getIBLIrradiance( const in vec3 normal ) {
    vec3 facing = transformNormalByInverseViewMatrix( normal, viewMatrix );
    vec3 light = textureLod( envMap, envMapRotation * facing, ENVMAP_MAX_LOD ).rgb;
    // The share that comes up from the ground is missing where the car shades it.
    vec3 ground = textureLod( placeGround, vec2( 0.5 ), 9.0 ).rgb * placeSizes.w * ( 0.5 - 0.5 * facing.y );
    light -= min( light, ground ) * placeShaded( vWorld.xz + facing.xz * ( 0.25 + vWorld.y ), 0.5 );
    return PI * light * envMapIntensity;
  }

  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    vec3 way = reflect( - viewDir, normal );
    way = normalize( mix( way, normal, pow4( roughness ) ) );
    way = transformDirectionByInverseViewMatrix( way, viewMatrix );
    float turned = max( length( dFdx( way ) ), length( dFdy( way ) ) ); // from one pixel to the next
    float dull = smoothstep( 0.14, 0.26, roughness );
    vec3 light = vec3( 0.0 );
    if ( dull < 1.0 ) light += ( 1.0 - dull ) * placeMirrored( way, turned + 1.6 * roughness * roughness );
    if ( dull > 0.0 ) {
      float down = smoothstep( 0.25, -0.35, way.y );
      vec2 under = vWorld.xz + way.xz * vWorld.y / max( 0.3, - way.y );
      light += dull * textureLod( envMap, envMapRotation * way, roughnessToMip( roughness ) ).rgb * ( 1.0 - down * placeShaded( under, 0.1 + roughness * vWorld.y ) );
    }
    return light * envMapIntensity;
  }
#endif`;

// ---------------------------------------------------------------- scenery

const SCENERY_VERTEX = `varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

// The blur of a real lens: none where it is sharp, more the further something is from there.
// Where the thing in front hides the view, there is a picture of what is behind it.
const SCENERY_LENS = `
  ${LOOKUP}
  varying vec3 vWorld;
  uniform float pixel; // the angle of one pixel
  uniform sampler2D frontBehind, frontShape; uniform vec4 frontArea;
  float lensBlur(float away) {
    return max(pixel, placeLens.x * abs(1.0 / away - 1.0 / placeLens.y));
  }
  // What is behind the thing in front, and how much of that it covers. w is -1 where nothing is known about it.
  vec4 frontAt(vec2 at, float level) {
    vec2 place = vec2((at.x * 360.0 - frontArea.x) / (frontArea.y - frontArea.x), (frontArea.w - 90.0 + at.y * 180.0) / (frontArea.w - frontArea.z));
    if (frontArea.y == 0.0 || clamp(place, 0.0, 1.0) != place) return vec4(0.0, 0.0, 0.0, -1.0);
    return vec4(textureLod(frontBehind, place, level).rgb, textureLod(frontShape, place, level).r);
  }
  float placeGainAt(vec2 at) {
    return exp2(textureLod(placeGain, at, 0.0).r * placeSizes.x);
  }
  vec3 placeBehind(vec3 way, float blur) {
    vec2 at = placeAt(way);
    vec4 behind = frontAt(at, max(0.0, log2(blur * float(textureSize(placeView, 0).x) * 0.15915494)));
    return behind.w >= 0.0 ? behind.rgb * placeGainAt(at) : placeLight(way, blur);
  }`;

/**
 * The flat ground, in two pieces: up to its edge it covers what is further away and lower, such
 * as the sea. The piece beyond the edge only shows when the camera itself stands there.
 */
function groundOf(uniforms, grain, { grain: grainSize, edge }, angle) {
  const material = new ShaderMaterial({
    uniforms: { ...uniforms, pixel: { value: 0.001 }, grain: { value: grain }, grainSize: { value: grainSize } },
    vertexShader: SCENERY_VERTEX,
    fragmentShader: `${SCENERY_LENS}
      uniform sampler2D grain; uniform float grainSize;
      void main() {
        float away = distance(cameraPosition, vWorld);
        float blur = lensBlur(away) * away; // in metres
        vec4 near = placeGroundAt(vWorld.xz, blur);
        vec3 light = near.w < 1.0 ? placeBehind(normalize(vWorld - vec3(0.0, placeSizes.y, 0.0)), blur / max(1.0, length(vWorld.xz))) : near.rgb;
        light = mix(light, near.rgb, near.w);
        // The fine grain, twice in different directions, so that it doesn't seem to repeat.
        vec2 at = placeTurned(vWorld.xz) / grainSize;
        float bias = max(0.0, log2(blur / (pixel * away)));
        vec3 stones = texture(grain, at, bias).rgb + texture(grain, mat2(0.8, 0.6, -0.6, 0.8) * at * 0.87 + 0.31, bias).rgb - 1.0;
        light *= pow(max(vec3(0.0), 1.0 + 1.41 * stones), vec3(2.0));
        light *= 1.0 - 0.985 * placeShaded(vWorld.xz, blur);
        gl_FragColor = vec4(light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const ring = (from, to) => shell(WAYS, [0, 1], (way, k) => [k ? to(way) : from(way), 0]);
  const rim = (way) => edgeAt(edge, way)[0];
  return [
    sceneryMesh('ground', ring(() => 0, rim), angle, -8.5, material),
    sceneryMesh('ground-beyond', ring(rim, () => 100), angle, -10, material),
  ];
}

const size = new Vector2();
function measure(renderer, camera, material) {
  const target = renderer.getRenderTarget();
  const height = target ? target.height : renderer.getDrawingBufferSize(size).y;
  material.uniforms.pixel.value = 2 / (Math.abs(camera.projectionMatrix.elements[5]) * height);
  material.uniformsNeedUpdate = true;
}

/**
 * Everything round the car except the flat ground. The photo is laid over a shell that is as far
 * away as the hills or the sea. Seen from where the photo was taken this makes no difference,
 * but when the camera moves, the ground moves past what is behind it. Where the land rises from the
 * edge of the flat ground, such as a verge with long grass, the photo is laid over that bank as well.
 */
const BANK = 6; // steps up the bank
function aroundOf(uniforms, { height, edge }, angle) {
  const banked = edge.some(([, , , rise]) => rise);
  const steps = Array.from({ length: BANK + 7 }, (_, i) => i - BANK);
  const geometry = shell(WAYS, banked ? steps : steps.slice(BANK), (way, step) => {
    const [reach, beyond, rise = 0] = edgeAt(edge, way);
    if (step < 0) {
      // Up the bank: steep where the grass begins, like the grass itself, and flatter further back.
      const share = 1 + step / BANK;
      const down = MathUtils.lerp(Math.atan2(height, reach), Math.atan2(height - rise, beyond), share);
      return [(height - rise * share) / Math.tan(down), rise * share];
    }
    const foot = banked ? Math.atan2(rise - height, beyond) : Math.atan2(-height, reach);
    const up = MathUtils.lerp(foot, Math.PI / 2, (step / 6) ** 1.6);
    const away = beyond * Math.min(1 / Math.cos(up), 2); // overhead the shell closes, or it would never end
    return [away * Math.cos(up), height + away * Math.sin(up)];
  });
  return sceneryMesh('around', geometry, angle, -9, new ShaderMaterial({
    uniforms: { ...uniforms, pixel: { value: 0.001 } },
    vertexShader: SCENERY_VERTEX,
    fragmentShader: `${SCENERY_LENS}
      void main() {
        ${LEAVE_OUT}
        float away = distance(cameraPosition, vWorld);
        vec3 seen = vWorld - vec3(0.0, placeSizes.y, 0.0);
        gl_FragColor = vec4(placeBehind(normalize(seen), lensBlur(away) * away / length(seen)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** The one thing that stands nearer than the rest, on an upright sheet of its own. */
function frontOf(uniforms, { height, front: { area: [from, to, low, high], distance } }, angle) {
  const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => MathUtils.lerp(a, b, i / n));
  const geometry = shell(steps(from, to, 24), steps(low, high, 1), (way, up) => {
    const [away] = edgeAt(distance, way);
    return [away, height + away * Math.tan(MathUtils.degToRad(up))];
  });
  return sceneryMesh('front', geometry, angle, -8, new ShaderMaterial({
    uniforms: { ...uniforms, pixel: { value: 0.001 } },
    vertexShader: SCENERY_VERTEX,
    fragmentShader: `${SCENERY_LENS}
      void main() {
        ${LEAVE_OUT}
        float away = distance(cameraPosition, vWorld);
        vec3 seen = vWorld - vec3(0.0, placeSizes.y, 0.0);
        vec3 way = normalize(seen);
        float blur = lensBlur(away) * away / length(seen);
        vec2 at = placeAt(way);
        vec4 thing = frontAt(at, max(0.0, log2(blur * float(textureSize(placeView, 0).x) * 0.15915494)));
        // The photo shows the thing with the sky between its leaves. Without that sky, only the thing is left.
        float covers = max(thing.w, 0.0);
        vec3 light = placeLight(way, blur) - (1.0 - covers) * thing.rgb * placeGainAt(at);
        gl_FragColor = vec4(max(light, 0.0) * smoothstep(0.0, 0.03, covers), covers);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    depthWrite: false,
  }));
}

const WAYS = Array.from({ length: 241 }, (_, i) => i * 1.5); // all round, in degrees

// Things that stand between the camera and the car are left out.
const LEAVE_OUT = `
  vec2 back = cameraPosition.xz;
  if (dot(vWorld.xz, back) > 0.0 && dot(vWorld.xz, vWorld.xz) < dot(back, back) * 1.2) discard;`;

/** A curved sheet seen from inside. reach gives the level distance and the height for each direction. */
function shell(ways, ups, reach) {
  const positions = [];
  for (const way of ways) {
    const turned = MathUtils.degToRad(way - 180);
    for (const up of ups) {
      const [away, y] = reach(way % 360, up);
      positions.push(away * Math.cos(turned), y, away * Math.sin(turned));
    }
  }
  const index = [];
  for (let i = 0; i < ways.length - 1; i++) {
    for (let j = 0; j < ups.length - 1; j++) {
      const a = i * ups.length + j;
      const b = a + ups.length;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

function sceneryMesh(name, geometry, angle, order, material) {
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { name, renderOrder: order, frustumCulled: false });
  mesh.rotation.y = angle;
  mesh.onBeforeRender = (renderer, scene, camera) => measure(renderer, camera, material);
  return mesh;
}

/** The numbers given for a direction, between the two nearest ones in the list. */
function edgeAt(list, way) {
  let i = list.findIndex(([from]) => from > way);
  if (i < 0) i = list.length;
  const before = list[i - 1] ?? list.at(-1);
  const after = list[i] ?? list[0];
  const from = before[0] - (i === 0 ? 360 : 0);
  const to = after[0] + (i === list.length ? 360 : 0);
  const share = to > from ? (way - from) / (to - from) : 0;
  return before.slice(1).map((value, k) => MathUtils.lerp(value, after[k + 1], share));
}

// ---------------------------------------------------------------- light and shadow

/** The whole photo as soft light, for rough and matt surfaces. */
function softLight(renderer, uniforms) {
  const flat = new WebGLRenderTarget(1024, 512, { type: HalfFloatType, colorSpace: LinearSRGBColorSpace, magFilter: LinearFilter, minFilter: LinearFilter, depthBuffer: false });
  flat.texture.mapping = EquirectangularReflectionMapping;
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${LOOKUP} varying vec2 at;
      void main() {
        vec2 place = vec2(at.x, 1.0 - at.y);
        gl_FragColor = vec4(textureLod(placeView, place, log2(float(textureSize(placeView, 0).x) / 1024.0)).rgb * exp2(textureLod(placeGain, place, 0.0).r * placeSizes.x), 1.0);
      }`,
    blending: NoBlending,
    depthTest: false,
    toneMapped: false,
  });
  const sheet = new Mesh(new PlaneGeometry(2, 2), material);
  renderer.setRenderTarget(flat);
  renderer.render(sheet, new OrthographicCamera());
  renderer.setRenderTarget(null);
  const maker = new PMREMGenerator(renderer);
  const light = maker.fromEquirectangular(flat.texture);
  maker.dispose();
  flat.dispose();
  sheet.geometry.dispose();
  material.dispose();
  return light;
}

/**
 * The car's shadow on the ground. Every light in the list stands for the same share of the
 * sky's light. The car is flattened onto the ground along each of them in turn, and the
 * covered places add up. Works for any car in any place.
 */
function drawShadow(renderer, target, car, lights, angle) {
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
