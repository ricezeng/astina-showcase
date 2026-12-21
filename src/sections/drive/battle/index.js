import { HalfFloatType, MathUtils, Matrix4, PerspectiveCamera, PointLight, Quaternion, Scene, Vector3, WebGLRenderTarget } from 'three';
import { slowly } from '../../../lib/slowly.js';
import { lens } from '../cameras.js';
import { openGround } from '../ground.js';
import { createPuffs } from '../puffs.js';
import { createHero, smooth } from '../robot/hero.js';
import { takeApart } from '../robot/pieces.js';
import { createCity, loadSurfaces } from './city.js';
import { createHands } from './hands.js';
import { createPilot } from './pilot.js';
import { planning } from './plan.js';
import { angleTo, createShoulder } from './shoulder.js';
import { createWave } from './wave.js';

// The car stands up as a robot, the coast turns into a battlefield, and back again. This file
// says what happens when; how it looks and moves is up to the others. Downloaded and built only
// when someone is about to change.

const FIRST = 3.4; // seconds the change takes on the road, for all to see
const QUICK = 1.35; // and in the middle of a battle
const WAVE = 2.7; // seconds until the last of the old world is gone
const PULL = 13; // m/s²: how hard the car pulls up
const WHEEL = 0.288; // metres from the middle of a wheel to the road

/** How the battlefield is developed: see three/film.js. */
const FILM = { exposure: 1.2, glow: 0.12, corners: 0.35, grain: 1, pale: 0, lift: 0.3 };
const { lerp, clamp } = MathUtils;
const NOBODY = { x: 0, z: 0, fast: false, jump: false, aiming: false, aimYaw: 0, aimPitch: 0 };

/**
 * game: what game.js has made: renderer, film, camera, coast (its scene), world, rig, handling,
 * ground, road, cameras, effects, root and drive(seconds, input). files: the address of the
 * pictures. rest: see lib/slowly.js.
 */
