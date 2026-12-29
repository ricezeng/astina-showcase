import { AdditiveBlending, Box3, BufferAttribute, DynamicDrawUsage, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector2, Vector3 } from 'three';

// The engine taken apart, in the order of the workshop manual: a step at a time, or all of it at
// once. Its model is the whole engine in pieces (scripts/model/engine/parts/pieces.mjs), downloaded
// the first time someone asks. Each part knows which of the manual's pieces it is, and how it moves
// in each step it comes off in. First the engine is lifted off its stand, as it would be with a
// crane, so that what comes off underneath has room. Each part's soft shading was worked out twice,
// with the engine whole and with every part where it ends up, and it goes from one to the other as
// the part comes off. The pieces of each step are named on the picture; a tap on one opens its card.
// Any piece can also be shown on its own, everything else hidden, to turn round and look at closely.

const STEP = 2.6; // seconds for a step, one at a time
const QUICK = 0.45; // seconds for each step, going through several
const BACK = 0.22; // seconds for each step, putting it all back together
const LIFT = 1.3; // seconds to lift it off the stand, or to put it back down
const smooth = (x) => x * x * (3 - 2 * x); // as in pieces.mjs, so that nothing goes through anything else on the way
// What the names of the pieces keep clear of: the buttons, which step it is, an open card and the list of parts.
const CLEAR = '.engine-controls > *, .apart-steps > *, .stage-close, .stage-card:not([hidden]), .apart-list:not([hidden])';
// The way the engine is seen from at first: from the timing belt's end, the front and above.
const FIRST = new Vector3(-0.55, 0.45, 0.7).normalize();

/**
 * model: the engine in pieces from loadCar(), on the stage. Its parts have userData.piece (the id of
 * a card) and userData.moves; the model has userData.hoist, how far it is lifted, and userData.steps.
 * root: the stage, with the buttons for the steps and the names of the pieces. scene: for the glow
 * round a chosen piece. still: no movement, for visitors who asked for less. onStep(step): another
 * step has been asked for, 0 (lifted off, whole) to steps, or -1 to put it back on its stand.
 * onSettle(step): everything has stopped where it was going.
 */
