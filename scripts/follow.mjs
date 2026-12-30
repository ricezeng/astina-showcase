// Finds out where something is in every frame of a video, for the frame that follows it on the page:
// a car on a road, or anything else that is darker than what it moves over. media.mjs runs this for a
// cut in media.config.json that says where the thing is in its first frame.

import { spawn } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

const DARK = 0.55; // how dark it is at most, compared with what is round it
const ROOM = 0.45; // how far round the last place to look, in parts of its size
const STEP = 0.03; // how far each side of its box may move from one frame to the next, in the same parts
const SHRINK = 0.001; // how much lower it may get from one frame to the next. Turning round makes a car wider or narrower, but not much lower
const ON_TOP = 0.7; // how far above the largest dark part others belong to it too: a car's roof is above its windows, which are lighter
const SMOOTH = 0.45; // seconds over which the way it moves is evened out
const EACH = 0.25; // seconds from one place in the list to the next

/**
 * box: where it is in the first frame, [left, top, right, bottom] as fractions of the picture.
 * fade: for how many seconds the end dissolves into the beginning, where nothing can be found.
 * Returns { every, at }: a place for every so many seconds, all round the loop. Each is four numbers, in
 * ten-thousandths of the picture: its middle across and down, its width and its height. They are kept as
 * text, "4638 6630 443 593,4640 ...", which stays short on the page.
 */
export async function follow(file, [l, t, r, b], { width, height, fps, fade }) {
  const boxes = [];
  let last = [l * width, t * height, r * width, b * height];
  for await (const frame of framesOf(file, width * height)) {
    last = findIn(frame, last, width, height);
    boxes.push(last);
  }
  const clear = boxes.slice(0, Math.round(boxes.length - fade * fps));
  const ways = [
    (box) => (box[0] + box[2]) / 2 / width,
    (box) => (box[1] + box[3]) / 2 / height,
    (box) => (box[2] - box[0]) / width,
    (box) => (box[3] - box[1]) / height,
  ].map((measure) => even(clear.map(measure), SMOOTH * fps));
  const at = [];
  for (let time = 0; time < boxes.length / fps - 1e-6; time += EACH) {
    const i = time * fps;
    const back = Math.max(0, (i - clear.length + 1) / (boxes.length - clear.length + 1)); // over the dissolve it goes over to where it begins
    at.push(ways.map((way) => {
      const own = between(way, Math.min(i, clear.length - 1));
      return Math.round((own + (way[0] - own) * back * back * (3 - 2 * back)) * 1e4);
    }).join(' '));
  }
  return { every: EACH, at: at.join(',') };
}

/** Every frame, as one brightness per pixel. */
async function* framesOf(file, size) {
  const { stdout } = spawn(ffmpeg, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let parts = [];
  let held = 0;
  for await (const part of stdout) {
    parts.push(part);
    held += part.length;
    if (held < size) continue;
    let all = Buffer.concat(parts);
    for (; all.length >= size; all = all.subarray(size)) yield all.subarray(0, size);
    parts = [all];
    held = all.length;
  }
}

/** Looks round the last box for the dark shape that is where the thing was, and returns the box round that. */
function findIn(frame, [l, t, r, b], width, height) {
  const [wide, high] = [r - l, b - t];
  const [x0, x1] = [Math.max(0, Math.floor(l - wide * ROOM)), Math.min(width, Math.ceil(r + wide * ROOM))];
  const [y0, y1] = [Math.max(0, Math.floor(t - high * ROOM)), Math.min(height, Math.ceil(b + high * ROOM))];
  const round = [];
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) if (x < l || x > r || y < t || y > b) round.push(frame[y * width + x]);
  const dark = DARK * round.sort((p, q) => p - q)[round.length >> 1];
  const inMiddle = (x, y) => Math.abs(x - (l + r) / 2) < wide * 0.3 && Math.abs(y - (t + b) / 2) < high * 0.3;

  const shapes = darkShapes(frame, dark, [x0, y0, x1, y1], width, inMiddle);
  const main = shapes.reduce((best, shape) => (shape.covers > (best?.covers ?? 0) ? shape : best), null);
  if (!main) return [l, t, r, b]; // lost for a moment: it stays where it was
  const box = main.box();
  // What sits on top of it and doesn't stick out sideways, as a railing behind it would
  for (const shape of shapes) {
    if (shape === main || shape.size < main.size * 0.004) continue;
    const [left, top, right, bottom] = shape.box();
    const room = wide * 0.04;
    if (left >= box[0] - room && right <= box[2] + room && bottom <= box[3] && top >= box[3] - ON_TOP * wide) box[1] = Math.min(box[1], top);
  }
  box[1] = Math.min(box[1], box[3] - high * (1 - SHRINK)); // light parts at the top, such as a roof that mirrors the sky, are easily missed
  const move = (from, to, most) => from + Math.min(most, Math.max(-most, to - from));
  return [move(l, box[0], STEP * wide), move(t, box[1], STEP * high), move(r, box[2], STEP * wide), move(b, box[3], STEP * high)];
}

