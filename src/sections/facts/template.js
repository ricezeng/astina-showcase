import { html } from '../../lib/html.js';

/** The subject at a glance: a strip of short facts, straight after the opening picture. */
export function facts({ facts }) {
  return html`<dl class="facts">${facts.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
}
