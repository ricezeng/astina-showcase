import { calm } from './motion.js';

// Things that come in as they are scrolled into view, each once: words rise out of a line, and a line
// of light goes across the photos, which are dim until then (styles/appear.css). What is in view when
// the page opens just stays there, and so does everything for visitors who asked for less movement.

const APART = 0.09; // seconds from one to the next, for things that come into view together
const PATIENCE = 800; // ms that the light waits for a photo that is still loading

/**
 * Calls wait(element) at the start for everything that is out of view, and go(element, after) once it
 * comes into view: after so many seconds, when several do at the same time.
 */
export function whenSeen(elements, { wait, go }) {
  if (calm) return;
  const waiting = new Set();
  const observer = new IntersectionObserver((entries) => {
    let together = 0;
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        observer.unobserve(target);
        if (waiting.has(target)) go(target, together++ * APART);
      } else if (!waiting.has(target)) {
        waiting.add(target);
        wait(target);
      }
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const element of elements) observer.observe(element);
}

export const rise = (elements) => comeIn(elements, 'rise');
export const wipe = (elements) => comeIn(elements, 'wipe');

function comeIn(elements, way) {
  whenSeen(elements, {
    wait: (element) => element.classList.add(way, 'is-waiting'),
    async go(element, after) {
      const photo = way === 'wipe' && element.querySelector('img');
      if (photo) await Promise.race([photo.decode().catch(() => {}), new Promise((done) => setTimeout(done, PATIENCE))]);
      element.style.setProperty('--after', `${after}s`);
      element.classList.remove('is-waiting');
      await Promise.allSettled(element.getAnimations({ subtree: true }).map(({ finished }) => finished));
      element.classList.remove(way);
      element.style.removeProperty('--after');
    },
  });
}
