import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from 'three';

// Black marks where tyres slide.

const PIECES = 1400; // the oldest make room for new ones
const LONG = 0.22; // metres of one piece
const WIDE = 0.085; // half a tyre

/** wheels: how many wheels leave marks. */
export function createTracks(wheels) {
  const place = new Float32Array(PIECES * 4 * 3);
  const shade = new Float32Array(PIECES * 4 * 4);
  const order = new Uint16Array(PIECES * 6);
  for (let i = 0; i < PIECES; i++) order.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(place, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('color', new BufferAttribute(shade, 4).setUsage(DynamicDrawUsage));
  geometry.setIndex(new BufferAttribute(order, 1));
  const material = new MeshBasicMaterial({ color: '#070709', vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  const ends = Array.from({ length: wheels }, () => ({ on: false, at: new Vector3(), left: new Vector3(), right: new Vector3(), dark: 0 }));
  const across = new Vector3();
  let next = 0;

  /** at: where wheel number k touches the road. dark: how black the mark is, 0 for none. */
  function mark(k, at, dark) {
    const end = ends[k];
    if (dark < 0.05) {
      end.on = false;
      return;
    }
    if (!end.on || end.at.distanceToSquared(at) > 9) {
      Object.assign(end, { on: true, dark: 0 });
      end.at.copy(at);
      end.left.copy(at);
      end.right.copy(at);
      return;
    }
    across.subVectors(at, end.at);
    const long = across.length();
    if (long < LONG) return;
    across.set(across.z, 0, -across.x).setLength(WIDE);
    const i = next * 4;
    next = (next + 1) % PIECES;
    if (end.dark === 0) {
      end.left.copy(end.at).add(across);
      end.right.copy(end.at).sub(across);
    }
    end.left.toArray(place, i * 3);
    end.right.toArray(place, i * 3 + 3);
    end.left.copy(at).add(across).toArray(place, i * 3 + 6);
    end.right.copy(at).sub(across).toArray(place, i * 3 + 9);
    for (let n = 0; n < 4; n++) shade.set([1, 1, 1, 0.62 * (n < 2 ? end.dark : dark)], (i + n) * 4);
    end.at.copy(at);
    end.dark = dark;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
  }

  function clear() {
    shade.fill(0);
    geometry.attributes.color.needsUpdate = true;
    for (const end of ends) end.on = false;
  }

  return { mesh, mark, clear };
}
