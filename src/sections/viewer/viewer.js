import { calm } from '../../lib/motion.js';
import { sweepWith } from '../../lib/sweep.js';

// Opens a 3D stage, outside the car or in the driver's seat, or round the engine, whole, cut open
// or taken apart, and its info cards. Taken apart, the list of the engine's parts by system shows
// any of them on its own. Three.js, the model and everything else in scene.js are downloaded the
// first time someone opens the stage or is about to.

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
  let lone = null; // the piece shown on its own
  let opener = openers[0];
  // The engine's parts by system, in the order of the list, and the bar under a part on its own
  const list = stage.querySelector('.apart-list');
  const listers = [...stage.querySelectorAll('[data-list]')];
  const chips = [...stage.querySelectorAll('.apart-chip')];
  const order = chips.map((chip) => chip.dataset.alone);
  const bar = stage.querySelector('.apart-steps[data-for="part"]');
  const inside = () => stage.dataset.mode === 'inside';

  // Until it is here, the drawing turns into the still as far as it has got
  const sweeps = [...stage.querySelectorAll('.stage-still')].map(sweepWith);
  const progress = (share) => {
    if (scene) return;
    status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`;
    for (const sweep of sweeps) sweep.to(share);
  };

  /** Loads the stills of the view that opens, then the other view's, for whoever steps in or out before the 3D is here. */
  async function loadStills(mode) {
    const pictures = [...stage.querySelectorAll('.stage-still > picture img, .has-drawing .drawing img')];
    const first = pictures.filter((picture) => picture.closest('.stage-poster').dataset.for === mode);
    await Promise.all(first.map((picture) => picture.decode().catch(() => {})));
    if (!navigator.connection?.saveData) for (const picture of pictures) picture.loading = 'eager';
  }

  function load() {
    loading ??= import('./scene.js')
      .then(({ createScene }) => createScene(stage, { onProgress: progress, onChoose: (chosen) => choose(chosen) }))
      .then((ready) => {
        scene = ready;
        status.textContent = '';
        for (const sweep of sweeps) sweep.done();
        stage.classList.add('is-ready');
        if (!stage.open) return;
        scene.start(inside(), current);
        if (stage.dataset.mode === 'gears') enter('gears');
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

  /** Outside the car or in the driver's seat, or the engine cut open, taken apart or one of its parts on its own. Each has its own parts, still and hint. */
  function setMode(mode) {
    stage.dataset.mode = mode;
    stage.classList.remove('is-touched');
    canvas.setAttribute('aria-label', { inside: stage.dataset.altInside, apart: stage.dataset.altApart, gears: stage.dataset.altGears }[mode] ?? stage.dataset.altOutside);
    if (mode !== 'part') lone = null;
  }

  function open(mode, index, from) {
    opener = from;
    morph(() => {
      stage.classList.remove('is-failed');
      setMode(mode);
      stage.showModal();
      document.documentElement.classList.add('is-locked');
      if (!scene) {
        progress(0);
        loadStills(mode);
      }
      load();
      scene?.start(mode === 'inside', null);
      select(index);
      if (mode === 'gears' && scene) enter(mode);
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

  /** Taken apart: shows the card of a piece and lights it up, or closes it with null. On its own, the piece only moves over for its card. */
  function choose(id, { focus = true } = {}) {
    if (id && current !== null) select(null, { move: false });
    if (id) showList(false, { quietly: true });
    piece = pieceCards.has(id) ? id : null;
    for (const [key, card] of pieceCards) card.hidden = key !== piece;
    if (current === null) stage.classList.toggle('has-card', piece !== null);
    for (const label of stage.querySelectorAll('.apart-label')) label.setAttribute('aria-pressed', String(label.dataset.piece === piece));
    const card = pieceCards.get(piece);
    if (card) {
      card.scrollTop = 0;
      if (focus) card.focus({ preventScroll: true });
    }
    if (lone) scene?.reframe();
    else scene?.choose(piece);
  }

  /** Opens or closes the list of parts by system. Open, the chosen part's card closes, and the part on its own is marked in the list. */
  function showList(open, { quietly = false } = {}) {
    if (!list || open === !list.hidden) return;
    if (open && piece) choose(null);
    list.hidden = !open;
    for (const button of listers) button.setAttribute('aria-expanded', String(open));
    if (open) {
      list.scrollTop = 0;
      const marked = chips.find((chip) => chip.dataset.alone === lone);
      (marked ?? list).focus({ preventScroll: true });
      marked?.scrollIntoView({ block: 'center', behavior: 'instant' });
    } else if (!quietly) stage.querySelector(`[data-list][data-for="${stage.dataset.mode}"]`)?.focus({ preventScroll: true });
  }

  /**
   * Shows a part on its own, with its card, to turn round and look at closely. The bar under it
   * names it and its system. Chosen from the list, its card takes the focus; with the arrows, the
   * arrow keeps it, or the other one does at the end of the list.
   */
  function alone(id, { from = null } = {}) {
    if (!order.includes(id)) return;
    select(null, { move: false });
    setMode('part');
    lone = id;
    const chip = chips[order.indexOf(id)];
    const system = chip.closest('.apart-system').querySelector('h4').textContent;
    canvas.setAttribute('aria-label', stage.dataset.altPart.replace('{part}', chip.textContent));
    bar.querySelector('.apart-count').textContent = system;
    bar.querySelector('.apart-title').textContent = chip.textContent;
    bar.querySelector('[data-alone-step="-1"]').disabled = id === order[0];
    bar.querySelector('[data-alone-step="1"]').disabled = id === order.at(-1);
    for (const other of chips) other.setAttribute('aria-current', String(other === chip));
    showList(false, { quietly: true });
    const stepping = from?.matches('[data-alone-step]');
    choose(id, { focus: !stepping }); // its card, before the camera works out how far back it has to be beside it
    if (stepping && from.disabled) bar.querySelector('[data-alone-step]:not(:disabled)')?.focus({ preventScroll: true });
    Promise.resolve(scene?.alone(id)).catch((error) => console.error(error));
  }

  /** Gets in or out of the car, or cuts the engine open, takes it apart or puts it back together, without leaving the stage. */
  function go(mode) {
    select(null, { move: false });
    choose(null);
    showList(false, { quietly: true });
    setMode(mode);
    enter(mode);
    stage.querySelector(`[data-go][data-for="${mode}"]`)?.focus({ preventScroll: true });
  }

  function enter(mode) {
    Promise.resolve(scene?.go(mode)).catch((error) => {
      console.error(error); // the engine's inside or its parts didn't load: back outside, and say so for a while
      setMode('outside');
      status.textContent = status.dataset.failed;
      setTimeout(() => status.textContent === status.dataset.failed && (status.textContent = ''), 5000);
    });
  }

  for (const button of openers) {
    button.hidden = false;
    button.addEventListener('click', () => button.dataset.shows ? open(button.dataset.shows, null, button) : open(button.dataset.open, button.dataset.part ? Number(button.dataset.part) : null, button));
    if (!navigator.connection?.saveData) {
      button.addEventListener('pointerenter', load, { once: true });
      button.addEventListener('focus', load, { once: true });
    }
  }
  stage.addEventListener('click', ({ target }) => {
    const part = target.closest('[data-part]');
    const label = target.closest('[data-piece]');
    const way = target.closest('[data-go]');
    const chosen = target.closest('[data-alone]');
    const step = target.closest('[data-alone-step]');
    if (part?.dataset.shows) go(part.dataset.shows);
    else if (part) select(Number(part.dataset.part) === current ? null : Number(part.dataset.part));
    else if (label) choose(label.dataset.piece === piece ? null : label.dataset.piece);
    else if (chosen) alone(chosen.dataset.alone, { from: chosen });
    else if (step) alone(order[order.indexOf(lone) + Number(step.dataset.aloneStep)], { from: step });
    else if (target.closest('[data-list]')) showList(list.hidden);
    else if (target.closest('.list-close')) showList(false);
    else if (way) go(way.dataset.go);
    else if (target.closest('.card-close')) (piece ? choose(null) : select(null));
    else if (target.closest('.stage-close')) morph(() => stage.close());
  });
  // Another step closes the card and the list first.
  stage.addEventListener('click', ({ target }) => {
    if (!target.closest('[data-step]')) return;
    if (piece) choose(null);
    showList(false, { quietly: true });
  }, true);
  // Escape closes the list or the card first, then leaves a part on its own, then closes the stage.
  // It is caught as a key: a browser may close a dialog at a second Escape in a row, cancelled or
  // not. A phone's back button still asks the dialog to close.
  stage.addEventListener('keydown', (event) => event.key === 'Escape' && !event.defaultPrevented && backOut() && event.preventDefault());
  stage.addEventListener('cancel', (event) => backOut() && event.preventDefault());
  /** Closes or leaves what is open over the stage, if anything is. True if it did. */
  function backOut() {
    const listed = list && !list.hidden;
    if (current === null && piece === null && !listed && !lone && stage.dataset.mode !== 'gears') return false;
    if (listed) showList(false);
    else if (piece) choose(null);
    else if (lone) go('apart');
    else if (stage.dataset.mode === 'gears') go('outside');
    else select(null);
    return true;
  }
  stage.addEventListener('close', () => {
    document.documentElement.classList.remove('is-locked');
    scene?.stop();
    lone = null;
    select(null);
    choose(null);
    showList(false, { quietly: true });
    opener.focus({ preventScroll: true });
  });
}
