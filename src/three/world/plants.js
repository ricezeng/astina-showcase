import {
  BufferGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial,
  Quaternion, RepeatWrapping, RGBAFormat, ShaderChunk, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas } from '../textures.js';
import { breathe } from './air.js';
import { noise, random } from './noise.js';

// Gum trees and low scrub, thickest near the road, with clearings. None on the cliffs,
// the beach, or the cuttings and embankments. Their leaves are clusters of drawn leaves on
// crossed cards, lit as if each crown were round.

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
  const leaves = breathe(foliage(leafTexture()));
  const bark = breathe(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  return [
    ...grove(gumTree(random(31)), trees, { bark, leaves, tall: [0.75, 1.35], colours: ['#ffffff', '#e2e6cf', '#d3d9bb', '#ece4d0'], name: 'trees' }),
    ...grove(shrub(random(47)), shrubs, { bark, leaves, tall: [0.55, 1.5], colours: ['#ffffff', '#d9dec2', '#c4cba8'], name: 'scrub' }),
  ];
}

/** A pale, leaning trunk that forks into a few branches, with clusters of leaves round their ends. */
function gumTree(next) {
  const parts = [];
  const clusters = [];
  const trunk = new CylinderGeometry(0.13, 0.24, 6.4, 7, 3).translate(0, 3.2, 0);
  bend(trunk, 0.25, 0.1);
  parts.push(trunk);
  for (let k = 0; k < 5; k++) {
    const turn = (k / 5) * Math.PI * 2 + next() * 0.9;
    const lean = 0.5 + next() * 0.45;
    const long = 2.8 + next() * 1.8;
    const from = new Vector3(0.12, 3.9 + next() * 1.8, 0.05);
    const way = new Vector3(Math.sin(lean) * Math.cos(turn), Math.cos(lean), Math.sin(lean) * Math.sin(turn));
    const branch = new CylinderGeometry(0.045, 0.1, long, 5).translate(0, long / 2, 0);
    branch.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way)).translate(from.x, from.y, from.z);
    parts.push(branch);
    const end = from.clone().addScaledVector(way, long);
    clusters.push([end, 2.5 + next() * 0.9], [from.clone().addScaledVector(way, long * 0.5).add(new Vector3(0, 0.4, 0)), 2 + next() * 0.6]);
  }
  clusters.push([new Vector3(0.15, 7.4, 0.05), 2.6], [new Vector3(0.2, 6.2, -0.4), 2.2]);
  return { bark: coloured(mergeGeometries(parts.map((part) => part.toNonIndexed())), '#bdb3a2'), leaves: crown(clusters, new Vector3(0.1, 6.6, 0), next) };
}

/** Low, round clumps of leaves with no trunk to speak of. */
function shrub(next) {
  const clusters = [];
  for (let k = 0; k < 4; k++) {
    const turn = (k / 4) * Math.PI * 2 + next();
    clusters.push([new Vector3(Math.cos(turn) * 0.55, 0.55 + next() * 0.35, Math.sin(turn) * 0.55), 1.1 + next() * 0.5]);
  }
  clusters.push([new Vector3(0, 1.05, 0), 1.2]);
  const stems = new CylinderGeometry(0.03, 0.05, 0.7, 4).translate(0, 0.35, 0);
  return { bark: coloured(stems.toNonIndexed(), '#6d6250'), leaves: crown(clusters, new Vector3(0, 0.7, 0), next) };
}

/** Leans a cylinder over by lean metres at its top, curving as it goes. */
function bend(geometry, lean, sway) {
  const { position } = geometry.attributes;
  let top = 0;
  for (let i = 0; i < position.count; i++) top = Math.max(top, position.getY(i));
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i) / top;
    position.setX(i, position.getX(i) + lean * t * t);
    position.setZ(i, position.getZ(i) + sway * Math.sin(t * 3));
  }
}

/**
 * Each cluster as three cards crossing each other, turned at random. Their normals point away
 * from the middle of the whole crown, so that it is lit as one round mass: lighter on the side
 * of the sun and darker on the other.
 */
