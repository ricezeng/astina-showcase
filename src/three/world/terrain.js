import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3 } from 'three';
import { FAR_SHADOW, REFLECTED } from '../layers.js';
import { tileTriangles } from './tile.js';

// The land, drawn as squares that are finer near the camera: a quarter of a square's size each
// step in, down to 64 m squares with a corner every metre. Squares are built by a worker, nearest
// first; until a finer one is ready, the coarser one it is part of is drawn instead.

const ROOT = { x0: -4900, z0: -4100, size: 8192 }; // the land as far as the eye can see
const LEVELS = 8; // from 8192 m squares down to 64 m ones
const KEEP = 30; // seconds a square no longer drawn is kept, in case the car comes back
const MOST_KEPT = 140;

/**
 * material: the land's, from cover.js. builder: see builder.js. finest: the size of the smallest
 * squares. split: a square is drawn as four smaller ones once the camera is nearer to it than this
 * many times its size.
 */
export function createTerrain(material, builder, { finest = 64, split = 1.25 } = {}) {
  const group = new Group();
  group.name = 'land';
  const triangles = tileTriangles();
  const nodes = new Map();
  const deepest = Math.round(Math.log2(ROOT.size / finest));
  const view = new Vector3();
  let asked = 0;
  let clock = 0;
  let shown = new Set();
  let changes = 0;
  let settled = false;
  let settle = null;
  const ready = new Promise((resolve) => (settle = resolve)).then(() => (settled = true));
  let seabed = false; // whether the workers have the near map of the sea bed
  const unswelled = new Set(); // squares built before they had it
  function arrive(node, data) {
    asked--;
    node.state = READY;
    if (nodes.get(node.key) !== node) return; // thrown away meanwhile
    // Squares all under the sea are never seen.
    if (data.high >= -0.8) {
      node.mesh = makeMesh(data, node);
      group.add(node.mesh);
      if (!data.swelled) unswelled.add(node);
    }
    if (!settled) update(view, 0); // nothing else asks for more until the drive starts
  }
  /** The swell for the squares built without it, a few at a time, once the workers can work it out. */
  function swell() {
    if (!seabed) return;
    for (const node of unswelled) {
      if (asked >= builder.room) break;
      unswelled.delete(node);
      if (nodes.get(node.key) !== node || !node.mesh) continue;
      asked++;
      builder.ask({ type: 'swell', x0: node.x0, z0: node.z0, size: node.size }).then(({ swell }) => {
        asked--;
        const attribute = node.mesh?.geometry.getAttribute('swell');
        if (!attribute) return;
        attribute.array.set(swell);
        attribute.needsUpdate = true;
      });
    }
  }

  function nodeAt(level, x0, z0) {
    const size = ROOT.size / 2 ** level;
    const key = `${level}:${x0}:${z0}`;
    let node = nodes.get(key);
    if (!node) nodes.set(key, (node = { key, level, x0, z0, size, state: NONE, mesh: null, used: 0 }));
    return node;
  }
  const root = () => nodeAt(0, ROOT.x0, ROOT.z0);
  const children = (node) => {
    const half = node.size / 2;
    const level = node.level + 1;
    return [nodeAt(level, node.x0, node.z0), nodeAt(level, node.x0 + half, node.z0), nodeAt(level, node.x0, node.z0 + half), nodeAt(level, node.x0 + half, node.z0 + half)];
  };
  /** How far the camera is from the square, along the ground. */
  const away = (node) => Math.hypot(Math.max(node.x0 - view.x, 0, view.x - node.x0 - node.size), Math.max(node.z0 - view.z, 0, view.z - node.z0 - node.size));
  const wants = (node) => node.level < deepest && away(node) < split * node.size;
  const covered = (node) => node.state === READY || (wants(node) && children(node).every(covered));

  /** The squares to draw, finest first where they are ready, and those still to be built. */
  function select(node, draw, missing) {
    node.used = clock;
    if (wants(node)) {
      const kids = children(node);
      if (kids.every(covered)) {
        for (const kid of kids) select(kid, draw, missing);
        return;
      }
      for (const kid of kids) gather(kid, missing);
    }
    if (node.state === READY) draw.push(node);
    else if (node.state === NONE) missing.push(node);
  }
  /** Every square wanted under this one that is not built yet. */
  function gather(node, missing) {
    node.used = clock;
    if (node.state === NONE) missing.push(node);
    if (wants(node)) for (const kid of children(node)) gather(kid, missing);
  }

  /** Each frame: the camera is at place. seconds: since the last frame. */
  function update(place, seconds = 0) {
    clock += seconds;
    view.copy(place);
    const draw = [];
    const missing = [];
    select(root(), draw, missing);
    const next = new Set(draw);
    for (const node of shown) {
      if (next.has(node) || !node.mesh) continue;
      node.mesh.visible = false;
      changes++;
    }
    for (const node of next) {
      if (!node.mesh || node.mesh.visible) continue;
      node.mesh.visible = true;
      changes++;
    }
    shown = next;
    // Coarse squares first, so there is never a hole; then the nearest.
    missing.sort((a, b) => a.level - b.level || away(a) / a.size - away(b) / b.size);
    for (const node of missing) {
      if (asked >= builder.room) break;
      node.state = ASKED;
      asked++;
      builder.ask({ type: 'tile', x0: node.x0, z0: node.z0, size: node.size }).then((data) => arrive(node, data));
    }
    if (!missing.length && !asked) settle();
    swell();
    forget();
  }

  /** Squares not drawn for a while are thrown away, oldest first, once there are many. */
  function forget() {
    const built = [...nodes.values()].filter((node) => node.state === READY && !shown.has(node));
    if (built.length + shown.size < MOST_KEPT) return;
    built.sort((a, b) => a.used - b.used);
    let left = built.length;
    for (const node of built) {
      if (clock - node.used < KEEP || left + shown.size < MOST_KEPT * 0.8) break;
      if (node.mesh) {
        group.remove(node.mesh);
        node.mesh.geometry.dispose();
        node.mesh = null;
      }
      unswelled.delete(node);
      nodes.delete(node.key);
      left--;
    }
  }

  function makeMesh({ position, normal, cover, vary, tint, swell, low, high }, node) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3, true));
    geometry.setAttribute('cover', new BufferAttribute(cover, 4, true));
    geometry.setAttribute('vary', new BufferAttribute(vary, 3, true));
    geometry.setAttribute('tint', new BufferAttribute(tint, 3, true));
    geometry.setAttribute('swell', new BufferAttribute(swell, 2));
    geometry.setIndex(new BufferAttribute(triangles.slice(), 1));
    geometry.boundingBox = new Box3(new Vector3(node.x0, low, node.z0), new Vector3(node.x0 + node.size, high, node.z0 + node.size));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
    const mesh = new Mesh(geometry, material);
    mesh.name = `land ${node.key}`;
    mesh.receiveShadow = true;
    mesh.layers.enable(FAR_SHADOW); // the cliffs' and hills' shadows
    mesh.layers.enable(REFLECTED);
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    return mesh;
  }

  return {
    group,
    update,
    /** Resolves once the land round the first place the camera was is all built. */
    ready,
    /** Once the builder has shared the near map of the sea bed: the swell is put into the squares built before. */
    swell() {
      seabed = true;
      swell();
    },
    /** Goes up each time a square is shown or hidden. */
    get changes() {
      return changes;
    },
    /** How many squares are drawn, built and being built: for checking. */
    get counts() {
      return { shown: shown.size, built: [...nodes.values()].filter((node) => node.state === READY).length, asked };
    },
  };
}

const NONE = 0;
const ASKED = 1;
const READY = 2;
