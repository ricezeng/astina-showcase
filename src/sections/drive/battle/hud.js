import { Vector3 } from 'three';

// What the robot's pilot sees on the glass: where it aims, how much armour is left, how many
// machines have fallen, red at the edges when it is hit, which weapon is in hand, what the
// missiles are locked on to, how ready the nuke is, and white all over when it goes off. From the
// flying car, also where a bomb would come down.

export function createHud(root) {
  const hud = root.querySelector('.battle-hud');
  const mark = hud?.querySelector('.battle-mark');
  const bar = hud?.querySelector('.battle-bar');
  const count = hud?.querySelector('.battle-count b');
  const message = root.querySelector('.battle-message');
  const brackets = [...(hud?.querySelectorAll('.battle-lock') ?? [])];
  const pipper = hud?.querySelector('.battle-drop');
  const nuke = hud?.querySelector('.battle-nuke');
  const button = root.querySelector('[data-robot="weapon"]');
  const names = Object.fromEntries([...(hud?.querySelectorAll('[data-arm]') ?? [])].map((arm) => [arm.dataset.arm, arm.dataset.name]));
  const shown = { armour: -1, count: -1, hurt: -1, aiming: false, down: false, nuke: -1, ready: false, charge: -1, flash: -1, locks: [], drop: '' };
  const size = { width: 0, height: 0 };
  const seen = new Vector3();
  let hurt = 0;
  if (hud) new ResizeObserver(() => Object.assign(size, { width: hud.clientWidth, height: hud.clientHeight })).observe(hud);

  /**
   * armour: 0 to 1. destroyed: how many. aiming, down: true or false. arms: the weapons' state
   * (see arsenal.js), or null when they can't be used. marks: up to four places in the world that
   * the missiles are locked on to, or null. drop: where a bomb would come down, or null. camera:
   * to find them on the screen. flash: 0 to 1.
   */
  function update(seconds, { armour, destroyed, aiming, down, arms = null, marks = [], drop = null, camera = null, flash = 0 }) {
    if (!hud) return;
    hurt *= Math.exp(-seconds * 2.4);
    set('hurt', hurt < 0.01 ? 0 : Math.round(hurt * 100) / 100, hud);
    const left = Math.round(armour * 200) / 200;
    if (left !== shown.armour) bar.style.setProperty('--armour', (shown.armour = left));
    if (destroyed !== shown.count) count.textContent = shown.count = destroyed;
    if (aiming !== shown.aiming) hud.classList.toggle('is-aiming', (shown.aiming = aiming));
    if (down !== shown.down) {
      shown.down = down;
      message.textContent = down ? message.dataset.down : '';
    }
    set('flash', flash < 0.005 ? 0 : Math.round(flash * 100) / 100, hud);
    if (arms) {
      set('nuke', Math.floor(arms.nuke * 50) / 50, nuke);
      const ready = arms.nuke >= 1;
      if (ready !== shown.ready) nuke.classList.toggle('is-ready', (shown.ready = ready));
      set('charge', Math.round(arms.charge * 40) / 40, hud);
    }
    // The brackets round what the missiles are locked on to; one machine can have more than one.
    for (let i = 0; i < brackets.length; i++) {
      const at = camera && marks[i];
      let place = '';
      if (at) {
        seen.copy(at).project(camera);
        let twice = 0;
        for (let k = 0; k < i; k++) if (marks[k] === at || (marks[k] && marks[k].equals(at))) twice++;
        if (seen.z < 1) place = `${Math.round(((seen.x + 1) / 2) * size.width)}px ${Math.round(((1 - seen.y) / 2) * size.height)}px ${twice}`;
      }
      if (place === shown.locks[i]) continue;
      shown.locks[i] = place;
      const [x, y, more] = place.split(' ');
      brackets[i].hidden = !place;
      if (place) {
        brackets[i].style.translate = `${x} ${y}`;
        brackets[i].style.scale = 1 + Number(more) * 0.35;
      }
    }
    falls(drop, camera);
  }

  /** A ring where a bomb would come down, if that is on the screen. */
  function falls(at, camera) {
    let place = '';
    if (at && camera) {
      seen.copy(at).project(camera);
      if (seen.z < 1 && Math.abs(seen.x) < 1.1 && Math.abs(seen.y) < 1.1) place = `${Math.round(((seen.x + 1) / 2) * size.width)}px ${Math.round(((1 - seen.y) / 2) * size.height)}px`;
    }
    if (place === shown.drop || !pipper) return;
    shown.drop = place;
    pipper.hidden = !place;
    if (place) pipper.style.translate = place;
  }

  /** A custom property, set only when it has changed. */
  function set(name, value, element) {
    if (value === shown[name]) return;
    shown[name] = value;
    element.style.setProperty(`--${name}`, value);
  }

  /** A shot of the robot's hit something: a machine, or one that was destroyed by it. */
  function hit(destroyed = false) {
    mark?.animate([{ opacity: 1, scale: destroyed ? 1.5 : 1.2, color: destroyed ? '#ff6a3d' : '#fff' }, { opacity: 0, scale: 1, color: destroyed ? '#ff6a3d' : '#fff' }], { duration: destroyed ? 420 : 200, easing: 'ease-out' });
  }

  /** The robot or the car was hit, this hard: 0 to 1. */
  function hurtBy(strength) {
    hurt = Math.min(1, Math.max(hurt, strength) + strength * 0.3);
  }

  /** The weapon in hand: see arsenal.js. */
  function weapon(name) {
    if (!hud) return;
    hud.dataset.weapon = name;
    if (button) button.textContent = names[name] ?? name;
  }

  function reset(name) {
    hurt = 0;
    if (name) weapon(name);
    update(0, { armour: 1, destroyed: 0, aiming: false, down: false });
  }

  return { update, hit, hurt: hurtBy, weapon, reset };
}
