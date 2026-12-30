import {
  BackSide, Color, CubeTexture, Group, HalfFloatType, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, RedFormat,
  ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { atOnce } from '../lib/slowly.js';
import { drawShadow, SHADE } from './shadow.js';

// A dark studio with a polished floor, for the film. It is made in code, so there is nothing to
// download, and it can be used in place of a photographed place (place.js). Its lamps are thin tubes
// and wide panels. What each point of the car mirrors of them is worked out exactly, so they can
// move from one frame to the next, and their bright lines run over the bodywork.

const LAMPS = 10; // at most, at the same time
const FLOOR = 40; // metres from the middle to the edge of the floor
const WHITE = new Color(1, 1, 1);
const ALBEDO = 0.007; // how much light the dark floor scatters. The rest is shine
/** What is on this layer is left out of what the floor mirrors: the floor itself, and what would hardly show in it. */
export const NOT_MIRRORED = 1;

/**
 * background: the colour of the page, which the far end of the room fades to. phone: with a smaller
 * picture of the car in the floor. See createPlace() for what this returns; on top of that,
 * light(lamps) sets the lamps, set holds the other settings, and before() draws what the floor mirrors.
 */
export function createStudio(renderer, { background, phone = false }) {
  const far = undeveloped(new Color(background));
  const shadow = new WebGLRenderTarget(1024, 1024, { format: RedFormat, type: HalfFloatType, minFilter: LinearMipmapLinearFilter });
  const mirrored = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, samples: phone ? 0 : 4, resolveDepthBuffer: false, storeMultisampledDepthBuffer: false });
  const list = (make) => Array.from({ length: LAMPS }, make);
  const uniforms = {
    studioCount: { value: 0 },
    studioAt: { value: list(() => new Vector4()) }, // the middle of each lamp, and how bright it is
    studioAlong: { value: list(() => new Vector4()) }, // which way it is long, and half how long
    studioAcross: { value: list(() => new Vector4()) }, // which way a panel is wide, and half how wide. A tube has no such way, only half its thickness
    studioTint: { value: list(() => new Vector4()) }, // its colour, and over how many metres its edge fades: below 0 for one that the floor doesn't mirror
    studioFar: { value: new Vector3(far.r, far.g, far.b) }, // the light of the room itself
    studioDawn: { value: new Vector4(0, -1, 3, 0) }, // the haze low behind the car: the way to it (x, z), how narrow and how bright it is
    studioPool: { value: new Vector3() }, // what the lamps throw on the floor round the car, as the car mirrors it
    studioTunnel: { value: new Vector4(3, 4, 0, 0) }, // bars overhead, one after the other: how high, how far apart, how far they have come, how bright
    studioBar: { value: new Vector3(1.5, 0.05, 0) }, // half how long and how thick each one is, and how far it smears
    studioCut: { value: new Vector4(0, 0, 0, 1) }, // a plane: the car is only there on the side it faces
    studioCutLight: { value: new Vector3() }, // the light where it cuts the car
    studioShadow: { value: shadow.texture },
    studioGlint: { value: 1 }, // how bright the flecks in the paint are
  };
  const floorUniforms = {
    ...uniforms,
    mirrored: { value: mirrored.texture },
    mirroredAt: { value: new Matrix4() },
    moved: { value: new Vector2() }, // how far the floor has gone past under the car, and how much that blurs it
    head: { value: new Vector4(0.6, 0.6, 2, 0) }, // the car's right headlight and tail-light, with how bright they are. The left ones mirror them
    tail: { value: new Vector4(0.6, 0.8, -2, 0) },
    shine: { value: 1 },
  };

  const dome = new Mesh(new SphereGeometry(FLOOR * 1.5, 32, 24), new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: DOME, side: BackSide, depthWrite: false }));
  dome.renderOrder = -10;
  const floor = new Mesh(new PlaneGeometry(FLOOR * 2, FLOOR * 2).rotateX(-Math.PI / 2), new ShaderMaterial({ uniforms: floorUniforms, vertexShader: VERTEX, fragmentShader: GROUND }));
  floor.renderOrder = -9;
  const scenery = new Group();
  scenery.name = 'studio';
  for (const mesh of [dome, floor]) {
    mesh.frustumCulled = false;
    mesh.layers.set(NOT_MIRRORED);
    scenery.add(mesh);
  }

  const studio = {
    scenery,
    sun: null,
    uniforms,
    mirror: MIRROR,
    glint: 'studioGlint * studioSeen(vWorld, inverseTransformDirection(reflect(-toEye, flake), viewMatrix), 0.12)',
    peel: 0.15, // the thin lamps would show every wave in the clear coat
    veil: 'float cutAt = dot(vWorld, studioCut.xyz) + studioCut.w; if (cutAt < 0.0) discard;',
    edge: 'gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 60.0) + studioCutLight * exp(-cutAt * 70.0) * gl_FragColor.a;',
    behind: 'studioThrown(vWorld, -inverseTransformDirection(normalize(vNormal), viewMatrix)) * vec3(0.0016, 0.0021, 0.003) + studioFar * 0.12',
    light: { texture: nothing() },
    lens: new Vector2(0, 6),
    set: { dawn: uniforms.studioDawn.value, tunnel: uniforms.studioTunnel.value, bar: uniforms.studioBar.value, cut: uniforms.studioCut.value, cutLight: uniforms.studioCutLight.value, moved: floorUniforms.moved.value, head: floorUniforms.head.value, tail: floorUniforms.tail.value, shine: floorUniforms.shine, glint: uniforms.studioGlint },
    shade: (car) => atOnce(shading(car)),
    shading,
    refresh() {}, // nothing here was worked out ahead but the shadow
    lamps,
    before,
  };

  /** Works out the car's soft shadow on the floor, from light that comes mostly from above. */
  function* shading(car) {
    const count = phone ? 32 : 64;
    const ways = Array.from({ length: count }, (_, i) => {
      const up = Math.sqrt(1 - (0.92 * (i + 0.5)) / count);
      const turn = i * 2.399963;
      const out = Math.sqrt(1 - up * up);
      return [out * Math.cos(turn), up, out * Math.sin(turn)];
    });
    yield;
    drawShadow(renderer, shadow, car, ways, 0);
  }

  /**
   * Sets the lamps, [{ at, along, long, across, wide, power, colour }]: at is the middle, along a way
   * of length 1, long half the length. Without across it is a tube, and wide half its thickness.
   * soft: over how many metres its edge fades out, for a panel that lights evenly into the dark.
   * hidden: the floor doesn't mirror it, only the car does.
   */
  function lamps(wanted) {
    let i = 0;
    uniforms.studioPool.value.set(0, 0, 0);
    for (const { at, along, long, across = null, wide, power, colour = WHITE, soft = 0, hidden = false } of wanted) {
      if (power < 0.002 || i === LAMPS) continue;
      uniforms.studioAt.value[i].set(...at, power);
      uniforms.studioAlong.value[i].set(...along, long);
      uniforms.studioAcross.value[i].set(...(across ?? [0, 0, 0]), wide);
      const { r, g, b } = colour;
      uniforms.studioTint.value[i].set(r, g, b, hidden ? -Math.max(0.003, soft) : soft);
      const away = Math.max(1, at[0] ** 2 + at[1] ** 2 + at[2] ** 2);
      const thrown = (((4 * long * wide * power * Math.max(0, at[1])) / Math.sqrt(away) / away) * ALBEDO) / Math.PI;
      uniforms.studioPool.value.add(new Vector3(r, g, b).multiplyScalar(thrown));
      i++;
    }
    uniforms.studioCount.value = i;
  }

  // The same view from under the floor, which is what the floor mirrors.
  const under = new PerspectiveCamera();
  const [way, up] = [new Vector3(), new Vector3()];
  const size = new Vector2();

  /** Draws the car as the floor mirrors it, ahead of the picture itself. pixels: how many that picture has. */
  function before(scene, camera, pixels) {
    if (floorUniforms.shine.value <= 0) return;
    renderer.getDrawingBufferSize(size);
    const share = Math.min(1, Math.sqrt(pixels / (size.x * size.y))) * (phone ? 0.4 : 0.55);
    mirrored.setSize(Math.max(8, Math.round(size.x * share)), Math.max(8, Math.round(size.y * share)));
    camera.updateMatrixWorld();
    camera.getWorldDirection(way);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    under.position.set(camera.position.x, -camera.position.y, camera.position.z);
    under.up.set(up.x, -up.y, up.z);
    under.lookAt(under.position.x + way.x, under.position.y - way.y, under.position.z + way.z);
    under.updateMatrixWorld();
    under.projectionMatrix.copy(camera.projectionMatrix);
    under.projectionMatrix.elements[8] *= -1; // its right is the camera's left
    under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
    floorUniforms.mirroredAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
    renderer.setRenderTarget(mirrored);
    renderer.setClearColor(0, 0);
    renderer.render(scene, under);
    renderer.setRenderTarget(null);
  }

  return studio;
}

