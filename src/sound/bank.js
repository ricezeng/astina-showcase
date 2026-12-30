// Has the sounds made in a worker, one after another in the order they are asked for, and hands
// them out. Without workers they are made here, with a short rest after each.

export function createBank() {
  const waiting = new Map(); // by number: { job, resolve, reject }
  const prepared = new Map();
  let count = 0;
  let worker = null;
  let queue = Promise.resolve();

  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data: { id, error, ...made } }) => {
      const asked = waiting.get(id);
      waiting.delete(id);
      if (error) asked?.reject(new Error(error));
      else asked?.resolve(made);
    });
    worker.addEventListener('error', giveUp);
  } catch {
    worker = null;
  }

  /** The worker didn't start: everything still open is made here instead. */
  function giveUp(event) {
    event.preventDefault?.();
    worker = null;
    for (const { job, resolve, reject } of waiting.values()) here(job).then(resolve, reject);
    waiting.clear();
  }

  function here(job) {
    const made = queue.then(async () => {
      const { make } = await import('./synth.js');
      const result = make(job);
      await new Promise((done) => setTimeout(done, 40));
      return result;
    });
    queue = made.catch(() => {});
    return made;
  }

  /** Starts on sounds that will be needed soon. Resolves once they are made, or have failed. */
  function prepare(jobs) {
    return Promise.allSettled(jobs.map((job) => {
      const made = begin(job); // whoever asks for it hears about it if it fails
      prepared.set(JSON.stringify(job), made);
      return made;
    }));
  }

  /** job: see make() in synth.js. Resolves to { tracks, rate, rpm }. */
  function make(job) {
    const key = JSON.stringify(job);
    const made = prepared.get(key) ?? begin(job);
    prepared.delete(key);
    return made;
  }

  function begin(job) {
    if (!worker) return here(job);
    return new Promise((resolve, reject) => {
      const id = count++;
      waiting.set(id, { job, resolve, reject });
      worker.postMessage({ id, job });
    });
  }

  return { make, prepare };
}
