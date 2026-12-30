import { html } from '../../lib/html.js';
import { drawing, photo } from '../../lib/photo.js';

/**
 * The film: the car in a dark studio, drawn live. It runs as the visitor scrolls, and one tap plays
 * it from start to end over the whole window, with sound. Where it can't run (less movement asked
 * for, data saver, no 3D), the page shows a still of each shot with its words instead.
 */
export function showreel({ showreel, viewer, engine: engineSection, labels }, media) {
  const { shots, engine, panels, alt, play, replay, pause, resume, soundOff, soundOn } = showreel;
  const { paint, plate, tyre, model, phoneModel } = viewer;
  const gearbox = engineSection?.apart?.gearbox;
  const files = (models) => ({ model: `./${models.model}`, phoneModel: models.phoneModel && `./${models.phoneModel}` });
  const film = {
    ...files({ model, phoneModel }),
    engine: engine && { at: engine.at, outside: files(engine.outside), inside: files(engine.inside) },
    shots: shots.map(({ kind, seconds, cut, camera, stillAt }) => ({ kind, seconds, cut, camera, stillAt })),
    panels,
    paint: paint.colour,
    flecks: paint.flecks,
    plate,
    tyre,
    gears: gearbox && { final: gearbox.final, ratios: gearbox.gears.filter(({ id }) => !['neutral', 'reverse'].includes(id)).map(({ ratio }) => ratio) },
  };
  const seconds = shots.reduce((sum, shot) => sum + shot.seconds, 0);
  const icon = (name, path) => html`<svg class="icon-${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" /></svg>`;
  return html`<section class="showreel" id="film" data-film="${JSON.stringify(film)}" style="--seconds:${seconds}">
    <div class="reel-place"><div class="reel-screen">
      ${drawing(showreel.drawing, { media, made: true })}
      <canvas class="reel-canvas" role="img" aria-label="${alt}"></canvas>
      <svg class="reel-lines" aria-hidden="true"></svg>
      <div class="reel-tags" aria-hidden="true">${shots.map((shot, i) => [
        shot.measures?.map((measure) => html`<p class="reel-measure" data-shot="${i}" data-measure="${JSON.stringify(measure)}"><b>${measure.value.toLocaleString('en')}</b> ${measure.unit}<span>${measure.name}</span></p>`),
        shot.labels?.map((label) => html`<p class="reel-label" data-shot="${i}" data-label="${JSON.stringify(label)}">${label.text}</p>`),
        shot.dial && html`<p class="reel-dial" data-shot="${i}"><b>0</b> ${shot.dial.unit}${shot.dial.gear && html`<span class="dial-gear" data-gear="${shot.dial.gear}"></span>`}<i></i></p>`,
      ])}</div>
      <ol class="reel-shots">${shots.map(({ kind, title, text, still, measures }, i) => html`<li class="reel-shot" data-shot="${i}">
        ${still && photo(still, { media, alt: '', sizes: '(min-width: 900px) 45vw, 90vw' })}
        ${i ? html`<h3>${title}</h3>` : html`<h2>${title}</h2>`}${text && html`<p>${text}</p>`}
        ${measures && html`<p class="reel-figures">${measures.map(({ name, value, unit }) => `${name} ${value.toLocaleString('en')} ${unit}`).join(', ')}</p>`}
        ${kind === 'end' && html`<button class="reel-explore" type="button" data-open="outside" data-stage="car" hidden>${labels.explore}</button>`}</li>`)}</ol>
      <p class="reel-status" role="status" data-loading="${labels.loading}"></p>
      <div class="reel-foot">
        <button class="reel-icon reel-toggle" type="button" data-pause="${pause}" data-resume="${resume}" data-replay="${replay}" aria-label="${pause}">${icon('pause', 'M8.5 5v14M15.5 5v14')}${icon('play', 'M8 5.5v13l10.5-6.5z')}${icon('replay', 'M5 12a7 7 0 1 0 2.4-5.3M5 4.5v4h4')}</button>
        <div class="reel-progress" role="slider" aria-label="${showreel.nav ?? play}" aria-valuemin="0" aria-valuemax="${seconds}" aria-valuenow="0">${shots.map((shot) => html`<span style="flex:${shot.seconds}"><i></i></span>`)}</div>
        <button class="reel-icon reel-sound" type="button" data-off="${soundOff}" data-on="${soundOn}" aria-label="${soundOff}">${icon('sound', 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.7 7.7 0 0 1 0 11')}${icon('silent', 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5')}</button>
        <button class="reel-play" type="button">${icon('play', 'M8 5.5v13l10.5-6.5z')}${play}</button>
      </div>
      <button class="reel-icon reel-close" type="button" aria-label="${labels.close}">${icon('close', 'M6 6l12 12M18 6 6 18')}</button>
    </div></div>
    <dialog class="reel-player" aria-label="${showreel.nav ?? play}"></dialog>
  </section>`;
}
