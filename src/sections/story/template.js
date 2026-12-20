import { html } from '../../lib/html.js';
import { photo } from '../../lib/photo.js';

export function story({ story, labels, site }, media) {
  const events = story.events.filter((event) => event.date || event.status);
  return html`<section class="story" id="story">
    <h2>${story.title}</h2>
    <div class="story-track">
      ${road}
      <ol>${events.map((event) => html`<li class="${event.status ? 'event is-planned' : 'event'}">
        <div class="event-text">
          ${event.status ? html`<p class="event-date">${labels.comingSoon}</p>` : html`<time class="event-date" datetime="${event.date}">${formatDate(event.date, site.language)}</time>`}
          <h3>${event.title}</h3>
          ${event.text && html`<p>${event.text}</p>`}
        </div>
        ${event.image && html`<figure class="event-photo">${photo(event.image, { media, alt: event.alt, sizes: '(min-width: 760px) 38vw, 74vw' })}</figure>`}
      </li>`)}</ol>
    </div>
  </section>`;
}

/** Writes 1997, 1997-11 or 1997-11-25 the way the site's language does. */
function formatDate(date, language) {
  const [year, month, day] = date.split('-').map(Number);
  const options = { year: 'numeric', ...(month && { month: 'short' }), ...(day && { day: 'numeric' }), timeZone: 'UTC' };
  return new Intl.DateTimeFormat(language, options).format(new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1)));
}

// Drawn and driven by story.js. The car is seen from above, nose pointing up.
const road = html`<svg class="road" aria-hidden="true">
  <path class="road-ahead" />
  <path class="road-edge" /><path class="road-surface" /><path class="road-line" /><path class="road-gap" />
  <g class="road-posts"></g>
  <g class="road-car" hidden>
    <defs><linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff6dc" stop-opacity=".38" /><stop offset="1" stop-color="#fff6dc" stop-opacity="0" /></linearGradient></defs>
    <path fill="url(#beam)" d="M-16-42-46-165H6L-6-47ZM16-42 46-165H-6L6-47Z" />
    <path class="car-mirror" d="M-18-15-23-12-22-8-17-9ZM18-15 23-12 22-8 17-9Z" />
    <path class="car-body" d="M0-51C10-51 15-47 17-38L18.5-20 18-2 19 22 18 42C17 48 13 50 8 51H-8C-13 50-17 48-18 42L-19 22-18-2-18.5-20-17-38C-15-47-10-51 0-51Z" />
    <path class="car-glass" d="M-15-14C-8-21 8-21 15-14L12.500-2.500C5-6-5-6-12.500-2.500ZM-13.500 25C-5 27.500 5 27.500 13.500 25L14.500 36C6 39-6 39-14.500 36ZM-16.500-9-14-1-14.500 22-17 27-16.500 8ZM16.500-9 14-1 14.500 22 17 27 16.500 8Z" />
    <path class="car-lamp" d="M-15.500-41C-14-45.500-11-47.500-7.500-48.500L-7-46C-10-45-12.500-43-14-39.500ZM15.500-41C14-45.500 11-47.500 7.500-48.500L7-46C10-45 12.500-43 14-39.500Z" />
    <path class="car-tail" d="M-17 44.500C-10 47 10 47 17 44.500L15.500 49C9 51 -9 51-15.500 49Z" />
    <path class="car-wing" d="M-17.500 37.500C-8 40 8 40 17.500 37.500V42C8 44-8 44-17.500 42Z" />
  </g>
</svg>`;
