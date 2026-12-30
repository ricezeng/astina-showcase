const TILE = 256;

/** Metallic paint: the dark background has flecks that light up around the mouse. */
export function startFlecks() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const { style, classList } = document.documentElement;
  let frame = 0;
  addEventListener('pointermove', () => {
    const colour = getComputedStyle(document.documentElement).getPropertyValue('--accent');
    style.setProperty('--flecks', `url(${drawTile(colour)})`);
    classList.add('has-flecks');
  }, { once: true, passive: true });
  addEventListener('pointermove', ({ clientX, clientY }) => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      style.setProperty('--light-x', `${clientX}px`);
      style.setProperty('--light-y', `${clientY}px`);
    });
  }, { passive: true });
}

/** A repeating square of single-pixel flecks: most are faint, a few are bright. */
function drawTile(colour) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(2, Math.ceil(devicePixelRatio));
  canvas.width = canvas.height = TILE * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = colour;
  for (let i = 0; i < 1400 * scale; i++) {
    context.globalAlpha = Math.random() ** 3;
    context.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1, 1);
  }
  return canvas.toDataURL();
}
