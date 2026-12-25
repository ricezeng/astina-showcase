import { fetched, picture } from '../pictures.js';

// The photographs of the coast, made by npm run media: its sky, the surfaces of its rock, grass,
// sand, gravel, road and concrete, and the leaves of its plants. All free to use: see README.md.

export const SURFACES = ['rock', 'hills', 'grass', 'sand', 'gravel', 'asphalt', 'concrete'];

/**
 * Fetches them from base, the address of their folder. phone: the smaller copies. after: what is
 * to come first, such as the car. Returns three promises: sky, then surfaces and leaves, which are
 * only asked for once the sky has come, and what is to come first. leaves: the sheet of leaves (see
 * scripts/plants.mjs), its picture and where each piece is on it.
 */
export function loadCoast(base, { phone = false, after = null } = {}) {
  const small = phone ? '-phone' : '';
  const sky = Promise.all([
    picture(`${base}/sky${small}.webp`, { colour: true, tiled: false }),
    picture(`${base}/sky-gain.webp`, { tiled: false }),
    fetched(`${base}/sky.json`).then((response) => response.json()),
  ]).then(([view, gain, settings]) => ({ view, gain, ...settings }));
  const first = Promise.all([sky, after].map((each) => Promise.resolve(each).catch(() => null)));
  const surfaces = first.then(async () => {
    const pairs = await Promise.all(SURFACES.map((name) => Promise.all([picture(`${base}/${name}${small}.webp`, { colour: true }), picture(`${base}/${name}-relief${small}.webp`)])));
    return Object.fromEntries(pairs.map(([colour, relief], i) => [SURFACES[i], { colour, relief }]));
  });
  const leaves = first.then(async () => {
    const [image, pieces] = await Promise.all([
      fetched(`${base}/leaves${small}.webp`).then((response) => response.blob()).then((blob) => createImageBitmap(blob)),
      fetched(`${base}/leaves.json`).then((response) => response.json()),
    ]);
    return { image, pieces };
  });
  return { sky, surfaces, leaves };
}
