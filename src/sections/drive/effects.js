import { Group, Vector3 } from 'three';
import { createExhaust } from './exhaust.js';
import { createPuffs } from './puffs.js';
import { createTracks } from './tracks.js';

// What the car stirs up and leaves behind: tyre smoke, dust, black marks and fire.

const SMOKE = [0.74, 0.76, 0.79];
const DUST = [0.5, 0.41, 0.3];

export function createEffects(rig, state) {
  const group = new Group();
  const smoke = createPuffs(300);
  const tracks = createTracks(4);
  const exhaust = createExhaust(rig.body, rig.group);
  group.add(tracks.mesh, smoke.mesh);
  // Where the tyres touch the road, in the car.
  const wheels = ['wheelFL', 'wheelF', 'wheelRL', 'wheelR'].map((name) => {
    const { x, z } = rig.group.getObjectByName(name).position;
    return { contact: new Vector3(x, 0.015, z), front: z > 0, waiting: 0 };
  });
  const at = new Vector3();
  const speed = new Vector3();

  function update(seconds) {
    rig.group.updateWorldMatrix(true, false);
    const [sin, cos] = [Math.sin(state.heading), Math.cos(state.heading)];
    const [vx, vz] = [sin * state.vx + cos * state.vy, cos * state.vx - sin * state.vy];
    wheels.forEach((wheel, k) => {
      const slip = wheel.front ? state.slipFront : state.slipRear;
      rig.group.localToWorld(at.copy(wheel.contact).setY(wheel.contact.y + (state.travel?.[k] ?? 0)));
      const down = !state.loads || state.loads[k] > 0.01; // off the ground, it leaves nothing
      tracks.mark(k, at, !down || state.loose ? 0 : (slip - 0.18) * 1.3);
      const rolling = state.loose ? Math.min(1, Math.hypot(vx, vz) / 22) * 0.6 : 0;
      if (down) wheel.waiting += Math.max(slip > 0.25 ? slip * 34 : 0, rolling * 26) * seconds;
      while (wheel.waiting > 1) {
        wheel.waiting -= 1;
        // A spinning wheel throws it backwards, a sliding one drags it along.
        const back = wheel.front ? Math.min(5, Math.abs(state.wheelspin) * 0.35) : 0;
        speed.set(vx * 0.24 - sin * back + (Math.random() - 0.5) * 1.6, 0.35 + Math.random() * 0.8, vz * 0.24 - cos * back + (Math.random() - 0.5) * 1.6);
        at.x += (Math.random() - 0.5) * 0.2;
        at.z += (Math.random() - 0.5) * 0.2;
        if (state.loose) smoke.add({ at, speed, life: 0.9 + Math.random() * 0.7, size: 0.4, grow: 2.6, colour: DUST, solid: 0.34, lift: 0.1 });
        else smoke.add({ at, speed, life: 1.1 + Math.random() * 1.1, size: 0.42, grow: 2.3, colour: SMOKE, solid: 0.16 + 0.2 * slip, lift: 0.45 });
      }
    });
    smoke.update(seconds);
    for (const event of state.events) if (event.type === 'pop') exhaust.pop(event.strength, event.side);
    exhaust.update(seconds, state.burn);
  }

  function clear() {
    tracks.clear();
    for (const wheel of wheels) wheel.waiting = 0;
  }

  return { group, update, clear, fit: ({ twin }) => exhaust.fit(twin) };
}