/** three.js only lets a material mirror something once there are surroundings. These are black, and never looked at: the lamps are worked out instead. */
function nothing() {
  const texture = new CubeTexture();
  return Object.assign(texture, { isPMREMTexture: true, mipmaps: [{ width: 1, height: 1 }] }); // or it would work out softer copies of it, which takes a while
}

/** The light that the film (film.js) prints as this colour: the way back along the dark end of its curve. */
function undeveloped(colour) {
  const back = (y) => 0.22 * Math.max(0, y / 0.22) ** (1 / 1.33);
  return { r: back(colour.r), g: back(colour.g), b: back(colour.b) };
}

const VERTEX = `varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

// Shared by the room and the car: the light of the lamps and of the room. The loops go up to
// studioCount and not to a fixed number: Windows would write a loop of known length out in full,
// again and again, and take several times as long to prepare each material.
const LOOKUP = `
  uniform int studioCount;
  uniform vec4 studioAt[${LAMPS}], studioAlong[${LAMPS}], studioAcross[${LAMPS}];
  uniform vec4 studioTint[${LAMPS}];
  uniform vec3 studioFar, studioPool, studioBar, studioCutLight;
  uniform float studioGlint;
  uniform vec4 studioDawn, studioTunnel, studioCut;
  uniform sampler2D studioShadow;

  // How much of a strip from -size to size is seen at x, blurred over soft.
  float studioBand(float x, float size, float soft) {
    vec2 u = clamp(vec2(x + size, x - size) / soft, -1.0, 1.0);
    u *= 0.75 - 0.25 * u * u;
    return u.x - u.y;
  }

  // The lamps, seen from a point along a way, blurred over an angle. below: by way of the floor.
  vec3 studioLamps(vec3 from, vec3 way, float blur, bool below) {
    vec3 light = vec3(0.0);
    for (int i = 0; i < studioCount; i++) {
      if (below && studioTint[i].w < 0.0) continue;
      vec4 at = studioAt[i], along = studioAlong[i], across = studioAcross[i];
      vec3 to = at.xyz - from;
      float reach, u, v;
      if (dot(across.xyz, across.xyz) > 0.5) {
        vec3 facing = cross(along.xyz, across.xyz);
        float down = dot(way, facing);
        reach = dot(to, facing) / (abs(down) < 1e-4 ? 1e-4 : down);
        vec3 off = way * reach - to;
        u = dot(off, along.xyz);
        v = dot(off, across.xyz);
      } else {
        // Where the line of sight comes closest to the tube
        float turn = dot(way, along.xyz);
        reach = (dot(to, way) - dot(to, along.xyz) * turn) / max(1e-3, 1.0 - turn * turn);
        u = reach * turn - dot(to, along.xyz);
        v = length(way * reach - to - along.xyz * u);
      }
      if (reach > 0.0) {
        float soft = max(blur * reach, max(0.003, abs(studioTint[i].w)));
        light += studioTint[i].rgb * at.w * studioBand(u, along.w, soft) * studioBand(v, across.w, soft);
      }
    }
    return light;
  }

  // The bars overhead, which come towards the car one after the other.
  vec3 studioBars(vec3 from, vec3 way, float blur) {
    if (studioTunnel.w <= 0.0 || way.y < 0.02) return vec3(0.0);
    float reach = (studioTunnel.x - from.y) / way.y;
    vec2 hit = from.xz + way.xz * reach;
    float soft = max(blur * reach, 0.003), along = soft + studioBar.z;
    float z = (fract((hit.y + studioTunnel.z) / studioTunnel.y) - 0.5) * studioTunnel.y;
    float bar = mix(studioBand(z, studioBar.y, along), 2.0 * studioBar.y / studioTunnel.y, smoothstep(0.3, 0.5, along / studioTunnel.y));
    return vec3(0.84, 0.93, 1.0) * studioTunnel.w * bar * studioBand(hit.x, studioBar.x, soft) * exp(-0.03 * reach);
  }

  // The room: nearly dark, with a haze low down that is brightest on one side.
  vec3 studioRoom(vec3 way, float blur) {
    float low = 1.0 / (1.0 + way.y * way.y * 26.0 / (1.0 + 8.0 * blur));
    float side = clamp(0.5 + 0.5 * dot(way.xz / max(1e-4, length(way.xz)), studioDawn.xy), 0.0, 1.0); // a hair below 0 would spoil the whole picture
    return studioFar * (1.0 + low * studioDawn.w * pow(side, studioDawn.z));
  }

  // How much of the light from above the car keeps from a place on the floor.
  float studioShaded(vec2 world, float blur) {
    vec2 at = world / ${SHADE.toFixed(1)} + 0.5;
    vec2 edge = smoothstep(0.0, 0.08, at) * smoothstep(0.0, 0.08, 1.0 - at);
    return textureLod(studioShadow, at, log2(max(1.0, blur / ${SHADE.toFixed(1)} * 1024.0))).r * edge.x * edge.y;
  }

  // Everything there is to see from a point along a way. The floor gives back a dim picture of the room.
  vec3 studioSeen(vec3 from, vec3 way, float blur) {
    vec3 light = vec3(0.0);
    float share = 1.0;
    bool below = way.y < 0.0;
    if (below) {
      vec2 hit = from.xz + way.xz * max(0.0, from.y) / max(0.02, -way.y);
      float shaded = 1.0 - studioShaded(hit, 0.05 + blur * from.y);
      light = studioPool * shaded * exp(-0.04 * dot(hit, hit));
      share = mix(0.05, 0.7, pow(clamp(1.0 + way.y, 0.0, 1.0), 4.0)) * mix(0.3, 1.0, shaded);
      from.y = -from.y;
      way.y = -way.y;
      blur += 0.04;
    }
    return light + share * (studioRoom(way, blur) + studioLamps(from, way, blur, below) + studioBars(from, way, blur));
  }

  // What the lamps throw on a matt surface.
  vec3 studioThrown(vec3 on, vec3 facing) {
    vec3 light = 3.14159265 * studioFar * (1.0 + 0.3 * studioDawn.w * (1.0 - abs(facing.y)));
    for (int i = 0; i < studioCount; i++) {
      vec4 at = studioAt[i], along = studioAlong[i], across = studioAcross[i];
      vec3 from = on - at.xyz;
      vec3 to = along.xyz * clamp(dot(from, along.xyz), -along.w, along.w) + across.xyz * clamp(dot(from, across.xyz), -across.w, across.w) - from;
      float away = max(0.05, length(to));
      to /= away;
      float size = 4.0 * min(along.w, 0.8 * away) * min(across.w, 0.8 * away);
      float turned = dot(across.xyz, across.xyz) > 0.5 ? abs(dot(to, cross(along.xyz, across.xyz))) : 1.0;
      light += studioTint[i].rgb * at.w * size * turned * max(0.0, (dot(to, facing) + 0.2) / 1.2) / (away * away + 0.3 * size);
    }
    if (studioTunnel.w > 0.0) {
      float up = max(0.4, studioTunnel.x - on.y);
      float under = 0.5 + 0.5 * cos(6.2831853 * (on.z + studioTunnel.z) / studioTunnel.y);
      light += vec3(0.84, 0.93, 1.0) * studioTunnel.w * 4.0 * studioBar.x * studioBar.y / (up * up) * max(0.0, (facing.y + 0.3) / 1.3) * mix(0.35, 1.3, under * under);
    }
    return light;
  }`;

// For the car's materials, in place of three.js's own reflections.
const MIRROR = `
#ifdef USE_ENVMAP
  ${LOOKUP}
  varying vec3 vWorld;

  vec3 getIBLIrradiance( const in vec3 normal ) {
    return studioThrown( vWorld, transformNormalByInverseViewMatrix( normal, viewMatrix ) ) * envMapIntensity;
  }

  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    vec3 way = reflect( - viewDir, normal );
    way = normalize( mix( way, normal, pow4( roughness ) ) );
    way = transformDirectionByInverseViewMatrix( way, viewMatrix );
    float turned = max( length( dFdx( way ) ), length( dFdy( way ) ) ); // from one pixel to the next
    float dull = roughness * roughness;
    vec3 light = studioSeen( vWorld, way, turned + 1.7 * dull );
    if ( roughness > 0.2 ) light = 0.7 * light + 0.3 * studioSeen( vWorld, way, turned + 4.5 * dull ); // the long tail of a satin shine
    return light * envMapIntensity;
  }
