// Builds the whole page from content.json. This runs at build time (see
// vite.config.js), so visitors get finished HTML and the scripts only add to it.

import { html } from './lib/html.js';
import { hero } from './sections/hero/template.js';
import { menu } from './sections/menu/template.js';
import { facts } from './sections/facts/template.js';
import { showreel } from './sections/showreel/template.js';
import { engine, engineStage, interior, stage, viewer } from './sections/viewer/template.js';
import { story } from './sections/story/template.js';
import { gallery } from './sections/gallery/template.js';

// [part of content.json, template, its address on the page if that differs]
const SECTIONS = [
  ['showreel', showreel, 'film'], // uses the 3D car of the viewer
  ['viewer', viewer],
  ['interior', interior, 'inside'], // uses the 3D car of the viewer
  ['engine', engine],
  ['story', story],
  ['gallery', gallery],
];

export function renderPage(content, media) {
  const sections = SECTIONS.filter(([id]) => content[id] && (!['showreel', 'interior'].includes(id) || content.viewer));
  const links = sections.map(([key, , id = key]) => ({ id, text: content[key].nav ?? content[key].title }));
  const body = html`${hero(content, media)}
    ${menu(content, links)}
    <main>${content.facts && facts(content)}${sections.map(([, template]) => template(content, media))}</main>
    ${content.viewer && stage(content, media)}
    ${content.engine && engineStage(content, media)}
    <footer class="footer"><span>${content.site.title}</span><a href="#top">${content.labels.backToTop}</a></footer>`;
  return { language: content.site.language, head: head(content, media), body: String(body) };
}

function head({ site, theme }, media) {
  const base = site.url?.replace(/\/*$/, '/');
  const share = media.images[site.shareImage]?.share;
  const tags = html`<title>${site.title}</title>
    <meta name="description" content="${site.description}" />
    <meta name="theme-color" content="${theme.background}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${site.title}" />
    <meta property="og:description" content="${site.description}" />
    ${base && html`<meta property="og:url" content="${base}" />`}
    ${base && share && html`<meta property="og:image" content="${base}media/${share}" /><meta name="twitter:card" content="summary_large_image" />`}`;
  // Each colour also as three numbers, for see-through ones in gradients: rgb(var(--text-rgb) / 34%). There, color-mix() would
  // do too, but browsers draw such a gradient in another way, which can hold up the page for half a second the first time.
  const colours = Object.entries(theme).flatMap(([name, value]) => [`--${name}:${value}`, `--${name}-rgb:${value.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16)).join(' ')}`]);
  return `${tags}
    <link rel="icon" href="${icon(theme)}" />
    <style>:root{${colours.join(';')}}</style>`;
}

const svg = (text) => `data:image/svg+xml,${encodeURIComponent(text)}`;

/** Tab icon: the car's full-width tail-light. */
function icon({ background, live }) {
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${background}"/><rect x="4" y="12" width="24" height="8" rx="2" fill="${live}"/><rect x="4" y="12" width="5" height="8" rx="2" fill="#e8833a"/><rect x="23" y="12" width="5" height="8" rx="2" fill="#e8833a"/></svg>`,
  );
}
