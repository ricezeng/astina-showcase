import { make } from './synth.js';

// Makes the sounds away from the page, so that driving stays smooth meanwhile.
self.addEventListener('message', ({ data: { id, job } }) => {
  try {
    const made = make(job);
    self.postMessage({ id, ...made }, made.tracks.map((track) => track.buffer));
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
});
