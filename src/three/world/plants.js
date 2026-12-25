import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { FAR_SHADOW } from '../layers.js';
import { barkMaterial, drawnLeaves, leafMaterial, leafPictures } from './foliage.js';
import { CHUNK, GRASS_CHUNK } from './growth.js';
import { random } from './noise.js';
import { forestGum, grassClump, groundFern, rainTree, scrub, treeFern, woodlandGum } from './species.js';

// The coast's plants: gum trees, rainforest, tree ferns, scrub, ferns and grass, where growth.js
// says they grow. The workers that build the land work that out, a square of the map at a time,
// for the squares round the camera; the grass and the ferns under the rainforest in smaller
// squares, only close by. Each kind of plant comes in a few shapes (see species.js), each drawn
// many times, larger or smaller and turned, all at once: in full near the camera, in fewer pieces
// further off and in the far shadows. They shrink away towards the edge of where they are drawn.
// Their leaves sway in the wind, and are photographs once the sheet of leaves has come (see dress).
// Trunks stop the car.

/** Metres from the camera within which each size of plant is drawn, on a computer and on a phone; and within which in full. */
const REACH = { trees: 270, shrubs: 140, grass: 45, full: 70 };
const PHONE_REACH = { trees: 210, shrubs: 100, grass: 28, full: 50 };
/** How far the camera goes before the plants near it are sorted again into those drawn in full and the rest. */
const RESORT = 20;
/** And before anything is looked at again, unless squares of plants have come. */
const LOOK = 4;
const TREES = ['gum', 'woodland', 'rain', 'treefern'];
const SHRUBS = ['scrub', 'fern'];

