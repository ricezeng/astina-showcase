import { html } from '../../lib/html.js';
import { photo } from '../../lib/photo.js';

// On the page: stills of the 3D car, from outside and from the driver's seat, and of the
// engine on its stand, each with its list of parts. Each stage is a full-screen dialog with
// the live 3D model. Its code and the model are only downloaded when someone opens it.

export function viewer({ viewer, labels }, media) {
  return section(viewer, { id: 'viewer', mode: 'outside', stage: 'car', first: 0, button: labels.explore, labels, media });
}

export function interior({ viewer, interior, labels }, media) {
  return section(interior, { id: 'inside', mode: 'inside', stage: 'car', first: viewer.hotspots.length, button: labels.stepInside, labels, media });
}

export function engine({ engine, labels }, media) {
  return section(engine, { id: 'engine', mode: 'outside', stage: 'engine', first: 0, button: labels.exploreEngine, labels, media });
}

function section(part, { id, mode, stage, first, button, labels, media }) {
  const hotspots = part.hotspots ?? [];
  return html`<section class="viewer viewer-${mode}" id="${id}">
    <h2>${part.title}</h2>
    ${part.text && html`<p class="viewer-text">${part.text}</p>`}
    <div class="viewer-front">${still(part, media)}<button class="viewer-open" type="button" data-open="${mode}" data-stage="${stage}" hidden>${button}</button></div>
    ${hotspots.length > 0 && html`<ol class="viewer-parts" style="--count:${hotspots.length}">${hotspots.map((spot, i) => html`<li><button type="button" data-open="${mode}" data-stage="${stage}" data-part="${first + i}" ${planned(spot)} ${shows(spot)}>
      <span class="part-number">${i + 1}</span><span class="part-title">${spot.title}</span>
      ${spot.status && html`<span class="part-status">${labels.comingSoon}</span>`}
      <span class="part-text">${spot.text}</span></button></li>`)}</ol>`}
  </section>`;
}

/** The live 3D car. Its parts outside come first, then the ones in the cabin, numbered from 1 again. */
export function stage({ viewer, interior, labels }, media) {
  const { paint, plate, tyre } = viewer;
  const look = html`data-paint="${paint.colour}" data-flecks="${paint.flecks}" data-plate="${plate?.text}" data-plate-side="${plate?.side}" data-tyre="${tyre && JSON.stringify(tyre)}"`;
  return dialog(viewer, { name: 'car', interior, look, labels, media });
}

/**
 * The live 3D engine on its stand, with buttons to run it, to cut it open, if it has an inside, and
 * to take it apart, if it has a model in pieces. Taken apart, the list of its parts shows any part
 * on its own. The camera may come closer to it than to the car, and stays nearer.
 */
export function engineStage({ engine, labels }, media) {
  const { start, stop, rev, inside, outside, apart: takeApart, together, back, next, all, parts, whole, previousPart, nextPart } = engine.controls;
  const cutaway = engine.inside;
  const pieces = engine.apart;
  const controls = html`<div class="engine-controls">
    <button class="engine-button" type="button" data-engine="start" aria-pressed="false" data-off="${start}" data-on="${stop}">${start}</button>
    <button class="engine-button" type="button" data-engine="rev" disabled>${rev}</button>
    ${cutaway && html`<button class="engine-button" type="button" data-for="outside" data-go="inside">${inside}</button>
      <button class="engine-button" type="button" data-for="inside" data-go="outside">${outside}</button>`}
    ${pieces && html`<button class="engine-button" type="button" data-for="outside" data-go="apart">${takeApart}</button>
      ${cutaway && html`<button class="engine-button" type="button" data-for="inside" data-go="apart">${takeApart}</button>`}
      <button class="engine-button" type="button" data-for="apart" data-go="outside">${together}</button>
      <button class="engine-button" type="button" data-for="part" data-go="apart">${whole}</button>
      ${['apart', 'part'].map((mode) => html`<button class="engine-button" type="button" data-for="${mode}" data-list aria-expanded="false" aria-controls="engine-list">${parts}</button>`)}
      ${pieces.gearbox && html`<button class="engine-button" type="button" data-for="gears" data-go="outside">${whole}</button>`}`}
    ${cutaway && html`<p class="engine-note" data-for="inside"><span>${cutaway.slow}</span></p>`}
  </div>
  ${cutaway?.hand && hand(cutaway.hand)}
  ${pieces && teardown(pieces, { back, next, all, previousPart, nextPart }, labels)}
  ${pieces?.gearbox && gearbox(pieces.gearbox)}`;
  const opened = cutaway && html`data-inside-model="./${cutaway.model}" data-inside-phone-model="${cutaway.phoneModel && `./${cutaway.phoneModel}`}" data-inside-camera="${numbers(cutaway.view.camera)}" data-inside-target="${numbers(cutaway.view.target)}"`;
  const parted = pieces && html`data-apart-model="./${pieces.model}" data-apart-phone-model="${pieces.phoneModel && `./${pieces.phoneModel}`}" data-alt-apart="${pieces.alt}" data-alt-part="${pieces.aloneAlt}" data-alt-gears="${pieces.gearbox?.alt}"`;
  return dialog(engine, { name: 'engine', interior: cutaway, apart: pieces, look: html`data-near="0.12" data-far="3.2" data-tall-lens="34" ${opened} ${parted}`, controls, labels, media });
}

