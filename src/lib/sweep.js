import { calm, ScrollTrigger } from './motion.js';

// A still that starts out as a technical drawing of the same view: a line of light goes across and
// turns one into the other (styles/drawing.css, and drawing() in photo.js). The browser moves it by
// itself once it has been sent somewhere, so it goes on smoothly while the page is busy. The drawings
// are only downloaded where this runs: not for visitors who asked for less movement or less data.

const still = calm || Boolean(navigator.connection?.saveData);
const LONG = 2.4; // seconds that the light takes across a picture on the page
const SOFTLY = 'cubic-bezier(0.65, 0, 0.35, 1)';

/**
 * The light of one picture. send(share, seconds, ease): off to a share of the way across, 0 to 1. It
 * shows from there until it has arrived at the end, but never before both pictures are here.
 */
function lightOf(box) {
  box.classList.add('has-drawing');
  const pictures = [...box.querySelectorAll('img')];
  let goal = 0;
  let arrived = false;
  const show = () => box.classList.toggle('is-sweeping', goal > 0 && !arrived && pictures.every((picture) => picture.complete && picture.naturalWidth));
  for (const picture of pictures) picture.addEventListener('load', show);
  box.querySelector('.drawing-light').addEventListener('transitionend', ({ propertyName }) => {
    if (goal !== 1 || propertyName !== 'transform') return;
    arrived = true;
    show();
  });
  return function send(share, seconds = 0, ease = 'linear') {
    goal = share;
    arrived = false;
    box.style.setProperty('--sweep', share);
    box.style.setProperty('--sweep-long', `${seconds}s`);
    box.style.setProperty('--sweep-ease', ease);
    show();
  };
}

/** On the page: it runs by itself once the picture has come into view, and starts over when it has left at the bottom. */
export function sweepInView(box) {
  if (still || !box?.querySelector('.drawing')) return;
  const send = lightOf(box);
  const pictures = [...box.querySelectorAll('img')];
  let there = false;
  ScrollTrigger.create({
    trigger: box,
    start: 'top 65%',
    async onEnter() {
      there = true;
      await Promise.all(pictures.map((picture) => picture.decode().catch(() => {}))); // both have to be here
      if (there) send(1, LONG, SOFTLY);
    },
    onLeaveBack() {
      there = false;
      send(0);
    },
  });
}

/** While something loads: the light goes as far as that has got. to(share), then done(). */
export function sweepWith(box) {
  if (still || !box?.querySelector('.drawing')) return { to() {}, done() {} };
  const send = lightOf(box);
  let furthest = 0;
  return {
    to(share) {
      if (share <= furthest) return;
      furthest = share;
      send(Math.min(share, 0.98), 0.8, 'ease-out');
    },
    done() {
      furthest = 1;
      send(1, 0.45);
    },
  };
}
