import { calm } from '../../lib/motion.js';

// Opens Drive. Three.js, the car and the world are downloaded and built the first time
// someone opens it, or is about to.

export function startDrive(stage) {
  const status = stage.querySelector('.stage-status');
  const canvas = stage.querySelector('.drive-canvas');
  const openers = [...document.querySelectorAll('[data-drive]')];
  let loading = null;
  let game = null;
  let audio = null;
  let opener = openers[0];

  const progress = (share) => {
    if (!game) status.textContent = `${status.dataset.loading} ${Math.round(share * 100)}%`;
  };

  function load() {
    loading ??= import('./game.js')
      .then(({ createGame }) => createGame(stage, { onProgress: progress }))
      .then((ready) => {
        game = ready;
        status.textContent = '';
        stage.classList.add('is-ready');
        if (stage.open) game.start(audio);
      })
      .catch((error) => {
        console.error(error);
        loading = null; // so that the next tap tries again
        stage.classList.add('is-failed');
        status.textContent = status.dataset.failed;
      });
    return loading;
  }

  /** The still on the page grows into the drive, where the browser supports it. */
  function morph(change) {
    if (calm || !document.startViewTransition) return change();
    document.startViewTransition(change);
  }

  function open(from) {
    opener = from;
    morph(() => {
      stage.classList.remove('is-failed', 'is-touched');
      stage.showModal();
      document.documentElement.classList.add('is-locked');
      canvas.focus({ preventScroll: true }); // so the keys drive at once
      if (!game) progress(0);
      load();
      game?.start(audio);
    });
  }

  for (const button of openers) {
    button.hidden = false;
    button.addEventListener('click', () => {
      // Browsers only let a page make sound after a tap or click, so it is set up here.
      audio ??= makeAudio();
      audio?.resume();
      open(button);
    });
    if (!navigator.connection?.saveData) {
      button.addEventListener('pointerenter', load, { once: true });
      button.addEventListener('focus', load, { once: true });
    }
  }
  stage.addEventListener('click', ({ target }) => {
    if (target.closest('.stage-close')) morph(() => stage.close());
  });
  stage.addEventListener('close', () => {
    document.documentElement.classList.remove('is-locked');
    game?.stop();
    opener.focus({ preventScroll: true });
  });
}

function makeAudio() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  return Context ? new Context({ latencyHint: 'interactive' }) : null;
}