/**
 * Cut open, turning it by hand: the chart of the four strokes in each cylinder, which hand.js fills
 * in once it knows the cylinders, the words for the stroke of the one followed, the buttons to turn
 * it a stroke back or on and to let it turn by itself, and a place for the tags over the cylinders.
 */
function hand(words) {
  const { title, chart, cylinder, back, on, motor, how, running, strokes } = words;
  return html`<section class="engine-hand" data-for="inside" aria-label="${title}" data-cylinder="${cylinder}" data-strokes="${JSON.stringify(strokes)}">
      <h3 class="hand-title">${title}</h3>
      <span class="hand-angle" aria-hidden="true">0°</span>
      <div class="hand-chart" role="slider" tabindex="0" aria-label="${chart}" aria-valuemin="0" aria-valuemax="719" aria-valuenow="0" aria-orientation="horizontal"><div class="hand-rows"></div></div>
      <p class="hand-text"><strong class="hand-now"></strong> <span class="hand-about"></span></p>
      <div class="hand-buttons">
        <button class="hand-button" type="button" data-hand="back" aria-label="${back}">${arrow('M15 5 8 12l7 7')}</button>
        <button class="hand-button" type="button" data-hand="motor" aria-pressed="true" aria-label="${motor}">${arrow('M9 6v12M15 6v12')}${arrow('M8.5 5.5v13l10-6.5z')}</button>
        <button class="hand-button" type="button" data-hand="on" aria-label="${on}">${arrow('m9 5 7 7-7 7')}</button>
        <p class="hand-how">${how}</p>
      </div>
      <p class="hand-note">${running}</p>
    </section>
    <div class="hand-tags" data-for="inside" aria-hidden="true"></div>`;
}

/**
 * The engine taken apart: the names of the pieces on the picture, the buttons to go a step on or
 * back or to take all of it apart, which step it is, and a card for each piece. See teardown.js.
 * Then the list of its parts by system, and for a part on its own, the buttons to go to the one
 * before or after it in the list, with its name and its system between them.
 */
