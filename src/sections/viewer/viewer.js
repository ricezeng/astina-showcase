import { calm } from '../../lib/motion.js';

// Opens a 3D stage, outside the car or in the driver's seat, or round the engine, whole, cut open
// or taken apart, and its info cards. Three.js, the model and everything else in scene.js are downloaded the first
// time someone opens the stage or is about to.

export function startStage(stage) {
  const status = stage.querySelector('.stage-status');
  const canvas = stage.querySelector('.stage-canvas');
  const cards = [...stage.querySelectorAll('.stage-card[data-card]')];
  const pieceCards = new Map([...stage.querySelectorAll('.stage-card[data-piece-card]')].map((card) => [card.dataset.pieceCard, card]));
  const buttons = [...stage.querySelectorAll('.stage-parts button')];
  const openers = [...document.querySelectorAll(`[data-open][data-stage="${stage.dataset.stage}"]`)];
  let loading = null;
  let scene = null;
  let current = null;
  let piece = null; // the piece of the engine taken apart whose card is open
  let opener = openers[0];
  const inside = () => stage.dataset.mode === 'inside';

  const progress = (share) => {
    if (!scene) status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`;
  };

  function load() {
    loading ??= import('./scene.js')
      .then(({ createScene }) => createScene(stage, { onProgress: progress, onChoose: (chosen) => choose(chosen) }))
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

  /** Outside the car or in the driver's seat, or the engine cut open or taken apart. Each has its own parts, still and hint. */
  function setMode(mode) {
    stage.dataset.mode = mode;
    stage.classList.remove('is-touched');
    canvas.setAttribute('aria-label', { inside: stage.dataset.altInside, apart: stage.dataset.altApart }[mode] ?? stage.dataset.altOutside);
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
    if (piece) choose(null);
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

  /** Taken apart: shows the card of a piece and lights it up, or closes it with null. */
  function choose(id) {
    if (id && current !== null) select(null, { move: false });
    piece = pieceCards.has(id) ? id : null;
    for (const [key, card] of pieceCards) card.hidden = key !== piece;
    if (current === null) stage.classList.toggle('has-card', piece !== null);
    for (const label of stage.querySelectorAll('.apart-label')) label.setAttribute('aria-pressed', String(label.dataset.piece === piece));
    const card = pieceCards.get(piece);
    if (card) {
      card.scrollTop = 0;
      card.focus({ preventScroll: true });
    }
    scene?.choose(piece);
  }

  /** Gets in or out of the car, or cuts the engine open, takes it apart or puts it back together, without leaving the stage. */
  function go(mode) {
    select(null, { move: false });
    choose(null);
    setMode(mode);
    Promise.resolve(scene?.go(mode)).catch((error) => {
      console.error(error); // the engine's inside or its parts didn't load: back outside, and say so for a while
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
    const label = target.closest('[data-piece]');
    const way = target.closest('[data-go]');
    if (part) select(Number(part.dataset.part) === current ? null : Number(part.dataset.part));
    else if (label) choose(label.dataset.piece === piece ? null : label.dataset.piece);
    else if (way) go(way.dataset.go);
    else if (target.closest('.card-close')) (piece ? choose(null) : select(null));
    else if (target.closest('.stage-close')) morph(() => stage.close());
  });
  // Another step closes the card first.
  stage.addEventListener('click', ({ target }) => target.closest('[data-step]') && piece && choose(null), true);
  // Escape closes the card first, then the stage.
  stage.addEventListener('cancel', (event) => {
    if (current === null && piece === null) return;
    event.preventDefault();
    if (piece) choose(null);
    else select(null);
  });
  stage.addEventListener('close', () => {
    document.documentElement.classList.remove('is-locked');
    scene?.stop();
    select(null);
    choose(null);
    opener.focus({ preventScroll: true });
  });
}
