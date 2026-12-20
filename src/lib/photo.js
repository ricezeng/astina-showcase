import { html } from './html.js';

/** An image in several sizes, with a tiny blurred stand-in shown while it loads. */
export function photo(name, { media, alt, sizes }) {
  const { width, height, widths, placeholder } = media.images[name];
  const file = (w) => `./media/${name}-${w}.webp`;
  return html`<img src="${file(widths.at(-1))}" srcset="${widths.map((w) => `${file(w)} ${w}w`).join(', ')}" sizes="${sizes}"
    width="${width}" height="${height}" alt="${alt}" loading="lazy" decoding="async" style="background-image:url(${placeholder})" />`;
}

export const largest = (name, media) => `./media/${name}-${media.images[name].widths.at(-1)}.webp`;
