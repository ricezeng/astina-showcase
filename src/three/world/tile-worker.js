import { createLand } from './land.js';
import { grassIn, plantsIn } from './growth.js';
import { bakeSeabed } from './seabed.js';
import { buildTile, tileSwell } from './tile.js';

// Builds squares of the land and the plants on them, and the maps of the sea bed, away from the
// page: see builder.js. Each message asks for one thing; the answer gives its numbers back, except
// for the near map of the sea bed made elsewhere, which is only kept.

const land = createLand();
let near = null; // the near map of the sea bed, once there is one: squares built until then have no swell

self.onmessage = ({ data }) => {
  if (data.type === 'tile') {
    const tile = buildTile(land, data.x0, data.z0, data.size, near);
    const { position, normal, cover, vary, tint, swell } = tile;
    self.postMessage({ id: data.id, ...tile }, [position.buffer, normal.buffer, cover.buffer, vary.buffer, tint.buffer, swell.buffer]);
  } else if (data.type === 'plants' || data.type === 'grass') {
    const plants = (data.type === 'plants' ? plantsIn : grassIn)(land, data.cx, data.cz);
    self.postMessage({ id: data.id, ...plants }, Object.values(plants).map((list) => list.buffer));
  } else if (data.type === 'sea') {
    if (data.name === 'near') near ??= bakeSeabed(land, 'near');
    const bed = data.name === 'near' ? { ...near, data: near.data.slice(), slow: near.slow.slice() } : bakeSeabed(land, data.name);
    self.postMessage({ id: data.id, ...bed }, [bed.data.buffer, bed.slow.buffer]);
  } else if (data.type === 'swell') {
    const swell = tileSwell(data.x0, data.z0, data.size, near);
    self.postMessage({ id: data.id, swell }, [swell.buffer]);
  } else if (data.type === 'seabed') {
    near = data.bed;
  }
};
