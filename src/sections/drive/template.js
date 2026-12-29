import { html } from '../../lib/html.js';
import { DIALS } from '../../three/textures.js';
import { cross, still } from '../viewer/template.js';

// On the page: a still of the car on the coast road and how to drive it. The drive is a
// full-screen dialog; its code, the car and the world are only downloaded when it's opened.

export function drive({ drive, labels }, media) {
  return html`<section class="drive" id="drive">
    <h2>${drive.title}</h2>
    ${drive.text && html`<p class="drive-text">${drive.text}</p>`}
    <div class="drive-front">${still(drive, media)}<button class="drive-open" type="button" data-drive hidden>${labels.drive}</button></div>
    <details class="drive-how"><summary>${labels.controls}</summary><dl>
      <div><dt>${labels.keyboard}</dt><dd>${drive.keys}</dd></div>
      <div><dt>${labels.touchscreen}</dt><dd>${drive.touch}</dd></div>
    </dl></details>
  </section>`;
}

/** The drive itself. The car's colours and number plate come from viewer. */
export function driveStage({ drive, viewer, labels }, media) {
  const { paint, plate, tyre } = viewer;
  const { robot } = drive;
  const gauges = { rpm: drive.gauges?.rpm ?? DIALS.rpm.most, speed: drive.gauges?.speed ?? DIALS.speed.most, red: drive.gauges?.red };
  return html`<dialog class="drive-stage" data-view="chase" data-shape="car" data-place="road" data-coast="${drive.coast && `./media/${drive.coast}`}" data-battle="${robot && `./media/${robot.pictures}`}" aria-label="${drive.title}" data-model="./${drive.model}" data-paint="${paint.colour}" data-flecks="${paint.flecks}"
    data-plate="${plate?.text}" data-plate-side="${plate?.side}" data-tyre="${tyre && JSON.stringify(tyre)}" data-eye="${drive.eye.join(',')}" data-car="${drive.car && JSON.stringify(drive.car)}"
    data-rpm-most="${gauges.rpm}" data-rpm-red="${gauges.red}" data-mod-list="${JSON.stringify((drive.mods ?? []).map(({ title, text, ...mod }) => mod))}" data-gearbox="automatic" data-mods=""
    data-speed-most="${gauges.speed}" data-sound="${drive.engineSound && `./${drive.engineSound.file}`}" data-sound-rpm="${drive.engineSound?.rpm}"
    data-signs="${JSON.stringify({ streets: drive.streets ?? {}, places: drive.places ?? {} })}">
    <div class="stage-poster">${still(drive, media)}</div>
    <canvas class="stage-canvas drive-canvas" tabindex="0" role="img" aria-label="${drive.alt}"></canvas>
    <p class="stage-status" role="status" data-loading="${labels.loading}" data-failed="${labels.no3d}"></p>
    <div class="drive-hud" aria-hidden="true">
      ${dial('rpm', DIALS.rpm, { most: gauges.rpm, every: 1000, label: 1000, red: gauges.red, unit: labels.rpm, reading: 'drive-gear', arc: 'dial-boost' })}
      ${dial('speed', DIALS.speed, { most: gauges.speed, every: 20, label: 40, unit: labels.kmh, reading: 'drive-kmh', arc: 'dial-charge' })}
    </div>
    <div class="drive-touch" aria-hidden="true">
      <div class="drive-steer"><span class="drive-knob"></span></div>
      <button class="drive-pedal" type="button" tabindex="-1" data-hold="clutch">${labels.clutch}</button>
      <button class="drive-pedal" type="button" tabindex="-1" data-hold="brake">${labels.brake}</button>
      <button class="drive-pedal" type="button" tabindex="-1" data-hold="gas">${labels.gas}</button>
      <button class="drive-paddle" type="button" tabindex="-1" data-shift="-1">−</button>
      <button class="drive-paddle" type="button" tabindex="-1" data-shift="1">+</button>
      <button class="drive-boost" type="button" tabindex="-1" data-hold="boost"><span>${labels.boost}</span></button>
    </div>
    ${robot && html`<div class="robot-touch" aria-hidden="true">
      <div class="robot-stick"><span class="robot-ring"><span class="robot-knob"></span></span></div>
      <button class="robot-button" type="button" tabindex="-1" data-robot="jump" data-fly="${labels.roll}">${labels.jump}</button>
      <button class="robot-button" type="button" tabindex="-1" data-robot="fast" data-fly="${labels.boost}">${labels.skate}</button>
      <button class="robot-button robot-weapon" type="button" tabindex="-1" data-robot="weapon">${labels.gun}</button>
      <button class="robot-button robot-fire" type="button" tabindex="-1" data-robot="fire">${labels.fire}</button>
    </div>
    <div class="battle-hud" aria-hidden="true" data-weapon="gun">
      <span class="battle-hurt"></span>
      <span class="battle-flash"></span>
      <span class="battle-sight"><span class="battle-mark"></span></span>
      ${[0, 1, 2, 3].map(() => html`<span class="battle-lock" hidden></span>`)}
      <span class="battle-drop" hidden></span>
      <div class="battle-armour"><span>${labels.armour}</span><span class="battle-bar"><span></span></span></div>
      <p class="battle-count">${labels.destroyed} <b>0</b></p>
      <div class="battle-arms">
        ${[['gun', labels.gun], ['missiles', labels.missiles], ['launcher', labels.launcher]].map(([name, label], i) => html`<span class="battle-arm" data-arm="${name}" data-name="${label}"><b>${i + 1}</b>${label}</span>`)}
        <span class="battle-nuke"><span class="battle-nuke-word" data-ready="${labels.nukeReady}">${labels.nuke}</span><span class="battle-nuke-bar"><span></span></span></span>
      </div>
    </div>
    <p class="battle-message" role="status" data-down="${labels.repairing}"></p>`}
    ${hint('drive-hint', drive.hint ?? drive)}
    ${robot && hint('drive-hint robot-hint', robot.hint)}
    ${robot?.wings && hint('drive-hint wings-hint', robot.wings.hint)}
    ${robot?.wings && hint('drive-hint flying-hint', robot.wings.flying)}
    <p class="drive-message" role="status" data-stalled="${labels.stalled}" data-wait="${labels.transformWait}"></p>
    <div class="drive-tools">
      <button class="drive-tool" type="button" data-tool="camera" aria-pressed="false" title="${labels.camera}" aria-label="${labels.camera}">${icons.camera}</button>
      <button class="drive-tool" type="button" data-tool="sound" aria-pressed="false" title="${labels.mute}" aria-label="${labels.mute}">${icons.sound}</button>
      <button class="drive-tool" type="button" data-tool="reset" title="${labels.reset}" aria-label="${labels.reset}">${icons.reset}</button>
      <button class="drive-tool" type="button" data-tool="garage" aria-expanded="false" aria-controls="drive-garage" title="${labels.garage}" aria-label="${labels.garage}">${icons.garage}</button>
      ${robot && html`<button class="drive-tool drive-tool-wide" type="button" data-tool="robot">${icons.robot}<span class="drive-tool-label">${labels.transform}</span></button>
      ${robot.wings && html`<button class="drive-tool drive-tool-wide" type="button" data-tool="wings">${icons.wings}<span class="drive-tool-label" data-fly="${labels.land}">${labels.wings}</span></button>`}
      <button class="drive-tool drive-tool-wide" type="button" data-tool="road">${icons.road}<span class="drive-tool-label">${labels.backToRoad}</span></button>`}
    </div>
    ${garage(drive, labels)}
    ${drive.places && map(drive, labels)}
    <button class="stage-close" type="button" aria-label="${labels.close}">${cross}</button>
  </dialog>`;
}

