import { CanvasTexture, ClampToEdgeWrapping, RepeatWrapping, SRGBColorSpace } from 'three';

// Patterns drawn in the browser, so there are no image files to download.

/** Every pattern as a function that draws it on first use. */
export const drawn = ({ plate }) => ({
  cloth: once(cloth),
  gauges: once(gauges),
  panel: once(panel),
  plate: once(() => numberPlate(plate)),
  lamp: once(lampGlass),
  ribs: once(ribs),
});

function once(draw) {
  let texture;
  return () => (texture ??= draw());
}

function canvas(width, height) {
  const element = Object.assign(document.createElement('canvas'), { width, height });
  return [element, element.getContext('2d')];
}

/** size: how many metres one tile covers. Leave it out for pictures that fit the part exactly. */
function texture(element, { size, colour = true } = {}) {
  const result = new CanvasTexture(element);
  result.wrapS = result.wrapT = size ? RepeatWrapping : ClampToEdgeWrapping;
  if (size) result.repeat.set(1 / size, 1 / size);
  if (colour) result.colorSpace = SRGBColorSpace;
  result.anisotropy = 8;
  return result;
}

function randomFrom(seed) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** Seat cloth: a loose grey net on black, with small red, blue and green fins where the lines meet. */
function cloth() {
  const size = 1024;
  const count = 8;
  const step = size / count;
  const [element, g] = canvas(size, size);
  const random = randomFrom(77);
  const wrap = (i) => ((i % count) + count) % count;
  const shifts = Array.from({ length: count * count }, () => [(random() - 0.5) * step * 0.34, (random() - 0.5) * step * 0.3]);
  const knot = (i, j) => {
    const [x, y] = shifts[wrap(j) * count + wrap(i)];
    return [(i + 0.5) * step + x, (j + 0.5) * step + y];
  };
  const each = (draw) => {
    for (let j = -1; j <= count; j++) for (let i = -1; i <= count; i++) draw(i, j);
  };

  g.fillStyle = '#121215';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  for (const [colour, width] of [['#26262a', 0.19], ['#56565a', 0.1]]) {
    g.strokeStyle = colour;
    g.lineWidth = step * width;
    each((i, j) => {
      const [ax, ay] = knot(i, j);
      const [bx, by] = knot(i + 1, j);
      const [cx, cy] = knot(i, j + 1);
      const bend = (wrap(i + j) % 2 ? 1 : -1) * step * 0.17;
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + bend, bx, by);
      g.moveTo(ax, ay);
      g.quadraticCurveTo((ax + cx) / 2 - bend, (ay + cy) / 2, cx, cy);
      g.stroke();
    });
  }
  const colours = ['#c04a33', '#3c69b8', '#3d9460'];
  each((i, j) => {
    const colour = colours[wrap(wrap(i) * 3 + wrap(j) * 5) % 4];
    if (!colour) return;
    const [x, y] = knot(i, j);
    const s = step * 0.2;
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(x - s * 1.5, y - s * 0.35);
    g.quadraticCurveTo(x - s * 0.2, y - s * 0.1, x + s * 0.55, y - s * 0.95);
    g.quadraticCurveTo(x + s * 0.25, y + s * 0.1, x + s * 0.5, y + s * 0.9);
    g.quadraticCurveTo(x - s * 0.2, y + s * 0.1, x - s * 1.5, y - s * 0.35);
    g.fill();
  });

  // Weave
  const image = g.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const x = (i / 4) % size;
    const y = Math.floor(i / 4 / size);
    const shade = ((x >> 2) + (y >> 2)) % 2 ? 1.12 : 0.86;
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

/**
 * Ribbed headlight glass: bright streaks, each a little different. The picture fades to
 * clear towards the bottom, which is where the model puts the glass in front of the projector.
 */
function lampGlass() {
  const count = 16;
  const rib = 32;
  const [element, g] = canvas(count * rib, 64);
  const image = g.createImageData(element.width, element.height);
  const random = randomFrom(31);
  const shine = Array.from({ length: count }, () => 0.35 + 0.65 * random());
  for (let y = 0; y < element.height; y++) {
    const strength = 1 - y / (element.height - 1);
    for (let x = 0; x < element.width; x++) {
      const across = (x % rib) / rib;
      const streak = Math.exp(-(((across - 0.3) / 0.16) ** 2)) * shine[Math.floor(x / rib)] + 0.25 * Math.exp(-(((across - 0.95) / 0.05) ** 2));
      image.data.set([236, 242, 246, 255 * (0.14 + 0.62 * streak * strength)], (y * element.width + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  const result = texture(element);
  result.wrapS = RepeatWrapping;
  result.repeat.set(1 / (count * 0.0052), 1);
  return result;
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

/** Instrument cluster. The dials sit where the rings are in the model. */
function gauges() {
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
    g.lineCap = 'round';
    line('#e8552f', 0.035, point(needle, -0.16), point(needle, 0.8));
    g.lineCap = 'butt';
    g.fillStyle = '#08090a';
    g.beginPath();
    g.arc(cx, cy, r * 0.13, 0, 7);
    g.fill();
  }

  dial({ x: -0.125, y: 0.012, radius: 0.046, marks: [0, 1, 2, 3, 4, 5, 6, 7, 8], red: 6.5 / 8, unit: 'x1000 r/min', text: 0.2 });
  dial({ x: -0.015, y: 0.012, radius: 0.05, marks: Array.from({ length: 13 }, (_, i) => i * 20), from: 235, to: -55, unit: 'km/h', unitAt: 0.62, text: 0.125, ring: 0.7 });
  dial({ x: 0.098, y: 0.034, radius: 0.027, marks: ['E', '', 'F'], to: 45, needle: 0.55, text: 0.28, ring: 0.6 });
  dial({ x: 0.098, y: -0.022, radius: 0.027, marks: ['C', '', 'H'], to: 45, needle: 0.45, text: 0.28, ring: 0.6 });
  g.strokeStyle = '#23262b';
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) g.strokeRect(X(0.14 + (i % 2) * 0.03), Y(0.03 - (i >> 1) * 0.042), 0.024 * metre, 0.034 * metre);
  return texture(element);
}
