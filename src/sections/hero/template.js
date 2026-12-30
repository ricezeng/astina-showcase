import { html } from '../../lib/html.js';

export function hero({ hero, viewer, labels }, media) {
  const { wide, phone } = media.videos[hero.video];
  const file = `./media/${hero.video}`;
  const follow = viewer && wide.follow && phone.follow && JSON.stringify({ wide: path(wide), phone: path(phone) });
  return html`<header class="hero" id="top">
    <div class="hero-media" data-video="${file}" style="--wide:url(${wide.placeholder});--phone:url(${phone.placeholder})">
      <picture>
        <source media="(orientation: portrait)" srcset="${file}-phone.webp" width="${phone.width}" height="${phone.height}" />
        <img src="${file}-wide.webp" width="${wide.width}" height="${wide.height}" alt="${hero.alt}" fetchpriority="high" />
      </picture>
      ${follow && html`<button class="hero-target" type="button" data-open="outside" data-stage="car" data-follow="${follow}" hidden><i></i><i></i><i></i><i></i><b></b><span>${labels.explore}</span></button>`}
    </div>
    ${hero.tag && html`<p class="hero-tag">${hero.badge && html`<span class="live">${hero.badge}</span>`}${hero.tag}</p>`}
    <button class="hero-toggle" type="button" data-pause="${labels.pauseVideo}" data-play="${labels.playVideo}" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-pause" d="M8 5v14M16 5v14" /><path class="icon-play" d="M8 5.5v13l10.5-6.5z" /></svg>
    </button>
    <h1>${hero.title.map((line) => html`<span>${line}</span> `)}</h1>
    ${hero.text && html`<p class="hero-text">${hero.text}</p>`}
  </header>`;
}

/** Where the thing to follow is all through a video, for target.js. */
const path = ({ width, height, follow }) => ({ size: [width, height], ...follow });
