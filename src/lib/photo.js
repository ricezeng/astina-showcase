import { html } from './html.js';

/** An image in several sizes, with a tiny blurred stand-in shown while it loads. */
export function photo(name, { media, alt, sizes }) {
  const { width, height, widths, placeholder } = media.images[name];
  const file = (w) => `./media/${name}-${w}.webp`;
  return html`<img src="${file(widths.at(-1))}" srcset="${widths.map((w) => `${file(w)} ${w}w`).join(', ')}" sizes="${sizes}"
    width="${width}" height="${height}" alt="${alt}" loading="lazy" decoding="async" style="background-image:url(${placeholder})" />`;
}

export const largest = (name, media) => `./media/${name}-${media.images[name].widths.at(-1)}.webp`;

/** A picture across the whole window: a wide one, and a tall one for screens held upright. */
export function still(name, { media, alt }) {
  return html`<picture>
    <source media="(orientation: portrait)" ${sources(`${name}-tall`, media)} />
    <img ${sources(`${name}-wide`, media)} src="${file(`${name}-wide`, 1200)}" alt="${alt}" loading="lazy" decoding="async" />
  </picture>`;
}

/**
 * The same view as a technical drawing, on top of the still, for a line of light to turn into it:
 * see sweep.js. made: the light draws it instead, with nothing under it. Nothing without a name.
 */
export function drawing(name, { media, made = false }) {
  return name && html`<div class="${made ? 'drawing is-made' : 'drawing'}" aria-hidden="true"><div class="drawing-sheet">${still(name, { media, alt: '' })}</div><i class="drawing-light"></i></div>`;
}

const file = (name, width) => `./media/${name}-${width}.webp`;

function sources(name, media) {
  const { width, height, widths } = media.images[name];
  return html`srcset="${widths.map((w) => `${file(name, w)} ${w}w`).join(', ')}" sizes="100vw" width="${width}" height="${height}"`;
}