export async function createBattle(game, { files, rest }) {
  const { renderer, film, camera, coast, world, rig, handling, ground, road, cameras, effects, root } = game;
  const { state } = handling;
  const phone = matchMedia('(pointer: coarse)').matches;

  // ---------------------------------------------------------------- everything is built
  const [pictures, plan] = await Promise.all([loadSurfaces(files, { phone }), slowly(planning(), rest)]);
  const apart = await rig.straight(() => takeApart(rig.group, { rest }));
  const hero = await createHero(rig.group, apart, { skin: pictures.metal, relief: pictures.metalRelief }, rest);
  const city = await createCity(renderer, plan, pictures, { phone, rest });
  const battle = new Scene();
  battle.add(city.group);
  Object.assign(battle, { fog: city.fog, environment: city.environment, environmentIntensity: city.strength });
  const robot = [...apart.meshes, hero.frame];
  for (const mesh of robot) mesh.visible = false;
  rig.group.add(...robot);
  const dust = createPuffs(phone ? 160 : 320);
  coast.add(dust.mesh);
  const wave = createWave(renderer);
  const other = new PerspectiveCamera(); // where the camera is in the world that is on its way out
  const scenes = { road: coast, battle };
  // A world that has to make do without the car keeps the same number of lights all the same, as
  // each other number of them would need its own programs on the graphics chip.
  const stand = new PointLight('#000000', 0, 1);
  battle.add(stand);

  const found = {};
  const open = openGround(plan);
  const coastal = { floorAt: (x, z) => road.at(x, z, found)?.y ?? world.land.height(x, z), keepOut: () => null };
  const pilot = createPilot(hero, coastal, { step, land, jump: () => blast(0.7) });
  const { body } = pilot;
  const shoulder = createShoulder(camera, lens);
  const hands = createHands(root, { onTurn: shoulder.turn, onUse: game.onUse, once: { KeyT: () => toggle(), KeyM: game.onMute } });

  const daylight = Object.fromEntries(Object.keys(FILM).map((name) => [name, film.look[name].value]));

  let place = 'road'; // or 'battle'
  let shape = 'car'; // or 'robot'
  let change = 0; // on the way from one (0) to the other (1)
  let stage = null; // what goes on by itself: called for each frame with the seconds, until it puts something else here
  let crossing = null; // the wave between the worlds
  let parting = null; // the view that the camera is on its way from
  let kept = 0; // where on the road the car was
  let leaving = false; // back to the road once the robot has landed
  let clock = 0;
  const [spot, way, speed, middle] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const [shift, back, was] = [new Matrix4(), new Matrix4(), new Matrix4()];
  const turned = new Quaternion();
  const steady = new Quaternion();

  // ---------------------------------------------------------------- the robot's body
  /** Moves the robot on and writes its pose. With change under 1 it is still partly folded up in the car. */
  function move(seconds, want, from = null) {
    pilot.update(seconds, want);
    const [sin, cos] = [Math.sin(body.heading), Math.cos(body.heading)];
    const lead = change < 1 ? -hero.foot[2] : 0; // it stands up over the car's back corners
    const share = from ? 1 - smooth(0, 0.6, change) : 0; // how far the car's own place still counts
    rig.group.position.set(body.x + sin * lead, body.y, body.z + cos * lead);
    if (share > 0) rig.group.position.y = lerp(body.y, from.y(rig.group.position), share);
    rig.group.rotation.set((from?.grade ?? 0) * share, body.heading, (from?.bank ?? 0) * share);
    const along = sin * body.vx + cos * body.vz;
    for (const piece of hero.pieces) if (piece.hub) piece.spin += ((body.skating || change < 1 ? along : 0) / WHEEL) * seconds;
    if (change < 1) {
      const own = smooth(0.5, 0.94, change); // from where the car's corners are to where the feet go
      for (const leg of hero.legs) {
        leg.target.set(lerp(hero.foot[0] * leg.way, leg.target.x, own), lerp(hero.foot[1], leg.target.y, own), lerp(0, leg.target.z, own));
        leg.level.slerpQuaternions(steady, turned.copy(leg.level), own);
      }
      hero.unfold(change);
    }
    hero.write(change, rig.body.matrix);
  }

  function show(car) {
    rig.show(car);
    for (const mesh of apart.meshes) mesh.visible = !car;
    hero.frame.visible = !car && change > 0.07;
  }

  /** The robot goes where it is told. */
  function walk(seconds) {
    const { ahead, right, fast, jump } = hands.update(seconds);
    const [sin, cos] = [Math.sin(shoulder.look.yaw), Math.cos(shoulder.look.yaw)];
    move(seconds, { x: sin * ahead - cos * right, z: cos * ahead + sin * right, fast, jump, aiming: false, aimYaw: shoulder.look.yaw, aimPitch: shoulder.look.pitch });
    shoulder.update(seconds, body, plan);
    ease(seconds, 0.8);
    if (leaving && body.grounded) leave();
  }

  // ---------------------------------------------------------------- one shape becomes the other
  /** The car pulls up, hard, with whoever drives it still steering. */
  function pullUp(seconds, input) {
    const fast = Math.hypot(state.vx, state.vy);
    const left = Math.max(0, fast - PULL * seconds) / (fast || 1);
    state.vx *= left;
    state.vy *= left;
    game.drive(seconds, { ...input, throttle: 0, brake: fast > 1 ? 1 : 0, clutch: true, boost: false, handbrake: false });
    if (fast < 0.6) standUp(FIRST);
  }

  /** The car becomes the robot in this many seconds. It keeps its speed. */
  function standUp(long) {
    const { position, rotation } = rig.group;
    const [sin, cos] = [Math.sin(state.heading), Math.cos(state.heading)];
    const from = { grade: rotation.x, bank: rotation.z, y: ({ x, z }) => pilot.world.floorAt(x, z, body.y) };
    const [x, z] = [position.x + sin * hero.foot[2], position.z + cos * hero.foot[2]];
    Object.assign(body, { x, z, y: pilot.world.floorAt(x, z, position.y), heading: state.heading, vx: sin * state.vx + cos * state.vy, vz: cos * state.vx - sin * state.vy, vy: 0, grounded: true, aiming: 0, aimYaw: state.heading, aimPitch: 0 });
    pilot.gait.settle();
    for (const piece of hero.pieces) piece.spin = 0;
    shape = 'robot';
    root.dataset.shape = 'robot';
    game.onShape?.(shape);
    middle.copy(position);
    const slowly = long === FIRST;
    if (slowly) shoulder.notice(middle, body.heading);
    else {
      shoulder.settle(body);
      shoulder.look.yaw = cameras.view.yaw;
      depart();
    }
    const side = slowly ? freeSide() : 1;
    let t = 0;
    let steam = 0;
    show(false);
    stage = (seconds) => {
      t = Math.min(1, t + seconds / long);
      change = t;
      move(seconds, rolling(seconds, 0.4), from);
      hero.frame.visible = change > 0.07;
      steam += seconds * (t < 0.7 ? 34 : 0);
      for (; steam > 1; steam--) hiss();
      if (slowly) {
        middle.lerp(spot.set(body.x, body.y, body.z), 1 - Math.exp(-seconds * 1.6));
        shoulder.circle(seconds, middle, body.heading, smooth(0, 0.62, t), { angle: side * 0.62, away: 8.4, high: 1.15, look: 2.55, fov: portrait(46, 62) }, pilot.world.floorAt);
      } else {
        shoulder.update(seconds, body, plan);
        ease(seconds, QUICK);
      }
      if (t < 1) return;
      pilot.gait.press(2.6);
      shoulder.knock(0.4);
      puff(spot.set(body.x, body.y, body.z), 0.8);
      stage = null;
      if (slowly) stamp(side);
      else hands.listen(true);
    };
  }

  /** The robot lifts a foot and brings it down, and that is the end of the coast. */
  function stamp(side) {
    let t = 0;
    let up = false;
    shoulder.next();
    stage = (seconds) => {
      t += seconds;
      if (!up && t > 0.75) {
        up = true;
        pilot.gait.stomp();
      }
      move(seconds, NOBODY);
      middle.lerp(spot.set(body.x, body.y, body.z), 1 - Math.exp(-seconds * 6));
      if (stage) shoulder.circle(seconds, middle, body.heading, smooth(0.15, 1.42, t), { angle: side * Math.PI, away: 9.2, high: 4.9, look: 4.1, fov: lens(camera.aspect) + 5 }, pilot.world.floorAt);
    };
  }

  /** The robot becomes the car again, while it keeps its speed. then: what comes after. */
  function foldUp(then = null) {
    hands.listen(false);
    depart();
    let t = 1;
    const from = { grade: 0, bank: 0, y: ({ x, z }) => plan.ground(x, z) };
    cameras.view.yaw = shoulder.look.yaw;
    cameras.view.height = body.y;
    stage = (seconds) => {
      t = Math.max(0, t - seconds / QUICK);
      change = t;
      move(seconds, rolling(seconds, 0.7), from);
      makeRoom(seconds);
      hero.frame.visible = change > 0.07;
      // The camera is where it is behind the car, which stands where the robot lies down.
      const [sin, cos] = [Math.sin(body.heading), Math.cos(body.heading)];
      const { x, z } = rig.group.position;
      handling.roll({ x, z, heading: body.heading }, Math.max(0, sin * body.vx + cos * body.vz));
      Object.assign(from, { grade: -Math.atan(state.grade), bank: Math.atan(state.bank) });
      cameras.update(seconds);
      ease(seconds, QUICK);
      if (t > 0) return;
      shape = 'car';
      root.dataset.shape = 'car';
      show(true);
      rig.settle();
      game.onShape?.(shape);
      stage = null;
      then?.();
    };
  }

  /** What the robot wants while it changes: to go on as it did, losing this much of its speed each second. */
  function rolling(seconds, loss) {
    const fast = Math.hypot(body.vx, body.vz);
    if (fast < 0.5) return NOBODY;
    return { ...NOBODY, x: body.vx / fast, z: body.vz / fast, fast: fast > 4, top: fast * Math.exp(-seconds * loss), aimYaw: body.heading };
  }

  /** The car is longer than the robot is wide, so walls have to be further away. */
  function makeRoom(seconds) {
    const { x, z } = rig.group.position;
    const share = 1 - Math.exp(-seconds * 9);
    for (const end of [1.25, -1.25]) {
      const [ex, ez] = [x + Math.sin(body.heading) * end, z + Math.cos(body.heading) * end];
      spot.set(ex, body.y - 0.9, ez);
      if (!plan.keepOut(spot, 1.05, 1.4)) continue;
      body.x += (spot.x - ex) * share;
      body.z += (spot.z - ez) * share;
    }
  }

  /** On which side of the car the camera has more room: 1 is the car's left. */
  function freeSide() {
    const { x, y, z } = rig.group.position;
    const high = [1, -1].map((side) => Math.max(...[0.62, 1.4, 2.2].map((angle) => pilot.world.floorAt(x + Math.sin(state.heading + angle * side) * 8.4, z + Math.cos(state.heading + angle * side) * 8.4, y))));
    return high[0] <= high[1] + 0.3 ? 1 : -1;
  }
  const portrait = (wide, tall) => (camera.aspect < 0.8 ? tall : wide);

  // ---------------------------------------------------------------- the camera changes hands
  /** From here on the camera eases from where it is now to where it should be. */
  function depart() {
    const { x, y, z } = rig.group.position;
    parting = { place: camera.position.clone().sub(spot.set(x, y, z)), turn: camera.quaternion.clone(), fov: camera.fov, left: 1 };
  }
  function ease(seconds, long) {
    if (!parting) return;
    parting.left -= seconds / long;
    if (parting.left <= 0) {
      parting = null;
      return;
    }
    const share = smooth(0, 1, parting.left);
    camera.position.lerp(spot.copy(parting.place).add(rig.group.position), share);
    camera.quaternion.slerp(parting.turn, share);
    camera.fov = lerp(camera.fov, parting.fov, share);
    camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- one world becomes the other
  const standing = ({ x, y, z, heading }, out) => out.makeRotationY(heading).setPosition(x, y, z);

  /** The wave starts where the robot or the car is. Whatever is in its way is another world from then on. */
  function cross(to) {
    const now = shape === 'robot' ? body : state;
    const old = new Vector3(now.x, now.y, now.z);
    standing(now, was).invert();
    const heading = now.heading;
    if (to === 'battle') {
      kept = state.s;
      const { start } = plan;
      pilot.world = plan;
      ground.use(open);
      cameras.use({ land: plan.ground, flight: plan.flight });
      pilot.move(start.x, plan.floorAt(start.x, start.z), start.z, start.heading);
      handling.roll({ x: start.x, z: start.z, heading: start.heading }, 0);
    } else {
      ground.use(road);
      cameras.use({ land: world.land.height });
      road.start(kept, found);
      handling.roll({ x: found.x, z: found.z, heading: found.heading, s: found.s, d: found.d, kind: found.kind }, Math.max(0, state.vx));
      pilot.world = coastal;
      rig.settle();
      cameras.view.height += state.y - old.y;
    }
    const next = shape === 'robot' ? body : state;
    standing(next, shift).multiply(was); // from the old world to the new one
    back.copy(shift).invert();
    camera.applyMatrix4(shift);
    const turn = angleTo(heading, next.heading);
    shoulder.look.yaw += turn;
    cameras.view.yaw += turn;
    if (parting) {
      parting.place.applyAxisAngle(camera.up.set(0, 1, 0), turn);
      parting.turn.premultiply(turned.setFromAxisAngle(camera.up, turn));
    }
    rig.group.position.set(next.x, next.y, next.z);
    crossing = { t: 0, to, before: { scene: scenes[place], camera: other, middle: old }, after: { scene: scenes[to], camera, middle: new Vector3(next.x, next.y, next.z) } };
    place = to;
    scenes[to].add(rig.group, rig.glows, effects.group, dust.mesh);
    scenes[crossing.before.scene === coast ? 'road' : 'battle'].add(stand);
    effects.clear();
    root.dataset.place = to;
    game.onPlace?.(to);
  }

  function spread(seconds) {
    crossing.t += seconds;
    const { t, to, after } = crossing;
    crossing.reach = 2.4 * Math.exp(t * 2.5);
    city.rise(after.middle.x, after.middle.z, to === 'battle' ? crossing.reach + 25 : 1e5);
    look(to === 'battle' ? smooth(0.1, 0.8, t / WAVE) : 1 - smooth(0.1, 0.8, t / WAVE));
    if (t < WAVE) return;
    crossing = null;
    city.rise(0, 0, 1e5);
    look(to === 'battle' ? 1 : 0);
    wave.dispose();
  }

  /** The film's settings between the coast (0) and the battlefield (1). */
  function look(share) {
    for (const name in FILM) film.look[name].value = lerp(daylight[name], FILM[name], share);
  }

  // ---------------------------------------------------------------- dust and sparks
  const DUST = { road: [0.55, 0.5, 0.44], battle: [0.17, 0.12, 0.09] };
  const any = (most) => (Math.random() - 0.5) * 2 * most;

  /** A foot comes down. */
  function step(at, strength) {
    if (change < 1) return;
    puff(at, Math.min(1, strength * 0.5));
    shoulder.knock(Math.min(1, 0.1 + strength * 0.13));
    game.onStep?.(at, strength);
    if (strength < 3) return;
    ring(at);
    shoulder.knock(1);
    // The stomp that ends the coast.
    if (place === 'road') {
      cross('battle');
      stage = null;
      depart();
      hands.listen(true);
    }
  }
  function land(fast) {
    puff(spot.set(body.x, body.y, body.z), Math.min(1.4, fast / 9));
    shoulder.knock(Math.min(0.9, fast / 26));
    game.onLand?.(fast);
  }
  function puff(at, strength) {
    way.copy(at);
    for (let i = 0; i < 3 + strength * 8; i++) {
      const angle = Math.random() * 6.28;
      const out = 1 + Math.random() * 3 * strength;
      speed.set(Math.cos(angle) * out, 0.3 + Math.random() * strength, Math.sin(angle) * out);
      dust.add({ at: spot.set(way.x + any(0.4), way.y + 0.1, way.z + any(0.4)), speed, life: 0.8 + Math.random(), size: 0.7, grow: 1.6, colour: DUST[place], solid: 0.1 + 0.2 * strength, drag: 2.2, lift: 0.2 });
    }
  }
  function ring(at) {
    way.copy(at);
    for (let i = 0; i < 46; i++) {
      const angle = (i / 46) * 6.28 + any(0.06);
      const out = 13 + any(4);
      speed.set(Math.cos(angle) * out, 0.8 + Math.random() * 1.6, Math.sin(angle) * out);
      dust.add({ at: spot.set(way.x + speed.x * 0.07, way.y + 0.15, way.z + speed.z * 0.07), speed, life: 1 + Math.random() * 0.9, size: 1.1, grow: 1.5, colour: DUST[place], solid: 0.4, drag: 2.4, lift: 0.4 });
    }
    for (let i = 0; i < 40; i++) spark(way, 9);
  }
  function spark(at, fast) {
    const angle = Math.random() * 6.28;
    speed.set(Math.cos(angle) * fast * Math.random(), (0.3 + Math.random()) * fast * 0.8, Math.sin(angle) * fast * Math.random());
    dust.add({ at, speed, life: 0.35 + Math.random() * 0.5, size: 0.06, grow: 0, colour: [1, 0.62, 0.28], solid: 1, glow: 1, drag: 0.6, lift: -14 });
  }
  /** Steam from its joints and sparks from its panels, while it changes. */
  function hiss() {
    const { position } = rig.group;
    way.set(position.x + any(0.8), position.y + 0.4 + Math.random() * (0.8 + 2.6 * change), position.z + any(1.4));
    if (Math.random() < 0.45) return spark(way, 4);
    speed.set(any(1.6), 0.5 + Math.random(), any(1.6));
    return dust.add({ at: way, speed, life: 0.5 + Math.random() * 0.6, size: 0.3, grow: 3, colour: place === 'road' ? [0.85, 0.87, 0.9] : [0.4, 0.36, 0.33], solid: 0.16, drag: 2, lift: 0.8 });
  }
  function blast(strength) {
    puff(spot.set(body.x, body.y, body.z), strength);
    game.onJump?.();
  }

  // ---------------------------------------------------------------- once for each frame
  function update(seconds, input) {
    clock += seconds;
    if (stage) stage(seconds, input);
    else if (shape === 'robot') walk(seconds);
    else game.drive(seconds, input);
    if (crossing) spread(seconds);
    dust.update(seconds);
    if (place === 'battle' || crossing) {
      const { position } = rig.group;
      const [first, ...rest] = city.blobs;
      if (shape === 'robot') first.set(position.x, position.z, 1.7, 0.5 * clamp(1 - (body.y - plan.ground(body.x, body.z)) / 6, 0, 1));
      else first.set(position.x, position.z, 1.9, 0.6);
      rest[0].set(0, 0, 0, 0);
      city.update(seconds, camera, position, renderer.domElement.height / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))));
    }
    world.follow(rig.group.position);
  }

  /** Draws the picture. */
  function draw() {
    if (!crossing) return film.draw(scenes[place], camera);
    camera.updateMatrixWorld();
    was.multiplyMatrices(back, camera.matrixWorld).decompose(other.position, other.quaternion, other.scale);
    Object.assign(other, { fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far });
    other.updateProjectionMatrix();
    other.updateMatrixWorld();
    return film.draw(null, null, (target) => wave.paint(target, crossing.before, crossing.after, crossing.reach ?? 2.4, clock));
  }

  /** Between car and robot. On the road that is the start of something bigger. */
  function toggle() {
    if (stage || crossing) return;
    if (place === 'road') stage = pullUp;
    else if (shape === 'car') standUp(QUICK);
    else if (body.grounded) foldUp();
  }
  /** Back to the coast, as a car. */
  function leave() {
    leaving = shape === 'robot' && !body.grounded;
    if (place === 'road' || stage || crossing || leaving) return;
    if (shape === 'robot') foldUp(() => cross('road'));
    else cross('road');
  }

  // ---------------------------------------------------------------- ready before it is needed
  /** Compiles and uploads everything, so that nothing stalls when it is first seen. */
  async function warm() {
    for (const picture of Object.values(pictures)) {
      if (picture?.isTexture) renderer.initTexture(picture);
      await rest();
    }
    // As they will be: with the robot among them, whose lamp counts too. The car is back on the
    // road before the game draws again.
    visit(battle);
    const there = film.prepare(battle, camera);
    visit(coast);
    await there;
    await film.prepare(coast, camera);
    // Twice in earnest, small and with everything showing: the graphics chip sets itself up for
    // each kind of thing the first time it is drawn, and the shadows' programs go by the lights
    // of the picture before.
    city.update(0, camera, rig.group.position); // its shadows round the car, which draws the car into them
    for (const scene of [battle, battle, coast, coast]) {
      unseen(() => {
        film.warm(scene === battle ? coast : battle, camera); // the world it has left
        film.warm(scene, camera);
      }, scene);
      await rest();
    }
    unseen(() => {
      const small = Object.assign(new WebGLRenderTarget(64, 40, { type: HalfFloatType, samples: 4 }), { width: 64, height: 40 });
      wave.prepare(small, { scene: coast, camera, middle: spot.set(0, 0, 0) }, { scene: battle, camera, middle: spot });
      small.dispose();
    }, battle);
    await rest();
  }

  /** Runs fn with everything showing and the car in this world, and puts all back as it was. */
  function unseen(fn, scene) {
    const shown = everything([battle, coast, rig.group, rig.glows, effects.group, dust.mesh]);
    visit(scene);
    fn();
    visit(coast);
    shown();
  }

  /** The car goes to this world, and its stand-in lamp to the other one. */
  function visit(scene) {
    scene.add(rig.group, rig.glows, effects.group, dust.mesh);
    (scene === battle ? coast : battle).add(stand);
  }

  /** Shows all that is hidden, until the function it returns is called. */
  function everything(groups) {
    const kept = new Map(); // each thing once, though a group may be inside another
    for (const group of groups) {
      group.traverse((thing) => {
        if (kept.has(thing)) return;
        kept.set(thing, [thing.visible, thing.count, thing.geometry?.instanceCount]);
        thing.visible = true;
        if (thing.isInstancedMesh && !thing.count) thing.count = 1;
        if (thing.geometry?.isInstancedBufferGeometry && !thing.geometry.instanceCount) thing.geometry.instanceCount = 1;
      });
    }
    return () => {
      for (const [thing, [visible, count, instances]] of kept) {
        thing.visible = visible;
        if (count !== undefined) thing.count = count;
        if (instances !== undefined) thing.geometry.instanceCount = instances;
      }
    };
  }
  await warm();

  return {
    update, draw, toggle, leave, hands, plan, city, hero, pilot, shoulder, battle, dust, look,
    get place() { return place; },
    get shape() { return shape; },
    get change() { return change; },
    get busy() { return Boolean(stage || crossing); },
    /** Whether the drive is no longer on its own. */
    get active() { return Boolean(stage || crossing || place === 'battle' || shape === 'robot'); },
    get speed() { return Math.hypot(body.vx, body.vz); },
  };
}
