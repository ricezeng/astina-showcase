import { html } from '../../lib/html.js';

/** Links to every section. They sit at the foot of the first screen, then stay at the top of the window. */
export function menu({ site }, links) {
  return html`<nav class="menu">
    <a class="menu-title" href="#top">${site.title}</a>
    <div class="menu-links">${links.map(({ id, text }) => html`<a href="#${id}">${text}</a>`)}</div>
  </nav>`;
}
