import { calm } from '../../lib/motion.js';

/** Marks the section being read, the one that crosses a line a third of the way down the window. */
export function startMenu(root) {
  const strip = root.querySelector('.menu-links');
  const links = new Map([...strip.children].map((link) => [link.hash.slice(1), link]));

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const link = links.get(target.id);
      if (!isIntersecting) {
        link.removeAttribute('aria-current');
        continue;
      }
      link.setAttribute('aria-current', 'true');
      // On a narrow screen with many sections the links scroll sideways
      const left = link.offsetLeft - (strip.clientWidth - link.offsetWidth) / 2;
      strip.scrollTo({ left, behavior: calm ? 'instant' : 'smooth' });
    }
  }, { rootMargin: '-33% 0px -66% 0px' });
  for (const id of links.keys()) observer.observe(document.getElementById(id));
}
