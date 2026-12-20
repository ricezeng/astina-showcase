import { calm } from '../../lib/motion.js';

// The viewer is a strip of photos you can swipe. Scroll snapping does the work, so
// it feels native on phones. Buttons and arrow keys just scroll the strip.

export function startGallery(root) {
  const links = [...root.querySelectorAll('.gallery-grid a')];
  const lightbox = root.querySelector('.lightbox');
  const strip = lightbox.querySelector('.lightbox-strip');
  const slides = [...strip.children];
  const count = lightbox.querySelector('.lightbox-count');
  const [previous, next] = [lightbox.querySelector('.lightbox-previous'), lightbox.querySelector('.lightbox-next')];
  let current = 0;

  function show(index, behavior = 'instant') {
    strip.scrollTo({ left: slides[index].offsetLeft, behavior });
  }

  function update(index) {
    current = index;
    count.textContent = `${index + 1} / ${slides.length}`;
    previous.disabled = index === 0;
    next.disabled = index === slides.length - 1;
  }

  const step = (by) => {
    const index = Math.min(slides.length - 1, Math.max(0, current + by));
    if (index !== current) show(index, calm ? 'instant' : 'smooth');
  };

  /** Lets the photo grow out of its place in the grid, where the browser supports it. */
  function morph(from, to, change) {
    if (calm || !document.startViewTransition) return change();
    const [a, b] = [from.querySelector('img'), to.querySelector('img')];
    a.style.viewTransitionName = 'photo';
    const transition = document.startViewTransition(() => {
      a.style.viewTransitionName = '';
      change();
      b.style.viewTransitionName = 'photo';
    });
    transition.finished.finally(() => (b.style.viewTransitionName = ''));
  }

  function open(index) {
    morph(links[index], slides[index], () => {
      lightbox.showModal();
      document.documentElement.classList.add('is-locked');
      update(index);
      show(index);
      strip.focus({ preventScroll: true });
    });
  }

  function close() {
    const link = links[current];
    link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    morph(slides[current], link, () => lightbox.close());
  }

  links.forEach((link, index) => {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      open(index);
    });
  });
  strip.addEventListener('scroll', () => {
    const index = Math.round(strip.scrollLeft / strip.clientWidth);
    if (index !== current && slides[index]) update(index);
  }, { passive: true });
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  lightbox.querySelector('.lightbox-close').addEventListener('click', close);
  lightbox.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  lightbox.addEventListener('close', () => {
    document.documentElement.classList.remove('is-locked');
    links[current].focus({ preventScroll: true });
  });
  lightbox.addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowLeft') step(-1);
    if (key === 'ArrowRight') step(1);
  });
  addEventListener('resize', () => lightbox.open && show(current));
}
