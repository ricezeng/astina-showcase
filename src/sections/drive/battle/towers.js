import { randomFrom } from '../../../three/random.js';
import { createKit, FINISH, shade } from '../robot/kit.js';
import { Matrix4 } from 'three';

// What the city was built of, each to the size given in plan.js. Metres; the ground is at 0 and
// everything starts a little below it. Each comes in two versions: with all its parts, and as
// plain bodies for far away.

const { frame, armour, accent, rubber, glow, brass, dark } = FINISH;

/** Something with eight equal sides, wide metres across. */
const eight = (y, wide, x = 0, z = 0) => [y, wide, wide, wide * 0.293, x, z];

/** A wall with a broken upper edge, its face towards +z. ends: how high it stands at both ends. */
function brokenWall(k, random, half, ends, { at, turn, thick = 0.9, finish = armour, teeth = 7, rough = 3.5 }) {
  const outline = [[-half, -1.2], [half, -1.2]];
  for (let i = 0; i <= teeth; i++) {
    const t = i / teeth;
    const jag = i && i < teeth ? (random() - 0.6) * rough * 2 : 0;
    const step = i % 2 ? 0.28 / teeth : -0.28 / teeth; // steep edges, as panels tear off whole
    outline.push([half - (t + (i && i < teeth ? step : 0)) * 2 * half, Math.max(2.5, ends[1] + (ends[0] - ends[1]) * t + jag)]);
  }
  k.plate(outline, thick, { at, turn, bevel: 0.12, finish });
}

/** Girders that stick out where something broke off. */
function girders(k, random, count, [w, y, d], long = 6) {
  for (let i = 0; i < count; i++) {
    const [x, z] = [(random() - 0.5) * w, (random() - 0.5) * d];
    k.box([0.3, long * (0.4 + random()), 0.3], { at: [x, y + random() * 2, z], turn: [(random() - 0.5) * 70, 0, (random() - 0.5) * 70], finish: random() < 0.3 ? brass : frame });
  }
}

/** Boxes and drums on a roof. */
function machinery(k, random, count, [w, y, d]) {
  for (let i = 0; i < count; i++) {
    const [a, b, h] = [1 + random() * w * 0.26, 1 + random() * d * 0.26, 0.8 + random() * 2.6];
    const at = [(random() - 0.5) * (w - a), y + h / 2 - 0.1, (random() - 0.5) * (d - b)];
    if (random() < 0.25) k.drum(Math.min(a, b) * 0.6, h, { at, sides: 12, bevel: 0.15, finish: accent });
    else k.box([a, h, b], { at, taper: [0.9, 0.9], finish: random() < 0.5 ? frame : armour });
  }
}

/** Boxes on a wall that faces +z. */
function bays(k, random, count, [w, h], place, finishes = [frame, armour, dark, accent]) {
  k.within(place, () => {
    for (let i = 0; i < count; i++) {
      const [a, b, c] = [0.8 + random() * w * 0.2, 0.8 + random() * h * 0.14, 0.3 + random() * 0.9];
      k.box([a, b, c], { at: [(random() - 0.5) * (w - a), (random() - 0.5) * (h - b), c / 2 - 0.05], finish: finishes[Math.floor(random() * finishes.length)] });
    }
  });
}

