import { html } from '../../lib/html.js';
import { largest, photo } from '../../lib/photo.js';

// Photos are plain links to the full picture. gallery.js opens them in the viewer instead.
export function gallery({ gallery, labels }, media) {
  const shape = ({ image }) => (media.images[image].width / media.images[image].height).toFixed(3);
  return html`<section class="gallery" id="gallery">
    <h2>${gallery.title}</h2>
    <div class="gallery-grid">${gallery.photos.map((item) => html`<a href="${largest(item.image, media)}" style="--shape:${shape(item)}">
      ${photo(item.image, { media, alt: item.alt, sizes: '(min-width: 900px) 42vw, 92vw' })}</a>`)}</div>
    <dialog class="lightbox" aria-label="${gallery.title}">
      <div class="lightbox-strip" tabindex="-1">${gallery.photos.map((item) => html`<figure style="--shape:${shape(item)}">
        <div class="lightbox-frame">${photo(item.image, { media, alt: item.alt, sizes: '100vw' })}</div>
        <figcaption>${item.caption}</figcaption></figure>`)}</div>
      <button class="lightbox-close" type="button" aria-label="${labels.close}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
      <button class="lightbox-previous" type="button" aria-label="${labels.previous}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
      <p class="lightbox-count" aria-live="polite"></p>
      <button class="lightbox-next" type="button" aria-label="${labels.next}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
    </dialog>
  </section>`;
}