export function createTeardown(model, { root, scene, still = false, onStep = null, onSettle = null }) {
  const { hoist = 0, steps = 0 } = model.userData;
  const parts = model.children.map(adopt);
  const panel = root.querySelector('.apart-steps[data-for="apart"]');
  const titles = JSON.parse(panel.dataset.titles);
  const [back, next, all] = ['back', 'next', 'all'].map((name) => panel.querySelector(`[data-step="${name}"]`));
  const count = panel.querySelector('.apart-count');
  const title = panel.querySelector('.apart-title');
  const layer = root.querySelector('.apart-labels');
  const labels = [...root.querySelectorAll('.apart-label')].map((element) => ({ element, piece: element.dataset.piece, anchor: null, width: 0, height: 0 }));
  const glow = new MeshBasicMaterial({ color: '#ffb84d', transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const ray = new Raycaster();
  const spot = new Vector3();
  let shown = -1; // where it is: -1 on its stand, 0 lifted off, k after the kth step, and in between on the way
  let goal = -1; // where it is going
  let pace = STEP;
  let everything = false; // all of it taken apart at once: every piece is named
  let chosen = null; // the piece whose card is open
  let lit = []; // its glow: [copy, mesh]
  let lone = null; // the piece shown on its own
  const things = new Map(); // the separate things each piece shown on its own is made of: see thingsOf
  const middle = parts.reduce((box, part) => box.union(part.box.clone().translate(part.rest)), new Box3()).getCenter(new Vector3()); // of the engine, put together
  pose();

  /** What a part needs to move, be shaded and be found: its place, its moves and its box. */
  function adopt(node) {
    const { piece = null, moves = [], on = null } = node.userData;
    node.userData.part = true; // each casts a shadow of its own, which follows it: see sun.js
    const meshes = [];
    node.traverse((mesh) => mesh.isMesh && meshes.push(mesh));
    node.updateMatrixWorld(true);
    const box = new Box3();
    for (const mesh of meshes) box.expandByObject(mesh);
    box.translate(node.position.clone().negate()); // round its own place, wherever that goes
    const last = moves.length ? Math.max(...moves.map((move) => move.step)) : null;
    return { node, piece, moves, last, on, rest: node.position.clone(), meshes, box, centre: box.getCenter(new Vector3()), shading: meshes.map(shading), share: -1 };
  }

  /** The two shadings of a mesh, whole and apart, and the one to draw with, which goes between them. */
  function shading(mesh) {
    const { _ao: whole, _apart: apart } = mesh.geometry.attributes;
    if (!whole || !apart) return null;
    const from = new Float32Array(whole.count);
    const to = new Float32Array(whole.count);
    for (let i = 0; i < whole.count; i++) {
      from[i] = whole.getX(i);
      to[i] = apart.getX(i);
    }
    const drawn = new BufferAttribute(new Uint8Array(whole.count), 1, true).setUsage(DynamicDrawUsage);
    mesh.geometry.setAttribute('_ao', drawn);
    mesh.geometry.deleteAttribute('_apart'); // the graphics card only needs the one
    return { from, to, drawn };
  }

  /** How far a part has moved at a point in the teardown. */
  function offset(part, at, out) {
    out.set(0, 0, 0);
    for (const { step, from, to, by } of part.moves) {
      const share = MathUtils.clamp((at - (step - 1) - from) / (to - from), 0, 1);
      if (share > 0) out.add(spot.fromArray(by).multiplyScalar(smooth(share)));
    }
    return out;
  }

  /** How far apart a part is, for its shading: as far as the step that takes it right off. The block stays, and is bared bit by bit. */
  function apartness(part) {
    return MathUtils.clamp(part.last === null ? shown / steps : shown - (part.last - 1), 0, 1);
  }

  /** Puts every part where it is at this point, with the shading for it. */
  function pose() {
    model.position.y = hoist * smooth(MathUtils.clamp(shown + 1, 0, 1));
    const moved = new Vector3();
    for (const part of parts) {
      part.node.position.copy(part.rest).add(offset(part, shown, moved));
      shade(part, apartness(part));
    }
    model.updateMatrixWorld(true);
  }

  function shade(part, share) {
    if (Math.abs(share - part.share) < 0.004) return; // not enough to show
    part.share = share;
    for (const mesh of part.shading) {
      if (!mesh) continue;
      const { from, to, drawn } = mesh;
      const values = drawn.array;
      for (let i = 0; i < values.length; i++) values[i] = Math.round((from[i] + (to[i] - from[i]) * share) * 255);
      drawn.needsUpdate = true;
    }
  }

  /** Moves everything on by ms milliseconds. True while anything moves. */
  function update(ms) {
    if (shown === goal) return false;
    const seconds = Math.min(ms, 50) / 1000;
    const lifting = shown < 0 || (shown === 0 && goal < 0); // the lift is the part below 0
    const rate = 1 / (lifting ? LIFT : pace);
    shown = goal > shown ? Math.min(goal, shown + rate * seconds) : Math.max(goal, shown - rate * seconds);
    pose();
    if (shown === goal) onSettle?.(goal);
    return true;
  }

  /** Goes to a step: 0 whole and lifted off its stand, steps all apart, -1 back on its stand. */
  function go(step, { quietly = false } = {}) {
    step = MathUtils.clamp(Math.round(step), -1, steps);
    const far = Math.abs(Math.max(step, 0) - Math.max(shown, 0));
    pace = step === -1 ? BACK : far > 1.001 ? QUICK : STEP;
    everything = step === steps && far > 1.001;
    goal = step;
    if (still || quietly) {
      shown = goal;
      pose();
    }
    choose(null);
    tell();
    if (quietly) return;
    onStep?.(goal);
    if (shown === goal) onSettle?.(goal); // there already, or with less movement at once
  }

  /** The buttons, and which step this is, for the eyes and for screen readers. */
  function tell() {
    const step = Math.max(goal, 0);
    back.disabled = step === 0 || goal < 0;
    next.disabled = all.disabled = step === steps || goal < 0;
    count.textContent = step > 0 ? panel.dataset.count.replace('{step}', step).replace('{steps}', steps) : '';
    title.textContent = step > 0 ? titles[step - 1] : panel.dataset.ready;
    const named = new Set(parts.filter((part) => everything || (step > 0 && part.last === step)).map((part) => part.piece));
    for (const label of labels) {
      label.element.hidden = goal < 0 || !named.has(label.piece);
      label.anchor = null;
    }
  }

  /**
   * Puts the names of the pieces next to them on the picture, as far as there is room: nearer
   * pieces first, the one whose card is open before all. Each name sits just above its piece, on
   * the part of it nearest the camera, and none goes over a button or a card.
   */
  function placeLabels(camera, width, height) {
    const origin = layer.getBoundingClientRect();
    const placed = [];
    for (const element of root.querySelectorAll(CLEAR)) {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      if (right > left) placed.push({ left: left - origin.left, right: right - origin.left, top: top - origin.top, bottom: bottom - origin.top });
    }
    const seen = [];
    for (const label of labels) {
      if (label.element.hidden) continue;
      if (!label.anchor) {
        const own = parts.filter((part) => part.piece === label.piece && (everything || part.last === goal || !part.last));
        label.anchor = nearest(own.length ? own : parts.filter((part) => part.piece === label.piece), camera);
        label.width = label.element.offsetWidth;
        label.height = label.element.offsetHeight;
      }
      spot.copy(label.anchor.centre).add(label.anchor.node.position).applyMatrix4(model.matrixWorld);
      const away = spot.distanceTo(camera.position);
      spot.project(camera);
      const x = ((spot.x + 1) / 2) * width;
      const y = ((1 - spot.y) / 2) * height;
      seen.push({ label, x, y, away, inView: spot.z < 1 && Math.abs(spot.x) < 1.05 && Math.abs(spot.y) < 1.05 });
    }
    seen.sort((a, b) => (b.label.piece === chosen) - (a.label.piece === chosen) || a.away - b.away);
    for (const { label, x, y, inView } of seen) {
      // Near an edge of the screen the name moves in, and its line still points at its piece
      const half = label.width / 2;
      const middle = MathUtils.clamp(x, half + 6, width - half - 6);
      const box = { left: middle - half - 3, right: middle + half + 3, top: y - label.height - 14, bottom: y - 8 };
      const free = inView && box.top > 0 && placed.every((other) => box.right < other.left || box.left > other.right || box.bottom < other.top || box.top > other.bottom);
      label.element.classList.toggle('is-hidden', !free);
      label.element.classList.toggle('is-chosen', label.piece === chosen);
      if (!free) continue;
      placed.push(box);
      label.element.style.transform = `translate(${Math.round(middle)}px, ${Math.round(y)}px)`;
      label.element.style.setProperty('--off', `${Math.round(x - middle)}px`);
    }
  }

  /** Of a piece's parts, the one nearest the camera. */
  function nearest(own, camera) {
    let best = own[0];
    let distance = Infinity;
    for (const part of own) {
      const d = spot.copy(part.centre).add(part.node.position).applyMatrix4(model.matrixWorld).distanceTo(camera.position);
      if (d < distance) [best, distance] = [part, d];
    }
    return best;
  }

  /** The piece under a point on the canvas, if any: x and y from -1 to 1, as three.js has them. */
  function pick(x, y, camera) {
    ray.setFromCamera(new Vector2(x, y), camera);
    const meshes = parts.flatMap((part) => (part.node.visible ? part.meshes : []));
    const [hit] = ray.intersectObjects(meshes, false);
    if (!hit) return null;
    return parts.find((part) => part.meshes.includes(hit.object))?.piece ?? null;
  }

  /** Lights up a piece, the one whose card is open, or none. */
  function choose(piece) {
    chosen = piece;
    for (const [copy] of lit) copy.removeFromParent();
    lit = [];
    if (!piece) return;
    for (const part of parts) {
      if (part.piece !== piece) continue;
      for (const mesh of part.meshes) {
        const copy = new Mesh(mesh.geometry, glow);
        copy.matrixAutoUpdate = false;
        copy.renderOrder = 2;
        scene.add(copy);
        lit.push([copy, mesh]);
      }
    }
    follow();
  }

  /** Keeps the glow on its piece as it moves. */
  function follow() {
    for (const [copy, mesh] of lit) copy.matrix.copy(mesh.matrixWorld);
  }

  /**
   * What to show at a step: the boxes round the parts that come off in it, where they start and
   * where they end up, and round what is left: of the engine, or if they all ride on one part (the
   * valves on the head, the gearbox's insides on its clutch housing), of that part and what rides on
   * it. And which way to look at them from. Lifted or back down, the whole engine.
   * way: from the side they come off towards, a little from the front and above, never from
   * straight above or below. All of it at once: every part where it ends up, from the front.
   */
  function view(step) {
    const boxes = [];
    const at = new Vector3();
    const way = new Vector3();
    const moving = step > 0 ? parts.filter((part) => part.moves.some((move) => move.step === step)) : [];
    const lifted = new Vector3(0, step < 0 ? 0 : hoist, 0);
    const whole = step === steps && everything;
    const place = (part, point) => part.box.clone().translate(at.copy(part.rest).add(offset(part, point, spot.clone())).add(lifted));
    if (whole) for (const part of parts) boxes.push(place(part, steps));
    else if (moving.length) {
      for (const part of moving) boxes.push(place(part, step - 1), place(part, step));
      const on = moving.every((part) => part.on && part.on === moving[0].on) ? moving[0].on : null;
      const left = (part) => (on ? part.node.name === on || (part.on === on && (part.last === null || part.last > step)) : part.last === null || part.last > step);
      for (const part of parts) if (!moving.includes(part) && left(part)) boxes.push(place(part, step));
    }
    else for (const part of parts) boxes.push(place(part, Math.max(step, 0)));
    for (const part of moving) for (const move of part.moves) if (move.step === step) way.add(spot.fromArray(move.by).normalize());
    // All of it is seen from the front, over the timing belt's end, where it spreads out both ways
    const from = whole ? new Vector3(-0.62, 0.42, 0.66).normalize() : new Vector3(-0.2, 0.5, 0.6).addScaledVector(way.lengthSq() > 1e-6 ? way.normalize() : way, 1.2).normalize();
    const up = MathUtils.clamp(from.y, 0.18, 0.62);
    const flat = Math.hypot(from.x, from.z) || 1;
    from.set((from.x / flat) * Math.sqrt(1 - up * up), up, (from.z / flat) * Math.sqrt(1 - up * up));
    const world = model.parent?.matrixWorld ?? model.matrixWorld;
    for (const box of boxes) box.applyMatrix4(world);
    return { boxes, way: from };
  }

  /** All the room the parts take, lifted off the stand, from whole to all of it apart: where the camera looks stays in it. */
  function reach() {
    const box = new Box3();
    const at = new Vector3();
    const lifted = new Vector3(0, hoist, 0);
    for (const part of parts) for (const point of [0, steps]) box.union(part.box.clone().translate(at.copy(part.rest).add(offset(part, point, spot.clone())).add(lifted)));
    return box.applyMatrix4(model.parent?.matrixWorld ?? model.matrixWorld);
  }

  /**
   * Shows one piece on its own and hides everything else, or with null, all of them again. Whatever
   * was still moving is put where it was going first. On its own, a piece is shaded as it is when it
   * has come right off, without the parts round it.
   */
  function alone(piece) {
    if (shown !== goal) {
      shown = goal;
      pose();
    }
    lone = piece;
    choose(null);
    for (const part of parts) {
      const mine = part.piece === piece;
      part.node.visible = !piece || mine;
      shade(part, mine ? 1 : apartness(part));
    }
  }

  /**
   * Shows only what works in the gearbox (see gearbox.js), put together, or with false, all the parts
   * again, at the step they were taken apart to.
   */
  function work(working) {
    shown = goal;
    choose(null);
    for (const part of parts) {
      const { does } = part.node.userData;
      part.node.visible = !working || Boolean(does);
      if (working && does) {
        part.node.position.copy(part.rest);
        shade(part, does.shaded === 'whole' ? 0 : 1);
      }
    }
    if (!working) pose();
  }

  /**
   * How to look at a piece on its own: the boxes round its parts, where they are, and round each of
   * the separate things it is made of, and which way to look from. That is square on to its broadest
   * side, turned towards the way the engine is seen from at first, so that it shows its depth: from
   * the end of the engine and the side of it it is on, and from above.
   */
  function look(piece) {
    const own = parts.filter((part) => part.piece === piece);
    const boxes = own.map((part) => part.box.clone().translate(part.node.position).applyMatrix4(model.matrixWorld));
    const separate = thingsOf(piece).map(({ part, box }) => box.clone().translate(part.node.position).applyMatrix4(model.matrixWorld));
    const sits = own.reduce((box, part) => box.union(part.box.clone().translate(part.rest)), new Box3()); // in the engine, put together
    const size = sits.getSize(new Vector3());
    const off = sits.getCenter(new Vector3()).sub(middle);
    const side = new Vector3(Math.abs(off.x) > 0.03 ? Math.sign(off.x) : -1, 1, Math.abs(off.z) > 0.03 ? Math.sign(off.z) : 1);
    const square = new Vector3(1 / Math.max(size.x, 0.03), 1 / Math.max(size.y, 0.03), 1 / Math.max(size.z, 0.03)).normalize().multiply(side);
    const first = FIRST.clone().multiply(new Vector3(-side.x, 1, side.z));
    const way = square.addScaledVector(first, 0.9).normalize();
    const up = MathUtils.clamp(way.y, 0.32, 0.6);
    const flat = Math.hypot(way.x, way.z) || 1;
    way.set((way.x / flat) * Math.sqrt(1 - up * up), up, (way.z / flat) * Math.sqrt(1 - up * up));
    return { boxes, things: separate, way: way.transformDirection(model.parent?.matrixWorld ?? model.matrixWorld) };
  }

  /**
   * The separate things a piece is made of, such as its sixteen valves, each with the part it is in
   * and a box round it, as for the part's box. The bits of a thing that touch, such as a keeper's
   * two halves, count as one. Worked out the first time the piece is shown on its own at a step.
   */
  function thingsOf(piece) {
    const key = `${piece} ${goal}`; // the bits of a part can come apart in a step, as a rod and its cap do
    if (things.has(key)) return things.get(key);
    const found = [];
    const back = model.matrixWorld.clone().invert();
    const into = new Matrix4();
    for (const part of parts) {
      if (part.piece !== piece) continue;
      for (const mesh of part.meshes) {
        into.multiplyMatrices(back, mesh.matrixWorld);
        for (const box of clusters(mesh.geometry, into)) found.push({ part, box: box.translate(spot.copy(part.node.position).negate()) });
      }
    }
    // Boxes that touch are one thing
    const owner = found.map((_, i) => i);
    const root = (i) => (owner[i] === i ? i : (owner[i] = root(owner[i])));
    const grown = found.map(({ part, box }) => box.clone().translate(part.node.position).expandByScalar(0.001));
    for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) if (grown[i].intersectsBox(grown[j])) owner[root(j)] = root(i);
    const joined = new Map();
    found.forEach(({ part, box }, i) => {
      const at = root(i);
      const { part: first } = found[at]; // the thing's box goes round where that part is
      const placed = box.clone().translate(part.node.position).translate(spot.copy(first.node.position).negate());
      if (joined.has(at)) joined.get(at).box.union(placed);
      else joined.set(at, { part: first, box: placed });
    });
    things.set(key, [...joined.values()]);
    return things.get(key);
  }

  /**
   * The boxes round the bits of a mesh that hang together, through the corners of their triangles,
   * in the model, with the matrix given. A large mesh counts as one.
   */
  function clusters(geometry, matrix) {
    const { position } = geometry.attributes;
    const { index } = geometry;
    if (!index || position.count > 60000) return [new Box3().setFromBufferAttribute(position).applyMatrix4(matrix)];
    const owner = new Int32Array(position.count).map((_, i) => i);
    const root = (i) => {
      while (owner[i] !== i) i = owner[i] = owner[owner[i]];
      return i;
    };
    for (let k = 0; k < index.count; k += 3) {
      const a = root(index.getX(k));
      for (const corner of [index.getX(k + 1), index.getX(k + 2)]) {
        const b = root(corner);
        if (a !== b) owner[b] = a;
      }
    }
    const boxes = new Map();
    const point = new Vector3();
    for (let i = 0; i < position.count; i++) {
      const at = root(i);
      if (!boxes.has(at)) boxes.set(at, new Box3());
      boxes.get(at).expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix));
    }
    return [...boxes.values()];
  }

  /** Where a piece is, to turn to: the middle of the box round its parts. */
  function placeOf(piece) {
    const box = new Box3();
    for (const part of parts) if (part.piece === piece) box.union(part.box.clone().translate(part.node.position).applyMatrix4(model.matrixWorld));
    return box.isEmpty() ? null : box;
  }

  back.addEventListener('click', () => go(Math.max(0, goal - 1)));
  next.addEventListener('click', () => go(Math.max(goal, 0) + 1));
  all.addEventListener('click', () => go(steps));
  tell();

  return {
    update,
    go,
    pick,
    choose,
    follow,
    view,
    reach,
    placeOf,
    placeLabels,
    alone,
    work,
    look,
    /** Back on its stand at once, as when the stage is closed. */
    reset() {
      go(-1, { quietly: true });
    },
    get step() {
      return goal;
    },
    get shown() {
      return shown;
    },
    get steps() {
      return steps;
    },
    get moving() {
      return shown !== goal;
    },
    get chosen() {
      return chosen;
    },
    get lone() {
      return lone;
    },
    parts,
  };
}