const MAKE = {
  bastion(k, random, fine, variant) {
    k.loft([[-1.5, 28.6, 22.6, 3], [9, 28, 22, 3], [14, 24.5, 18.6, 2.5]], { finish: armour, bevel: fine ? 0.35 : 0.05 });
    k.loft([[13, 22, 17, 2.2], [42, 21, 16.2, 2.2], [70, 18.6, 14.4, 2]], { finish: armour, bevel: fine ? 0.35 : 0.05 });
    const top = variant !== 2;
    if (top) {
      k.loft([[69, 16, 12, 1.8], [88, 14, 10, 1.6]], { finish: frame, bevel: fine ? 0.3 : 0.05 });
      k.loft([[87, 9, 7, 1.2], [98, 6.4, 5, 1]], { finish: armour, bevel: fine ? 0.3 : 0.05 });
    } else brokenWall(k, random, 8.6, [84, 72], { at: [0, 0, 5.4], finish: frame });
    if (!fine) return;
    for (const side of [0, 180]) {
      k.within({ turn: [0, side, 0] }, () => {
        for (let i = -2; i <= 2; i++) k.box([1.2, 53, 1.7], { at: [i * 4.1, 40, 8.4], taper: [0.9, 0.4], finish: i % 2 ? accent : frame });
        k.box([0.28, 34, 0.3], { at: [6.2, 38, 8.75], turn: [-1.2, 0, 0], finish: glow });
        bays(k, random, 11, [19, 44], { at: [0, 40, 8.3], turn: [-1.5, 0, 0] });
        bays(k, random, 8, [25, 9], { at: [0, 5, 11.1] });
        k.box([6.5, 8.5, 0.8], { at: [0, 3.6, 11.2], finish: dark });
        k.box([7.6, 0.6, 1.5], { at: [0, 8.2, 11.3], finish: accent });
      });
      k.within({ turn: [0, side + 90, 0] }, () => {
        for (let i = -1; i <= 1; i++) k.box([1.1, 50, 1.5], { at: [i * 4.6, 39, 10.8], taper: [0.9, 0.4], finish: frame });
        bays(k, random, 9, [14, 44], { at: [0, 40, 10.7], turn: [-1.6, 0, 0] });
        bays(k, random, 6, [19, 9], { at: [0, 5, 14.1] });
      });
    }
    for (const y of [24.5, 41, 57]) k.loft([[y, 23.4 - y * 0.035, 18.3 - y * 0.032, 2.4], [y + 1.5, 23 - y * 0.035, 17.9 - y * 0.032, 2.4]], { finish: accent, bevel: 0.25 });
    machinery(k, random, 7, [22, 13.6, 17]);
    if (!top) return girders(k, random, 16, [16, 70, 12], 8);
    machinery(k, random, 6, [14, 69.8, 10.5]);
    for (const [x, z, h] of [[2, 1, 15], [-1.8, -1, 9], [0.6, -1.6, 21]]) k.turned([[0.2, 97], [0.16, 97 + h * 0.6], [0.05, 97 + h]], { at: [x, 0, z], sides: 6, finish: frame });
  },

  spire(k, random, fine, variant) {
    const bevel = fine ? 0.3 : 0.05;
    k.loft([eight(-1.5, 22.6), eight(8, 21), eight(12, 17.5)], { finish: armour, bevel });
    k.loft([eight(11, 15.4), eight(40, 13.4)], { finish: armour, bevel });
    k.loft([eight(39, 11.4), eight(78, 9.4)], { finish: armour, bevel });
    if (variant !== 2) {
      k.loft([eight(77, 7.2), eight(116, 4.8)], { finish: frame, bevel });
      k.loft([eight(115, 2.6), eight(150, 0.5)], { finish: accent, bevel: 0.05 });
    }
    if (!fine) return;
    for (let i = 0; i < 4; i++) {
      k.within({ turn: [0, i * 90, 0] }, () => {
        k.box([2.4, 30, 5.6], { at: [0, 13, 10.4], taper: [0.6, 0.12], slant: [0, -3.2], finish: frame }); // buttress
        k.box([1, 28, 1.3], { at: [0, 26, 7.2], taper: [0.8, 0.5], finish: accent });
        k.box([0.9, 37, 1.1], { at: [0, 58, 5.2], taper: [0.8, 0.5], finish: accent });
        bays(k, random, 6, [5.5, 24], { at: [0, 26, 7.1] });
        bays(k, random, 6, [4, 34], { at: [0, 58, 5.2] });
      });
      k.within({ turn: [0, i * 90 + 45, 0] }, () => {
        k.box([0.22, 22, 0.3], { at: [0, 26, 7.25], finish: glow });
        bays(k, random, 5, [5.5, 24], { at: [0, 26, 7.1] });
        bays(k, random, 5, [4, 34], { at: [0, 58, 5.2] });
      });
    }
    for (const [y, wide] of [[20, 15.8], [31, 15.2], [39.4, 15], [52, 12.2], [65, 11.4], [77.4, 11.6], [92, 7.6], [105, 6.8], [115.4, 7]]) {
      if (variant === 2 && y > 78) continue;
      k.loft([eight(y, wide), eight(y + 1.1, wide)], { finish: y % 13 === 0 ? brass : accent, bevel: 0.2 });
    }
    if (variant === 2) girders(k, random, 14, [8, 78, 8], 9);
    else for (const y of [70, 100]) k.drum(y === 70 ? 6.2 : 4.4, 0.35, { at: [0, y, 0], sides: 8, bevel: 0.05, finish: glow });
  },

  reactor(k, random, fine) {
    const sides = fine ? 28 : 12;
    const body = [[12.7, -1.5], [12.7, 1.4], [12, 1.9], [12, 8.6], [12.5, 8.9], [12.5, 10.2], [12, 10.5], [11.9, 20], [11.2, 20.3], [11.2, 21.6], [11.9, 22], [11.7, 29], [8.6, 33.4], [4.4, 36.2], [0, 37]];
    k.turned(fine ? body : [body[0], body[3], body[11], body[12], body[14]], { sides, finish: armour, finishes: fine ? body.slice(1).map((_, i) => (i === 9 ? glow : i >= 3 && i <= 5 ? accent : i > 10 ? frame : armour)) : null });
    if (!fine) return;
    for (let i = 0; i < 12; i++) {
      k.within({ turn: [0, i * 30 + (random() - 0.5) * 12, 0] }, () => {
        const h = 14 + random() * 16;
        if (random() < 0.7) k.turned([[0.55, -1], [0.55, h], [0.3, h + 0.5]], { at: [0, 0, 12.7], sides: 8, finish: random() < 0.4 ? brass : frame });
        else k.box([2.6, h * 0.7, 1.8], { at: [0, h * 0.35, 12.3], taper: [0.9, 0.6], finish: frame });
        k.box([0.8, 13, 0.7], { at: [0, 26.5, 11.6], turn: [-4, 0, 0], finish: frame });
      });
    }
    for (let i = 0; i < 6; i++) k.within({ turn: [0, i * 60, 0] }, () => k.box([1.2, 11, 0.9], { at: [0, 33.2, 8.3], turn: [-52, 0, 0], finish: accent }));
    k.pipe([[8, 34, 2], [13, 38, 4], [16, 26, 6], [15.6, 6, 7], [15.6, -1, 7]], 0.75, { sides: 8, steps: 24, finish: rubber });
    machinery(k, random, 3, [7, 36.4, 7]);
  },

  ruin(k, random, fine, variant) {
    const ends = variant === 0 ? [36, 15, 9, 24] : variant === 1 ? [12, 30, 21, 8] : [27, 36, 12, 17];
    const wall = (half, a, b, at, turn) => brokenWall(k, random, half, [ends[a], ends[b]], { at, turn: [0, turn, 0], teeth: fine ? 9 : 5 });
    wall(12, 0, 1, [0, 0, 8.4], 0);
    wall(9, 1, 2, [11.4, 0, 0], 90);
    wall(12, 2, 3, [0, 0, -8.4], 180);
    wall(9, 3, 0, [-11.4, 0, 0], -90);
    const levels = fine ? [4.6, 9.2, 13.8, 18.4, 23] : [9.2, 18.4];
    for (const y of levels) {
      const whole = 1 - y / 36;
      const outline = [];
      for (let i = 0; i < 9; i++) {
        const way = (i / 9) * Math.PI * 2;
        const [c, s] = [Math.cos(way), Math.sin(way)];
        const reach = Math.min(11.2 / Math.max(Math.abs(c), 1e-3), 8.2 / Math.max(Math.abs(s), 1e-3)) * Math.min(1, whole * (0.75 + 0.7 * random()));
        outline.push([-1.5 + c * reach, s * reach]);
      }
      k.plate(outline, 0.55, { at: [0, y, 0], turn: [-90, 0, 0], bevel: 0.08, finish: frame });
    }
    if (!fine) return;
    for (const x of [-7, 0, 7]) for (const z of [-4, 4]) {
      const h = 8 + random() * 20;
      k.box([0.9, h, 0.9], { at: [x, h / 2 - 1, z], turn: [0, 0, (random() - 0.5) * 4], finish: frame });
    }
    girders(k, random, 22, [23, 14, 16], 7);
    bays(k, random, 10, [22, 11], { at: [0, 6, 9.3] });
    bays(k, random, 9, [16, 8], { at: [12.3, 5, 0], turn: [0, 90, 0] });
    bays(k, random, 9, [22, 7], { at: [0, 4, -9.3], turn: [0, 180, 0] });
    bays(k, random, 8, [16, 10], { at: [-12.3, 6, 0], turn: [0, -90, 0] });
    for (let i = 0; i < 5; i++) k.pipe([[-8 + i * 4, 16 + random() * 6, 6], [-7 + i * 4, 11, 8 + random() * 3], [-7 + i * 4, 6 + random() * 5, 9.4]], 0.12, { sides: 5, steps: 10 });
  },

  frame(k, random, fine) {
    const xs = [-9, 0, 9];
    const zs = [-7, 0, 7];
    const tops = xs.map(() => zs.map(() => 16 + random() * 20));
    xs.forEach((x, i) => zs.forEach((z, j) => k.box([1.4, tops[i][j] + 1.5, 1.4], { at: [x, tops[i][j] / 2 - 0.75, z], finish: j === 1 ? brass : frame })));
    k.plate([[-10, -8], [10, -8], [10, 3], [6, 8], [-10, 8]], 1, { at: [0, 8.2, 0], turn: [-90, 0, 0], bevel: 0.15, finish: armour });
    k.plate([[-10, -8], [4, -8], [1, -1], [4, 5], [-2, 8], [-10, 8]], 1, { at: [0, 16.6, 0], turn: [-90, 0, 0], bevel: 0.15, finish: armour });
    for (let y = 8.2; y < 34; y += 8.4) {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const high = (a, b) => tops[a]?.[b] > y + 0.5;
        if (high(i, j) && high(i + 1, j) && random() < 0.86) k.box([9, 0.9, 0.7], { at: [xs[i] + 4.5, y, zs[j]], finish: frame });
        if (high(i, j) && high(i, j + 1) && random() < 0.86) k.box([0.7, 0.9, 7], { at: [xs[i], y, zs[j] + 3.5], finish: frame });
        if (fine && high(i, j) && high(i + 1, j) && random() < 0.3) k.box([0.35, 12, 0.35], { at: [xs[i] + 4.5, y - 4.2, zs[j]], turn: [0, 0, random() < 0.5 ? 46 : -46], finish: brass });
      }
    }
    if (!fine) return;
    girders(k, random, 14, [18, 24, 14], 8);
    machinery(k, random, 5, [17, 9.1, 13]);
    for (let i = 0; i < 6; i++) {
      const [x, z] = [(random() - 0.5) * 16, (random() - 0.5) * 12];
      k.pipe([[x, 16.6, z], [x + 0.4, 13, z + 0.6], [x + 0.2, 9.5 + random() * 3, z + 0.3]], 0.09, { sides: 5, steps: 8 });
    }
  },

  hall(k, random, fine, variant) {
    k.loft([[-1.5, 26.6, 18.6, 1.6], [2, 26, 18, 1.6], [9.4, 25.4, 17.4, 1.4], [11, 23.4, 15.4, 1.2]], { finish: armour, bevel: fine ? 0.25 : 0.05 });
    if (!fine) return;
    for (const side of [0, 180]) {
      k.within({ turn: [0, side, 0] }, () => {
        for (let i = -3; i <= 3; i++) k.box([0.9, 10.6, 1.2], { at: [i * 3.9, 4.4, 9], turn: [-2, 0, 0], finish: frame });
        bays(k, random, 8, [24, 7.5], { at: [0, 4.6, 8.9] });
      });
      k.within({ turn: [0, side + 90, 0] }, () => {
        k.box([7, 7.4, 0.7], { at: [0, 3, 12.9], finish: dark });
        k.box([8.2, 0.8, 1.6], { at: [0, 7.2, 13], finish: accent });
        k.box([3.4, 0.16, 0.2], { at: [0, 6.5, 13.4], finish: glow });
        bays(k, random, 5, [16, 7.5], { at: [0, 4.6, 12.9] });
      });
    }
    machinery(k, random, 11, [21, 10.9, 13]);
    if (variant) k.turned([[2.6, 10], [2.4, 16], [2.7, 16.3], [2.7, 17.2], [2.2, 17.4], [2.1, 21], [1.7, 21], [1.7, 19]], { at: [-6, 0, 2], sides: 16, finish: accent });
    k.pipe([[9, 11, 4], [9, 14, 4], [4, 14.4, 4], [2, 14, -3], [2, 10.6, -4]], 0.5, { sides: 7, steps: 22, finish: rubber });
  },

  gate(k, random, fine) {
    for (const side of [-1, 1]) {
      k.within({ at: [side * 21, 0, 0], mirror: side < 0 }, () => {
        k.loft([[-1.5, 11, 15, 1.6], [10, 10, 14, 1.6], [44, 8.4, 11, 1.4], [62, 9.6, 12, 1.4]], { finish: armour, bevel: fine ? 0.3 : 0.05 });
        if (!fine) return;
        for (const z of [-1, 1]) k.box([1.4, 46, 1.6], { at: [-1.8, 25, z * 6.6], turn: [z * -1.6, 0, 0], finish: frame });
        k.box([0.3, 26, 0.3], { at: [-4.75, 26, 0], turn: [0, 0, -1.2], finish: glow });
        bays(k, random, 12, [11, 40], { at: [4.7, 24, 0], turn: [0, 90, 0] });
        bays(k, random, 9, [8, 40], { at: [0, 24, 6.3] });
        bays(k, random, 9, [8, 40], { at: [0, 24, -6.3], turn: [0, 180, 0] });
        machinery(k, random, 4, [8, 61.8, 10]);
      });
    }
    k.loft([[46, 52, 8, 1.2], [49, 53, 10, 1.4], [57, 53, 10, 1.4], [60, 48, 7, 1.2]], { finish: armour, bevel: fine ? 0.3 : 0.05 });
    if (!fine) return;
    for (let i = -5; i <= 5; i++) k.box([1, 11.6, 11], { at: [i * 4.7, 53, 0], finish: i % 2 ? frame : accent });
    for (const z of [0, 180]) bays(k, random, 14, [48, 8], { at: [0, 53, z ? -5 : 5], turn: [0, z, 0] });
    machinery(k, random, 9, [42, 59.8, 6]);
    for (let i = 0; i < 7; i++) {
      const x = (random() - 0.5) * 34;
      k.pipe([[x, 46.4, 1], [x + 0.6, 42, 1.4], [x + 0.2, 41 - random() * 9, 1.1]], 0.12, { sides: 5, steps: 8 });
    }
  },

  barrier(k, random, fine, variant) {
    k.plate([[-3.6, -0.3], [3.6, -0.3], [3.6, 1.7], [2.7, 2.7], [-2.7, 2.7], [-3.6, 1.7]], 0.42, { at: [0, 0, 0.2], turn: [-6, 0, 0], bevel: 0.1, finish: armour });
    k.box([7.4, 0.5, 1.7], { at: [0, 0.08, -0.05], taper: [0.98, 0.7], finish: frame });
    if (!fine) return;
    for (const x of [-2.6, 0, 2.6]) k.box([0.34, 2.7, 0.4], { at: [x, 1.2, -0.35], turn: [20, 0, 0], finish: frame });
    k.plate([[-1.5, -0.55], [1.5, -0.55], [1.2, 0.55], [-1.2, 0.55]], 0.1, { at: [variant - 1, 1.25, 0.5], turn: [-6, 0, 0], bevel: 0.04, finish: brass });
    for (const x of [-3.1, 3.1]) k.box([0.5, 1.3, 0.3], { at: [x, 0.95, 0.6], turn: [-6, 0, 0], finish: accent });
    k.box([5.4, 0.16, 0.5], { at: [0, 2.65, 0.05], finish: frame });
  },

  block(k, random, fine, variant) {
    const tilt = variant === 2 ? [9, 0, -7] : [0, 0, 0];
    k.within({ turn: tilt }, () => {
      k.loft([[-0.5, 4.3, 3.1, 0.16], [2.8, 4.3, 3.1, 0.16]], { finish: variant === 1 ? brass : armour, bevel: 0.1 });
      if (!fine) return;
      for (let i = 0; i < 5; i++) for (const z of [-1, 1]) k.box([0.34, 2.7, 0.14], { at: [(i - 2) * 0.85, 1.2, z * 1.6], finish: frame });
      for (const x of [-1, 1]) k.box([0.12, 2.3, 2.2], { at: [x * 2.18, 1.2, 0], finish: dark });
      for (const y of [0, 2.62]) for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([0.42, 0.42, 0.42], { at: [x * 2, y, z * 1.42], finish: accent });
      if (variant === 1) girders(k, random, 5, [3, 2.8, 2], 1.6);
    });
  },

  pylon(k, random, fine, variant) {
    const broken = variant === 1;
    k.box([1.5, 1.6, 1.5], { at: [0, 0.3, 0], taper: [0.7, 0.7], finish: frame });
    k.turned([[0.36, 0], [0.3, broken ? 7 : 9], [0.22, broken ? 7.6 : 15]], { sides: 8, finish: frame });
    if (broken) return k.box([0.36, 6.4, 0.36], { at: [1.6, 5.4, 0.3], turn: [0, 0, 152], finish: frame });
    k.box([0.34, 0.34, 4.2], { at: [0, 14.8, 1.8], turn: [-7, 0, 0], finish: frame });
    k.box([0.5, 0.26, 1.9], { at: [0, 14.98, 3.3], turn: [-7, 0, 0], finish: accent });
    k.box([0.34, 0.06, 1.5], { at: [0, 14.82, 3.3], turn: [-7, 0, 0], finish: glow });
    if (fine) k.box([0.7, 1.5, 0.5], { at: [0, 3, 0.3], finish: dark });
  },

  pile(k, random, fine) {
    for (let i = 0; i < (fine ? 20 : 6); i++) {
      const [way, out] = [random() * 6.28, random() ** 0.7 * 4];
      const big = (1.25 - out / 5) * (0.7 + random());
      const at = [Math.cos(way) * out, big * 0.22, Math.sin(way) * out];
      const turn = [(random() - 0.5) * 70, random() * 360, (random() - 0.5) * 70];
      const kind = random();
      if (kind < 0.45) k.box([1.5 * big, 0.3 + 0.3 * random(), 1.1 * big], { at, turn, finish: armour });
      else if (kind < 0.75) k.box([0.22, 0.22, 2 + 3 * random()], { at: [at[0], at[1] + 0.4, at[2]], turn: [turn[0] * 0.6, turn[1], 0], finish: random() < 0.4 ? brass : frame });
      else k.box([0.8 * big, 0.7 * big, 0.7 * big], { at, turn, finish: accent });
    }
  },

  pipes(k, random, fine) {
    for (const x of [-11, 11]) {
      for (const z of [-1, 1]) k.box([0.8, 14, 0.8], { at: [x, 5.6, z * 2], turn: [z * -5, 0, 0], finish: frame });
      k.box([1.4, 0.8, 5.4], { at: [x, 11.2, 0], finish: frame });
      if (fine) k.box([0.5, 0.5, 4.6], { at: [x, 5, 0], finish: frame });
    }
    for (const [z, r, finish] of [[-1.35, 0.85, armour], [0.4, 0.6, brass], [1.6, 0.45, frame]]) {
      k.turned([[r, -15], [r, 15]], { at: [0, 11.6 + r, z], turn: [0, 0, 90], sides: fine ? 14 : 6, finish });
      if (fine) for (let x = -12; x <= 12; x += 6) k.drum(r * 1.2, 0.35, { at: [x, 11.6 + r, z], turn: [0, 0, 90], sides: 12, bevel: 0.05, finish: accent });
    }
  },

  /** The great spire in the middle: broken, and still burning inside. */
  core(k, random, fine) {
    const bevel = fine ? 0.5 : 0.1;
    k.loft([eight(-2, 56), eight(16, 53), eight(34, 42)], { finish: armour, bevel });
    k.loft([eight(33, 37), eight(90, 33)], { finish: dark, bevel });
    k.loft([eight(89, 26), eight(170, 19)], { finish: dark, bevel });
    for (let i = 0; i < 8; i++) {
      k.within({ turn: [0, i * 45, 0] }, () => {
        const whole = [1, 0.86, 1, 0.62, 0.9, 1, 0.74, 0.95][i];
        // Slabs of armour, standing off the glowing inside.
        k.plate([[-6.6, 30], [6.6, 30], [6.1, 60], [5.7, 90 * whole], [1.4, 94 * whole], [-2.6, 87 * whole], [-5.7, 91 * whole], [-6.1, 60]], 2.2, { at: [0, 0, 19.3], turn: [-2, 0, 0], bevel: 0.5, finish: armour });
        k.plate([[-4.4, 86], [4.4, 86], [3.8, 130], [3.1, 172 * whole], [-0.8, 178 * whole], [-3.2, 165 * whole], [-3.8, 130]], 1.7, { at: [0, 0, 13.6], turn: [-1.6, 0, 0], bevel: 0.4, finish: armour });
        k.box([0.8, 60, 0.6], { at: [0, 62, 18.4], turn: [-2, 0, 0], finish: glow });
        k.box([0.6, 76, 0.5], { at: [0, 130, 12.4], turn: [-2, 0, 0], finish: glow });
        k.box([4.6, 52, 12], { at: [0, 20, 27], taper: [0.5, 0.2], slant: [0, -6], finish: frame });
        if (!fine) return;
        k.box([1.6, 46, 2.4], { at: [7.4, 58, 20], turn: [-2, 0, 0], finish: accent });
        bays(k, random, 16, [11, 50], { at: [0, 60, 20.6], turn: [-2, 0, 0] });
        bays(k, random, 12, [7, 60], { at: [0, 128, 13.2], turn: [-1.6, 0, 0] });
        bays(k, random, 12, [20, 14], { at: [0, 10, 26.2], turn: [-6, 0, 0] });
      });
    }
    for (const [y, wide] of [[45, 43], [68, 41], [88, 41], [112, 30], [140, 27.5], [168, 25]]) k.loft([eight(y, wide), eight(y + 2.4, wide)], { finish: frame, bevel });
    // Its top has broken and leans.
    k.within({ at: [3, 168, 2], turn: [9, 20, -8] }, () => {
      k.loft([eight(0, 15), eight(26, 9.5)], { finish: armour, bevel });
      k.loft([eight(25, 6), eight(58, 0.8)], { finish: accent, bevel: 0.1 });
      if (fine) for (let i = 0; i < 8; i++) k.within({ turn: [0, i * 45, 0] }, () => k.box([0.8, 27, 1.4], { at: [0, 12, 6.9], turn: [-6, 0, 0], finish: frame }));
    });
    if (fine) girders(k, random, 26, [26, 168, 26], 14);
  },

  /** A ship that came down, its nose in the ground. x runs along it. */
  wreck(k, random, fine) {
    const bevel = fine ? 0.4 : 0.05;
    k.within({ turn: [0, 0, 0] }, () => {
      const hull = (list, finish) => k.within({ turn: [0, 0, -90] }, () => k.loft(list.map(([x, high, wide, y, corner]) => [x, high, wide, corner ?? high * 0.24, -y, 0]), { finish, bevel }));
      hull([[-60, 16, 20, 9], [-46, 21, 25, 9.4], [-14, 21, 26, 8.4], [2, 17, 24, 7]], armour);
      hull([[6, 21, 25, 8.4], [24, 24, 27, 8], [30, 19, 22, 7]], armour);
      hull([[34, 15, 19, 5.4], [50, 11, 15, 3.4], [68, 5, 7, 0.6]], armour);
      for (const x of [-6, -1.5, 3.5, 8, 28, 32, 36]) hull([[x, 17.5, 22.5, 7.4], [x + 0.9, 17.5, 22.5, 7.4]], frame); // ribs where the skin is gone
      k.loft([[14, 22, 9, 2, -30, 0], [24, 13, 6, 1.6, -34, 0]], { finish: frame, bevel });
      for (const z of [-1, 1]) {
        k.within({ at: [-52, 9, z * 13], turn: [0, 0, 90] }, () => k.turned([[4.4, -14], [5, -9], [5, 8], [4.2, 14], [3.2, 14], [3, 6], [0, 5]], { sides: fine ? 20 : 10, finishes: [accent, armour, armour, frame, dark, glow] }));
        k.box([26, 1.6, 15], { at: [-26, 9, z * 19], turn: [z * 9, z * -13, 0], taper: [0.6, 1], finish: armour });
      }
      if (!fine) return;
      for (let i = 0; i < 6; i++) k.box([5.5, 0.5, 15], { at: [-50 + i * 9, 20.2 - i * 0.2, 0], finish: i % 2 ? frame : accent });
      bays(k, random, 26, [50, 9], { at: [-32, 9, 12.6] });
      bays(k, random, 26, [50, 9], { at: [-32, 9, -12.6], turn: [0, 180, 0] });
      bays(k, random, 12, [20, 9], { at: [16, 9, 13] });
      bays(k, random, 12, [20, 9], { at: [16, 9, -13], turn: [0, 180, 0] });
      girders(k, random, 26, [44, 14, 20], 6);
    });
  },
};

export const MADE = Object.keys(MAKE);
export const VARIANTS = { bastion: 3, spire: 3, ruin: 3, hall: 2, barrier: 3, block: 3, pylon: 2 };

/** One kind of building: its shape, with soft shadows in its corners. fine: with all its parts. */
export function buildTower(kind, variant, fine) {
  const k = createKit({ tile: 1 });
  k.begin(0);
  MAKE[kind](k, randomFrom(kind.length * 977 + variant * 131 + 7), fine, variant);
  const geometry = k.build();
  geometry.computeBoundingSphere();
  const { radius } = geometry.boundingSphere;
  if (fine) shade(geometry, [new Matrix4()], [], Math.max(0.16, radius / 42));
  geometry.deleteAttribute('skinIndex');
  return geometry;
}