function teardown(apart, { back, next, all, previousPart, nextPart }, labels) {
  const titles = JSON.stringify(apart.steps.map((step) => step.title));
  const named = new Map(apart.parts.map((part) => [part.id, part.title]));
  return html`<div class="apart-labels" data-for="apart">${apart.parts.map((part) => html`<button class="apart-label" type="button" data-piece="${part.id}" hidden><span>${part.title}</span></button>`)}</div>
    <div class="apart-steps" data-for="apart" data-titles="${titles}" data-count="${apart.count}" data-ready="${apart.ready}">
      <button class="apart-button" type="button" data-step="back" aria-label="${back}" disabled>${arrow('m14.5 6-6 6 6 6')}</button>
      <p class="apart-step" aria-live="polite"><span class="apart-count"></span> <span class="apart-title">${apart.ready}</span></p>
      <button class="apart-button" type="button" data-step="next" aria-label="${next}">${arrow('m9.5 6 6 6-6 6')}</button>
      <button class="apart-button apart-all" type="button" data-step="all">${all}</button>
    </div>
    <div class="apart-steps" data-for="part">
      <button class="apart-button" type="button" data-alone-step="-1" aria-label="${previousPart}">${arrow('m14.5 6-6 6 6 6')}</button>
      <p class="apart-step" aria-live="polite"><span class="apart-count"></span> <span class="apart-title"></span></p>
      <button class="apart-button" type="button" data-alone-step="1" aria-label="${nextPart}">${arrow('m9.5 6 6 6-6 6')}</button>
    </div>
    ${apart.parts.map((part) => html`<article class="stage-card" data-piece-card="${part.id}" tabindex="-1" hidden>
      <div class="card-text">
        <h3>${part.title}</h3>
        <p>${part.text}</p>
        ${part.specs && html`<dl>${part.specs.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>`}
      </div>
      <button class="card-close" type="button" aria-label="${labels.close}">${cross}</button>
    </article>`)}
    <div class="apart-list" id="engine-list" role="region" aria-labelledby="engine-list-title" tabindex="-1" hidden>
      <div class="apart-list-head"><h3 id="engine-list-title">${apart.list}</h3><button class="list-close" type="button" aria-label="${labels.close}">${cross}</button></div>
      ${apart.systems.map((system) => html`<div class="apart-system">
        <h4>${system.title}</h4>
        <ul>${system.parts.map((id) => html`<li><button class="apart-chip" type="button" data-alone="${id}">${named.get(id)}</button></li>`)}</ul>
      </div>`)}
    </div>`;
}

/**
 * The gearbox working: the gears, and what is happening. Folded away under them, for those who want
 * more: the ratio, the clutch pedal, a pause button, and a slider to steer with, with how fast each
 * front wheel turns either side of it. See gearbox.js.
 */
function gearbox(words) {
  const { title, choose, more, clutch, turn, steering, wheels, gears, stages, final, overall } = words;
  const facts = { gears: Object.fromEntries(gears.map(({ id, ...gear }) => [id, gear])), stages, final, overall };
  return html`<section class="gear-panel" data-for="gears" aria-label="${title}" data-words="${JSON.stringify(facts)}">
      <h3 class="gear-title">${title}</h3>
      <div class="gear-gate" role="group" aria-label="${choose}">${gears.map((gear) => html`<button class="gear-choice" type="button" data-gear="${gear.id}" aria-pressed="false" aria-label="${gear.name}">${gear.label}</button>`)}</div>
      <p class="gear-text" aria-live="off"><strong data-show="now"></strong> <span data-show="about"></span></p>
      <details class="gear-more"><summary>${more}</summary>
      <p class="gear-ratio" data-show="ratio"></p>
      <div class="gear-buttons">
        <button class="engine-button" type="button" data-gearbox="clutch" aria-pressed="false">${clutch}</button>
        <button class="hand-button" type="button" data-gearbox="turn" aria-pressed="true" aria-label="${turn}">${arrow('M9 6v12M15 6v12')}${arrow('M8.5 5.5v13l10-6.5z')}</button>
      </div>
      <div class="gear-steering">
        <span class="gear-wheel">${wheels.left} <b data-show="left">100%</b></span>
        <input type="range" min="-100" max="100" step="1" value="0" data-gearbox="steering" aria-label="${steering}">
        <span class="gear-wheel">${wheels.right} <b data-show="right">100%</b></span>
      </div>
      </details>
    </section>`;
}

const arrow = (path) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" /></svg>`;

