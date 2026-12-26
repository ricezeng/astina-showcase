import { buildTile, tileSwell } from './tile.js';
import { grassIn, plantsIn } from './growth.js';
import { bakeSeabed } from './seabed.js';

// Builds the squares of the land and the plants on them, and the maps of the sea bed, away from
// the page, in one or two workers, so that driving stays smooth while the land round the car
// fills in. Where there are no workers, they are built on the page, one at a time between frames.

/** land: the page's own, for when there are no workers. */
export function createBuilder(land) {
  const workers = [];
  const count = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 2));
  try {
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('./tile-worker.js', import.meta.url), { type: 'module' });
      worker.busy = 0;
      worker.onmessage = ({ data }) => {
        worker.busy--;
        waiting.get(data.id)?.(data);
        waiting.delete(data.id);
      };
      worker.onerror = (error) => console.warn('A worker that builds the land failed.', error);
      workers.push(worker);
    }
  } catch (error) {
    console.warn('The land is built without workers.', error);
  }
  const waiting = new Map();
  let id = 0;
  let local = Promise.resolve();
  let near = null; // the near map of the sea bed, once it is made
  const page = {
    tile: ({ x0, z0, size }) => buildTile(land, x0, z0, size, near),
    plants: ({ cx, cz }) => plantsIn(land, cx, cz),
    grass: ({ cx, cz }) => grassIn(land, cx, cz),
    sea: ({ name }) => (name === 'near' ? (near ??= bakeSeabed(land, 'near')) : bakeSeabed(land, name)),
    swell: ({ x0, z0, size }) => ({ swell: tileSwell(x0, z0, size, near) }),
  };

  return {
    /** How many jobs are under way. */
    get busy() {
      return workers.length ? workers.reduce((sum, worker) => sum + worker.busy, 0) : waiting.size;
    },
    /** How many at a time make sense. */
    get room() {
      return Math.max(1, workers.length) * 2;
    },
    /**
     * job: { type: 'tile', x0, z0, size }, { type: 'plants' or 'grass', cx, cz }, { type: 'sea',
     * name } or, once the near map of the sea bed is shared, { type: 'swell', x0, z0, size } for a
     * square built before it. Resolves with what was built.
     */
    ask(job) {
      const message = { ...job, id: ++id };
      if (!workers.length) {
        waiting.set(message.id, true);
        local = local.then(() => new Promise((done) => setTimeout(done, 0))).then(() => {
          waiting.delete(message.id);
          return { ...page[job.type](job), id: message.id };
        });
        return local;
      }
      const worker = workers.reduce((a, b) => (b.busy < a.busy ? b : a));
      worker.busy++;
      return new Promise((done) => {
        waiting.set(message.id, done);
        worker.postMessage(message);
      });
    },
    /** The near map of the sea bed, as made by one worker, for every worker to build the swell into the squares from now on. */
    share(bed) {
      near = bed;
      for (const worker of workers) worker.postMessage({ type: 'seabed', bed: { ...bed } });
    },
    dispose() {
      for (const worker of workers) worker.terminate();
    },
  };
}
