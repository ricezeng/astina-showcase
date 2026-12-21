// What the robot's pilot sees on the glass: where it aims, how much armour is left, how many
// machines have fallen, and red at the edges when it is hit.

export function createHud(root) {
  const hud = root.querySelector('.battle-hud');
  const mark = hud?.querySelector('.battle-mark');
  const bar = hud?.querySelector('.battle-bar');
  const count = hud?.querySelector('.battle-count b');
  const message = root.querySelector('.battle-message');
  const shown = { armour: -1, count: -1, hurt: -1, aiming: false, down: false };
  let hurt = 0;

  /** armour: 0 to 1. destroyed: how many. aiming, down: true or false. */
  function update(seconds, { armour, destroyed, aiming, down }) {
    if (!hud) return;
    hurt *= Math.exp(-seconds * 2.4);
    const red = hurt < 0.01 ? 0 : Math.round(hurt * 100) / 100;
    if (red !== shown.hurt) hud.style.setProperty('--hurt', (shown.hurt = red));
    const left = Math.round(armour * 200) / 200;
    if (left !== shown.armour) bar.style.setProperty('--armour', (shown.armour = left));
    if (destroyed !== shown.count) count.textContent = shown.count = destroyed;
    if (aiming !== shown.aiming) hud.classList.toggle('is-aiming', (shown.aiming = aiming));
    if (down !== shown.down) {
      shown.down = down;
      message.textContent = down ? message.dataset.down : '';
    }
  }

  /** A shot of the robot's hit something: a machine, or one that was destroyed by it. */
  function hit(destroyed = false) {
    mark?.animate([{ opacity: 1, scale: destroyed ? 1.5 : 1.2, color: destroyed ? '#ff6a3d' : '#fff' }, { opacity: 0, scale: 1, color: destroyed ? '#ff6a3d' : '#fff' }], { duration: destroyed ? 420 : 200, easing: 'ease-out' });
  }

  /** The robot or the car was hit, this hard: 0 to 1. */
  function hurtBy(strength) {
    hurt = Math.min(1, Math.max(hurt, strength) + strength * 0.3);
  }

  function reset() {
    hurt = 0;
    update(0, { armour: 1, destroyed: 0, aiming: false, down: false });
  }

  return { update, hit, hurt: hurtBy, reset };
}
