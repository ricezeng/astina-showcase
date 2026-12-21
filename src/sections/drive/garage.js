// The panel where you choose the gearbox and fit mods. Your choices are kept for the next visit.

const KEEP = 'drive-garage';

/** onChange({ gearbox, mods }): mods is a list of the ids of those fitted. */
export function createGarage(root, { onChange }) {
  const panel = root.querySelector('.drive-garage');
  const button = root.querySelector('[data-tool="garage"]');
  const canvas = root.querySelector('.drive-canvas');
  const inputs = [...panel.querySelectorAll('input')];

  restore();

  function restore() {
    try {
      const kept = JSON.parse(localStorage.getItem(KEEP));
      if (!kept) return;
      for (const input of inputs) input.checked = input.type === 'radio' ? input.value === kept.gearbox : kept.mods.includes(input.value);
      if (!inputs.some((input) => input.type === 'radio' && input.checked)) inputs.find((input) => input.type === 'radio').checked = true;
    } catch {
      // Private windows may keep nothing.
    }
  }

  const choice = () => ({
    gearbox: inputs.find((input) => input.type === 'radio' && input.checked).value,
    mods: inputs.filter((input) => input.type === 'checkbox' && input.checked).map((input) => input.value),
  });

  function apply() {
    const chosen = choice();
    root.dataset.gearbox = chosen.gearbox;
    root.dataset.mods = chosen.mods.join(' ');
    onChange(chosen);
    try {
      localStorage.setItem(KEEP, JSON.stringify(chosen));
    } catch {
      // See above.
    }
  }

  function open(on = panel.hidden) {
    if (on === !panel.hidden) return;
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
    if (on) panel.querySelector('input:checked')?.focus({ preventScroll: true });
    else canvas.focus({ preventScroll: true });
  }

  panel.addEventListener('change', apply);
  // After a click or tap the arrow keys drive again. With the keyboard they keep choosing.
  let pointed = false;
  panel.addEventListener('pointerdown', () => (pointed = true));
  panel.addEventListener('keydown', () => (pointed = false));
  panel.addEventListener('click', (event) => {
    if (pointed && event.target.matches('input')) canvas.focus({ preventScroll: true });
  });
  button.addEventListener('click', () => open());
  root.addEventListener('cancel', (event) => {
    if (panel.hidden) return;
    event.preventDefault(); // Escape closes the panel first
    open(false);
  });

  return { open, apply, choice };
}
