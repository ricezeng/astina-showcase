import { DIALS } from '../../three/textures.js';
import { ease } from './rig.js';

// The dials on the screen, and what the ones in the car should show.

/** most: the highest marks on the dials. */
export function createDials(root, most) {
  const find = (selector) => root.querySelector(selector);
  const face = { rpm: find('[data-dial="rpm"]'), speed: find('[data-dial="speed"]') };
  const needle = { rpm: face.rpm?.querySelector('.needle'), speed: face.speed?.querySelector('.needle') };
  const text = { gear: find('.drive-gear'), kmh: find('.drive-kmh') };
  const arcs = { boost: find('.dial-boost'), charge: find('.dial-charge') };
  const ring = find('[data-hold="boost"]'); // the boost button on touch screens shows the charge too
  const shown = {};
  const red = most.red ?? Infinity;
  const needles = { rpm: 0, speed: 0 };

  function write(key, element, value) {
    if (!element || shown[key] === value) return;
    shown[key] = value;
    element.textContent = value;
  }
  function level(key, element, value) {
    const rounded = Math.round(value * 50) / 50;
    if (!element || shown[key] === rounded) return;
    shown[key] = rounded;
    element.style.setProperty('--level', rounded);
  }

  /** The needles have a little weight to them. */
  function update(state, seconds) {
    needles.rpm += (Math.min(state.rpm / most.rpm, 1.02) - needles.rpm) * ease(seconds, 18);
    needles.speed += (Math.min(state.kmh / most.speed, 1.02) - needles.speed) * ease(seconds, 10);
    if (needle.rpm) needle.rpm.style.transform = `rotate(${needles.rpm * (DIALS.rpm.from - DIALS.rpm.to)}deg)`;
    if (needle.speed) needle.speed.style.transform = `rotate(${needles.speed * (DIALS.speed.from - DIALS.speed.to)}deg)`;
    write('gear', text.gear, state.shifting > 0 ? '·' : state.gear < 0 ? 'R' : state.gear === 0 ? 'N' : String(state.gear));
    write('kmh', text.kmh, String(Math.round(state.kmh)));
    level('boost', arcs.boost, state.boost);
    level('charge', arcs.charge, state.charge);
    level('ring', ring, state.charge);
    face.rpm?.classList.toggle('is-high', state.rpm > red - 350 && state.gearbox !== 'automatic');
  }

  return { update, needles };
}