#endif`;

const DOME = `
  ${LOOKUP}
  varying vec3 vWorld;
  void main() {
    gl_FragColor = vec4(studioRoom(normalize(vWorld - cameraPosition), 0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Dark resin, polished: it scatters little, and mirrors more the flatter you look along it. It is not
// perfectly even, which shows in the edges of what it mirrors.
const GROUND = `
  ${LOOKUP}
  varying vec3 vWorld;
  uniform sampler2D mirrored; uniform mat4 mirroredAt;
  uniform vec2 moved; uniform vec4 head, tail; uniform float shine;

  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }

  // The car's own lamps: two beams ahead, dipped, with a flat top, and the red glow behind.
  vec3 beams(vec3 at) {
    vec3 light = vec3(0.0);
    for (int side = -1; side < 2; side += 2) {
      if (head.w > 0.0) {
        vec3 to = at - vec3(head.x * float(side), head.yz);
        float ahead = max(0.05, to.z);
        vec2 off = vec2(to.x / ahead - 0.03 * float(side), to.y / ahead + 0.12);
        float beam = exp(-off.x * off.x * 7.0) * exp(-off.y * off.y * 26.0) * smoothstep(0.0, 0.5, to.z);
        float away = dot(to, to);
        light += vec3(1.0, 0.94, 0.84) * head.w * beam * head.y / (away * sqrt(away) + 0.4);
      }
      if (tail.w > 0.0) {
        vec3 to = at - vec3(tail.x * float(side), tail.yz);
        float away = dot(to, to);
        light += vec3(1.0, 0.05, 0.03) * tail.w * smoothstep(0.1, -0.9, to.z) * tail.y / (away * sqrt(away) + 0.3);
      }
    }
    return light;
  }

  void main() {
    vec3 eye = cameraPosition - vWorld;
    float away = length(eye);
    eye /= away;
    float out0 = length(vWorld.xz);
    vec2 place = vWorld.xz + vec2(0.0, moved.x);
    // Uneven over a hand's width, and finer. Moving past, it blurs away.
    float still = 1.0 - moved.y;
    float close = still / (1.0 + 0.02 * away * away);
    vec2 uneven = close * (0.0035 * (vec2(noise(place * 5.0), noise(place * 5.0 + 37.0)) - 0.5) + 0.0016 * (vec2(noise(place * 31.0), noise(place * 31.0 + 11.0)) - 0.5));
    float worn = 0.85 + 0.3 * mix(0.5, noise(place * vec2(0.9, 0.9 - 0.75 * moved.y)) * 0.6 + noise(place * vec2(4.3, 4.3 - 4.0 * moved.y) + 9.0) * 0.4, 1.0);
    vec3 up = normalize(vec3(uneven.x, 1.0, uneven.y));
    vec3 way = reflect(-eye, up);
    way.y = max(way.y, 0.001);
    float blur = 0.011 + 0.012 * worn;
    vec3 light = studioRoom(way, blur) + studioLamps(vWorld, way, blur, true) + studioBars(vWorld, way, blur);
    vec4 spot = mirroredAt * vec4(vWorld, 1.0);
    vec2 at = spot.xy / spot.w + uneven * vec2(1.6, 4.0);
    // What it mirrors is drawn out up and down, as on any polished floor
    vec4 car = 0.36 * textureLod(mirrored, at, 1.0) + 0.24 * textureLod(mirrored, at, 3.6);
    for (int i = -2; i <= 2; i++) if (i != 0) car += 0.1 * textureLod(mirrored, at + vec2(0.0, float(i) * 0.0075), 2.0);
    light = light * (1.0 - clamp(car.a, 0.0, 1.0)) + car.rgb;
    float gloss = 0.05 + 0.95 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 5.0);
    float shaded = studioShaded(vWorld.xz, 0.02);
    vec3 thrown = studioThrown(vWorld, vec3(0.0, 1.0, 0.0)) * (1.0 - 0.96 * shaded) + beams(vWorld);
    light = ${ALBEDO.toFixed(3)} * vec3(0.55, 0.8, 1.2) * worn * thrown + shine * gloss * worn * light;
    vec3 beyond = studioRoom(normalize(vec3(-eye.x, 0.0, -eye.z)), 0.0);
    light = mix(light, beyond, smoothstep(5.0, 17.0, out0));
    gl_FragColor = vec4(clamp(light, 0.0, 60.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