function crown(clusters, middle, next) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colours = [];
  const axis = new Vector3();
  const turn = new Quaternion();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  for (const [centre, size] of clusters) {
    const shade = 0.82 + next() * 0.3;
    const tilt = new Quaternion().setFromAxisAngle(axis.set(next() - 0.5, 0, next() - 0.5).normalize(), (next() - 0.5) * 0.8);
    for (let card = 0; card < 3; card++) {
      turn.setFromAxisAngle(axis.set(0, 1, 0), (card / 3) * Math.PI + next() * 0.3).premultiply(tilt);
      for (const [u, v] of corners) {
        const point = new Vector3(u * size * 0.5, v * size * 0.5, 0).applyQuaternion(turn).add(centre);
        const out = point.clone().sub(middle).normalize().multiplyScalar(0.8).add(new Vector3(0, 0.45, 0)).normalize();
        positions.push(point.x, point.y, point.z);
        normals.push(out.x, out.y, out.z);
        uvs.push((u + 1) / 2, (1 - v) / 2);
        colours.push(shade, shade, shade);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return geometry;
}

function coloured(geometry, hex) {
  const colour = new Color(hex);
  const values = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < values.length; i += 3) values.set([colour.r, colour.g, colour.b], i);
  geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

/** The material of the leaves: cut out of the cards, with edges smoothed by the several samples a pixel has. */
function foliage(map) {
  const material = new MeshStandardMaterial({ map, vertexColors: true, side: DoubleSide, alphaTest: 0.5, alphaToCoverage: true, roughness: 0.7 });
  material.onBeforeCompile = (shader) => {
    // Both sides of a card face away from the middle of the crown.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  material.customProgramCacheKey = () => 'leaves';
  return material;
}

/**
 * Hanging, narrow gum leaves in a loose clump, olive to grey-green, on nothing. The smaller copies
 * for things far off are made here too, so that each covers as much as the full-size picture.
 */
function leafTexture() {
  const size = 256;
  const [, g] = canvas(size, size);
  const next = random(77);
  g.strokeStyle = '#5c4e3c';
  g.lineWidth = 2;
  for (let k = 0; k < 7; k++) {
    g.beginPath();
    g.moveTo(128 + (next() - 0.5) * 30, 200);
    g.quadraticCurveTo(128 + (next() - 0.5) * 160, 130, 128 + (next() - 0.5) * 200, 40 + next() * 80);
    g.stroke();
  }
  const greens = [[84, 100, 56], [112, 126, 88], [64, 80, 44], [98, 112, 66]];
  for (let k = 0; k < 340; k++) {
    const angle = next() * Math.PI * 2;
    const far = Math.sqrt(next()) * 108;
    const x = 128 + Math.cos(angle) * far;
    const y = 124 + Math.sin(angle) * far * 0.9;
    const [r, gg, b] = greens[Math.floor(next() * greens.length)];
    const light = 0.75 + next() * 0.45 + (128 - y) / 600; // lighter towards the top, where the sun is
    g.fillStyle = `rgb(${Math.min(255, r * light)}, ${Math.min(255, gg * light)}, ${Math.min(255, b * light)})`;
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 2 + (next() - 0.5) * 1.3); // mostly hanging
    const long = 9 + next() * 8;
    const wide = 1.8 + next() * 1.6;
    g.beginPath();
    g.moveTo(-long, 0);
    g.quadraticCurveTo(0, -wide * 2, long, 0);
    g.quadraticCurveTo(0, wide * 2, -long, 0);
    g.fill();
    g.restore();
  }
  const { data } = g.getImageData(0, 0, size, size);
  const mipmaps = coveringMips(data, size);
  const texture = new DataTexture(mipmaps[0].data, size, size, RGBAFormat);
  Object.assign(texture, { mipmaps, colorSpace: SRGBColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, generateMipmaps: false, anisotropy: 4, needsUpdate: true });
  return texture;
}

/**
 * Halves the picture down to one pixel. The colours are averaged where there are leaves, so no
 * dark edges creep in, and each copy's alpha is scaled until as much of it is past one half as in
 * the full-size one: far crowns stay as full as near ones.
 */
function coveringMips(data, size) {
  const covered = (alpha, scale) => {
    let n = 0;
    for (let i = 0; i < alpha.length; i++) if (alpha[i] * scale >= 127.5) n++;
    return n / alpha.length;
  };
  // Transparent pixels take the average leaf colour, so that nothing dark is blended in.
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c];
    count++;
  }
  const average = sum.map((v) => Math.round(v / Math.max(1, count)));
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 0) data.set(average, i);
  const goal = covered(Float32Array.from({ length: size * size }, (_, i) => data[i * 4 + 3]), 1);
  const levels = [{ data: new Uint8Array(data), width: size, height: size }];
  for (let width = size >> 1; width >= 1; width >>= 1) {
    const before = levels.at(-1).data;
    const wide = width * 2;
    const level = new Uint8Array(width * width * 4);
    const alpha = new Float32Array(width * width);
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        let a = 0;
        const rgb = [0, 0, 0];
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const i = ((y * 2 + dy) * wide + x * 2 + dx) * 4;
          const share = before[i + 3] + 1;
          a += share;
          for (let c = 0; c < 3; c++) rgb[c] += before[i + c] * share;
        }
        const o = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) level[o + c] = Math.round(rgb[c] / a);
        alpha[y * width + x] = (a - 4) / 4;
      }
    }
    // The scale that keeps the share of covered pixels, found by halving.
    let low = 1;
    let high = 16;
    for (let k = 0; k < 20; k++) {
      const scale = (low + high) / 2;
      if (covered(alpha, scale) < goal) low = scale;
      else high = scale;
    }
    for (let i = 0; i < alpha.length; i++) level[i * 4 + 3] = Math.min(255, Math.round(alpha[i] * high));
    levels.push({ data: level, width, height: width });
  }
  return levels;
}

/** One kind of plant at each place: its bark and its leaves, each drawn all at once. */
function grove({ bark, leaves }, places, { bark: barkMaterial, leaves: leafMaterial, tall, colours, name }) {
  const meshes = [new InstancedMesh(bark, barkMaterial, places.length), new InstancedMesh(leaves, leafMaterial, places.length)];
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const tint = colours.map((hex) => new Color(hex));
  places.forEach(([x, y, z, a, b], i) => {
    const size = tall[0] + (tall[1] - tall[0]) * a;
    matrix.compose(new Vector3(x, y - 0.15, z), turn.setFromAxisAngle(up, b * Math.PI * 2), new Vector3(size * (0.85 + 0.3 * b), size, size * (0.85 + 0.3 * a)));
    for (const mesh of meshes) {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint[Math.floor(((a * 7.31 + b * 3.17) % 1) * tint.length)]);
    }
  });
  meshes[0].name = `${name}: bark`;
  meshes[1].name = `${name}: leaves`;
  for (const mesh of meshes) mesh.computeBoundingSphere();
  return meshes;
}
