import { createLand } from './land.js';
import { grassIn, plantsIn } from './growth.js';
import { buildTile } from './tile.js';

// Builds squares of the land and the plants on them away from the page: see builder.js. Each
// message asks for one thing; the answer gives its numbers back.

const land = createLand();

self.onmessage = ({ data }) => {
  if (data.type === 'tile') {
    const tile = buildTile(land, data.x0, data.z0, data.size);
    const { position, normal, cover, vary, tint } = tile;
    self.postMessage({ id: data.id, ...tile }, [position.buffer, normal.buffer, cover.buffer, vary.buffer, tint.buffer]);
  } else if (data.type === 'plants' || data.type === 'grass') {
    const plants = (data.type === 'plants' ? plantsIn : grassIn)(land, data.cx, data.cz);
    self.postMessage({ id: data.id, ...plants }, Object.values(plants).map((list) => list.buffer));
  }
};
