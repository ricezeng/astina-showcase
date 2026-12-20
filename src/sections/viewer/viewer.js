import { calm } from '../../lib/motion.js';

// Opens the 3D stage and its info cards. Three.js, the model and everything else in
// scene.js are downloaded the first time someone opens the stage or is about to.

export function startViewer(root) {
  const stage = root.querySelector('.viewer-stage');
  const status = stage.querySelector('.stage-status');
  const cards = [...stage.querySelectorAll('.stage-card')];
  const buttons = [...stage.querySelectorAll('.stage-parts button')];
  const openers = [...root.querySelectorAll('[data-open]')];
  const main = root.querySelector('.viewer-open');
  let loading = null;
  let scene = null;
  let current = null;
  let opener = main;

  const progress = (share) => {
    if (!scene) status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`;
  };

  function load() {
    loading ??= import('./scene.js')
      .then(({ createScene }) => createScene(stage, { onProgress: progress }))
      .then((ready) => {
        scene = ready;
        status.textContent = '';
        stage.classList.add('is-ready');
        if (stage.open) scene.start(current);
      })
      .catch((error) => {
        console.error(error);
        loading = null; // so that the next tap tries again
        stage.classList.add('is-failed');
        status.textContent = status.dataset.failed;
      });
    return loading;
  }

  /** The still on the page grows into the stage, where the browser supports it. */
  function morph(change) {
    if (calm || !document.startViewTransition) return change();
    document.startViewTransition(change);
  }

  function open(index, from) {
    opener = from;
    morph(() => {
      stage.classList.remove('is-failed');
      stage.showModal();
      document.documentElement.classList.add('is-locked');
      if (!scene) progress(0);
      load();
      scene?.start(null);
      select(index);
    });
  }

  /** Shows one card and flies to its part, or goes back to the whole car with null. */
  function select(index) {
    current = index;
    cards.forEach((card, i) => (card.hidden = i !== index));
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === index));
    stage.classList.toggle('has-card', index !== null);
    const card = cards[index];
    if (card) {
      card.scrollTop = 0;
      card.focus({ preventScroll: true });
      buttons[index].scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'instant' : 'smooth' });
    }
    scene?.show(index);
  }

  for (const button of openers) {
    button.hidden = false;
    button.addEventListener('click', () => open(button.dataset.open ? Number(button.dataset.open) : null, button));
    if (!navigator.connection?.saveData) {
      button.addEventListener('pointerenter', load, { once: true });
      button.addEventListener('focus', load, { once: true });
    }
  }
  stage.addEventListener('click', ({ target }) => {
    const part = target.closest('[data-part]');
    if (part) select(Number(part.dataset.part) === current ? null : Number(part.dataset.part));
    else if (target.closest('.card-close')) select(null);
    else if (target.closest('.stage-close')) morph(() => stage.close());
  });
  // Escape closes the card first, then the stage.
  stage.addEventListener('cancel', (event) => {
    if (current === null) return;
    event.preventDefault();
    select(null);
  });
  stage.addEventListener('close', () => {
    document.documentElement.classList.remove('is-locked');
    scene?.stop();
    select(null);
    opener.focus({ preventScroll: true });
  });
}
