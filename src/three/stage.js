import {
  ACESFilmicToneMapping, BackSide, CircleGeometry, Color, DataTexture, DoubleSide, Euler, Float32BufferAttribute, FramebufferTexture, Group,
  HalfFloatType, MathUtils, Matrix3, Matrix4, Mesh, MeshBasicMaterial, NoBlending, OrthographicCamera, PlaneGeometry, PMREMGenerator, Scene,
  ShaderMaterial, SphereGeometry, UnsignedByteType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';

const SLOW = 24; // milliseconds between frames, about 40 a second
const MOST_PIXELS = 4.5e6;
const SHARPNESS = [1, 0.8, 0.6]; // tried in this order on devices that can't keep up
const SETTLE = matchMedia('(pointer: coarse)').matches ? 8 : 16; // pictures averaged once the view stops
const STILL = 150; // milliseconds without a change before that starts, so it never gets in the way of a drag

/**
 * Canvas, studio light and floor. It only draws when something has changed:
 * call redraw() after moving anything, or return true from onFrame to keep going.
 * lighting: a photographed light set from loadLighting(), with turn (degrees) and strength.
 * Without it, the car stands in a studio drawn here.
 */
export function createStage(canvas, camera, { glow, lighting = null }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const light = () => (lighting ? photographed(renderer, lighting.texture) : studio(renderer));
  scene.environment = light();
  scene.environmentIntensity = lighting?.strength ?? 1.4;
  scene.environmentRotation.y = MathUtils.degToRad(lighting?.turn ?? 0);
  scene.add(floor(glow));
  const room = lighting ? photographedRoom(lighting, scene.environmentRotation) : visibleRoom();
  scene.add(room);

  const settling = createSettling(renderer, SETTLE);
  const stage = { scene, renderer, onFrame: null, onResize: null, redraw, start, stop, resize, showRoom, drawSettled };
  const pace = { step: 0, times: [], last: 0, first: 0, settled: false };
  let loop = 0;
  let changed = true;
  let moved = 0; // when the picture last changed

  function frame(now) {
    loop = requestAnimationFrame(frame);
    if (stage.onFrame?.(now)) changed = true;
    if (changed) {
      draw(now);
      moved = now;
      return;
    }
    pace.last = 0;
    if (settling.busy && now - moved > STILL) settling.step(scene, camera);
  }

  function draw(now) {
    changed = false;
    renderer.render(scene, camera);
    settling.restart();
    if (!pace.settled) keepPace(now);
  }

  /** Draws the view and all the shifted pictures at once, for a still. view: a camera other than the stage's. */
  function drawSettled(view = camera) {
    settling.restart();
    while (settling.busy) settling.step(scene, view);
    settling.restart();
  }

  /** Lowers the resolution until the typical frame is on time. If that doesn't help, it goes back up. */
  function keepPace(now) {
    if (pace.last) pace.times.push(now - pace.last);
    pace.last = now;
    if (pace.times.length < 40) return;
    const typical = pace.times.sort((a, b) => a - b)[20];
    pace.times = [];
    pace.last = 0;
    if (typical <= SLOW) {
      pace.settled = pace.step > 0;
      return;
    }
    pace.first ||= typical;
    if (pace.step < SHARPNESS.length - 1) pace.step++;
    else {
      pace.settled = true;
      if (typical < pace.first * 0.85) return;
      pace.step = 0;
    }
    resize();
  }

  function redraw() {
    changed = true;
  }

  /**
   * The studio is only seen from inside the car, through its windows: share 0 to 1.
   * Outside, the car stands on the page itself.
   */
  function showRoom(share) {
    const opacity = MathUtils.smoothstep(share, 0.3, 1);
    room.visible = opacity > 0;
    for (const { material } of room.children) {
      material.opacity = opacity;
      if (material.uniforms) material.uniforms.opacity.value = opacity;
    }
  }

  function start() {
    if (loop) return;
    changed = true;
    loop = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(loop);
    loop = pace.last = 0;
  }

  /** A new size empties the canvas, so it is drawn again at once instead of in the next frame. */
  function resize(width = canvas.clientWidth, height = canvas.clientHeight) {
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (width * height))) * SHARPNESS[pace.step]);
    renderer.setSize(width, height, false);
    stage.onResize?.(width, height);
    if (loop) renderer.render(scene, camera);
    redraw();
  }
  new ResizeObserver(() => resize()).observe(canvas);

  // A phone can take the graphics memory back while the page is in the background.
  // Three.js restores the car by itself, but not the light made from the room.
  canvas.addEventListener('webglcontextrestored', () => {
    scene.environment = light();
    redraw();
  });

  return stage;
}