/** All the dark shapes in a part of the picture: how big each is, how much of the middle it covers, and the box round it. */
function darkShapes(frame, dark, [x0, y0, x1, y1], width, inMiddle) {
  const [across, down] = [x1 - x0, y1 - y0];
  const seen = new Uint8Array(across * down);
  const isDark = (spot) => frame[(y0 + Math.floor(spot / across)) * width + x0 + (spot % across)] < dark;
  const shapes = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !isDark(start)) continue;
    const [columns, rows] = [new Int32Array(across), new Int32Array(down)];
    const shape = { size: 0, covers: 0, box: () => [...ends(columns, shape.size, x0), ...ends(rows, shape.size, y0)].map((_, i, all) => all[[0, 2, 1, 3][i]]) };
    const todo = [start];
    seen[start] = 1;
    while (todo.length) {
      const spot = todo.pop();
      const [i, j] = [spot % across, Math.floor(spot / across)];
      shape.size++;
      columns[i]++;
      rows[j]++;
      if (inMiddle(x0 + i, y0 + j)) shape.covers++;
      for (const [p, q] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        const next = q * across + p;
        if (p < 0 || p >= across || q < 0 || q >= down || seen[next] || !isDark(next)) continue;
        seen[next] = 1;
        todo.push(next);
      }
    }
    shapes.push(shape);
  }
  return shapes;
}

/** Where a shape begins and ends, leaving out thin bits that stick out, such as a shadow. */
function ends(counts, size, offset) {
  const least = size * 0.004;
  let sum = 0;
  let first = 0;
  while (first < counts.length && (sum += counts[first]) < least) first++;
  sum = 0;
  let last = counts.length - 1;
  while (last > first && (sum += counts[last]) < least) last--;
  return [offset + first, offset + last + 1];
}

/** Evens out a list of numbers: first the ones that jump, then the rest, with weights that fall off on both sides. */
function even(list, over) {
  const reach = Math.round(over);
  const calm = list.map((_, i) => {
    const near = list.slice(Math.max(0, i - reach), i + reach + 1).sort((a, b) => a - b);
    return near[near.length >> 1];
  });
  const end = calm.length - 1;
  const beyond = (i) => (i < 0 ? 2 * calm[0] - calm[Math.min(end, -i)] : i > end ? 2 * calm[end] - calm[Math.max(0, 2 * end - i)] : calm[i]); // past an end the list goes on as it came
  return calm.map((_, i) => {
    let [sum, share] = [0, 0];
    for (let k = -2 * reach; k <= 2 * reach; k++) {
      const weight = Math.exp(-0.5 * (k / over) ** 2);
      sum += beyond(i + k) * weight;
      share += weight;
    }
    return sum / share;
  });
}

function between(list, i) {
  const from = Math.min(list.length - 1, Math.floor(i));
  return list[from] + ((list[from + 1] ?? list[from]) - list[from]) * (i - from);
}