/** What to press, for a few seconds: with a keyboard, and on a touch screen. */
const hint = (names, { keys, touch }) => html`<p class="stage-hint ${names}"><span class="hint-keys">${keys}</span><span class="hint-touch">${touch}</span></p>`;

/** The small map in the corner, and the whole map with the places it can take you to. */
function map({ places }, labels) {
  return html`<button class="drive-map" type="button" aria-expanded="false" aria-controls="drive-atlas" title="${labels.map}" aria-label="${labels.map}"><canvas></canvas></button>
    <div class="drive-atlas" id="drive-atlas" role="group" aria-label="${labels.map}" hidden>
      <div class="atlas-sheet"><canvas></canvas>${Object.entries(places).map(([id, name]) => html`<button class="atlas-place" type="button" data-jump="${id}">${name}</button>`)}</div>
    </div>`;
}

/** The panel for the gearbox and the mods. */
function garage({ mods = [] }, labels) {
  const gearboxes = [['automatic', labels.automatic, labels.automaticHow], ['manual', labels.manual, labels.manualHow], ['clutch', labels.withClutch, labels.withClutchHow]];
  return html`<div class="drive-garage" id="drive-garage" role="group" aria-label="${labels.garage}" hidden>
    <fieldset>
      <legend>${labels.gearbox}</legend>
      ${gearboxes.map(([id, title, how], i) => html`<label><input type="radio" name="gearbox" value="${id}" ${i === 0 && 'checked'}><span>${title}<small>${how}</small></span></label>`)}
    </fieldset>
    ${mods.length > 0 && html`<fieldset>
      <legend>${labels.mods}</legend>
      ${mods.map(({ id, title, text }) => html`<label><input type="checkbox" name="mod" value="${id}"><span>${title}<small>${text}</small></span></label>`)}
    </fieldset>`}
  </div>`;
}

