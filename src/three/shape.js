import { BufferAttribute, BufferGeometry, Mesh } from 'three';

// The car as plain shapes, for working out where light gets.

/**
 * Many meshes as one, in metres. extras: what to keep of each corner besides its place: normal,
 * pass (how much light gets through it) or spot (its number in the cabin, see daylight.js).
 */
export function shapeOf(meshes, extras, material) {
  const total = meshes.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0);
  const lists = { position: new Float32Array(total * 3) };
  for (const name of extras) lists[name] = new Float32Array(total * (name === 'normal' ? 3 : 1));
  const index = new Uint32Array(meshes.reduce((sum, { geometry }) => sum + geometry.index.count, 0));
  let corner = 0;
  let next = 0;
  for (const { geometry, matrixWorld: { elements: m }, material: { transparent, opacity } } of meshes) {
    const { position, normal, spot } = geometry.attributes;
    const corners = geometry.index.array;
    for (let i = 0; i < corners.length; i++) index[next++] = corner + corners[i];
    for (let i = 0; i < position.count; i++, corner++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      for (let k = 0; k < 3; k++) lists.position[corner * 3 + k] = m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12];
      if (lists.normal) for (let k = 0; k < 3; k++) lists.normal[corner * 3 + k] = m[k] * normal.getX(i) + m[k + 4] * normal.getY(i) + m[k + 8] * normal.getZ(i);
      if (lists.pass) lists.pass[corner] = transparent ? 1 - opacity : 1;
      if (lists.spot && spot) lists.spot[corner] = spot.getX(i);
    }
  }
  const geometry = new BufferGeometry().setIndex(new BufferAttribute(index, 1));
  for (const [name, list] of Object.entries(lists)) geometry.setAttribute(name, new BufferAttribute(list, name === 'position' || name === 'normal' ? 3 : 1));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = total > 0; // such as the glass of something that has none, like an engine
  return mesh;
}

/** Draws only how much light gets through. */
export const FLAT = {
  vertexShader: 'attribute float pass; varying float vPass; void main() { vPass = pass; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', // a copy that follows a part has the part's moves
  fragmentShader: 'varying float vPass; void main() { gl_FragColor = vec4(vPass); }',
  toneMapped: false,
};