/** builder: see builder.js. obstacles: see obstacles.js; each trunk goes in it. phone: fewer, and less far. */
export function createFlora(builder, obstacles, { phone = false } = {}) {
  const reach = phone ? PHONE_REACH : REACH;
  const group = new Group();
  group.name = 'plants';
  const drawn = drawnLeaves();
  const fade = (size) => ({ fade: reach[size] });
  const leaves = {
    gum: leafMaterial(drawn, { through: 0.55, ...fade('trees') }),
    rain: leafMaterial(drawn, { through: 0.3, roughness: 0.55, ...fade('trees') }),
    frond: leafMaterial(drawn, { through: 0.6, ...fade('trees') }),
    scrub: leafMaterial(drawn, { through: 0.45, ...fade('shrubs') }),
    fern: leafMaterial(drawn, { through: 0.6, ...fade('shrubs') }),
    cover: leafMaterial(drawn, { through: 0.6, ...fade('grass') }),
    grass: leafMaterial(drawn, { through: 0.75, roughness: 0.8, ...fade('grass') }),
  };
  const many = (count) => Math.round(phone ? count / 2 : count);
  const grove = (make, seeds, most, options) => kindOfPlant(group, make, phone ? seeds.slice(0, 2) : seeds, most, options);
  const kinds = {
    gum: grove(forestGum, [31, 32, 33], many(3200), { bark: barkMaterial({ patch: '#8f887e', ...fade('trees') }), leaves: leaves.gum, tall: [0.8, 1.25], trunk: 0.38, colours: ['#ffffff', '#e4e8d2', '#d6dcc0', '#eee6d2'], name: 'forest gums', shadows: true }),
    woodland: grove(woodlandGum, [37, 38, 39], many(2800), { bark: barkMaterial({ patch: '#a8927f', ...fade('trees') }), leaves: leaves.gum, tall: [0.75, 1.3], trunk: 0.32, colours: ['#ffffff', '#e2e6cf', '#d3d9bb', '#ece4d0'], name: 'woodland gums', shadows: true }),
    rain: grove(rainTree, [41, 42], many(2400), { bark: barkMaterial({ patch: '#6d7a64', roughness: 0.8, ...fade('trees') }), leaves: leaves.rain, tall: [0.8, 1.2], trunk: 0.34, colours: ['#ffffff', '#e8eedd', '#dfe6d0'], name: 'rainforest', shadows: true }),
    treefern: grove(treeFern, [43, 44], many(1600), { bark: barkMaterial({ patch: '#2b211b', ...fade('trees') }), leaves: leaves.frond, tall: [0.75, 1.3], trunk: 0.17, colours: ['#ffffff', '#e6ecd8'], name: 'tree ferns', shadows: true }),
    scrub: grove(scrub, [47, 48], many(5000), { bark: barkMaterial({ patch: '#4f463a', ...fade('shrubs') }), leaves: leaves.scrub, tall: [0.55, 1.5], colours: ['#ffffff', '#d9dec2', '#c4cba8'], name: 'scrub', shadows: true, sink: 0.15 }),
    fern: grove(groundFern, [53, 54], many(3000), { leaves: leaves.fern, tall: [0.7, 1.4], colours: ['#ffffff', '#e2ead0'], name: 'ferns', sink: 0.05 }),
    cover: grove((next) => groundFern(next, { low: true }), [55, 56], many(4000), { leaves: leaves.cover, tall: [0.65, 1.35], colours: ['#ffffff', '#e2ead0', '#d4dcc0'], name: 'ground ferns', sink: 0.05, full: false }),
    grass: grove(grassClump, [59, 60], many(12000), { leaves: leaves.grass, tall: [0.7, 1.35], colours: ['#ffffff', '#e8e4c8', '#d8dcb8', '#f0e6c6'], name: 'grass', sink: 0.02, full: false }),
  };
  // The ferns and grass wait for their photographs.
  const waiting = ['treefern', 'fern', 'cover', 'grass'];
  for (const name of waiting) kinds[name].hidden = true;

  const squares = { plants: new Map(), grass: new Map() };
  const shown = { plants: '', grass: '' };
  const sorted = new Vector3(Infinity, 0, 0); // where the camera was when the plants near it were last sorted
  const looked = new Vector3(Infinity, 0, 0); // and when they were last looked at
  let come = false; // whether squares have come since
  let dressed = false;
  let warming = 0; // frames since the plants were ready, all of them drawn so that their programs are made before the drive needs them
  let near = [];
  let changes = 0;
  let asked = 0;
  let settled = false;
  let settle = null;
  const ready = new Promise((resolve) => (settle = resolve)).then(() => (settled = true));
  const eye = new Vector3();

  /** How far the camera is from the square, along the ground. */
  const away = (cx, cz, size) => Math.hypot(Math.max(cx * size - eye.x, 0, eye.x - (cx + 1) * size), Math.max(cz * size - eye.z, 0, eye.z - (cz + 1) * size));

  /** The squares of one size within far of the camera, nearest first, and how many of them aren't there yet. */
  function around(map, size, far) {
    const wanted = [];
    let missing = 0;
    const steps = Math.ceil(far / size);
    const [ex, ez] = [Math.floor(eye.x / size), Math.floor(eye.z / size)];
    for (let cx = ex - steps; cx <= ex + steps; cx++) {
      for (let cz = ez - steps; cz <= ez + steps; cz++) {
        const distance = away(cx, cz, size);
        if (distance > far) continue;
        const key = `${cx}:${cz}`;
        let square = map.get(key);
        if (!square) map.set(key, (square = { key, cx, cz, plants: null, asked: false }));
        wanted.push([distance, square]);
        if (!square.plants) missing++;
      }
    }
    wanted.sort((a, b) => a[0] - b[0]);
    return { wanted, missing };
  }

  /** Asks the workers for the nearest squares not yet asked for, two at a time in all. */
  function ask(wanted, type) {
    for (const [, square] of wanted) {
      if (square.asked || asked >= 2) continue;
      square.asked = true;
      asked++;
      builder.ask({ type, cx: square.cx, cz: square.cz }).then((plants) => {
        asked--;
        come = true;
        square.plants = plants;
        if (type === 'plants') {
          for (const name of TREES) {
            const { tall, trunk } = kinds[name];
            const list = plants[name];
            for (let i = 0; i < list.length; i += 5) {
              const size = tall[0] + (tall[1] - tall[0]) * list[i + 3];
              obstacles.circle(list[i], list[i + 2], trunk * size + 0.05, list[i + 1] - 1, list[i + 1] + 8);
            }
          }
        }
        shown[type] = ''; // to be drawn
        if (!settled) update(eye); // nothing else asks for more until the drive starts
      });
    }
  }

  /** The trees and shrubs from the squares near: in full or not by how far they are, and in the far shadows if shadows. */
  function place(shadows) {
    sorted.copy(eye);
    for (const name of TREES) fill(kinds[name], near.map(([, square]) => square.plants[name]), eye, reach.full, shadows);
    const shrubs = near.filter(([far]) => far < reach.shrubs);
    for (const name of SHRUBS) fill(kinds[name], shrubs.map(([, square]) => square.plants[name]), eye, reach.full, shadows);
  }

  /** Each frame: at is where the camera is. */
  function update(at) {
    eye.set(at.x, 0, at.z);
    if (settled && warming >= 0 && ++warming > 10) {
      warming = -1;
      for (const kind of Object.values(kinds)) {
        kind.warm = true;
        for (const shape of kind.shapes) show(kind, shape);
      }
    }
    if (!come && Math.hypot(eye.x - looked.x, eye.z - looked.z) < LOOK) return;
    come = false;
    looked.copy(eye);
    const plants = around(squares.plants, CHUNK, reach.trees);
    const grass = around(squares.grass, GRASS_CHUNK, reach.grass);
    ask(plants.wanted, 'plants');
    ask(grass.wanted, 'grass');
    // What is drawn changes when a square comes or goes, and which of it is drawn in full as the camera moves.
    near = plants.wanted.filter(([, square]) => square.plants);
    const now = near.map(([far, square]) => `${square.key}${far < reach.shrubs ? '+' : ''}`).join(' ');
    if (now !== shown.plants) {
      shown.plants = now;
      changes++; // for the far shadows: the grass isn't in them
      place(true);
    } else if (Math.hypot(eye.x - sorted.x, eye.z - sorted.z) > RESORT) {
      place(false);
    }
    const close = grass.wanted.filter(([, square]) => square.plants);
    const grassNow = close.map(([, square]) => square.key).join(' ');
    if (grassNow !== shown.grass) {
      shown.grass = grassNow;
      fill(kinds.grass, close.map(([, square]) => square.plants.grass), eye);
      fill(kinds.cover, close.map(([, square]) => square.plants.ferns), eye);
    }
    if (!plants.missing && !grass.missing && !asked) settle();
  }

  /** The photographed leaves, from loadCoast in pictures.js: made into pictures (see leafPictures), then put on one a frame. */
  async function dress(sheet) {
    const pictures = await leafPictures(sheet);
    for (const [name, picture] of Object.entries(pictures)) {
      await new Promise(requestAnimationFrame);
      const material = { gum: [leaves.gum], rain: [leaves.rain], scrub: [leaves.scrub], frond: [leaves.frond, leaves.fern, leaves.cover], grass: [leaves.grass] }[name];
      for (const each of material) each.map = picture;
    }
    drawn.dispose();
    for (const name of waiting) {
      kinds[name].hidden = false;
      for (const shape of kinds[name].shapes) show(kinds[name], shape);
    }
    dressed = true;
    changes++;
  }

  return {
    group,
    update,
    dress,
    /** Resolves once the plants round the first place the camera was are all there. */
    ready,
    /** Whether the photographed leaves are on. */
    get dressed() {
      return dressed;
    },
    /** Goes up each time the plants in the far shadows change. */
    get changes() {
      return changes;
    },
    get counts() {
      const count = (names, far = [0, 1]) => names.reduce((sum, name) => sum + kinds[name].variants.reduce((all, { counts }) => all + far.reduce((both, k) => both + counts[k], 0), 0), 0);
      return { trees: count(TREES), full: count(TREES, [0]), shrubs: count(SHRUBS), grass: count(['grass']), ferns: count(['cover']), squares: [...squares.plants.values()].filter((square) => square.plants).length };
    },
  };
}

