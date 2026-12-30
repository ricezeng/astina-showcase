import { calm, gsap } from '../../lib/motion.js';
import { createTarget } from './target.js';

// Browsers pick the first format they can play. AV1 is the smaller file.
const FORMATS = [
  ['webm', 'video/webm; codecs="av01.0.08M.10"'],
  ['mp4', 'video/mp4; codecs="avc1.640028"'],
];

export function startHero(root) {
  const media = root.querySelector('.hero-media');
  const toggle = root.querySelector('.hero-toggle');
  const portrait = matchMedia('(orientation: portrait)');
  const shape = () => portrait.matches ? 'phone' : 'wide';
  const button = root.querySelector('.hero-target');
  const target = button && createTarget(button, media);
  let video = null;
  let wanted = !calm && !navigator.connection?.saveData;
  let onScreen = true;
  const covered = () => document.documentElement.classList.contains('is-locked'); // by a 3D view, say

  /** Puts in the version for this screen shape. It stays invisible until it really plays. */
  function load() {
    video?.remove();
    video = document.createElement('video');
    video.muted = video.loop = video.playsInline = true;
    video.preload = 'auto';
    for (const [extension, type] of FORMATS) {
      const source = document.createElement('source');
      source.src = `${media.dataset.video}-${shape()}.${extension}`;
      source.type = type;
      video.append(source);
    }
    video.addEventListener('playing', () => video.classList.add('is-playing'), { once: true });
    media.append(video);
    target?.follow(video);
  }

  function update() {
    if (wanted && onScreen && !covered()) {
      if (!video) load();
      // Refused in battery saver: keep the still and offer the play button.
      video.play().catch(({ name }) => {
        if (name === 'NotAllowedError') setWanted(false);
      });
    } else {
      video?.pause();
    }
  }

  function setWanted(value) {
    wanted = value;
    root.classList.toggle('is-paused', !wanted);
    toggle.setAttribute('aria-label', wanted ? toggle.dataset.pause : toggle.dataset.play);
    if (!wanted) target?.show();
    update();
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => setWanted(!wanted));
  portrait.addEventListener('change', () => {
    target?.use(shape());
    if (!video) return;
    load();
    update();
  });
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  }).observe(root);
  new MutationObserver(update).observe(document.documentElement, { attributeFilter: ['class'] });
  target?.use(shape());
  setWanted(wanted);

  if (!calm) {
    const scrollTrigger = { trigger: root, start: 'top top', end: 'bottom top', scrub: true };
    gsap.to(media, { yPercent: 18, ease: 'none', scrollTrigger });
  }
}
