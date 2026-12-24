import { BRIDGE, MAP, TOWN } from '../../three/world/network.js';

// The map: a small one in the corner that follows the car, north at the top, and the whole coast
// when it is opened, with buttons on it that take the car to the bridge, the town, the beach and
// the lookout. The coast is drawn once, the first time it is needed, from the same numbers as the
// world: the land's height and shading, the sea, the roads, the car parks and the houses.

const METRES = 2.5; // metres to a pixel of the drawn coast
const AROUND = 700; // metres across the small map
const LAND = 10; // metres between the points where the land's colour is worked out

/** root: the drive's dialog. world: from three/world/index.js. onJump(name): one of the places was chosen. */
export function createMap(root, world, { onJump }) {
  const button = root.querySelector('.drive-map');
  const panel = root.querySelector('.drive-atlas');
  const canvas = root.querySelector('.drive-canvas');
  if (!button || !panel) return { update() {}, toggle() {} };
  const small = button.querySelector('canvas');
  const large = panel.querySelector('canvas');
  const width = Math.round((MAP.east - MAP.west) / METRES);
  const height = Math.round((MAP.south - MAP.north) / METRES);
  let paper = null;
  let drawing = false;
  let last = '';
  let frame = 0;

  // The places, pinned where they are.
  for (const pin of panel.querySelectorAll('[data-jump]')) {
    const place = world.network.place(pin.dataset.jump);
    if (!place) {
      pin.hidden = true;
      continue;
    }
    pin.style.left = `${((place.x - MAP.west) / (MAP.east - MAP.west)) * 100}%`;
    pin.style.top = `${((place.z - MAP.north) / (MAP.south - MAP.north)) * 100}%`;
    pin.addEventListener('click', () => {
      onJump(pin.dataset.jump);
      toggle(false);
    });
  }

  function toggle(on = panel.hidden) {
    if (on === !panel.hidden) return;
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
    last = '';
    if (on) panel.querySelector('[data-jump]:not([hidden])')?.focus({ preventScroll: true });
    else canvas.focus({ preventScroll: true });
  }
  button.addEventListener('click', () => toggle());
  root.addEventListener('cancel', (event) => {
    if (panel.hidden) return;
    event.preventDefault(); // Escape closes the map first, not the drive
    toggle(false);
  });

  /** Each frame: draws where the car is, when it has moved, every few frames. */
  function update(state) {
    if (++frame % 3 || !button.offsetParent) return;
    const now = `${Math.round(state.x)} ${Math.round(state.z)} ${Math.round(state.heading * 20)} ${panel.hidden}`;
    if (now === last) return;
    if (!paper) {
      // Drawn when the page has a moment, so that no frame waits for it.
      if (!drawing) (window.requestIdleCallback ?? setTimeout)(() => (paper = drawCoast(world, width, height)));
      drawing = true;
      return;
    }
    last = now;
    const [x, z] = [(state.x - MAP.west) / METRES, (state.z - MAP.north) / METRES];
    // The small map: the coast round the car.
    fit(small);
    const g = small.getContext('2d');
    const scale = small.width / (AROUND / METRES);
    g.setTransform(scale, 0, 0, scale, small.width / 2 - x * scale, small.height / 2 - z * scale);
    g.fillStyle = '#16303c';
    g.fillRect(x - width, z - height, width * 2, height * 2);
    g.drawImage(paper, 0, 0);
    arrow(g, x, z, state.heading, (9 * (small.width / small.clientWidth)) / scale);
    if (panel.hidden) return;
    // The whole coast.
    fit(large);
    const h = large.getContext('2d');
    h.setTransform(large.width / width, 0, 0, large.height / height, 0, 0);
    h.drawImage(paper, 0, 0);
    arrow(h, x, z, state.heading, (12 * (large.width / large.clientWidth) * width) / large.width);
  }

  return { update, toggle };
}

/** Makes a canvas as many pixels as it is shown at, on this screen. */
function fit(canvas) {
  const ratio = Math.min(devicePixelRatio, 2);
  const w = Math.round(canvas.clientWidth * ratio);
  const h = Math.round(canvas.clientHeight * ratio);
  if (w && (canvas.width !== w || canvas.height !== h)) Object.assign(canvas, { width: w, height: h });
}