/**
 * One kind of plant, as many as most, made by make (see species.js) in a shape for each of seeds,
 * so that the same tree doesn't keep turning up: each shape's bark and leaves drawn all at once, in
 * full and, unless full is false, in fewer pieces; and all of the kind in the far shadows if shadows.
 */
function kindOfPlant(group, make, seeds, most, { bark: barkMaterial, leaves: leafMaterial, tall, trunk = 0, colours, name, shadows = false, sink = 0.3, full = true }) {
  const each = Math.ceil((most / seeds.length) * 1.3);
  /**
   * A shape drawn count times: its bark and its leaves, which share where each one is and its
   * colour. coloured: whether its colours change. The far shadows' copies have colours too, though
   * they don't show there, so that the program they are drawn with is that of everything else drawn
   * many times in colours (the town's houses): made from the start, not when those first come.
   */
  const drawn = ({ bark, leaves }, label, count, layer, coloured = true) => {
    const places = new InstancedBufferAttribute(new Float32Array(count * 16), 16).setUsage(DynamicDrawUsage);
    const tints = new InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    if (coloured) tints.setUsage(DynamicDrawUsage);
    const meshes = [];
    if (bark) meshes.push(Object.assign(new InstancedMesh(bark, barkMaterial, count), { name: `${label}: bark` }));
    meshes.push(Object.assign(new InstancedMesh(leaves, leafMaterial, count), { name: `${label}: leaves` }));
    for (const mesh of meshes) {
      Object.assign(mesh, { instanceMatrix: places, instanceColor: tints, count: 0 });
      mesh.frustumCulled = false; // they are all round the camera
      mesh.layers.set(layer);
      mesh.receiveShadow = true; // the shadows of the cliffs, of other trees and of themselves
    }
    group.add(...meshes);
    return { meshes, places, tints: coloured ? tints : null, count: 0 };
  };
  const variants = seeds.map((seed, v) => ({
    shapes: [drawn(make(random(seed)), `${name} ${v + 1}`, each, 0), ...(full ? [drawn(make(random(seed), { low: true }), `${name} ${v + 1}, far`, each, 0)] : [])],
    counts: [0, 0],
  }));
  // Only the far shadows see these: one shape for the kind, in fewer pieces.
  const shadow = shadows ? { ...drawn(make(random(seeds[0]), { low: true }), `${name}: far shadows`, most, FAR_SHADOW, false), most, count: 0 } : null;
  const shapes = [...variants.flatMap((variant) => variant.shapes), ...(shadow ? [shadow] : [])];
  // hidden: waiting for its photographs. warm: its programs made, so that those with none to draw can be left out.
  return { variants, shadow, shapes, meshes: shapes.flatMap((shape) => shape.meshes), each, tall, trunk, sink, tint: colours.map((hex) => new Color(hex)), hidden: false, warm: false };
}

