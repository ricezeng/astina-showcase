import { calm, gsap, ScrollTrigger } from '../../lib/motion.js';

// The story is told along a road that bends past each event. The car drives it as
// you scroll and stops at the latest event. Coming-soon events sit on the dashed road ahead.

const WIDE = matchMedia('(min-width: 760px)');
const SVG = 'http://www.w3.org/2000/svg';

export function startStory(root) {
  const track = root.querySelector('.story-track');
  const svg = track.querySelector('.road');
  const car = svg.querySelector('.road-car');
  const posts = svg.querySelector('.road-posts');
  const events = [...track.querySelectorAll('.event')];
  const drive = { y: 0 };
  let road = null;

  function layout() {
    const box = svg.getBoundingClientRect();
    const size = WIDE.matches ? { width: 56, car: 0.6 } : { width: 30, car: 0.34 };
    const middle = WIDE.matches ? box.width / 2 : size.width / 2 + 5;
    const reach = size.width / 2 + 32;

    const stops = events.map((element, i) => {
      const date = element.querySelector('.event-date').getBoundingClientRect();
      const right = !WIDE.matches || date.left - box.left > middle;
      // Wide screens: swing right up to the text. Phones: a gentle wiggle down the side.
      const beside = right ? date.left - box.left - reach : date.right - box.left + reach;
      const x = WIDE.matches ? beside : middle + (i % 2 ? -5 : 5);
      return { element, right, x, y: date.top + date.height / 2 - box.top };
    });
    const driven = stops.filter(({ element }) => !element.classList.contains('is-planned'));
    const planned = stops.filter(({ element }) => element.classList.contains('is-planned'));
    const start = { x: middle, y: 0 };
    const today = driven.at(-1) ?? start;
    const roadEnd = { x: today.x, y: today.y + size.width };
    const path = curve([start, ...driven, roadEnd]);

    for (const name of ['edge', 'surface', 'line', 'gap']) svg.querySelector(`.road-${name}`).setAttribute('d', path);
    svg.querySelector('.road-ahead').setAttribute('d', planned.length ? curve([roadEnd, ...planned, { x: middle, y: box.height }]) : '');
    svg.style.setProperty('--road', `${size.width}px`);

    posts.replaceChildren(...stops.map(({ x, y, right }) => {
      const post = document.createElementNS(SVG, 'circle');
      post.setAttribute('cx', x + (right ? 1 : -1) * (size.width / 2 + 10));
      post.setAttribute('cy', y);
      post.setAttribute('r', 3);
      return post;
    }));

    road = { points: sample(svg.querySelector('.road-surface')), stops, today: today.y, lane: size.width * 0.23, scale: size.car };
    car.removeAttribute('hidden');
    drive.y = calm ? road.today : target();
    place();
  }

  /** Keep the car a little below the middle of the screen. */
  function target() {
    const y = innerHeight * 0.55 - svg.getBoundingClientRect().top;
    return gsap.utils.clamp(0, road.today, y);
  }

  function place() {
    const { points, lane, scale, stops } = road;
    const i = Math.max(1, points.findIndex((point) => point.y >= drive.y));
    const [a, b] = [points[i - 1], points[i]];
    const along = gsap.utils.clamp(0, 1, (drive.y - a.y) / (b.y - a.y || 1));
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    // Australians drive on the left. Heading down the page, that is the right-hand side.
    const x = a.x + (b.x - a.x) * along + Math.sin(angle) * lane;
    const y = a.y + (b.y - a.y) * along - Math.cos(angle) * lane;
    car.setAttribute('transform', `translate(${x} ${y}) rotate(${(angle * 180) / Math.PI + 90}) scale(${scale})`);
    stops.forEach(({ element, y: stop }, n) => {
      const passed = drive.y >= stop - 4;
      element.classList.toggle('is-passed', passed);
      posts.children[n].classList.toggle('is-passed', passed);
    });
  }

  new ResizeObserver(layout).observe(track);

  if (calm) return;
  ScrollTrigger.create({
    trigger: track,
    start: 'top bottom',
    end: 'bottom top',
    onUpdate: () => road && gsap.to(drive, { y: target(), duration: 0.7, ease: 'power2.out', overwrite: true, onUpdate: place }),
  });
  for (const photo of track.querySelectorAll('.event-photo')) {
    gsap.from(photo, { opacity: 0, y: 40, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: photo, start: 'top 88%' } });
  }
}

/** A smooth road through the points, always heading straight down as it passes each one. */
function curve([first, ...rest]) {
  let last = first;
  return rest.reduce((path, point) => {
    const bend = (point.y - last.y) / 2;
    path += `C${last.x} ${last.y + bend} ${point.x} ${point.y - bend} ${point.x} ${point.y}`;
    last = point;
    return path;
  }, `M${first.x} ${first.y}`);
}

function sample(path) {
  const length = path.getTotalLength();
  const count = Math.max(2, Math.ceil(length / 12));
  return Array.from({ length: count + 1 }, (_, i) => path.getPointAtLength((length * i) / count));
}