/** The car, as an arrow pointing the way it faces: heading 0 is south, down the map. */
function arrow(g, x, z, heading, size) {
  g.save();
  g.translate(x, z);
  g.rotate(-heading);
  g.beginPath();
  g.moveTo(0, size);
  g.lineTo(size * 0.62, -size * 0.7);
  g.lineTo(0, -size * 0.35);
  g.lineTo(-size * 0.62, -size * 0.7);
  g.closePath();
  g.fillStyle = '#ffb02e';
  g.strokeStyle = '#1b1b1b';
  g.lineWidth = size * 0.18;
  g.fill();
  g.stroke();
  g.restore();
}

/** The coast, drawn once: the land coloured by its height and lit from the north-west, then the roads, car parks and houses. */
function drawCoast(world, width, height) {
  const { land, network } = world;
  const paper = document.createElement('canvas');
  Object.assign(paper, { width, height });
  const g = paper.getContext('2d');
  // The land, coarse, then laid on smoothly.
  const across = Math.ceil((MAP.east - MAP.west) / LAND) + 1;
  const down = Math.ceil((MAP.south - MAP.north) / LAND) + 1;
  const heights = new Float32Array(across * down);
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) heights[j * across + i] = land.natural(MAP.west + i * LAND, MAP.north + j * LAND);
  const picture = new ImageData(across, down);
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      const y = heights[j * across + i];
      const dx = (heights[j * across + Math.min(across - 1, i + 1)] - heights[j * across + Math.max(0, i - 1)]) / (2 * LAND);
      const dz = (heights[Math.min(down - 1, j + 1) * across + i] - heights[Math.max(0, j - 1) * across + i]) / (2 * LAND);
      const steep = Math.hypot(dx, dz);
      const light = Math.max(0.55, Math.min(1.35, 1 + (dx + dz) * 0.9)); // from the north-west
      let colour;
      if (y < -0.4) colour = mix([47, 93, 107], [24, 52, 66], Math.min(1, -y / 10));
      else if (y < 4.2) colour = [205, 184, 143];
      else if (steep > 0.9) colour = [150, 128, 98];
      else colour = mix(mix([104, 122, 66], [64, 86, 48], Math.min(1, y / 120)), [52, 72, 42], Math.min(1, Math.max(0, (y - 180) / 60)));
      const shade = y < -0.4 ? 1 : light;
      picture.data.set([colour[0] * shade, colour[1] * shade, colour[2] * shade, 255], (j * across + i) * 4);
    }
  }
  const coarse = document.createElement('canvas');
  Object.assign(coarse, { width: across, height: down });
  coarse.getContext('2d').putImageData(picture, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(coarse, 0, 0, across * (LAND / METRES), down * (LAND / METRES));
  g.setTransform(1 / METRES, 0, 0, 1 / METRES, -MAP.west / METRES, -MAP.north / METRES);
  // The houses.
  g.fillStyle = '#c9b69a';
  for (const house of world.town?.houses ?? []) {
    g.save();
    g.translate(house.x, house.z);
    g.rotate(-house.heading);
    g.fillRect(-house.deep / 2, -house.wide / 2, house.deep, house.wide);
    g.restore();
  }
  // The car parks.
  g.fillStyle = '#b5afa3';
  for (const pad of land.pads) g.fillRect(pad.x - pad.half[0], pad.z - pad.half[1], pad.half[0] * 2, pad.half[1] * 2);
  // The roads: a dark edge, then the road; the bridge paler.
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [edge, colour, extra] of [[true, '#2b2b2b', 5], [false, '#ece8de', 0]]) {
    for (const road of network.roads) {
      g.strokeStyle = colour;
      g.lineWidth = Math.max(road.half * 2, 11) + extra + (road.kind[0] === TOWN && !edge ? -2 : 0);
      g.beginPath();
      for (let i = 0; i < road.count; i += 3) (i ? g.lineTo : g.moveTo).call(g, road.x[i], road.z[i]);
      if (road.closed) g.closePath();
      else g.lineTo(road.x[road.count - 1], road.z[road.count - 1]);
      g.stroke();
      if (edge) continue;
      // The bridge, over the top.
      g.strokeStyle = '#ffffff';
      g.lineWidth = Math.max(road.half * 2, 11) + 2;
      let on = false;
      g.beginPath();
      for (let i = 0; i < road.count; i += 3) {
        if (road.kind[i] === BRIDGE) (on ? g.lineTo : g.moveTo).call(g, road.x[i], road.z[i]);
        on = road.kind[i] === BRIDGE;
      }
      g.stroke();
    }
  }
  return paper;
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