/** interior: the car's cabin, looked round from the driver's seat, or the engine cut open, which is turned round like the outside. apart: the engine taken apart. */
function dialog(thing, { name, interior = null, apart = null, look, controls = '', labels, media }) {
  const { view, place } = thing;
  const outside = thing.hotspots;
  const seat = interior?.hotspots ?? [];
  const seated = Boolean(interior?.eye);
  const pin = (spot, index, mode) => html`<button class="pin" type="button" tabindex="-1" data-part="${index}" data-for="${mode}" ${planned(spot)} ${shows(spot)}
    data-position="${numbers(spot.position)}" data-facing="${numbers(spot.facing)}" data-camera="${numbers(spot.camera)}" data-target="${numbers(spot.target)}" data-via="${numbers(spot.via)}" data-lens="${spot.lens}"><span>${number(index)}</span></button>`;
  const number = (index) => (index < outside.length ? index + 1 : index - outside.length + 1);
  const parts = (spots, mode, first) => html`<ol class="stage-parts" data-for="${mode}">${spots.map((spot, i) => html`<li><button type="button" data-part="${first + i}" aria-pressed="false" ${planned(spot)} ${shows(spot)}><span class="part-number">${i + 1}</span>${spot.title}</button></li>`)}</ol>`;

  return html`<dialog class="viewer-stage" data-stage="${name}" data-mode="outside" autofocus aria-label="${thing.title}" data-model="./${thing.model}" data-phone-model="${thing.phoneModel && `./${thing.phoneModel}`}" data-camera="${numbers(view.camera)}" data-target="${numbers(view.target)}"
    ${look} data-alt-outside="${thing.alt}"
    data-place="./media/${place.image}" data-place-turn="${place.turn}" data-brightness="${place.brightness}"
    ${interior && html`data-alt-inside="${interior.alt}"`}
    ${seated && html`data-eye="${numbers(interior.eye)}" data-look="${numbers(interior.look)}" data-panorama="${panorama(interior.panorama, media)}" data-panorama-turn="${interior.panorama?.turn}"`}>
    <div class="stage-poster" data-for="outside">${still(thing, media)}</div>
    ${interior?.poster && html`<div class="stage-poster" data-for="inside">${still(interior, media)}</div>`}
    <canvas class="stage-canvas" tabindex="0" role="img" aria-label="${thing.alt}"></canvas>
    <div class="stage-pins" aria-hidden="true">${outside.map((spot, i) => pin(spot, i, 'outside'))}${seat.map((spot, i) => pin(spot, outside.length + i, 'inside'))}</div>
    <p class="stage-status" role="status" data-loading="${labels.loading}" data-failed="${labels.no3d}"></p>
    <p class="stage-hint" data-for="outside">${labels.hint}</p>
    ${interior && html`<p class="stage-hint" data-for="inside">${interior.hint ?? labels.lookHint}</p>`}
    ${apart && html`<p class="stage-hint" data-for="apart">${apart.hint}</p>
      <p class="stage-hint" data-for="part">${apart.alone}</p>
      ${apart.gearbox && html`<p class="stage-hint" data-for="gears">${apart.gearbox.hint}</p>`}`}
    <div class="stage-cards">${[...outside, ...seat].map((spot, i) => card(spot, i, labels, media))}</div>
    ${parts(outside, 'outside', 0)}
    ${interior && parts(seat, 'inside', outside.length)}
    ${seated && html`<button class="stage-switch" type="button" data-for="outside" data-go="inside">${labels.stepInside}</button>
      <button class="stage-switch" type="button" data-for="inside" data-go="outside">${labels.stepOut}</button>`}
    ${controls}
    <button class="stage-close" type="button" aria-label="${labels.close}">${cross}</button>
  </dialog>`;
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

/** A wide still, and a tall one for phones held upright. */
export function still({ poster, alt }, media) {
  return html`<picture>
    <source media="(orientation: portrait)" ${sources(`${poster}-tall`, media)} />
    <img ${sources(`${poster}-wide`, media)} src="${file(`${poster}-wide`, 1200)}" alt="${alt}" loading="lazy" decoding="async" />
  </picture>`;
}

/** The sizes of a 360° photo, for the stage to pick from: "url width, url width". */
function panorama(settings, media) {
  if (!settings) return null;
  return media.images[settings.image].widths.map((width) => `${file(settings.image, width)} ${width}`).join(', ');
}

export const cross = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>`;
const planned = (part) => part.status === 'coming-soon' && html`data-planned`;
const shows = (part) => part.shows && html`data-shows="${part.shows}"`; // working, at once, in place of a card
const numbers = (point) => point?.join(',');
const file = (name, width) => `./media/${name}-${width}.webp`;

function sources(name, media) {
  const { width, height, widths } = media.images[name];
  return html`srcset="${widths.map((w) => `${file(name, w)} ${w}w`).join(', ')}" sizes="100vw" width="${width}" height="${height}"`;
}
