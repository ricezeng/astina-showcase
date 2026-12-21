import { make } from './machines.js'; // the car's sounds (synth.js), the robot's and the battle's

// Makes the sounds away from the page, so that driving stays smooth meanwhile.
self.addEventListener('message', ({ data: { id, job } }) => {
  try {
    const made = make(job);
    self.postMessage({ id, ...made }, made.tracks.map((track) => track.buffer));
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
});
