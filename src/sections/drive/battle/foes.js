import { Euler, Group, MathUtils, Matrix4, Quaternion, Sphere, Vector3 } from 'three';
import { randomFrom } from '../../../three/random.js';
import { slowly } from '../../../lib/slowly.js';
import { FINISH, shading } from '../robot/kit.js';
import { reach } from '../robot/limbs.js';
import { createMachineMaterial } from '../robot/machine.js';
import { Poses, posed } from '../robot/pieces.js';
import { createSkeleton } from '../robot/skeleton.js';
import { EDGE } from './plan.js';
import {
  ANKLE, C, FAN, G, GUN, GUNSHIP_GUN, GUNSHIP_MUZZLE, H, HIPS, HORNET_MUZZLE, PODS, RIDE, ROTORS, STRIDE, STRIDE_PAIRS, STRIDER_MUZZLE, THIGH,
  buildCrawler, buildGunship, buildHornet, buildStrider,
} from './shapes.js';
import { angleTo } from './shoulder.js';

// The machines that hold the city: hornets, which fly in circles round whoever comes and shoot;
// striders, which walk on two legs with their knees bent back and fire their cannons in bursts;
// crawlers, which come in packs, quick and low, and blow themselves up when they get there;
// gunships, which hold off and fire rockets; and, once enough have fallen, a titan, a strider
// as tall as a house. Each is one mesh, whose parts move as stiff pieces (see shapes.js). They
// come from where they can't be seen, and more come as they fall.

const { clamp, lerp } = MathUtils;
const between = (low, high) => low + Math.random() * (high - low);
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * How many of each at once, on a computer and a phone, how much they take, how often another
 * comes, and how they fight. size: of their blast. body: how far round their middle a blast
 * reaches them. middle: how high their middle is. locks: how many missiles may lock on to one.
 * scale: of a strider.
 */
export const KINDS = {
  hornet: { most: 9, phone: 5, life: 30, every: 3, speed: 15, range: 85, damage: 4, bolt: 62, size: 0.42, body: 1.2, middle: 0, locks: 1 },
  strider: { most: 3, phone: 2, life: 220, every: 8, speed: 4.2, range: 80, damage: 6, bolt: 70, size: 1.15, body: 1.8, middle: 3.3, locks: 2, scale: 1 },
  crawler: { most: 10, phone: 6, life: 26, every: 7, speed: 12.5, range: 3.4, damage: 18, splash: 6.5, size: 0.4, body: 1, middle: 0.8, locks: 1 },
  gunship: { most: 2, phone: 1, life: 320, every: 18, speed: 13, range: 150, damage: 5, bolt: 75, size: 1.5, body: 2.8, middle: 0, locks: 3 },
  titan: { most: 1, phone: 1, life: 1700, every: 45, speed: 2.7, range: 150, damage: 9, bolt: 80, size: 2.4, body: 4.2, middle: 7.6, locks: 4, scale: 2.3 },
};
const COLOURS = { hornet: [3.4, 0.75, 0.32], strider: [3.6, 0.55, 0.28], shell: [3.2, 1.5, 0.4], gunship: [3.4, 0.9, 0.4], rocket: [3.6, 1.7, 0.5], titan: [4, 0.5, 0.25] };

// ---------------------------------------------------------------- what they look like
const PAINT = {
  hornet: { [FINISH.frame]: { color: '#3c3e41' }, [FINISH.armour]: { color: '#4b4139', wear: 0.6 }, [FINISH.accent]: { color: '#77706a', wear: 0.4 }, [FINISH.glow]: { color: '#ff4a22', glow: 7 } },
  strider: { [FINISH.frame]: { color: '#36393c' }, [FINISH.armour]: { color: '#3f3b37', wear: 0.65 }, [FINISH.accent]: { color: '#6b5d4c', wear: 0.5 }, [FINISH.glow]: { color: '#ff3d1c', glow: 7 } },
  crawler: { [FINISH.frame]: { color: '#3a3c3f' }, [FINISH.armour]: { color: '#4a3a2c', wear: 0.55 }, [FINISH.accent]: { color: '#8a6a24', wear: 0.45 }, [FINISH.glow]: { color: '#ff5a1a', glow: 8 } },
  gunship: { [FINISH.frame]: { color: '#34373a' }, [FINISH.armour]: { color: '#3c4043', wear: 0.5 }, [FINISH.accent]: { color: '#6e6a62', wear: 0.4 }, [FINISH.glow]: { color: '#ff3a1a', glow: 7 } },
  titan: { [FINISH.frame]: { color: '#2b2d30' }, [FINISH.armour]: { color: '#33302c', wear: 0.7 }, [FINISH.accent]: { color: '#5c4a36', wear: 0.5 }, [FINISH.glow]: { color: '#ff2810', glow: 9 } },
};
const turnZ = (angle) => new Matrix4().makeRotationZ(angle);

/** Where a crawler's parts are when it stands still: for the shading. */
function crawlerStill() {
  const list = [new Matrix4()];
  const thighs = HIPS.map(([x, y, z]) => new Matrix4().makeTranslation(x, y, z).multiply(turnZ(Math.sign(x) * 0.32)));
  const shins = thighs.map((thigh, leg) => thigh.clone().multiply(new Matrix4().makeTranslation(Math.sign(HIPS[leg][0]) * THIGH, 0, 0)).multiply(turnZ(Math.sign(HIPS[leg][0]) * -0.07)));
  return [...list, ...thighs, ...shins];
}
/** And a gunship's. */
function gunshipStill() {
  const fans = ROTORS.map((rotor) => new Matrix4().makeTranslation(rotor.x, rotor.y, rotor.z));
  return [new Matrix4(), ...fans, ...fans, new Matrix4().makeTranslation(GUNSHIP_GUN.x, GUNSHIP_GUN.y, GUNSHIP_GUN.z)];
}

