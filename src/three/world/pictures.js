import { fetched, picture } from '../pictures.js';

// The photographs of the coast, made by npm run media: its sky, and the surfaces of its rock,
// grass, sand, road and concrete. All free to use: see README.md.

export const SURFACES = ['rock', 'hills', 'grass', 'sand', 'asphalt', 'concrete'];

/**
 * Fetches them from base, the address of their folder. phone: the smaller copies. Returns two
 * promises: sky, then surfaces, which are only asked for once the sky has come.
 */
export function loadCoast(base, { phone = false } = {}) {
  const small = phone ? '-phone' : '';
  const sky = Promise.all([
    picture(`${base}/sky${small}.webp`, { colour: true, tiled: false }),
    picture(`${base}/sky-gain.webp`, { tiled: false }),
    fetched(`${base}/sky.json`).then((response) => response.json()),
  ]).then(([view, gain, settings]) => ({ view, gain, ...settings }));
  const surfaces = sky.catch(() => null).then(async () => {
    const pairs = await Promise.all(SURFACES.map((name) => Promise.all([picture(`${base}/${name}${small}.webp`, { colour: true }), picture(`${base}/${name}-relief${small}.webp`)])));
    return Object.fromEntries(pairs.map(([colour, relief], i) => [SURFACES[i], { colour, relief }]));
  });
  return { sky, surfaces };
}
