// What is drawn over the film in thin lines: measurements of the car, the names of its parts and
// numbers that count. All of it follows places in the car, so it is drawn anew for every frame.

const SVG = 'http://www.w3.org/2000/svg';
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 4;
const fade = (u, from, to) => clamp((u - from) / 0.3) * clamp((to - u) / 0.4);
const EDGE = 16; // pixels that a name keeps from the sides of the picture

/** screen: the element with the lines and the words. shots: how long each one is, in seconds. */
export function createHud(screen, shots) {
  const svg = screen.querySelector('.reel-lines');
  const line = () => svg.appendChild(document.createElementNS(SVG, 'path'));
  const things = (kind) => [...screen.querySelectorAll(`[data-${kind}]`)].map((element) => ({
    element, shot: Number(element.dataset.shot), ...JSON.parse(element.dataset[kind]), path: line(), number: element.querySelector('b'), size: null,
  }));
  const measures = things('measure');
  const labels = things('label');
  const dials = [...screen.querySelectorAll('.reel-dial')].map((element) => ({
    element, shot: Number(element.dataset.shot), number: element.querySelector('b'), gear: element.querySelector('.dial-gear'), bar: element.querySelector('i'),
  }));

  const write = (element, text) => {
    if (element.textContent !== text) element.textContent = text;
  };
  function hide({ element, path }) {
    if (element.style.opacity === '0') return;
    element.style.opacity = 0;
    path?.setAttribute('d', '');
  }
  function place({ element }, x, y, seen) {
    element.style.opacity = seen.toFixed(3);
    element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  /** How wide and high its words are. Worked out once, and again when the picture changes size. */
  const sizeOf = (thing) => (thing.size ??= [thing.element.offsetWidth, thing.element.offsetHeight]);

  /** starts: when each shot begins. project: see scene.js. numbers: what the dial of each shot shows. */
  function draw({ t, starts, project, width, height, numbers }) {
    const unit = Math.min(height, width * 1.15) / 100;
    for (const thing of measures) {
      const u = t - starts[thing.shot];
      const seen = fade(u, thing.at, shots[thing.shot] - 0.7);
      if (seen <= 0) {
        hide(thing);
        continue;
      }
      const [a, b] = [project(thing.from), project(thing.to)];
      const share = ease((u - thing.at) / 1.1);
      // The line grows from its middle, with a tick at each end
      const middle = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      const half = [((b.x - a.x) / 2) * share, ((b.y - a.y) / 2) * share];
      const long = Math.hypot(...half) || 1;
      const across = [(-half[1] / long) * 0.9 * unit, (half[0] / long) * 0.9 * unit];
      const [from, to] = [-1, 1].map((k) => [middle[0] + k * half[0], middle[1] + k * half[1]]);
      const tick = ([x, y]) => `M${x - across[0]} ${y - across[1]}L${x + across[0]} ${y + across[1]}`;
      thing.path.setAttribute('d', `M${from}L${to}${tick(from)}${tick(to)}`);
      thing.path.style.opacity = seen;
      write(thing.number, Math.round(thing.value * share).toLocaleString('en'));
      const [w, h] = sizeOf(thing);
      // Its number stands beside an upright line, or below it where there is no room, and above or below a level one
      const upright = Math.abs(half[1]) > Math.abs(half[0]);
      const beside = middle[0] - w - 1.6 * unit;
      const [x, y] = upright
        ? beside > EDGE ? [beside, middle[1] - h / 2] : [middle[0] - w / 2, Math.max(from[1], to[1]) + 3 * unit]
        : [middle[0] - w / 2, middle[1] < height * 0.45 ? middle[1] - h - 1.2 * unit : middle[1] + 1.2 * unit];
      place(thing, clamp(x, EDGE, width - w - EDGE), y, seen);
    }
    for (const thing of labels) {
      const u = t - starts[thing.shot];
      const seen = fade(u, thing.at, thing.until);
      const spot = seen > 0 && project(thing.to);
      if (!spot || spot.away < 0) {
        hide(thing);
        continue;
      }
      // From a dot on the part to the name, and on underneath it
      const [w, h] = sizeOf(thing);
      const share = ease((u - thing.at) / 0.9);
      const [offX, offY] = thing.off;
      const left = clamp(spot.x + offX * unit - (offX < 0 ? w : 0), EDGE, width - w - EDGE);
      const base = clamp(spot.y - offY * unit, h + EDGE, height - EDGE);
      const [near, far] = spot.x < left + w / 2 ? [left, left + w] : [left + w, left];
      const dot = 2.5;
      thing.path.setAttribute('pathLength', 1);
      thing.path.setAttribute('d', `M${spot.x - dot} ${spot.y}a${dot} ${dot} 0 1 0 ${2 * dot} 0a${dot} ${dot} 0 1 0 ${-2 * dot} 0M${spot.x} ${spot.y}L${near} ${base}L${far} ${base}`);
      thing.path.style.strokeDasharray = `${share} 1`;
      thing.path.style.opacity = seen;
      place(thing, left, base - h - 3, seen * clamp(share * 2 - 1));
    }
    for (const thing of dials) {
      const u = t - starts[thing.shot];
      const shown = numbers[thing.shot];
      const seen = shown ? fade(u, 0.5, shots[thing.shot] - 0.5) : 0;
      if (seen <= 0) {
        hide(thing);
        continue;
      }
      thing.element.style.opacity = seen.toFixed(3);
      write(thing.number, Math.round(shown.number).toLocaleString('en'));
      if (thing.gear) write(thing.gear, thing.gear.dataset.gear.replace('{gear}', shown.gear));
      thing.bar.style.transform = `scaleX(${clamp(shown.bar).toFixed(3)})`;
    }
  }

  function resized() {
    for (const thing of [...measures, ...labels]) thing.size = null;
  }

  return { draw, resized };
}