/**
 * Once nothing moves, the view is drawn again each frame, shifted by a fraction of a pixel
 * in a different direction each time, and the pictures are averaged on the canvas. Edges,
 * fine lines and the flecks in the paint come out smoother than the graphics chip's own
 * smoothing makes them. Averaging the finished pictures keeps the look of a moving frame.
 */
function createSettling(renderer, count) {
  const size = new Vector2();
  const precise = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new PlaneGeometry(2, 2);
  const vertexShader = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const settings = { blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false };
  const average = new Mesh(geometry, new ShaderMaterial({
    ...settings,
    uniforms: { last: { value: null }, next: { value: null }, weight: { value: 1 } },
    vertexShader,
    fragmentShader: 'uniform sampler2D last, next; uniform float weight; varying vec2 at; void main() { gl_FragColor = mix(texture2D(last, at), texture2D(next, at), weight); }',
  }));
  const show = new Mesh(geometry, new ShaderMaterial({
    ...settings,
    uniforms: { map: { value: null } },
    vertexShader,
    fragmentShader: 'uniform sampler2D map; varying vec2 at; void main() { gl_FragColor = texture2D(map, at); }',
  }));
  let picture = null; // the last drawing, copied off the canvas
  let sums = []; // the average so far, and the one before
  let done = count;

  function fit() {
    renderer.getDrawingBufferSize(size);
    if (picture?.image.width === size.x && picture.image.height === size.y) return;
    picture?.dispose();
    for (const sum of sums) sum.dispose();
    picture = new FramebufferTexture(size.x, size.y);
    sums = [0, 1].map(() => new WebGLRenderTarget(size.x, size.y, { type: precise ? HalfFloatType : UnsignedByteType, depthBuffer: false }));
  }

  /** Moves the picture by a fraction of a pixel, after any shift the camera has of its own. */
  function shift(camera, k) {
    const m = camera.projectionMatrix.elements;
    const [x, y] = [halton(k, 2) - 0.5, halton(k, 3) - 0.5];
    const kept = [m[8], m[9], m[12], m[13]];
    // A perspective camera divides by depth, so its shift goes in the third column; a flat one's in the fourth.
    const column = camera.isPerspectiveCamera ? 8 : 12;
    m[column] += (2 * x) / size.x;
    m[column + 1] += (2 * y) / size.y;
    return () => ([m[8], m[9], m[12], m[13]] = kept);
  }

  return {
    get busy() {
      return done < count;
    },
    restart() {
      done = 0;
    },
    step(scene, camera) {
      fit();
      const back = done ? shift(camera, done) : () => {};
      renderer.render(scene, camera);
      back();
      renderer.copyFramebufferToTexture(picture);
      const into = sums[done % 2];
      const { uniforms } = average.material;
      uniforms.last.value = sums[(done + 1) % 2].texture;
      uniforms.next.value = picture;
      uniforms.weight.value = 1 / (done + 1);
      renderer.setRenderTarget(into);
      renderer.render(average, flat);
      renderer.setRenderTarget(null);
      show.material.uniforms.map.value = into.texture;
      renderer.render(show, flat);
      done++;
    },
  };
}

/** The k-th number of the Halton sequence in a base: points spread evenly over 0 to 1, in any number. */
function halton(k, base) {
  let result = 0;
  for (let f = 1 / base, n = k; n > 0; n = Math.floor(n / base), f /= base) result += f * (n % base);
  return result;
}

const COOL = [0.93, 0.97, 1.05];

/** The soft boxes round the car: where, width, height, brightness at the top and bottom, colour. */
const LAMPS = [
  [[0, 9, 0], 5.5, 13, 5],
  ...[-1, 1].flatMap((side) => [
    [[side * 8, 4.2, 0.5], 12, 1.5, 4.6, 2.2], // along the shoulder line
    [[side * 9.5, 2.6, 7.5], 2.4, 4.6, 3.2, 0.6, COOL],
    [[side * 5.5, 2.5, -11], 4.5, 3.4, 2.6, 0.2, COOL],
  ]),
  [[0, 3.6, 12], 8, 1.5, 3, 1.6, COOL],
  [[0, 4.6, -12], 8, 1.8, 3.2, 1.6],
];

/** A soft box facing the car. It can be brighter at the top, so its reflection fades out downwards. */
function lamp(material, [place, width, height, top, bottom = top, colour = [1, 1, 1]]) {
  const panel = new Mesh(new PlaneGeometry(width, height, 1, 12), material);
  shade(panel.geometry, ({ y }) => bottom + (top - bottom) * (y / height + 0.5) ** 2, colour);
  panel.position.set(...place);
  panel.lookAt(0, 0.4, 0);
  return panel;
}

