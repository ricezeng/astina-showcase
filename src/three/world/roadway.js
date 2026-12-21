import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, RepeatWrapping } from 'three';
import { randomFrom } from '../random.js';
import { canvas, texture } from '../textures.js';

// The road surface: asphalt with a white line along each edge and a double white line
// down the middle, as on the real bridge.

const ALONG = 16; // metres of road in one tile of the picture

export function createRoadway(road, renderer) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = {};
  const rings = Math.ceil(road.length / 2);
  for (let k = 0; k <= rings; k++) {
    const s = (k / rings) * road.length;
    road.at(s, p);
    for (const side of [1, -1]) positions.push(p.x + p.tz * road.half * side, p.y, p.z - p.tx * road.half * side);
    uvs.push(0, s / ALONG, 1, s / ALONG);
    if (k) {
      const a = 2 * k - 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); // facing up
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const map = asphalt();
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const material = new MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'roadway';
  mesh.receiveShadow = true;
  return mesh;
}

/** 8 m across and 16 m along, 64 pixels a metre. */
function asphalt() {
  const across = 512;
  const along = 1024;
  const metre = across / 8;
  const [element, g] = canvas(across, along);
  g.fillStyle = '#3a3c40';
  g.fillRect(0, 0, across, along);

  // Darker where the wheels run, in the middle of each lane.
  for (const lane of [2.05, 5.95]) {
    for (const wheel of [-0.8, 0.8]) {
      const middle = (lane + wheel) * metre;
      const band = g.createLinearGradient(middle - 0.45 * metre, 0, middle + 0.45 * metre, 0);
      band.addColorStop(0, 'rgba(20, 21, 24, 0)');
      band.addColorStop(0.5, 'rgba(20, 21, 24, 0.32)');
      band.addColorStop(1, 'rgba(20, 21, 24, 0)');
      g.fillStyle = band;
      g.fillRect(middle - 0.45 * metre, 0, 0.9 * metre, along);
    }
  }

  // Grain: light and dark stones in the mix.
  const random = randomFrom(4242);
  const image = g.getImageData(0, 0, across, along);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - 0.5) * 26 + (random() < 0.03 ? 30 : 0);
    for (let c = 0; c < 3; c++) image.data[i + c] = Math.max(0, Math.min(255, image.data[i + c] + grain));
  }
  g.putImageData(image, 0, 0);

  const line = (from, width) => {
    g.fillStyle = 'rgba(236, 236, 230, 0.92)';
    g.fillRect(from * metre, 0, width * metre, along);
  };
  line(0.3, 0.12); // edges
  line(8 - 0.42, 0.12);
  line(4 - 0.17, 0.1); // the double line in the middle
  line(4 + 0.07, 0.1);
  const result = texture(element);
  result.wrapS = result.wrapT = RepeatWrapping;
  return result;
}