/**
 * A round dial like the car's own, drawn at build time. Its needle points at nought and is
 * turned by the game. reading: the class of the number shown in it (the gear or the speed).
 * arc: the class of a thin bar inside it, for the turbo's pressure or what is left of the boost.
 */
function dial(name, { from, to }, { most, every, label, red, unit, reading, arc }) {
  const at = (value, radius) => {
    const angle = ((from + ((to - from) * value) / most) * Math.PI) / 180;
    return `${(Math.cos(angle) * radius).toFixed(1)} ${(-Math.sin(angle) * radius).toFixed(1)}`;
  };
  const ticks = [];
  for (let value = 0; value <= most + 1e-6; value += every / 2) {
    const major = Math.abs(value / every - Math.round(value / every)) < 1e-6;
    ticks.push(`M${at(value, 91)}L${at(value, major ? 78 : 85)}`);
  }
  const numbers = [];
  for (let value = 0; value <= most + 1e-6; value += label) numbers.push([value / (name === 'rpm' ? 1000 : 1), at(value, 63)]);
  const span = (((to - from) * (most - (red ?? most))) / most);
  return html`<svg class="drive-dial" data-dial="${name}" viewBox="-100 -100 200 200">
    <circle class="dial-face" r="99" />
    ${red && html`<path class="dial-red" d="M${at(red, 94)}A94 94 0 ${Math.abs(span) > 180 ? 1 : 0} 1 ${at(most, 94)}" />`}
    <path class="dial-ticks" d="${ticks.join('')}" />
    <path class="dial-arc ${arc}" pathLength="1" d="M${at(0, 45)}A45 45 0 ${Math.abs(to - from) > 180 ? 1 : 0} 1 ${at(most, 45)}" />
    ${numbers.map(([text, place]) => html`<text x="${place.split(' ')[0]}" y="${place.split(' ')[1]}">${text}</text>`)}
    <text class="dial-unit" y="${name === 'rpm' ? 30 : 60}">${unit}</text>
    <text class="dial-reading ${reading}" y="${name === 'rpm' ? 62 : 36}"></text>
    <g class="needle"><path d="M${at(0, -14)}L${at(0, 82)}" /></g>
    <circle class="dial-cap" r="8" />
  </svg>`;
}

const icon = (paths) => html`<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const icons = {
  camera: icon(html`<path d="M3 7.5h12v9H3zM15 10.5l6-3v9l-6-3" />`),
  sound: icon(html`<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path class="sound-on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /><path class="sound-off" d="m16 9.5 5 5m0-5-5 5" />`),
  reset: icon(html`<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" />`),
  robot: icon(html`<path d="M12 3.5v3M6 10.5l2.5-4h7l2.5 4V17l-3.5 3.5h-5L6 17zM8.5 11.5h7v2.5h-7zM3.5 11v4M20.5 11v4" />`),
  road: icon(html`<path d="M5 20 9.5 4.5M19 20 14.5 4.5M12 5.5V8M12 11v2.5M12 16.5v3" />`),
  wings: icon(html`<path d="M12 3.5c-.8 0-1.2 1-1.2 2.2v4.1L3.5 14v1.7l7.3-2.1v3.9l-2 1.6v1.2l3.2-.9 3.2.9v-1.2l-2-1.6v-3.9l7.3 2.1V14l-7.3-4.2V5.7c0-1.2-.4-2.2-1.2-2.2z" />`),
  garage: icon(html`<path d="M14.6 6.4a4.2 4.2 0 0 0-5.5 5.3l-5 5a1.9 1.9 0 0 0 2.7 2.7l5-5a4.2 4.2 0 0 0 5.3-5.5l-2.6 2.6-2.3-.6-.6-2.3z" />`),
};
