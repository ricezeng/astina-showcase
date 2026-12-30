import { CanvasTexture, ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { randomFrom } from './random.js';

// Patterns drawn in the browser, so there are no image files to download.

/** Every pattern as a function that draws it on first use. liveGauges: leave the rev counter and speedo needles out, for the shader to draw. */
export const drawn = ({ plate, tyre, liveGauges = false }) => ({
  cloth: once(cloth),
  gauges: once(() => gauges(liveGauges)),
  panel: once(panel),
  plate: once(() => numberPlate(plate)),
  lamp: once(lampGlass),
  ribs: once(ribs),
  surface: (kind) => (surfaces[kind] ??= relief(SURFACES[kind])),
  tyre: once(() => tyreWall(tyre)),
});
const surfaces = {};

function once(draw) {
  let texture;
  return () => (texture ??= draw());
}

/** Drawn by the processor, as willReadFrequently asks: a graphics chip that draws each of these once, to hand it on, holds up the page. */
export function canvas(width, height) {
  const element = Object.assign(document.createElement('canvas'), { width, height });
  return [element, element.getContext('2d', { willReadFrequently: true })];
}

/** size: how many metres one tile covers. Leave it out for pictures that fit the part exactly. */
export function texture(element, { size, colour = true } = {}) {
  const result = new CanvasTexture(element);
  result.wrapS = result.wrapT = size ? RepeatWrapping : ClampToEdgeWrapping;
  if (size) result.repeat.set(1 / size, 1 / size);
  if (colour) result.colorSpace = SRGBColorSpace;
  result.anisotropy = 8;
  return result;
}

/**
 * Seat cloth, as in the close-up photo: a grey twill woven with rows of darker rounded
 * tiles, every other row half a tile along, and one small red, blue or green mark in the
 * lighter lines beside each tile.
 */
function cloth() {
  const size = 1024;
  const count = 8; // tiles across one tile of texture, which covers 20 cm
  const step = size / count;
  const [element, g] = canvas(size, size);
  const random = randomFrom(77);
  const wrap = (n) => ((n % count) + count) % count; // so the edges of the texture meet
  const jitter = Array.from({ length: count * count }, () => (random() - 0.5) * step * 0.05);

  g.fillStyle = '#404045';
  g.fillRect(0, 0, size, size);
  const gap = step * 0.13;
  const slant = -0.16; // the tiles lean, as the weave does
  for (let j = -1; j <= count; j++) {
    for (let i = -1; i <= count; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * step;
      const y = j * step;
      g.setTransform(1, 0, slant, 1, -slant * (y + step / 2), 0);
      g.fillStyle = '#2a2a2e';
      g.beginPath();
      g.roundRect(x + gap, y + gap, step - gap * 2, step - gap * 2, [step * 0.34, step * 0.12, step * 0.34, step * 0.12]);
      g.fill();
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);

  // One mark per tile, in the line above it or beside it, by colour.
  const marks = [
    ['#d45a40', (x, y, s) => [[x - s * 0.55, y - s * 0.08], [x + s * 0.5, y - s * 0.06], [x - s * 0.45, y + s * 0.1]]],
    ['#4b8ad8', (x, y, s) => [[x - s * 0.05, y - s * 0.5], [x + s * 0.06, y - s * 0.44], [x + s * 0.02, y + s * 0.5]]],
    ['#4fb37d', (x, y, s) => [[x, y - s * 0.32], [x + s * 0.17, y + s * 0.2], [x - s * 0.17, y + s * 0.2]]],
  ];
  for (let j = -1; j <= count; j++) {
    for (let i = -1; i <= count; i++) {
      const kind = (wrap(i) + wrap(j) * 2) % 3;
      const [colour, shape] = marks[kind];
      const left = (i + (j % 2 ? 0.5 : 0)) * step;
      const top = j * step;
      const nudge = jitter[wrap(j) * count + wrap(i)];
      // red and green sit in the line above the tile, blue in the line to its right
      const at = kind === 1 ? [left + step - slant * step * 0.25, top + step * 0.45] : [left + step * (kind ? 0.2 : 0.62) - slant * step * 0.05, top + gap * 0.5];
      g.fillStyle = colour;
      g.beginPath();
      for (const [x, y] of shape(at[0] + nudge, at[1], step * 0.5)) g.lineTo(x, y);
      g.fill();
    }
  }

  // Twill: fine diagonal ribs, and a little unevenness in the yarn
  const image = g.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const x = (i / 4) % size;
    const y = Math.floor(i / 4 / size);
    const shade = 1 + 0.09 * Math.sin(((x + y) * Math.PI * 2) / 8) + (random() - 0.5) * 0.06;
    for (let k = 0; k < 3; k++) image.data[i + k] *= shade;
  }
  g.putImageData(image, 0, 0);
  return texture(element, { size: 0.2 });
}

/** Red panel between the tail-lights: fine rows of dots behind smooth plastic. */
function panel() {
  const [element, g] = canvas(64, 64);
  g.fillStyle = '#86060f';
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const glow = g.createRadialGradient(x * 16 + 8, y * 16 + 8, 0, x * 16 + 8, y * 16 + 8, 8);
      glow.addColorStop(0, '#b21420');
      glow.addColorStop(1, '#79040c');
      g.fillStyle = glow;
      g.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  return texture(element, { size: 0.0128 });
}

/** The upright ribs in the glass of a headlight: how many there are in one picture, and how wide they are in metres. */
export const LAMP_RIBS = { count: 16, width: 0.0053 };

/**
 * Ribbed headlight glass: bright streaks, each a little different, and dark lines where two ribs
 * meet. The picture fades to clear towards the bottom, which is where the model puts the glass in
 * front of the projector.
 */
function lampGlass() {
  const count = LAMP_RIBS.count;
  const rib = 64;
  const [element, g] = canvas(count * rib, 64);
  const image = g.createImageData(element.width, element.height);
  const random = randomFrom(31);
  const shine = Array.from({ length: count }, () => 0.25 + 0.75 * random());
  for (let y = 0; y < element.height; y++) {
    const strength = 1 - y / (element.height - 1);
    for (let x = 0; x < element.width; x++) {
      const across = (x % rib) / rib;
      const streak = (0.55 * Math.exp(-(((across - 0.34) / 0.13) ** 2)) + 0.5 * Math.exp(-(((across - 0.3) / 0.035) ** 2))) * shine[Math.floor(x / rib)] * strength;
      const join = 0.6 * Math.exp(-(((across - 0.93) / 0.045) ** 2)) * strength; // the dark line where two ribs meet
      const light = (246 * (streak + 0.06)) / (streak + join + 0.06);
      image.data.set([light, light, light * 0.985, 255 * Math.min(1, 0.06 + streak + join)], (y * element.width + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  const result = texture(element);
  result.wrapS = RepeatWrapping;
  result.repeat.set(1 / (count * LAMP_RIBS.width), 1);
  return result;
}

/** Where the relief on a tyre begins and how far it goes, in metres from the middle of the wheel, and how high it is. */
export const SIDEWALL = { from: 0.206, to: 0.29, depth: 0.0009, pixels: [4096, 256] };

/**
 * The outside of a tyre, unrolled: clockwise from left to right, and outwards from the bottom up.
 * Red is the height, green how light it is: the ribs swallow light. brand and model: the raised
 * names, left and right. size: the small print.
 */
function tyreWall({ brand = '', model = '', size = '' } = {}) {
  const [width, height] = SIDEWALL.pixels;
  const [element, g] = canvas(width, height);
  const up = (radius) => height * (1 - (radius - SIDEWALL.from) / (SIDEWALL.to - SIDEWALL.from));
  const round = (degrees) => (degrees / 360) * width;
  const level = (high, light) => `rgb(${Math.round(high * 255)}, ${Math.round(light * 255)}, 0)`;
  const flat = level(0.3, 1);
  const band = [0.2325, 0.2775]; // the wide band in the middle
  g.fillStyle = flat;
  g.fillRect(0, 0, width, height);

  /** Ribs a couple of millimetres apart over a shape. lean: how far they lean over, in pixels. */
  function ribbed(shape, { lean = 0, step = 6, low = 0.16, high = 0.42 } = {}) {
    g.save();
    shape();
    g.clip();
    g.fillStyle = level(low, 0.72);
    g.fillRect(0, 0, width, height);
    g.strokeStyle = level(high, 0.86);
    g.lineWidth = step * 0.48;
    for (let x = -height; x < width + height; x += step) {
      g.beginPath();
      g.moveTo(x + 0.5, height);
      g.lineTo(x + 0.5 + lean, 0);
      g.stroke();
    }
    g.restore();
  }
  const slab = (from, to, [low, high], slant = 0) => () => {
    g.beginPath();
    g.moveTo(round(from - slant), up(low));
    g.lineTo(round(from + slant), up(high));
    g.lineTo(round(to + slant), up(high));
    g.lineTo(round(to - slant), up(low));
    g.closePath();
  };
  const ring = (radius, thick = 2.4) => {
    g.fillStyle = level(0.62, 1);
    g.fillRect(0, up(radius) - thick / 2, width, thick);
  };

  // Two smooth fields for the names, and ribs between them, with a slanted edge.
  for (const [from, to] of [[-41, 41], [139, 221], [319, 401]]) {
    ribbed(slab(from, to, band, 0));
    ribbed(slab(from - 3, from + 16, band, 7), { step: 5, low: 0.1, high: 0.34, lean: 60 });
    ribbed(slab(to - 16, to + 3, band, -7), { step: 5, low: 0.1, high: 0.34, lean: -60 });
  }
  ribbed(slab(-10, 370, [0.2788, 0.2872]), { step: 7, lean: 90, low: 0.1, high: 0.5 });
  for (const radius of [0.2312, 0.2782, 0.2878]) ring(radius);
  for (const radius of [0.2145, 0.2262]) ring(radius, 1.6);
  g.fillStyle = level(0.5, 1);
  for (let k = 0; k < 13; k++) g.fillRect(round(k * 27.7 + 6), up(band[0]), 1.6, height - up(band[0])); // the thin marks the mould leaves

  const [stripe, s] = canvas(6, 1);
  s.fillStyle = level(0.12, 0.72);
  s.fillRect(0, 0, 6, 1);
  s.fillStyle = level(0.5, 0.8);
  s.fillRect(0, 0, 3, 1);
  const stripes = g.createPattern(stripe, 'repeat');

  /** Raised letters along the sidewall. tall: their height in metres. filled: with ribs inside. */
  function letters(text, middle, radius, tall, { filled = true, font = '900', slant = 0 } = {}) {
    if (!text) return;
    const size = (tall / (SIDEWALL.to - SIDEWALL.from)) * height * 1.39; // capitals are about 0.72 of the size of the type
    const stretch = width / (2 * Math.PI * radius) / (height / (SIDEWALL.to - SIDEWALL.from)); // so that they are not squeezed
    g.save();
    g.setTransform(stretch, 0, -slant * stretch, 1, round(middle), up(radius));
    g.font = `${font} ${size}px "Archivo", "Arial Black", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = level(0.95, 1);
    g.lineWidth = filled ? 3.5 : 1.2;
    g.strokeText(text, 0, 0);
    g.fillStyle = filled ? stripes : level(0.95, 1);
    g.fillText(text, 0, 0);
    g.restore();
  }
  letters(brand, 270, 0.2553, 0.0225);
  letters(model, 90, 0.2553, 0.022, { slant: 0.18 });
  for (const [text, middle] of [[size, 152], [brand, 236], ['TUBELESS', 296], ['RADIAL', 318], [size, 20]]) letters(text, middle, 0.2203, 0.0052, { filled: false, font: '700' });
  const result = texture(element, { colour: false });
  result.wrapS = RepeatWrapping;
  return result;
}

/**
 * The fine relief of the cabin's surfaces, each a tile that repeats every size metres. The
 * shader lays them on the parts from three sides, so the parts need no texture coordinates.
 * height: 0 to 1 at a point of the tile, given in tile widths. depth: how high 1 is, in metres.
 */
export const SURFACES = {
  // Pebbled grain of the dash, door and trim plastics: rounded bumps about 1.5 mm across.
  grain: { size: 0.024, pixels: 256, depth: 0.00016, height: pebbles(16, 11) },
  // Woven cloth of the seats and doors: threads 0.75 mm apart, over and under.
  weave: { size: 0.012, pixels: 256, depth: 0.00012, height: weave(16, 12) },
  // Knitted lining of the roof: soft and uneven.
  felt: { size: 0.03, pixels: 256, depth: 0.00008, height: felt(13) },
  // Loop-pile carpet: tufts about 1.5 mm across, of uneven height and shade.
  carpet: { size: 0.03, pixels: 256, depth: 0.0004, height: tufts(20, 14) },
  // Sand-cast metal, as the engine's castings come from the mould: grains of half a millimetre and a few pits.
  cast: { size: 0.03, pixels: 256, depth: 0.00007, height: sand(15) },
};

/**
 * One surface as a normal map. Its alpha holds the height, so that hollows can be drawn
 * a little darker, as dirt and shadow gather there.
 */
function relief({ size, pixels: n, depth, height }) {
  const heights = new Float32Array(n * n);
  let low = Infinity;
  let high = -Infinity;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const value = height((x + 0.5) / n, (y + 0.5) / n);
      heights[y * n + x] = value;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }
  const steep = depth / (((2 * size) / n) * (high - low)); // slope for a change of 1 between the pixels either side
  const data = new Uint8Array(n * n * 4);
  for (let y = 0, i = 0; y < n; y++) {
    const above = ((y + 1) % n) * n;
    const below = ((y + n - 1) % n) * n;
    for (let x = 0; x < n; x++, i += 4) {
      const across = (heights[y * n + ((x + n - 1) % n)] - heights[y * n + ((x + 1) % n)]) * steep;
      const up = (heights[below + x] - heights[above + x]) * steep;
      const length = Math.sqrt(across * across + up * up + 1);
      data[i] = (across / length + 1) * 127.5;
      data[i + 1] = (up / length + 1) * 127.5;
      data[i + 2] = (1 / length + 1) * 127.5;
      data[i + 3] = ((heights[y * n + x] - low) / (high - low)) * 255;
    }
  }
  const result = new DataTexture(data, n, n);
  Object.assign(result, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
  result.needsUpdate = true;
  return result;
}

/** Smooth random hills, cells across the tile, that meet at its edges. */
function hills(cells, seed) {
  const random = randomFrom(seed);
  const values = Float32Array.from({ length: cells * cells }, random);
  const value = (i, j) => values[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
  return (u, v) => {
    const x = u * cells;
    const y = v * cells;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const sx = (x - i) ** 2 * (3 - 2 * (x - i));
    const sy = (y - j) ** 2 * (3 - 2 * (y - j));
    const top = value(i, j) + (value(i + 1, j) - value(i, j)) * sx;
    const bottom = value(i, j + 1) + (value(i + 1, j + 1) - value(i, j + 1)) * sx;
    return top + (bottom - top) * sy;
  };
}

/**
 * Cells round random points, cells across the tile: for each place, the distance to the
 * nearest point and the next nearest, in cell widths, and a random number for the nearest.
 * The answer is one object that is filled in again each time, as this runs for every pixel.
 */
function cellsOf(cells, seed) {
  const random = randomFrom(seed);
  const points = Float32Array.from({ length: cells * cells * 3 }, random);
  const found = { near: 0, next: 0, pick: 0 };
  return (u, v) => {
    const x = u * cells;
    const y = v * cells;
    const i = Math.floor(x);
    const j = Math.floor(y);
    let near = 81;
    let next = 81;
    let pick = 0;
    for (let b = -1; b <= 1; b++) {
      const row = ((j + b + cells) % cells) * cells;
      for (let a = -1; a <= 1; a++) {
        const point = (row + ((i + a + cells) % cells)) * 3;
        const dx = i + a + 0.1 + 0.8 * points[point] - x;
        const dy = j + b + 0.1 + 0.8 * points[point + 1] - y;
        const distance = dx * dx + dy * dy;
        if (distance < near) {
          next = near;
          near = distance;
          pick = points[point + 2];
        } else if (distance < next) next = distance;
      }
    }
    found.near = Math.sqrt(near);
    found.next = Math.sqrt(next);
    found.pick = pick;
    return found;
  };
}

const smooth = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function pebbles(cells, seed) {
  const cell = cellsOf(cells, seed);
  const fine = hills(cells * 4, seed + 1);
  return (u, v) => {
    const { near, next, pick } = cell(u, v);
    return smooth(next - near, 0, 0.5) * (0.8 + 0.2 * pick) + 0.15 * fine(u, v);
  };
}

function weave(threads, seed) {
  const random = randomFrom(seed);
  const thickness = Float32Array.from({ length: threads * 2 }, () => 0.8 + 0.2 * random());
  const fuzz = hills(threads * 6, seed + 1);
  const round = (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  return (u, v) => {
    const x = u * threads;
    const y = v * threads;
    const i = Math.floor(x);
    const j = Math.floor(y);
    // each thread rises over every other crossing, the neighbours the other way round
    const warp = round(x - i) * (0.5 + 0.5 * Math.cos(Math.PI * (y - 0.5 + i))) * thickness[i];
    const weft = round(y - j) * (0.5 - 0.5 * Math.cos(Math.PI * (x - 0.5 + j))) * thickness[threads + j];
    return Math.max(warp, weft) + 0.12 * fuzz(u, v);
  };
}

function felt(seed) {
  const layers = [hills(16, seed), hills(48, seed + 1), hills(128, seed + 2)];
  return (u, v) => 0.25 * layers[0](u, v) + 0.45 * layers[1](u, v) + 0.3 * layers[2](u, v);
}

function sand(seed) {
  const grains = hills(64, seed);
  const fine = hills(128, seed + 1);
  const pits = cellsOf(18, seed + 2);
  return (u, v) => {
    const { near, pick } = pits(u, v);
    const pit = pick > 0.7 ? 1 - smooth(near, 0.05, 0.22) : 0;
    return 0.6 * grains(u, v) + 0.4 * fine(u, v) - 0.8 * pit;
  };
}

function tufts(cells, seed) {
  const cell = cellsOf(cells, seed);
  const fibres = hills(cells * 6, seed + 1);
  return (u, v) => {
    const { near, pick } = cell(u, v);
    return (1 - smooth(near, 0, 0.75)) * (0.55 + 0.45 * pick) + 0.4 * fibres(u, v);
  };
}

/** Fine ribs in the plastic of the rear lights, as a normal map. */
function ribs() {
  const [element, g] = canvas(64, 1);
  const image = g.createImageData(64, 1);
  for (let x = 0; x < 64; x++) {
    const slope = Math.sin(((x + 0.5) / 64) * Math.PI * 2) * 0.75;
    const length = Math.hypot(slope, 1);
    image.data.set([(slope / length + 1) * 127.5, 127.5, (1 / length + 1) * 127.5, 255], x * 4);
  }
  g.putImageData(image, 0, 0);
  return texture(element, { size: 0.0036, colour: false });
}

/** Black on white, with the state in small letters down the left side. */
function numberPlate({ text = '', side = '' } = {}) {
  const [element, g] = canvas(1488, 400);
  const font = (height) => `700 ${height}px Archivo, "Arial Narrow", sans-serif`;
  g.fillStyle = '#e8e8e4';
  g.fillRect(0, 0, 1488, 400);
  g.strokeStyle = g.fillStyle = '#17181a';
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(14, 14, 1460, 372, 34);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';

  const left = side ? 190 : 60;
  if (side) {
    g.font = font(92);
    [...side].forEach((letter, i) => g.fillText(letter, 112, 126 + i * ((330 - 126) / Math.max(1, side.length - 1))));
  }
  g.font = font(372);
  const box = g.measureText(text);
  const tall = box.actualBoundingBoxAscent;
  g.translate((left + 1440) / 2, 200 + 135);
  g.scale(Math.min(1, (1440 - left - 20) / box.width), 270 / tall);
  g.fillText(text, 0, 0);
  return texture(element);
}

/**
 * The rev counter and speedo: centre and radius in metres on the face of the cluster, and the
 * angles of their lowest and highest marks in degrees, anticlockwise from pointing right.
 */
export const DIALS = {
  rpm: { x: -0.125, y: 0.012, radius: 0.046, from: 225, to: -45, most: 8000 },
  speed: { x: -0.015, y: 0.012, radius: 0.05, from: 235, to: -55, most: 240 },
};
const NEEDLE = '#f2f3f5'; // white, as in the photo of the real gauges
const CAP = '#08090a';

/** Instrument cluster. The dials sit where the rings are in the model. */
function gauges(live) {
  const width = 1760;
  const height = 680;
  const metre = width / 0.44;
  const [element, g] = canvas(width, height);
  const X = (x) => (x / 0.44 + 0.5) * width;
  const Y = (y) => height - (y / 0.17 + 0.4) * height;
  g.fillStyle = '#0a0b0d';
  g.fillRect(0, 0, width, height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  function dial({ x, y, radius, marks, parts = 2, from = 225, to = -45, needle = 0, red, unit, unitAt = 0.42, text = 0.17, ring = 0.68 }) {
    const [cx, cy, r] = [X(x), Y(y), radius * metre];
    const angle = (share) => ((from + (to - from) * share) * Math.PI) / 180;
    const point = (share, distance) => [cx + Math.cos(angle(share)) * r * distance, cy - Math.sin(angle(share)) * r * distance];
    const line = (colour, thickness, a, b) => {
      g.strokeStyle = colour;
      g.lineWidth = r * thickness;
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      g.stroke();
    };
    g.fillStyle = '#111317';
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    g.fill();
    if (red) {
      g.strokeStyle = '#c23a2c';
      g.lineWidth = r * 0.06;
      g.beginPath();
      g.arc(cx, cy, r * 0.92, -angle(red), -angle(1));
      g.stroke();
    }
    const last = (marks.length - 1) * parts;
    for (let i = 0; i <= last; i++) line('#e9ebee', i % parts ? 0.014 : 0.03, point(i / last, 0.95), point(i / last, i % parts ? 0.88 : 0.84));
    g.fillStyle = '#f0f2f4';
    g.font = `600 ${r * text}px Archivo, Arial, sans-serif`;
    marks.forEach((mark, i) => g.fillText(mark, ...point(i / (marks.length - 1), ring)));
    if (unit) {
      g.fillStyle = '#b9bec5';
      g.font = `500 ${r * 0.115}px Archivo, Arial, sans-serif`;
      g.fillText(unit, cx, cy + r * unitAt);
    }
    if (needle === null) return; // drawn by the shader instead
    g.lineCap = 'round';
    line(NEEDLE, 0.035, point(needle, -0.16), point(needle, 0.8));
    g.lineCap = 'butt';
    g.fillStyle = CAP;
    g.beginPath();
    g.arc(cx, cy, r * 0.13, 0, 7);
    g.fill();
  }

  const still = live ? null : 0;
  dial({ ...DIALS.rpm, marks: [0, 1, 2, 3, 4, 5, 6, 7, 8], red: 7 / 8, unit: 'x1000 r/min', text: 0.2, needle: still });
  dial({ ...DIALS.speed, marks: Array.from({ length: 13 }, (_, i) => i * 20), unit: 'km/h', unitAt: 0.62, text: 0.125, ring: 0.7, needle: still });
  dial({ x: 0.098, y: 0.034, radius: 0.027, marks: ['E', '', 'F'], to: 45, needle: 0.55, text: 0.28, ring: 0.6 });
  dial({ x: 0.098, y: -0.022, radius: 0.027, marks: ['C', '', 'H'], to: 45, needle: 0.45, text: 0.28, ring: 0.6 });
  g.strokeStyle = '#23262b';
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) g.strokeRect(X(0.14 + (i % 2) * 0.03), Y(0.03 - (i >> 1) * 0.042), 0.024 * metre, 0.034 * metre);
  return texture(element);
}