const matrix = new Matrix4();
const turn = new Quaternion();
const up = new Vector3(0, 1, 0);
const spot = new Vector3();
const scale = new Vector3();

/**
 * Puts one kind of plant at the places in lists, five numbers each (see growth.js): in full within
 * full metres of eye, in fewer pieces beyond; and in the far shadows too if shadows.
 */
function fill(kind, lists, eye, full = Infinity, shadows = false) {
  const { variants, shadow, each, tall, sink, tint } = kind;
  for (const variant of variants) variant.counts[0] = variant.counts[1] = 0;
  const casting = shadows && shadow;
  if (casting) shadow.count = 0;
  for (const list of lists) {
    for (let i = 0; i < list.length; i += 5) {
      const [x, y, z, a, b] = [list[i], list[i + 1], list[i + 2], list[i + 3], list[i + 4]];
      const variant = variants[Math.floor(((a * 13.37 + b * 7.71) % 1) * variants.length)];
      const far = variant.shapes.length > 1 && Math.hypot(x - eye.x, z - eye.z) > full ? 1 : 0;
      const n = variant.counts[far];
      const room = n < each;
      const shading = casting && shadow.count < shadow.most;
      if (!room && !shading) continue;
      const size = tall[0] + (tall[1] - tall[0]) * a;
      matrix.compose(spot.set(x, y - sink, z), turn.setFromAxisAngle(up, b * Math.PI * 2), scale.set(size * (0.9 + 0.2 * b), size, size * (0.9 + 0.2 * a)));
      if (room) {
        const { places, tints } = variant.shapes[far];
        matrix.toArray(places.array, n * 16);
        tint[Math.floor(((a * 7.31 + b * 3.17) % 1) * tint.length)].toArray(tints.array, n * 3);
        variant.counts[far]++;
      }
      if (shading) matrix.toArray(shadow.places.array, shadow.count++ * 16);
    }
  }
  for (const { shapes, counts } of variants) shapes.forEach((shape, far) => finish(kind, shape, counts[far]));
  if (casting) finish(kind, shadow, shadow.count);
}

/** Draws count of a shape, and sends only those to the graphics card (an empty range would send them all). */
function finish(kind, shape, count) {
  const { places, tints } = shape;
  shape.count = count;
  show(kind, shape);
  if (!count) return;
  for (const attribute of tints ? [places, tints] : [places]) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
  }
}

/**
 * Whether a shape is drawn, and how many of it: none while its kind waits for its photographs; and
 * once its programs are made, not at all when there are none, as an empty one still costs the time
 * to draw.
 */
function show({ hidden, warm }, { meshes, count }) {
  for (const mesh of meshes) Object.assign(mesh, { count: hidden ? 0 : count, visible: !warm || (!hidden && count > 0) });
}
