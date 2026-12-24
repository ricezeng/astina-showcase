import { calm } from '../../lib/motion.js';

// Opens a 3D stage, outside the car or in the driver's seat, or round the engine, and its
// info cards. Three.js, the model and everything else in scene.js are downloaded the first
// time someone opens the stage or is about to.

export function startStage(stage) {
  const status = stage.querySelector('.stage-status');
  const canvas = stage.querySelector('.stage-canvas');
  const cards = [...stage.querySelectorAll('.stage-card')];
  const buttons = [...stage.querySelectorAll('.stage-parts button')];
  const openers = [...document.querySelectorAll(`[data-open][data-stage="${stage.dataset.stage}"]`)];
  let loading = null;
  let scene = null;
  let current = null;
  let opener = openers[0];
  const inside = () => stage.dataset.mode === 'inside';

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
        if (stage.open) scene.start(inside(), current);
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

  /** Outside the car or in the driver's seat. Each has its own parts, still and hint. */
  function setMode(mode) {
    stage.dataset.mode = mode;
    stage.classList.remove('is-touched');
    canvas.setAttribute('aria-label', mode === 'inside' ? stage.dataset.altInside : stage.dataset.altOutside);
  }

  function open(mode, index, from) {
    opener = from;
    morph(() => {
      stage.classList.remove('is-failed');
      setMode(mode);
      stage.showModal();
      document.documentElement.classList.add('is-locked');
      if (!scene) progress(0);
      load();
      scene?.start(mode === 'inside', null);
      select(index);
    });
  }

  /** Shows one card and goes to its part, or goes back with null. */
  function select(index, { move = true } = {}) {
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
    if (move) scene?.show(index);
  }

  /** Gets in or out of the car, or cuts the engine open or closes it up, without leaving the stage. */
  function go(mode) {
    select(null, { move: false });
    setMode(mode);
    Promise.resolve(scene?.go(mode === 'inside')).catch((error) => {
      console.error(error); // the engine's inside didn't load: back outside, and say so for a while
      setMode('outside');
      status.textContent = status.dataset.failed;
      setTimeout(() => status.textContent === status.dataset.failed && (status.textContent = ''), 5000);
    });
    stage.querySelector(`[data-go][data-for="${mode}"]`)?.focus({ preventScroll: true });
  }

  for (const button of openers) {
    button.hidden = false;
    button.addEventListener('click', () => open(button.dataset.open, button.dataset.part ? Number(button.dataset.part) : null, button));
    if (!navigator.connection?.saveData) {
      button.addEventListener('pointerenter', load, { once: true });
      button.addEventListener('focus', load, { once: true });
    }
  }
  stage.addEventListener('click', ({ target }) => {
    const part = target.closest('[data-part]');
    const way = target.closest('[data-go]');
    if (part) select(Number(part.dataset.part) === current ? null : Number(part.dataset.part));
    else if (way) go(way.dataset.go);
    else if (target.closest('.card-close')) select(null);
    else if (target.closest('.stage-close')) morph(() => stage.close());
  });
  // Taking the engine apart closes the card first, before the camera goes back to see all of it.
  stage.addEventListener('click', ({ target }) => target.closest('[data-engine="apart"]') && select(null, { move: false }), true);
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
