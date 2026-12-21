import {
  ACESFilmicToneMapping, BackSide, CircleGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, MathUtils, Mesh,
  MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';

const SLOW = 24; // milliseconds between frames, about 40 a second
const MOST_PIXELS = 4.5e6;
const SHARPNESS = [1, 0.8, 0.6]; // tried in this order on devices that can't keep up

/**
 * Canvas, studio light and floor. It only draws when something has changed:
 * call redraw() after moving anything, or return true from onFrame to keep going.
 */
export function createStage(canvas, camera, { glow }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 1.4;
  scene.add(floor(glow));
  const room = visibleRoom();
  scene.add(room);

  const stage = { scene, renderer, onFrame: null, onResize: null, redraw, start, stop, resize, showRoom };
  const pace = { step: 0, times: [], last: 0, first: 0, settled: false };
  let loop = 0;
  let changed = true;

  function frame(now) {
    loop = requestAnimationFrame(frame);
    if (stage.onFrame?.(now)) changed = true;
    if (changed) draw(now);
    else pace.last = 0;
  }

  function draw(now) {
    changed = false;
    renderer.render(scene, camera);
    if (!pace.settled) keepPace(now);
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
    for (const { material } of room.children) material.opacity = opacity;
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
  // Three.js restores the car by itself, but not the light made by studio().
  canvas.addEventListener('webglcontextrestored', () => {
    scene.environment = studio(renderer);
    redraw();
  });

  return stage;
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