/** Walls of the dark room, a little lighter towards the horizon. */
function walls(material) {
  const sphere = new Mesh(new SphereGeometry(30, 48, 24), material);
  shade(sphere.geometry, (place) => {
    const up = place.y / 30;
    return up > 0 ? 0.07 + 0.06 * (1 - up) ** 3 : 0.055;
  }, [0.82, 0.95, 1.14]);
  return sphere;
}

/**
 * The same room in the scene itself, for the view out of the windows. Its walls are
 * darker than the ones the car reflects, close to the page, and the soft boxes fade
 * out at their edges as real ones do.
 */
function visibleRoom() {
  const settings = { vertexColors: true, transparent: true, opacity: 0, depthWrite: false };
  const group = new Group();
  const lamps = new MeshBasicMaterial({ ...settings, side: DoubleSide, color: new Color().setScalar(0.8), alphaMap: softEdge() });
  const room = walls(new MeshBasicMaterial({ ...settings, side: BackSide, color: new Color().setScalar(0.32) }));
  group.add(room, ...LAMPS.map((place) => lamp(lamps, place)));
  // See-through things are drawn by distance to their middle, and the walls' middle is the car.
  for (const part of group.children) part.renderOrder = part === room ? -5 : -4;
  group.visible = false;
  return group;
}

/** Dark room with large soft lights, turned into reflections for every surface. */
function studio(renderer) {
  const room = new Scene();
  room.add(walls(new MeshBasicMaterial({ side: BackSide, vertexColors: true })));
  const material = new MeshBasicMaterial({ side: DoubleSide, vertexColors: true });
  room.add(...LAMPS.map((settings) => lamp(material, settings)));

  const maker = new PMREMGenerator(renderer);
  const { texture } = maker.fromScene(room, 0.012, 0.1, 100);
  maker.dispose();
  return texture;
}

/** The photographed light set, turned into reflections for every surface. */
function photographed(renderer, texture) {
  const maker = new PMREMGenerator(renderer);
  const { texture: light } = maker.fromEquirectangular(texture);
  maker.dispose();
  return light;
}

/** The photographed room itself, for the view out of the windows, turned as its reflections are and darker. */
function photographedRoom({ texture, strength = 1 }, rotation) {
  const turn = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(-rotation.x, -rotation.y, -rotation.z)));
  const material = new ShaderMaterial({
    uniforms: { map: { value: texture }, turn: { value: turn }, brightness: { value: strength * 0.45 }, opacity: { value: 0 } },
    vertexShader: `varying vec3 way;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        way = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `#include <common>
      uniform sampler2D map; uniform mat3 turn; uniform float brightness; uniform float opacity; varying vec3 way;
      void main() {
        gl_FragColor = vec4(texture2D(map, equirectUv(turn * normalize(way))).rgb * brightness, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: BackSide,
    transparent: true,
    depthWrite: false,
  });
  const sphere = new Mesh(new SphereGeometry(30, 48, 24), material);
  sphere.renderOrder = -5;
  const group = new Group().add(sphere);
  group.visible = false;
  return group;
}

/** A rectangle that fades out towards its edges, for the soft boxes. */
function softEdge() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  const fade = (n) => MathUtils.smoothstep(Math.min(n, 1 - n), 0, 0.16);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = 255 * fade((x + 0.5) / size) * fade((y + 0.5) / size);
      pixels.set([value, value, value, 255], (y * size + x) * 4);
    }
  }
  const texture = new DataTexture(pixels, size, size);
  texture.needsUpdate = true;
  return texture;
}

/** Colours a shape by how bright each of its corners should be. */
function shade(geometry, brightness, colour) {
  const { position } = geometry.attributes;
  const place = new Vector3();
  const colours = [];
  for (let i = 0; i < position.count; i++) {
    const light = brightness(place.fromBufferAttribute(position, i));
    colours.push(...colour.map((part) => part * light));
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
}

/** A pool of light on the floor that fades into the page. */
function floor(glow) {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { colour: { value: new Color(glow) }, grain: { value: 1 } },
    vertexShader: 'varying vec2 place; void main() { place = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 place; uniform vec3 colour; uniform float grain;
      void main() {
        float fade = 1.0 - smoothstep(0.0, 1.0, length(place * vec2(1.0, 0.8)) / 4.6);
        float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(colour, fade * fade * 0.2 + noise * grain / 255.0);
        #include <colorspace_fragment>
      }`,
  });
  const disc = new Mesh(new CircleGeometry(6, 64).rotateX(-Math.PI / 2), material);
  disc.name = 'floor';
  disc.renderOrder = -2;
  return disc;
}
