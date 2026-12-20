import { html } from '../../lib/html.js';
import { photo } from '../../lib/photo.js';

// On the page: a still of the model and the list of parts. The dialog holds the live
// version. Its code and the model are only downloaded when someone opens it.
export function viewer({ viewer, labels }, media) {
  const { poster, view, paint, plate, hotspots } = viewer;
  const still = html`<picture>
    <source media="(orientation: portrait)" ${sources(`${poster}-tall`, media)} />
    <img ${sources(`${poster}-wide`, media)} src="${file(`${poster}-wide`, 1200)}" alt="${viewer.alt}" loading="lazy" decoding="async" />
  </picture>`;

  return html`<section class="viewer" id="viewer">
    <h2>${viewer.title}</h2>
    ${viewer.text && html`<p class="viewer-text">${viewer.text}</p>`}
    <div class="viewer-front">${still}<button class="viewer-open" type="button" data-open hidden>${labels.explore}</button></div>
    <ol class="viewer-parts">${hotspots.map((part, i) => html`<li><button type="button" data-open="${i}" ${planned(part)}>
      <span class="part-number">${i + 1}</span><span class="part-title">${part.title}</span>
      ${part.status && html`<span class="part-status">${labels.comingSoon}</span>`}
      <span class="part-text">${part.text}</span></button></li>`)}</ol>

    <dialog class="viewer-stage" autofocus aria-label="${viewer.title}" data-model="./${viewer.model}" data-camera="${numbers(view.camera)}" data-target="${numbers(view.target)}"
      data-paint="${paint.colour}" data-flecks="${paint.flecks}" data-plate="${plate?.text}" data-plate-side="${plate?.side}">
      <div class="stage-poster">${still}</div>
      <canvas class="stage-canvas" tabindex="0" role="img" aria-label="${viewer.alt}"></canvas>
      <div class="stage-pins" aria-hidden="true">${hotspots.map((part, i) => html`<button class="pin" type="button" tabindex="-1" data-part="${i}" ${planned(part)}
        data-position="${numbers(part.position)}" data-facing="${numbers(part.facing)}" data-camera="${numbers(part.camera)}" data-target="${numbers(part.target)}" data-via="${numbers(part.via)}" data-lens="${part.lens}"><span>${i + 1}</span></button>`)}</div>
      <p class="stage-status" role="status" data-loading="${labels.loading}" data-failed="${labels.no3d}"></p>
      <p class="stage-hint">${labels.hint}</p>
      <div class="stage-cards">${hotspots.map((part, i) => card(part, i, labels, media))}</div>
      <ol class="stage-parts">${hotspots.map((part, i) => html`<li><button type="button" data-part="${i}" aria-pressed="false" ${planned(part)}><span class="part-number">${i + 1}</span>${part.title}</button></li>`)}</ol>
      <button class="stage-close" type="button" aria-label="${labels.close}">${cross}</button>
    </dialog>
  </section>`;
}

function card(part, i, labels, media) {
  return html`<article class="stage-card" data-card="${i}" tabindex="-1" hidden>
    ${part.image && html`<figure>${photo(part.image, { media, alt: part.alt, sizes: '(min-width: 900px) 24rem, 100vw' })}</figure>`}
    <div class="card-text">
      <h3>${part.title}</h3>
      ${part.status && html`<p class="part-status">${labels.comingSoon}</p>`}
      <p>${part.text}</p>
      ${part.specs && html`<dl>${part.specs.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>`}
      ${part.note && html`<p class="card-note">${part.note}</p>`}
    </div>
    <button class="card-close" type="button" aria-label="${labels.close}">${cross}</button>
  </article>`;
}

const cross = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>`;
const planned = (part) => part.status === 'coming-soon' && html`data-planned`;
const numbers = (point) => point?.join(',');
const file = (name, width) => `./media/${name}-${width}.webp`;

function sources(name, media) {
  const { width, height, widths } = media.images[name];
  return html`srcset="${widths.map((w) => `${file(name, w)} ${w}w`).join(', ')}" sizes="100vw" width="${width}" height="${height}"`;
}
