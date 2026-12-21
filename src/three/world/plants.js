import { Color, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, random } from './noise.js';

// Gum trees and low scrub, thickest near the road, with clearings. None on the cliffs,
// the beach, or the cuttings and embankments.

export function createPlants(road, land) {
  const next = random(9137);
  const trees = [];
  const shrubs = [];
  const p = {};
  const q = {};
  const kinds = [
    { list: trees, from: 6, spread: 210, chance: 0.8, steepest: 0.5 },
    { list: shrubs, from: 3.4, spread: 120, chance: 0.85, steepest: 0.9 },
  ];
  for (let s = 0; s < road.length; s += 2.4) {
    road.at(s, p);
    for (const side of [1, -1]) {
      for (const { list, from, spread, chance, steepest } of kinds) {
        if (next() > chance) continue;
        const d = side * (road.half + from + next() ** 1.7 * spread);
        const along = (next() - 0.5) * 3;
        const x = p.x + p.tz * d + p.tx * along;
        const z = p.z - p.tx * d + p.tz * along;
        if (noise(x / 55, z / 55) < -0.3) continue; // a clearing
        if (road.nearest(x, z, road.half + from - 0.5, q)) continue; // too close to another part of the road
        const y = land.height(x, z);
        if (y < 3.5 || Math.abs(y - land.natural(x, z)) > 0.6) continue;
        const slope = Math.hypot(land.height(x + 1.5, z) - land.height(x - 1.5, z), land.height(x, z + 1.5) - land.height(x, z - 1.5)) / 3;
        if (slope < steepest) list.push([x, y, z, next(), next()]);
      }
    }
  }
  return [
    grove(gumTree(), trees, { tall: [0.75, 1.35], colours: ['#ffffff', '#d8e0b8', '#c7cfa2', '#e6dcc0'], name: 'trees' }),
    grove(shrub(), shrubs, { tall: [0.55, 1.6], colours: ['#ffffff', '#cfd6aa', '#b7c08f'], name: 'scrub' }),
  ];
}

/** A pale trunk under three open clumps of leaves. */
function gumTree() {
  const trunk = coloured(new CylinderGeometry(0.11, 0.2, 5.4, 5).translate(0, 2.7, 0).toNonIndexed(), '#b7ab99');
  const crowns = [
    [0.7, 5.7, 0.2, 1.9, '#566a39'],
    [-0.8, 6.2, -0.4, 1.7, '#4c5f33'],
    [0.1, 7.1, 0.5, 1.5, '#5f7240'],
  ].map(([x, y, z, size, colour]) => coloured(new IcosahedronGeometry(size, 0).scale(1.25, 0.72, 1.25).translate(x, y, z), colour));
  return mergeGeometries([trunk, ...crowns]);
}

function shrub() {
  return coloured(new IcosahedronGeometry(1, 0).scale(1.3, 0.75, 1.3).translate(0, 0.4, 0), '#4b5930');
}

function coloured(geometry, hex) {
  const colour = new Color(hex);
  const values = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < values.length; i += 3) values.set([colour.r, colour.g, colour.b], i);
  geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
  return geometry;
}

function grove(geometry, places, { tall, colours, name }) {
  const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }), places.length);
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const tint = colours.map((hex) => new Color(hex));
  places.forEach(([x, y, z, a, b], i) => {
    const size = tall[0] + (tall[1] - tall[0]) * a;
    matrix.compose(new Vector3(x, y - 0.15, z), turn.setFromAxisAngle(up, b * Math.PI * 2), new Vector3(size * (0.85 + 0.3 * b), size, size * (0.85 + 0.3 * a)));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tint[Math.floor(((a * 7.31 + b * 3.17) % 1) * tint.length)]);
  });
  mesh.name = name;
  mesh.computeBoundingSphere();
  return mesh;
}
