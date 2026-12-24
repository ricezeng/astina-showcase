import { Vector3 } from 'three';
import { resampled } from './player.js';

// The robot's and the battle's sounds, on top of the car's (player.js): which play, when, how
// loud and from where. Sound is heard from the camera. From far off it comes late, as sound
// takes its time through the air: a blast 300 m away is seen almost a second before it is
// heard. It comes quieter, with fewer high notes, more of it as echo, and from the side of the
// screen it happened on. In the city, echoes come back from the walls.

const AIR = 343; // metres a second
const FIRST = ['latch', 'whir', 'hiss', 'slide', 'lock', 'stomp', 'wave']; // the change of shape, and the stomp after it
const THEN = ['rotary', 'missile', 'thump', 'beep', 'land', 'jump', 'clang', 'boom', 'dart', 'cannon', 'alarm', 'power', 'nuke', 'whoosh', 'gun'];
const LOOPS = { ruins: 'far', jets: 'robot', wheels: 'robot', motors: 'robot', fans: 'battle', spin: 'robot', charge: 'robot' };
// How loud each kind of blast is, the metres within which it is at full strength, and how fast it plays.
const BLASTS = {
  hornet: [0.9, 22, 1.25], strider: [1.25, 40, 0.8], shell: [0.75, 16, 1.35], down: [0.9, 14, 1.1], crawler: [0.85, 18, 1.3],
  gunship: [1.15, 40, 0.95], titan: [1.5, 70, 0.62], missile: [0.95, 20, 1.15], grenade: [1.05, 24, 1.02],
};
const REPAIR = 2.2; // seconds the robot is down for: see battle/index.js

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const vary = (spread) => 1 + spread * (2 * Math.random() - 1);
const turned = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** sound: from createSound(). bank: from createBank(). camera: where the sounds are heard from. */
export function createFightSound(sound, bank, camera) {
  const { context } = sound;
  // The city's echo, for everything out there that sends to it.
  const room = new GainNode(context, { gain: 0 });
  const walls = new ConvolverNode(context);
  room.connect(walls).connect(sound.output);
  // The car's exhaust echoes off the walls too.
  const exhaust = new GainNode(context, { gain: 0 });
  sound.ways.exhaust.input.connect(exhaust).connect(room);

  const ready = sound.load({ shots: FIRST }).then(() => sound.load({ shots: THEN, loops: LOOPS }));
  bank.make({ echo: 'city' }).then(({ tracks, rate }) => {
    const buffer = context.createBuffer(2, Math.floor(((tracks[0].length - 1) * context.sampleRate) / rate), context.sampleRate);
    tracks.forEach((track, i) => buffer.copyToChannel(resampled(track, rate, context.sampleRate), i));
    walls.buffer = buffer;
  }).catch((error) => console.warn('The echo of the city is missing.', error));

  let inCity = false;
  let heading = null; // the robot's, a moment ago: how fast it turns
  let aim = 0;

  // ---------------------------------------------------------------- from where
  const seen = new Vector3();
  /** How a sound from this spot reaches the camera. near: metres within which it is at full strength. */
  function from(at, near) {
    seen.set(at.x, at.y, at.z).applyMatrix4(camera.matrixWorldInverse);
    const far = Math.max(0.5, seen.length());
    return {
      far,
      gain: Math.min(1, near / far),
      delay: Math.min(1.5, far / AIR),
      low: 900 + 15000 * Math.exp(-far / 70), // the air takes the high notes first
      pan: clamp((seen.x / far) * 0.9, -0.85, 0.85),
      echo: (0.25 + 0.55 * smooth(10, 160, far)) * (inCity ? 1 : 0.3),
    };
  }
  const echoes = () => (inCity ? room : undefined); // undefined: the cliff's echo, in player.js

  /** A sound from a spot out in the world. */
  function hear(name, at, near, { gain = 1, rate = 1, way = 'battle', later = 0 } = {}) {
    const heard = from(at, near);
    sound.play(name, { gain: gain * heard.gain, rate, way, pan: heard.pan, low: heard.low, delay: heard.delay + later, echo: heard.echo, room: echoes() });
  }
  /** A sound of the robot's own. */
  const own = (name, { echo = 0.3, ...options } = {}) => sound.play(name, { way: 'robot', echo: inCity ? echo : echo * 0.4, room: echoes(), ...options });

  // ---------------------------------------------------------------- what happens
  /** The change of shape, spread over as long as it takes: catches, motors, panels and air, then the lock. */
  function change(shape, long) {
    const up = shape === 'robot';
    const sometime = (from, to) => long * (from + (to - from) * Math.random());
    const side = () => 0.6 * (Math.random() - 0.5);
    own('hiss', { gain: 0.55, rate: vary(0.08) });
    own('whir', { gain: 0.6, rate: (up ? 1 : 0.9) * vary(0.1), delay: 0.03 });
    const catches = Math.round(4 + 3 * long);
    for (let k = 0; k < catches; k++) own('latch', { gain: 0.45 + 0.4 * Math.random(), rate: vary(0.18), delay: long * (0.06 + (0.8 * (k + Math.random())) / catches), pan: side() });
    for (let k = Math.round(1 + 1.2 * long); k > 0; k--) own('whir', { gain: 0.4 + 0.3 * Math.random(), rate: vary(0.2), delay: sometime(0.15, 0.75), pan: side() });
    for (let k = Math.round(1 + long); k > 0; k--) own('slide', { gain: 0.5 + 0.3 * Math.random(), rate: vary(0.15), delay: sometime(0.1, 0.8), pan: side() });
    own('hiss', { gain: 0.45, rate: vary(0.1), delay: long * 0.88 });
    own('lock', { gain: 0.9, rate: up ? 1 : 1.1, delay: long * 0.94, echo: 0.4 });
  }

  /**
   * The car's wings. what: 'out' and 'in' as they slide, 'off' as it takes off, 'landing' and
   * 'climbing' as it is told to land or not, 'down' as its wheels touch the street.
   */
  function wings(what) {
    const side = () => 0.5 * (Math.random() - 0.5);
    if (what === 'out' || what === 'in') {
      const out = what === 'out';
      const long = out ? 1.1 : 0.75; // as in battle/wings.js
      own('latch', { gain: 0.6, rate: vary(0.1) });
      own('whir', { gain: 0.55, rate: (out ? 1.15 : 1.3) * vary(0.08), delay: 0.04 });
      for (let k = 0; k < 3; k++) own('slide', { gain: 0.45 + 0.25 * Math.random(), rate: 1.2 * vary(0.12), delay: long * (0.1 + 0.27 * k), pan: side() });
      own('lock', { gain: 0.7, rate: out ? 1.2 : 1.3, delay: long * 0.95, echo: 0.35 });
    } else if (what === 'off') {
      own('whoosh', { gain: 0.9, rate: 0.8, echo: 0.4 });
      own('jump', { gain: 0.8, rate: 0.85 });
    } else if (what === 'landing' || what === 'climbing') own('beep', { gain: 0.4, rate: what === 'landing' ? 0.8 : 1.1, echo: 0.05 });
    else if (what === 'down') {
      own('land', { gain: 0.55, rate: 1.2 * vary(0.05), echo: 0.4 });
      wings('in'); // and they fold away
    }
  }

  const on = {
    change,
    wings,
    /** A foot of the robot comes down. strength: 3 and more for the stomp that ends the coast. */
    step(at, strength) {
      if (strength >= 3) own('wave', { gain: 1, echo: 0.5 });
      hear('stomp', at, 9, { gain: Math.min(1, 0.3 + strength * 0.16), rate: vary(0.06) * (strength >= 3 ? 0.8 : 1), way: 'robot' });
    },
    land: (fast) => own('land', { gain: Math.min(1.2, 0.35 + fast / 18), rate: vary(0.05), echo: 0.45 }),
    jump: () => own('jump', { gain: 0.85, rate: vary(0.05) }),
    /** kind: 'gun', 'missile', 'grenade' or 'nuke'. side: 0 the left, 1 the right. spin: how fast the gun's barrels turn, 0 to 1. */
    shoot(kind, side, spin = 1) {
      const pan = side ? 0.22 : -0.22;
      if (kind === 'gun') own('rotary', { gain: 0.55 + 0.2 * spin, rate: (0.94 + 0.08 * spin) * vary(0.04), pan, echo: 0.45 });
      else if (kind === 'missile') own('missile', { gain: 0.8, rate: vary(0.06), pan: pan * 1.4, echo: 0.5 });
      else if (kind === 'grenade') own('thump', { gain: 0.9, rate: vary(0.05), pan, echo: 0.5 });
      else {
        own('thump', { gain: 1.1, rate: 0.72, pan, echo: 0.6 });
        own('missile', { gain: 0.9, rate: 0.68, pan, echo: 0.6, delay: 0.05 });
      }
    },
    /** kind: what blew up: a machine, 'shell', 'down' (the Astina itself), 'missile', 'grenade' or 'nuke'. */
    blast(kind, at) {
      if (kind === 'nuke') {
        hear('nuke', at, 700, { gain: 1.5 });
        return;
      }
      const [gain, near, rate] = BLASTS[kind] ?? BLASTS.shell;
      hear('boom', at, near, { gain, rate: rate * vary(0.05) });
      if (kind === 'strider' || kind === 'titan') hear('boom', at, near, { gain: gain * 0.8, rate: rate * 0.95, later: 0.4 }); // its second blast
    },
    /** A missile has locked on to something. */
    lock: () => own('beep', { gain: 0.45, rate: vary(0.01), echo: 0.05 }),
    /** Another weapon in hand. */
    switch() {
      own('latch', { gain: 0.6, rate: vary(0.1), echo: 0.2 });
      own('whir', { gain: 0.35, rate: 1.4 * vary(0.1), delay: 0.03, echo: 0.2 });
    },
    /** The nuke's shock wave gets here. strength: 0 to 1. */
    shock: (strength) => own('whoosh', { gain: 0.5 + 0.6 * strength, echo: 0.3 }),
    hurt: (damage) => own('clang', { gain: Math.min(1, 0.35 + damage / 12), rate: vary(0.08), echo: 0.2 }),
    down() {
      own('alarm', { gain: 0.75, echo: 0.15 });
      own('power', { gain: 0.65, delay: REPAIR - 0.95, echo: 0.15 }); // the joints lock as the repairs end
    },
    foeShot(kind, at) {
      if (kind === 'strider') hear('cannon', at, 30, { gain: 1, rate: vary(0.05) });
      else if (kind === 'titan') hear('cannon', at, 50, { gain: 1.2, rate: 0.72 * vary(0.05) });
      else if (kind === 'gunship') hear('dart', at, 22, { gain: 0.9, rate: 0.78 * vary(0.06) });
      else hear('dart', at, 14, { gain: 0.8, rate: vary(0.08) });
    },
    foeStep: (at, kind) => (kind === 'titan' ? hear('stomp', at, 45, { gain: 1.2, rate: 0.48 * vary(0.05) }) : hear('stomp', at, 14, { gain: 0.9, rate: 0.72 * vary(0.05) })),
    /** One of the robot's bolts hits a machine. */
    struck: (at) => hear('clang', at, 6, { gain: 0.55, rate: 1.5 * vary(0.1) }),
    /** The wave that takes the world back to the coast. (The one out to the city starts with the stomp.) */
    cross(to) {
      if (to === 'road') own('wave', { gain: 0.6, rate: 1.25, echo: 0.3 });
    },
  };

  // ---------------------------------------------------------------- all the time
  /** battle: from createBattle(), or null before it is made. */
  function update(seconds, battle) {
    inCity = battle?.place === 'battle';
    ease(room.gain, inCity ? 1 : 0, 1.2);
    ease(exhaust.gain, inCity ? 0.2 : 0, 1.2);
    sound.set('ruins', inCity ? 0.5 : 0, 1, 1.4);
    const robot = battle?.shape === 'robot' && battle.change >= 1 && !(battle.fight.down > 0);
    const plane = Boolean(battle?.flying);
    const body = battle?.pilot.body;
    if (!robot || !body) {
      for (const name of ['wheels', 'motors']) sound.set(name, 0, 1, 0.1); // the gun's spin and the charge are below
      // The car's jets, deeper than the robot's, and louder with the boost.
      const thrust = plane ? battle.wings.thrust : 0;
      sound.set('jets', Math.min(1.4, 0.55 * thrust + 0.15 * thrust * thrust), 0.62 + 0.22 * thrust, 0.08);
      heading = null;
    } else {
      const speed = Math.hypot(body.vx, body.vz);
      const jets = battle.pilot.jets;
      sound.set('jets', 1.1 * jets, 0.85 + 0.35 * jets, 0.05);
      sound.set('wheels', body.skating && body.grounded ? 0.7 * Math.min(1, speed / 14) : 0, 0.55 + speed / 40, 0.06);
      // The motors work harder the faster it runs, turns and raises its arms.
      const turning = heading === null ? 0 : Math.abs(turned(body.heading, heading)) / Math.max(seconds, 1e-3);
      const raising = Math.abs(battle.pilot.gait.aim - aim) / Math.max(seconds, 1e-3);
      heading = body.heading;
      aim = battle.pilot.gait.aim;
      const effort = clamp(0.5 * Math.min(1, speed / 9) * (body.grounded && !body.skating ? 1 : 0.3) + 0.25 * Math.min(1, turning / 3) + 0.5 * Math.min(1, raising / 3));
      sound.set('motors', 0.32 * effort, 0.8 + 0.5 * effort, 0.08);
    }
    // The gun's barrels as they turn, and the nuke as it charges.
    const arms = (robot || plane) && inCity ? battle.arsenal?.state : null;
    const spin = arms?.weapon === 'gun' ? arms.spin : 0;
    sound.set('spin', 0.45 * Math.min(1, spin * 3), 0.6 + 0.7 * spin, 0.05);
    sound.set('charge', arms?.charge > 0.2 ? 0.35 + 0.25 * arms.charge : 0, 0.55 + 1.1 * (arms?.charge ?? 0), 0.04); // not for a tap
    hum(battle);
  }

  /** The fans of the drones and gunships: louder the nearer they are, from the side most of them are on. */
  function hum(battle) {
    let power = 0;
    let side = 0;
    let fast = 0;
    if (inCity && battle.fight.live) {
      for (const foe of battle.foes.all) {
        const big = foe.kind === 'gunship';
        if ((foe.kind !== 'hornet' && !big) || !foe.live || foe.dead) continue;
        const heard = from(foe, big ? 32 : 12);
        const share = heard.gain * heard.gain * (big ? 1.6 : 1);
        power += share;
        side += share * heard.pan;
        fast += share * Math.hypot(foe.vx, foe.vy, foe.vz);
      }
    }
    sound.set('fans', 0.6 * Math.min(1, Math.sqrt(power)), 0.94 + (power ? fast / power : 0) / 60, 0.15);
    sound.steer('fans', power ? side / power : 0);
  }

  const orders = new WeakMap();
  /** As in player.js: settings move smoothly, and one that hardly changes is left alone. */
  function ease(param, value, time) {
    const last = orders.get(param);
    if (last !== undefined && Math.abs(last - value) <= 0.004 * Math.abs(last)) return;
    orders.set(param, value);
    param.setTargetAtTime(value, context.currentTime, time);
  }

  return { ...on, update, ready };
}