// ---------------------------------------------------------------- all of them
/**
 * plan: the city. pictures: its surfaces. shots, blasts: see shots.js and blasts.js.
 * on: destroyed(kind, foe), fired(foe, from), stomp(foe, at), blew(foe, at, damage, splash),
 * crashed(foe). rest: see lib/slowly.js.
 */
export async function createFoes({ plan, pictures, phone = false, shots, blasts, on = {}, rest = async () => {} }) {
  const group = new Group();
  const textures = { skin: pictures.metal, relief: pictures.metalRelief };

  // Each kind is built once, and shaded where its parts are close together.
  const hornet = await slowly(buildHornet(), rest);
  const fans = [new Matrix4(), new Matrix4().makeTranslation(FAN.x, FAN.y, FAN.z), new Matrix4().makeTranslation(-FAN.x, FAN.y, FAN.z)];
  await slowly(shading(hornet, [fans[0], fans[1], fans[2], fans[1], fans[2], new Matrix4().makeTranslation(GUN.x, GUN.y, GUN.z)], [], 0.06), rest);
  const frame = createSkeleton(STRIDE, STRIDE_PAIRS);
  const strider = await slowly(buildStrider(frame.joints, randomFrom(311)), rest);
  await slowly(shading(strider, frame.list.map((joint) => joint.matrix), [], 0.09), rest);
  const crawler = await slowly(buildCrawler(), rest);
  await slowly(shading(crawler, crawlerStill(), [], 0.06), rest);
  const gunship = await slowly(buildGunship(), rest);
  await slowly(shading(gunship, gunshipStill(), [], 0.09), rest);

  const all = [];
  const pools = {};
  const kinds = [['hornet', hornet, H.count], ['strider', strider, frame.list.length], ['crawler', crawler, C.count], ['gunship', gunship, G.count], ['titan', strider, frame.list.length]];
  for (const [kind, geometry, parts] of kinds) {
    pools[kind] = KINDS[kind][phone ? 'phone' : 'most'];
    const scale = KINDS[kind].scale ?? 1;
    for (let i = 0; i < pools[kind]; i++) {
      const poses = new Poses(parts);
      const material = createMachineMaterial({ ...textures, palette: PAINT[kind] });
      const mesh = posed(geometry, material, poses);
      mesh.boundingSphere = new Sphere(new Vector3(), { hornet: 2.2, crawler: 2.4, gunship: 4.5 }[kind] ?? 4.5 * scale);
      mesh.frustumCulled = true;
      mesh.castShadow = true;
      mesh.visible = false;
      group.add(mesh);
      const foe = { kind, mesh, material, poses, scale, live: false, dead: false, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, seed: Math.random() * 100 };
      if (kind === 'strider' || kind === 'titan') {
        const skeleton = createSkeleton(STRIDE, STRIDE_PAIRS);
        foe.skeleton = skeleton;
        foe.legs = ['L', 'R'].map((side) => ({
          side: side === 'L' ? 1 : -1, upper: skeleton.joints[`hip.${side}`], lower: skeleton.joints[`shin.${side}`], end: skeleton.joints[`foot.${side}`],
          at: new Vector3(), from: new Vector3(), to: new Vector3(), t: 1, landed: 0, target: new Vector3(),
        }));
      }
      all.push(foe);
    }
  }

  const spheres = []; // what shots can hit: see shots.js
  const [spot, way, eye, aim, mate] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const [toward, aside, over, size] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const [world, matrix, back, part, joint] = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()];
  const [turn, level] = [new Quaternion(), new Quaternion()];
  const e = new Euler(0, 0, 0, 'YXZ');
  const ONE = new Vector3(1, 1, 1);
  const BEND = new Vector3(0, 0, -1); // their knees point back
  const waiting = { hornet: 2, strider: 5, crawler: 4, gunship: 8, titan: 10 };
  let time = 0;
  let destroyed = 0;

  // ---------------------------------------------------------------- coming and going
  /** A place out of sight of the player, between near and far from them, in the city. */
  function hideout(player, near, far, ahead = null) {
    let best = null;
    for (let tries = 0; tries < 8; tries++) {
      const angle = ahead === null ? Math.random() * Math.PI * 2 : ahead + between(-0.9, 0.9);
      const r = between(near, far);
      spot.set(player.x + Math.sin(angle) * r, 0, player.z + Math.cos(angle) * r);
      const out = Math.hypot(spot.x, spot.z);
      if (out > EDGE - 30) spot.multiplyScalar((EDGE - 30) / out);
      spot.y = plan.ground(spot.x, spot.z);
      plan.keepOut(spot, 2.2, 6);
      spot.y = plan.ground(spot.x, spot.z);
      if (Math.hypot(spot.x - player.x, spot.z - player.z) < near * 0.7 && tries < 7) continue; // pulled in from the edge of the map
      const seen = plan.sees(eye.set(spot.x, spot.y + 4, spot.z), player);
      if (!seen || ahead !== null) return spot;
      best ??= spot.clone();
    }
    return best ?? spot;
  }

  function arrive(foe, where) {
    const stats = KINDS[foe.kind];
    const s = foe.scale;
    Object.assign(foe, {
      live: true, dead: false, life: stats.life, x: where.x, y: where.y, z: where.z, vx: 0, vy: 0, vz: 0,
      heading: Math.random() * Math.PI * 2, sees: false, seeIn: Math.random() * 0.4, fireIn: between(1.5, 3), rocketIn: between(3, 5), burst: 0, bursts: 0,
      flash: 0, smoke: 0, ring: { hornet: between(17, 32), gunship: between(55, 80), titan: between(40, 60) }[foe.kind] ?? between(30, 46), high: between(5, 10), way: Math.random() < 0.5 ? -1 : 1,
      wander: 0, stuck: 0, moved: 0, look: 0, pitch: 0, roll: 0, spin: 0, wreck: 0, gone: 0, blowIn: 0, aimPitch: 0, aimYaw: 0,
      hold: 0, darting: true, bearing: null, stride: Math.random() * 6.28, detour: 0,
    });
    if (foe.kind === 'hornet') foe.y = Math.max(where.y, plan.floorAt(where.x, where.z, 1e4)) + between(22, 32);
    else if (foe.kind === 'gunship') Object.assign(foe, { y: Math.max(where.y, plan.floorAt(where.x, where.z, 1e4)) + between(30, 42), high: between(22, 34) });
    else if (foe.legs) {
      for (const leg of foe.legs) {
        leg.at.set(foe.x + Math.cos(foe.heading) * 0.95 * s * leg.side, foe.y, foe.z - Math.sin(foe.heading) * 0.95 * s * leg.side);
        leg.t = 1;
      }
    }
    foe.material.uniforms.power.value = 1;
    foe.material.uniforms.flash.value = 0;
    foe.mesh.visible = true;
  }

  /** The first of them, ahead of where the player looks, so that there is something to see. */
  function begin(player, yaw) {
    clear();
    let n = 0;
    for (const foe of all) {
      if (foe.kind === 'hornet' && n < 4) arrive(foe, hideout(player, 95, 140, yaw + (n++ - 1.5) * 0.35));
    }
    const walker = all.find((foe) => foe.kind === 'strider');
    if (walker) arrive(walker, hideout(player, 115, 145, yaw));
    Object.assign(waiting, { hornet: 4, strider: 9, crawler: 4, gunship: KINDS.gunship.every, titan: KINDS.titan.every });
  }

  /** How many of a kind may fight at once: more, the more of them have been destroyed. */
  function allowed(kind) {
    const most = {
      hornet: 4 + Math.floor(destroyed / 4),
      strider: 1 + Math.floor(destroyed / 7),
      crawler: 3 + Math.floor(destroyed / 3),
      gunship: destroyed >= 6 ? 1 + Math.floor(destroyed / 20) : 0,
      titan: destroyed >= 14 ? 1 : 0,
    }[kind];
    return Math.min(pools[kind], most);
  }

  /** More come, a while after one has gone, while there are fewer than there may be. Crawlers come in packs. */
  function reinforce(seconds, player) {
    for (const kind in KINDS) {
      let fighting = 0;
      for (const foe of all) if (foe.kind === kind && foe.live && !foe.dead) fighting++;
      const most = allowed(kind);
      if (fighting >= most) {
        waiting[kind] = Math.max(waiting[kind], KINDS[kind].every);
        continue;
      }
      waiting[kind] -= seconds;
      if (waiting[kind] > 0) continue;
      waiting[kind] = KINDS[kind].every * between(0.8, 1.3);
      const free = all.find((foe) => foe.kind === kind && !foe.live);
      if (!free) continue;
      const [near, far] = { hornet: [120, 210], crawler: [75, 125], gunship: [160, 230], titan: [150, 220] }[kind] ?? [110, 170];
      const where = hideout(player, near, far);
      arrive(free, where);
      for (let k = 1; kind === 'crawler' && k < 3 && fighting + k < most; k++) {
        const other = all.find((foe) => foe.kind === kind && !foe.live);
        if (!other) break;
        mate.set(free.x + between(-7, 7), free.y, free.z + between(-7, 7));
        plan.keepOut(mate, 1.2, 1.6);
        mate.y = plan.floorAt(mate.x, mate.z, free.y + 2);
        arrive(other, mate);
      }
    }
  }

  function clear() {
    for (const foe of all) {
      foe.live = false;
      foe.mesh.visible = false;
    }
    spheres.length = 0;
  }

  // ---------------------------------------------------------------- being hit
  /** damage at a place. Returns 'destroyed', 'hit' or null. */
  function hit(foe, damage) {
    if (!foe.live || foe.dead) return null;
    foe.life -= damage;
    foe.flash = Math.max(foe.flash, 0.2);
    foe.sees = true; // it knows where it came from
    foe.seeIn = 1;
    if (foe.life > 0) return 'hit';
    destroyed++;
    foe.dead = true;
    const s = foe.scale;
    if (foe.kind === 'hornet' || foe.kind === 'crawler') {
      blasts.explode(middle(foe, spot), KINDS[foe.kind].size);
      foe.live = false;
      foe.mesh.visible = false;
    } else if (foe.kind === 'gunship') {
      blasts.explode(middle(foe, spot), 0.8);
      foe.wreck = 0;
      foe.material.uniforms.power.value = 0.25;
    } else {
      blasts.explode(spot.set(foe.x, foe.y + 3.6 * s, foe.z), KINDS[foe.kind].size);
      foe.blowIn = 0.4 * Math.sqrt(s);
      foe.wreck = 0;
      foe.material.uniforms.power.value = 0;
    }
    on.destroyed?.(foe.kind, foe);
    return 'destroyed';
  }

  /** Where the middle of a machine is, in out. */
  const middle = (foe, out) => out.set(foe.x, foe.y + KINDS[foe.kind].middle, foe.z);

  // ---------------------------------------------------------------- once for each frame
  /** player: { x, y, z } of the middle of it, vx and vz, alive, and ram: whether it is the car going fast enough to run things down. */
  function update(seconds, player) {
    time += seconds;
    reinforce(seconds, player);
    spheres.length = 0;
    for (const foe of all) {
      if (!foe.live) continue;
      const far = Math.hypot(foe.x - player.x, foe.z - player.z);
      if (far > 330 && !foe.dead) {
        // Too far behind to matter: it comes again somewhere nearer.
        foe.live = false;
        foe.mesh.visible = false;
        continue;
      }
      foe.flash *= Math.exp(-seconds * 20);
      foe.material.uniforms.flash.value = foe.flash;
      if (foe.kind === 'hornet') fly(foe, seconds, player, far);
      else if (foe.kind === 'crawler') crawl(foe, seconds, player);
      else if (foe.kind === 'gunship') cruise(foe, seconds, player, far);
      else walk(foe, seconds, player, far);
      if (foe.live && !foe.dead) {
        // A damaged machine smokes.
        foe.smoke -= seconds;
        if (foe.life < KINDS[foe.kind].life * 0.4 && foe.smoke < 0) {
          foe.smoke = 0.12;
          const top = { hornet: 0.2, crawler: 0.5, gunship: 0.6 }[foe.kind] ?? 4.2 * foe.scale;
          blasts.smoke(spot.set(foe.x, foe.y + top, foe.z));
        }
      }
    }
  }

  function seeing(foe, seconds, player, far, high) {
    foe.seeIn -= seconds;
    if (foe.seeIn > 0) return foe.sees;
    foe.seeIn = between(0.3, 0.5);
    foe.sees = player.alive && far < KINDS[foe.kind].range * 1.4 && plan.sees(eye.set(foe.x, foe.y + high, foe.z), player);
    return foe.sees;
  }

  /**
   * A shot at where the player will be, if it goes on as it is going, more or less: miss is how far
   * off it may go, in metres, at the player. Not every shot hits something that stands still.
   */
  function shoot(foe, from, player, { speed, damage, colour, splash = 0, wide = 0.15, long = 2.6, miss = 1.5 }) {
    const flying = Math.hypot(player.x - from.x, player.y - from.y, player.z - from.z) / speed;
    aim.set(player.x + player.vx * flying * 0.6, player.y, player.z + player.vz * flying * 0.6);
    toward.subVectors(aim, from).normalize();
    aside.set(toward.z, 0, -toward.x).normalize();
    over.crossVectors(aside, toward);
    const [angle, off] = [Math.random() * Math.PI * 2, miss * Math.sqrt(Math.random())];
    aim.addScaledVector(aside, Math.cos(angle) * off).addScaledVector(over, Math.sin(angle) * off * 0.7).sub(from);
    shots.fire({ from, way: aim.normalize(), speed, side: 1, damage, splash, range: 260, long, wide, colour });
    on.fired?.(foe, from);
  }

  // ---------------------------------------------------------------- hornets
  function fly(foe, seconds, player, far) {
    const stats = KINDS.hornet;
    const sees = seeing(foe, seconds, player, far, 0);
    // Round the player, at its own distance and height: it holds a place for a while, firing, then
    // darts to another. Until it sees the player, it comes closer.
    const here = Math.atan2(foe.x - player.x, foe.z - player.z);
    foe.hold -= seconds;
    if (foe.bearing === null || (foe.hold <= 0 && !foe.darting)) {
      if (Math.random() < 0.3) foe.way = -foe.way;
      foe.bearing = here + foe.way * between(0.6, 1.3);
      foe.darting = true;
    }
    const bearing = sees ? foe.bearing : here + foe.way * 0.3;
    const ring = sees ? foe.ring : Math.min(foe.ring, 14);
    const [tx, tz] = [player.x + Math.sin(bearing) * ring, player.z + Math.cos(bearing) * ring];
    const ty = Math.max(player.y + foe.high, plan.floorAt(tx, tz, player.y + foe.high) + 3.5) + Math.sin(time * 1.7 + foe.seed) * 0.6;
    way.set(tx - foe.x, ty - foe.y, tz - foe.z);
    if (foe.darting && way.length() < 4) {
      foe.darting = false;
      foe.hold = between(2.2, 4.2);
    }
    const want = Math.min(foe.darting || !sees ? stats.speed : 6, way.length() * 0.8);
    way.normalize().multiplyScalar(want);
    hover(foe, seconds, 12, 2.6, 1.4);
    // It faces the player once it has seen them, and leans into its turns.
    const facing = sees ? Math.atan2(player.x - foe.x, player.z - foe.z) : Math.atan2(foe.vx, foe.vz);
    lean(foe, seconds, facing, 3, 0.035, 0.045, 2.6);
    foe.spin += seconds * 55;
    if (foe.dead) return;

    // The gun turns to the player.
    poseHornet(foe);
    spot.copy(GUN).applyMatrix4(world);
    foe.aimYaw = clamp(angleTo(foe.heading, Math.atan2(player.x - spot.x, player.z - spot.z)), -1.2, 1.2);
    foe.aimPitch = clamp(Math.atan2(player.y - spot.y, Math.hypot(player.x - spot.x, player.z - spot.z)) + foe.pitch, -1.2, 0.5);
    poseHornet(foe);
    foe.fireIn -= seconds;
    if (sees && far < stats.range && foe.fireIn < 0) {
      foe.fireIn = between(1.2, 2.1);
      shoot(foe, spot.copy(HORNET_MUZZLE).applyMatrix4(part), player, { speed: stats.bolt, damage: stats.damage, colour: COLOURS.hornet, miss: 1.3 + far * 0.045 });
    }
    spheres.push({ x: foe.x, y: foe.y, z: foe.z, r: 1.45, side: 1, what: foe }); // its fans' width, and a little: fair to a quick shot
  }

  /** Something that flies goes the way it wants (in way), over what is in its way. look: metres ahead; rate: how quickly it changes speed; clear: metres over the ground. */
  function hover(foe, seconds, look, rate, clear) {
    const fast = Math.hypot(foe.vx, foe.vy, foe.vz);
    if (fast > 1) {
      const free = plan.flight(foe.x, foe.y, foe.z, foe.vx / fast, foe.vy / fast, foe.vz / fast, look);
      if (free < look) {
        way.y += 14 * (1 - free / look);
        way.x *= 0.5;
        way.z *= 0.5;
      }
    }
    const share = 1 - Math.exp(-seconds * rate);
    foe.vx += (way.x - foe.vx) * share;
    foe.vy += (way.y - foe.vy) * share;
    foe.vz += (way.z - foe.vz) * share;
    foe.x += foe.vx * seconds;
    foe.y += foe.vy * seconds;
    foe.z += foe.vz * seconds;
    spot.set(foe.x, foe.y - 0.5, foe.z);
    if (plan.keepOut(spot, foe.kind === 'gunship' ? 3 : 1.3, 1.2)) [foe.x, foe.z] = [spot.x, spot.z];
    foe.y = Math.max(foe.y, plan.floorAt(foe.x, foe.z, foe.y) + clear);
  }

  /** It turns to face this way, and leans into its turns: forward with its speed ahead, sideways with its speed across. */
  function lean(foe, seconds, facing, turning, ahead, across, rate) {
    foe.heading += angleTo(foe.heading, facing) * (1 - Math.exp(-seconds * turning));
    const [s, c] = [Math.sin(foe.heading), Math.cos(foe.heading)];
    const share = 1 - Math.exp(-seconds * rate);
    foe.pitch += (clamp((s * foe.vx + c * foe.vz) * ahead, -0.5, 0.5) - foe.pitch) * share;
    foe.roll += (clamp(-(c * foe.vx - s * foe.vz) * across, -0.6, 0.6) - foe.roll) * share;
  }

  function poseHornet(foe) {
    world.compose(spot.set(foe.x, foe.y, foe.z), turn.setFromEuler(e.set(foe.pitch, foe.heading, foe.roll)), ONE);
    foe.poses.set(H.hull, world);
    for (const [ring, blades, x] of [[H.fanL, H.bladesL, FAN.x], [H.fanR, H.bladesR, -FAN.x]]) {
      matrix.compose(spot.set(x, FAN.y, FAN.z), turn.setFromEuler(e.set(-foe.pitch * 0.6, 0, 0)), ONE).premultiply(world);
      foe.poses.set(ring, matrix);
      part.makeRotationY(foe.spin * (x > 0 ? 1 : -1)).premultiply(matrix);
      foe.poses.set(blades, part);
    }
    part.compose(GUN, turn.setFromEuler(e.set(-foe.aimPitch, foe.aimYaw, 0)), ONE).premultiply(world);
    foe.poses.set(H.gun, part);
    foe.mesh.boundingSphere.center.set(foe.x, foe.y, foe.z);
  }

  // ---------------------------------------------------------------- gunships
  /** Far out and high up, round the player, turned to them: bursts from its gun, and rockets. Once destroyed, it comes down. */
  function cruise(foe, seconds, player, far) {
    const stats = KINDS.gunship;
    if (foe.dead) return crash(foe, seconds);
    const sees = seeing(foe, seconds, player, far, 0);
    const here = Math.atan2(foe.x - player.x, foe.z - player.z);
    foe.hold -= seconds;
    if (foe.bearing === null || foe.hold <= 0) {
      if (Math.random() < 0.25) foe.way = -foe.way;
      foe.bearing = here + foe.way * between(0.25, 0.6);
      foe.hold = between(3, 6);
    }
    const [tx, tz] = [player.x + Math.sin(foe.bearing) * foe.ring, player.z + Math.cos(foe.bearing) * foe.ring];
    const ty = Math.max(player.y + foe.high, plan.floorAt(tx, tz, 1e4) + 12) + Math.sin(time * 0.9 + foe.seed) * 1.2;
    way.set(tx - foe.x, ty - foe.y, tz - foe.z);
    const want = Math.min(stats.speed, way.length() * 0.5); // before it is made 1 long
    way.normalize().multiplyScalar(want);
    hover(foe, seconds, 22, 1.2, 4);
    lean(foe, seconds, sees ? Math.atan2(player.x - foe.x, player.z - foe.z) : Math.atan2(foe.vx, foe.vz), 1.4, 0.02, 0.03, 1.5);
    foe.spin += seconds * 40;
    poseGunship(foe);
    // The gun under its nose turns to the player.
    spot.copy(GUNSHIP_GUN).applyMatrix4(world);
    foe.aimYaw = clamp(angleTo(foe.heading, Math.atan2(player.x - spot.x, player.z - spot.z)), -1.3, 1.3);
    foe.aimPitch = clamp(Math.atan2(player.y - spot.y, Math.hypot(player.x - spot.x, player.z - spot.z)) + foe.pitch, -1.3, 0.3);
    poseGunship(foe);
    foe.fireIn -= seconds;
    if (sees && far < stats.range && foe.fireIn < 0) {
      if (foe.burst < 6) {
        shoot(foe, spot.copy(GUNSHIP_MUZZLE).applyMatrix4(part), player, { speed: stats.bolt, damage: stats.damage, colour: COLOURS.gunship, wide: 0.2, long: 3.4, miss: 1.4 + far * 0.03 });
        foe.burst++;
        foe.fireIn = 0.09;
      } else {
        foe.burst = 0;
        foe.fireIn = between(2.2, 3.4);
      }
    }
    foe.rocketIn -= seconds;
    if (sees && far < stats.range && foe.rocketIn < 0) {
      foe.rocketIn = between(4.5, 6.5);
      for (const pod of PODS) shoot(foe, spot.copy(pod).applyMatrix4(world), player, { speed: 44, damage: 13, splash: 6, colour: COLOURS.rocket, wide: 0.34, long: 2.4, miss: 2 + far * 0.03 });
    }
    const [s, c] = [Math.sin(foe.heading), Math.cos(foe.heading)];
    spheres.push({ x: foe.x, y: foe.y, z: foe.z, r: 2.4, side: 1, what: foe }, { x: foe.x + c * 2.6, y: foe.y, z: foe.z - s * 2.6, r: 1.1, side: 1, what: foe }, { x: foe.x - c * 2.6, y: foe.y, z: foe.z + s * 2.6, r: 1.1, side: 1, what: foe });
  }

  /** Down it comes, turning and trailing smoke, and blows up where it lands. */
  function crash(foe, seconds) {
    foe.wreck += seconds;
    foe.vy -= 15 * seconds;
    foe.x += foe.vx * seconds;
    foe.y += foe.vy * seconds;
    foe.z += foe.vz * seconds;
    foe.heading += seconds * 2.2;
    foe.roll += seconds * 0.5;
    foe.pitch += seconds * 0.25;
    foe.spin += seconds * 12;
    foe.smoke -= seconds;
    if (foe.smoke < 0) {
      foe.smoke = 0.05;
      blasts.smoke(spot.set(foe.x, foe.y + 0.5, foe.z));
      if (Math.random() < 0.4) blasts.spark(spot, 5);
    }
    poseGunship(foe);
    if (foe.y > plan.floorAt(foe.x, foe.z, foe.y + 2) + 1 && foe.wreck < 7) return;
    blasts.explode(spot.set(foe.x, foe.y + 0.5, foe.z), 1.6);
    blasts.burn(spot, 14, 1.4);
    foe.live = false;
    foe.mesh.visible = false;
    on.crashed?.(foe);
  }

  function poseGunship(foe) {
    world.compose(spot.set(foe.x, foe.y, foe.z), turn.setFromEuler(e.set(foe.pitch, foe.heading, foe.roll)), ONE);
    foe.poses.set(G.hull, world);
    for (let i = 0; i < 4; i++) {
      const rotor = ROTORS[i];
      matrix.compose(rotor, turn.setFromEuler(e.set(-foe.pitch * 0.8, 0, 0)), ONE).premultiply(world);
      foe.poses.set(G.fan + i, matrix);
      part.makeRotationY(foe.spin * (i % 2 ? -1 : 1)).premultiply(matrix);
      foe.poses.set(G.blades + i, part);
    }
    part.compose(GUNSHIP_GUN, turn.setFromEuler(e.set(-foe.aimPitch, foe.aimYaw, 0)), ONE).premultiply(world);
    foe.poses.set(G.gun, part);
    foe.mesh.boundingSphere.center.set(foe.x, foe.y, foe.z);
  }

  // ---------------------------------------------------------------- crawlers
  /** Straight for the player, round what is in the way. Close enough, it blows up; the car, going fast, runs it down. */
  function crawl(foe, seconds, player) {
    const stats = KINDS.crawler;
    const toward = Math.atan2(player.x - foe.x, player.z - foe.z);
    let go = toward;
    foe.wander -= seconds;
    if (foe.wander > 0) go = foe.detour;
    foe.stuck += seconds;
    if (foe.stuck > 1.2) {
      if (foe.moved < 2.5) {
        foe.detour = toward + (Math.random() < 0.5 ? -1.4 : 1.4);
        foe.wander = 1.4;
      }
      foe.stuck = 0;
      foe.moved = 0;
    }
    foe.heading += clamp(angleTo(foe.heading, go), -5 * seconds, 5 * seconds);
    const lined = Math.max(0, Math.cos(angleTo(foe.heading, go)));
    const speed = stats.speed * (player.alive ? 1 : 0.25) * lined;
    const share = 1 - Math.exp(-seconds * 4);
    foe.vx += (Math.sin(foe.heading) * speed - foe.vx) * share;
    foe.vz += (Math.cos(foe.heading) * speed - foe.vz) * share;
    const [x, z] = [foe.x, foe.z];
    spot.set(foe.x + foe.vx * seconds, foe.y, foe.z + foe.vz * seconds);
    plan.keepOut(spot, 0.95, 1.4);
    [foe.x, foe.z] = [spot.x, spot.z];
    const moved = Math.hypot(foe.x - x, foe.z - z);
    foe.moved += moved;
    foe.stride += moved * 2.6;
    const floor = plan.floorAt(foe.x, foe.z, foe.y + 1.2);
    foe.y += (floor - foe.y) * (floor > foe.y ? 1 - Math.exp(-seconds * 14) : 1 - Math.exp(-seconds * 6));
    poseCrawler(foe, moved / Math.max(seconds, 1e-3));
    const near = Math.hypot(player.x - foe.x, player.y - (foe.y + stats.middle), player.z - foe.z);
    if (player.alive && near < stats.range) {
      if (player.ram) hit(foe, 1e4);
      else blowUp(foe);
      return;
    }
    spheres.push({ x: foe.x, y: foe.y + stats.middle, z: foe.z, r: 1.05, side: 1, what: foe });
  }

  /** It gets there and goes off: no one to thank for that. */
  function blowUp(foe) {
    foe.live = false;
    foe.dead = true;
    foe.mesh.visible = false;
    middle(foe, spot);
    blasts.explode(spot, 0.55);
    on.blew?.(foe, spot, KINDS.crawler.damage, KINDS.crawler.splash);
  }

  /** Its legs in a trot, two at a time, the body bobbing. fast: m/s. */
  function poseCrawler(foe, fast) {
    const going = Math.min(1, fast / 4);
    const bob = Math.sin(foe.stride * 2) * 0.04 * going;
    world.compose(spot.set(foe.x, foe.y + RIDE + bob, foe.z), turn.setFromEuler(e.set(-0.04 * going, foe.heading, Math.sin(foe.stride) * 0.03 * going)), ONE);
    foe.poses.set(C.body, world);
    for (let leg = 0; leg < 4; leg++) {
      const [x, y, z] = HIPS[leg];
      const side = Math.sign(x);
      const phase = foe.stride + (leg === 0 || leg === 3 ? 0 : Math.PI);
      const swing = Math.sin(phase) * 0.38 * going;
      const raise = 0.32 + Math.max(0, Math.cos(phase)) * 0.4 * going;
      matrix.makeTranslation(x, y, z).multiply(part.makeRotationY(-side * swing)).multiply(joint.makeRotationZ(side * raise)).premultiply(world);
      foe.poses.set(C.thigh + leg, matrix);
      matrix.multiply(part.makeTranslation(side * THIGH, 0, 0)).multiply(joint.makeRotationZ(side * (0.25 - raise)));
      foe.poses.set(C.shin + leg, matrix);
    }
    foe.mesh.boundingSphere.center.set(foe.x, foe.y + RIDE, foe.z);
  }

  // ---------------------------------------------------------------- striders and titans
  function walk(foe, seconds, player, far) {
    const stats = KINDS[foe.kind];
    const s = foe.scale;
    if (foe.dead) return fall(foe, seconds);
    const sees = seeing(foe, seconds, player, far, 3.8 * s);
    const toward = Math.atan2(player.x - foe.x, player.z - foe.z);
    // Closer while it can't see them or is too far; back a little when too near; else to the side.
    let [go, speed] = [toward, stats.speed];
    if (sees && far < foe.ring + 6) {
      if (far < foe.ring - 12) [go, speed] = [toward + Math.PI, 1.6];
      else [go, speed] = [toward + foe.way * Math.PI * 0.5, 1.1];
    }
    foe.wander -= seconds;
    if (foe.wander > 0) [go, speed] = [foe.detour, stats.speed];
    if (foe.wander < -5 && Math.random() < seconds * 0.15) foe.way = -foe.way;
    // Stuck against a wall: round it for a while.
    foe.stuck += seconds;
    if (foe.stuck > 2) {
      if (foe.moved < 0.6 && speed > 2) {
        foe.detour = go + (Math.random() < 0.5 ? -1.3 : 1.3);
        foe.wander = 2.5;
      }
      foe.stuck = 0;
      foe.moved = 0;
    }
    const facing = speed > 1.5 ? go : toward;
    const turning = 1.2 / Math.sqrt(s);
    foe.heading += clamp(angleTo(foe.heading, facing), -turning * seconds, turning * seconds);
    const lined = Math.max(0, Math.cos(angleTo(foe.heading, go)));
    const share = 1 - Math.exp(-seconds * 2);
    foe.vx += (Math.sin(go) * speed * lined - foe.vx) * share;
    foe.vz += (Math.cos(go) * speed * lined - foe.vz) * share;
    const [x, z] = [foe.x, foe.z];
    spot.set(foe.x + foe.vx * seconds, foe.y, foe.z + foe.vz * seconds);
    plan.keepOut(spot, 1.7 * s, 4.4 * s);
    [foe.x, foe.z] = [spot.x, spot.z];
    foe.moved += Math.hypot(foe.x - x, foe.z - z);
    step(foe, seconds);
    // Its body and guns turn to the player.
    foe.look += (clamp(angleTo(foe.heading, toward), -1.4, 1.4) - foe.look) * (1 - Math.exp(-seconds * 3));
    foe.aimPitch += (clamp(Math.atan2(player.y - (foe.y + 3.5 * s), far), -0.5, 0.6) - foe.aimPitch) * (1 - Math.exp(-seconds * 3));
    poseStrider(foe, 0);

    foe.fireIn -= seconds;
    if (sees && far < stats.range && foe.fireIn < 0) {
      const heavy = foe.burst === 0 && foe.bursts % 3 === 2;
      const side = foe.burst % 2 ? 'R' : 'L';
      const gun = foe.skeleton.joints[`gun.${side}`];
      spot.set(STRIDER_MUZZLE.x * (side === 'L' ? 1 : -1), STRIDER_MUZZLE.y * (foe.burst % 4 < 2 ? 1 : -1), STRIDER_MUZZLE.z).applyMatrix4(gun.matrix).applyMatrix4(world);
      const titan = foe.kind === 'titan';
      if (heavy) {
        shoot(foe, spot, player, titan ? { speed: 36, damage: 24, splash: 8, colour: COLOURS.shell, wide: 0.6, long: 1.8, miss: 2 + far * 0.04 } : { speed: 34, damage: 14, splash: 4.5, colour: COLOURS.shell, wide: 0.38, long: 1.2, miss: 1.8 + far * 0.05 });
        foe.burst = 0;
        foe.bursts++;
        foe.fireIn = between(2.6, 3.6);
      } else {
        shoot(foe, spot, player, { speed: stats.bolt, damage: stats.damage, colour: COLOURS[foe.kind], wide: titan ? 0.28 : 0.17, long: titan ? 4.4 : 3.2, miss: 1.1 + far * 0.035 });
        foe.burst++;
        foe.fireIn = titan ? 0.1 : 0.14;
        if (foe.burst >= (titan ? 6 : 4)) {
          foe.burst = 0;
          foe.bursts++;
          foe.fireIn = between(2.2, 3.2);
        }
      }
    }
    spheres.push({ x: foe.x, y: foe.y + 3.75 * s, z: foe.z, r: 1.45 * s, side: 1, what: foe }, { x: foe.x, y: foe.y + 2.45 * s, z: foe.z, r: 0.95 * s, side: 1, what: foe });
  }

  /** Its feet: one steps while the other stands, when it has got too far from where it should be. */
  function step(foe, seconds) {
    const s = foe.scale;
    const [sin, cos] = [Math.sin(foe.heading), Math.cos(foe.heading)];
    const lift = 0.55 * s;
    let worst = null;
    let gap = 0;
    for (const leg of foe.legs) {
      leg.landed += seconds;
      if (leg.t < 1) {
        leg.t = Math.min(1, leg.t + seconds / (0.44 * Math.sqrt(s)));
        const u = smooth(leg.t);
        leg.at.lerpVectors(leg.from, leg.to, u);
        leg.at.y += Math.sin(Math.PI * leg.t) * lift;
        if (leg.t === 1) {
          leg.landed = 0;
          on.stomp?.(foe, leg.at);
        }
        continue;
      }
      // Where it should stand: beside the body, a little ahead of where it is going.
      leg.target.set(foe.x + cos * 0.95 * s * leg.side + foe.vx * 0.42, 0, foe.z - sin * 0.95 * s * leg.side + foe.vz * 0.42);
      const off = Math.hypot(leg.target.x - leg.at.x, leg.target.z - leg.at.z);
      if (off > gap) [gap, worst] = [off, leg];
    }
    const other = foe.legs.find((leg) => leg !== worst);
    if (worst && gap > 0.75 * s && other.t === 1 && other.landed > 0.12) {
      worst.from.copy(worst.at);
      worst.to.copy(worst.target);
      worst.to.x += foe.vx * 0.2;
      worst.to.z += foe.vz * 0.2;
      worst.to.y = plan.floorAt(worst.to.x, worst.to.z, foe.y + s);
      worst.t = 0;
    }
    const ground = (foe.legs[0].at.y + foe.legs[1].at.y - Math.max(...foe.legs.map((leg) => (leg.t < 1 ? Math.sin(Math.PI * leg.t) * lift : 0)))) * 0.5;
    foe.y += (ground - foe.y) * (1 - Math.exp(-seconds * 8));
  }

  /** After it is destroyed: a second blast, then it sinks to its knees and burns, and at last goes. */
  function fall(foe, seconds) {
    const s = foe.scale;
    foe.wreck += seconds;
    if (foe.blowIn > 0) {
      foe.blowIn -= seconds;
      if (foe.blowIn <= 0) {
        blasts.explode(spot.set(foe.x, foe.y + 1.8 * s, foe.z), 0.6 * s);
        blasts.burn(spot.set(foe.x, foe.y + 2.1 * s, foe.z), 26, 1.3 * s); // out of the top of its body, once it is down
      }
    }
    for (const leg of foe.legs) {
      if (leg.t < 1) {
        leg.t = 1;
        leg.at.y = plan.floorAt(leg.at.x, leg.at.z, foe.y + s);
      }
    }
    poseStrider(foe, smooth(Math.min(1, foe.wreck / (0.9 * Math.sqrt(s)))));
    if (foe.wreck > 26) {
      foe.gone += seconds;
      if (foe.gone > 3) {
        foe.live = false;
        foe.mesh.visible = false;
      }
    }
  }

  /** down: 0 standing, 1 a wreck on its knees. */
  function poseStrider(foe, down) {
    const { joints, list, update: settle } = foe.skeleton;
    const s = foe.scale;
    const sink = foe.gone * 0.6 * s;
    world.compose(spot.set(foe.x, foe.y - sink, foe.z), turn.setFromAxisAngle(eye.set(0, 1, 0), foe.heading), size.setScalar(s));
    back.copy(world).invert();
    const bob = foe.legs.some((leg) => leg.t < 1) ? Math.sin(Math.PI * Math.max(...foe.legs.map((leg) => (leg.t < 1 ? leg.t : 0)))) * 0.08 : 0;
    joints.pelvis.position.set(0, lerp(STRIDE.pelvis[2] - 0.12 - bob, 1.05, down), lerp(0, -0.35, down));
    joints.pelvis.turn.setFromEuler(e.set(lerp(0, 0.38, down), 0, lerp(Math.sin(time * 2.6 + foe.seed) * 0.02, 0.22 * foe.way, down)));
    joints.body.turn.setFromEuler(e.set(lerp(0, 0.3, down), foe.look * (1 - down), 0));
    for (const side of ['L', 'R']) joints[`gun.${side}`].turn.setFromEuler(e.set(lerp(-foe.aimPitch, 0.7, down), 0, 0));
    joints.pelvis.matrix.compose(joints.pelvis.position, joints.pelvis.turn, ONE);
    for (const leg of foe.legs) {
      spot.copy(leg.at).setY(leg.at.y + ANKLE * s - sink).applyMatrix4(back);
      reach(leg, spot, BEND, joints.pelvis.matrix);
      // The foot flat, or its toes down while it is in the air.
      matrix.compose(leg.upper.position, leg.upper.turn, ONE).premultiply(joints.pelvis.matrix);
      matrix.multiply(part.compose(leg.lower.position, leg.lower.turn, ONE));
      level.setFromEuler(e.set(leg.t < 1 ? Math.sin(Math.PI * leg.t) * 0.5 : 0, 0, 0));
      leg.end.turn.setFromRotationMatrix(part.extractRotation(matrix)).invert().multiply(level);
    }
    settle();
    for (const bone of list) foe.poses.set(bone.index, matrix.multiplyMatrices(world, bone.matrix));
    foe.mesh.boundingSphere.center.set(foe.x, foe.y + 2.4 * s, foe.z);
  }

  const pushed = { x: 0, z: 0 };
  /** Keeps something round out of the striders and titans: moves spot, and returns the way it was pushed, or null. */
  function push(spot, radius) {
    let moved = null;
    for (const foe of all) {
      if (!foe.live || !foe.legs || spot.y > foe.y + 4.4 * foe.scale) continue;
      const [dx, dz] = [spot.x - foe.x, spot.z - foe.z];
      const far = Math.hypot(dx, dz);
      const least = radius + 1.4 * foe.scale;
      if (far >= least || far < 1e-4) continue;
      spot.x = foe.x + (dx / far) * least;
      spot.z = foe.z + (dz / far) * least;
      moved = Object.assign(pushed, { x: dx / far, z: dz / far });
    }
    return moved;
  }

  return {
    group, all, spheres, update, hit, begin, clear, push, middle,
    get destroyed() { return destroyed; },
  };
}
