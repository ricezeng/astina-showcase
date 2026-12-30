import { createBank } from '../../sound/bank.js';
import { createSound } from '../../sound/player.js';
import { CUES } from './shots.js';

// The sound of the film, for when it is played. What happens at one moment comes from the cues in shots.js.
// The rest follows the picture: the room, the flecks, the gate of light, and the engine, tyres and wind of the car.

const LOOPS = ['hum', 'glitter', 'charge', 'road', 'wind'];
const SHOTS = ['boom', 'strike', 'whoosh', 'relay', 'latch', 'thud'];
const FAST = 28; // metres a second: as loud as the road and the wind get

export function createFilmSound(context, { shots, starts }) {
  const bank = createBank();
  const first = bank.prepare([{ shot: 'boom' }, { loop: 'hum' }, { loop: 'glitter' }]);
  bank.prepare([{ shot: 'strike' }, { loop: 'charge' }, { shot: 'whoosh' }]); // in the order in which they are heard
  const sound = createSound(context, bank, { loops: LOOPS, shots: SHOTS });
  const cues = shots.flatMap(({ kind, seconds }, i) => (CUES[kind]?.(seconds) ?? []).map(([at, name, how]) => ({ at: starts[i] + at, name, how })));
  let last = 0; // the moment of the film heard up to now
  let strokes = 0; // how many times the engine has fired, slowed down

  /** Called with each picture, see onShow() in scene.js. */
  function update({ t, set, crank }, playing) {
    if (!playing) return;
    for (const { at, name, how } of cues) if (at > last && at <= t) sound.play(name, how);
    last = t;
    const fast = set.speed / FAST;
    sound.set('hum', 0.15 - 0.09 * Math.min(1, fast), 1, 0.5);
    sound.set('glitter', 0.42 * set.flecks * (set.gate ? 1 - 0.75 * set.gate.power : 1), 0.85 + 0.25 * set.gather, 0.15);
    sound.set('charge', 0.2 * (set.gate?.power ?? 0), 1, 0.06);
    sound.set('road', 0.4 * fast ** 1.3, 0.72 + 0.34 * fast);
    sound.set('wind', 0.42 * fast ** 2, 0.8 + 0.25 * fast);
    sound.update({ rpm: set.rpm, load: set.load, stalled: !set.rpm, loud: 1.4 * set.loud });
    const fired = Math.floor(crank / Math.PI);
    if (fired !== strokes && set.beats > 0.05) sound.play('thud', { gain: 0.75 * set.beats, pan: 0.1 });
    strokes = fired;
  }

  // first: resolves once the film can start with sound
  /** Goes on from another moment, without playing what lies in between. */
  function jump(t) {
    last = t;
  }

  return { update, jump, resume: sound.resume, pause: sound.pause, mute: sound.mute, first, ready: sound.ready };
}
