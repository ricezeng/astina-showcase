import { MeshStandardMaterial } from 'three';
import { breathe } from './air.js';
import { bushTile } from './bush.js';
import { SEA, WAVES } from './swell.js';

// What covers the land: sandstone where it is steep, in layers of lighter and darker rock; grass
// and scrub on the slopes and tops, with patches of bare dirt; sand down by the sea; gravel along
// the road and in the car parks. Each is a photographed surface (see pictures.js), laid on from the
// sides where the land is steep, so that cliffs show no stretched streaks, and in hexagons where it
// is gentle, so that it never repeats. Until the photos are here, each corner has its colour. Each
// wave that reaches the shore runs up the beach and splashes up the rocks (see swell.js).

/** GLSL shared with the road and the concrete. A relief picture holds the bumps in red and green and the roughness in blue. */
export const SURFACE = /* glsl */ `
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  struct Seen { vec3 colour; vec3 normal; float rough; };
  // The tilt a relief picture gives, along its u and v and out of it. Green points up the picture,
  // which is less v, as the pictures aren't turned over when they are loaded.
  vec3 tilted(vec4 relief) { vec2 t = (relief.xy * 2.0 - 1.0) * vec2(1.0, -1.0); return vec3(t, sqrt(max(0.05, 1.0 - dot(t, t)))); }
  // A surface seen from three sides, for steep ground. p: the place in the picture's units, n: the way the ground faces.
  Seen sides(sampler2D colourMap, sampler2D reliefMap, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    vec4 rx = texture2D(reliefMap, p.zy), ry = texture2D(reliefMap, p.xz), rz = texture2D(reliefMap, p.xy);
    vec3 tx = tilted(rx), ty = tilted(ry), tz = tilted(rz);
    // Each picture's bumps added to the ground's own way, so the three agree where they meet.
    tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x); ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y); tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
    Seen seen;
    seen.colour = texture2D(colourMap, p.zy).rgb * w.x + texture2D(colourMap, p.xz).rgb * w.y + texture2D(colourMap, p.xy).rgb * w.z;
    seen.normal = normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
    seen.rough = rx.b * w.x + ry.b * w.y + rz.b * w.z;
    return seen;
  }
  // A surface seen from above only, for gentle ground. at: the place in the picture.
  Seen above(sampler2D colourMap, sampler2D reliefMap, vec2 at, vec3 n) {
    vec4 r = texture2D(reliefMap, at); vec3 t = tilted(r);
    Seen seen;
    seen.colour = texture2D(colourMap, at).rgb;
    seen.normal = normalize(vec3(t.x + n.x, abs(t.z) * n.y, t.y + n.z));
    seen.rough = r.b;
    return seen;
  }
  // Hexagons (after Mikkelsen, 2022): a picture laid down in overlapping hexagons, each shifted by
  // its own random amount and blended where they meet, so that it never repeats. dx, dy: how much
  // at changes from one pixel to the next, found where every pixel works it out.
  vec2 shift(vec2 cell) { return fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453); }
  void hexagons(sampler2D colourMap, sampler2D reliefMap, vec2 at, vec2 dx, vec2 dy, out vec3 colour, out vec4 relief) {
    vec2 skewed = mat2(1.0, -0.57735027, 0.0, 1.15470054) * at * 3.4641016;
    vec2 base = floor(skewed);
    vec3 t = vec3(fract(skewed), 0.0); t.z = 1.0 - t.x - t.y;
    float s = step(0.0, -t.z), s2 = 2.0 * s - 1.0;
    vec3 w = vec3(-t.z * s2, s - t.y * s2, s - t.x * s2);
    vec2 a = at + shift(base + vec2(s)), b = at + shift(base + vec2(s, 1.0 - s)), c = at + shift(base + vec2(1.0 - s, s));
    vec3 ca = textureGrad(colourMap, a, dx, dy).rgb, cb = textureGrad(colourMap, b, dx, dy).rgb, cc = textureGrad(colourMap, c, dx, dy).rgb;
    // Sharp joins that favour the lighter picture, so the blend doesn't turn grey.
    vec3 k = mix(vec3(1.0), vec3(dot(ca, LUMA), dot(cb, LUMA), dot(cc, LUMA)), 0.6) * pow(w, vec3(7.0));
    k /= k.x + k.y + k.z;
    colour = ca * k.x + cb * k.y + cc * k.z;
    relief = textureGrad(reliefMap, a, dx, dy) * k.x + textureGrad(reliefMap, b, dx, dy) * k.y + textureGrad(reliefMap, c, dx, dy) * k.z;
  }
  // A surface seen from above, laid down in hexagons. scale: metres the picture spans; dx, dy: how vPlace.xz changes from pixel to pixel.
  Seen tiled(sampler2D colourMap, sampler2D reliefMap, vec2 place, float scale, vec2 dx, vec2 dy, vec3 n) {
    vec3 colour; vec4 r;
    hexagons(colourMap, reliefMap, place / scale, dx / scale, dy / scale, colour, r);
    vec3 t = tilted(r);
    Seen seen;
    seen.colour = colour;
    seen.normal = normalize(vec3(t.x + n.x, abs(t.z) * n.y, t.y + n.z));
    seen.rough = r.b;
    return seen;
  }
  Seen blend(Seen a, Seen b, float share) {
    Seen seen;
    seen.colour = mix(a.colour, b.colour, share); seen.normal = normalize(mix(a.normal, b.normal, share)); seen.rough = mix(a.rough, b.rough, share);
    return seen;
  }
`;

const NAMES = ['rock', 'hills', 'grass', 'sand', 'gravel'];

/** The land's material. Its photos come later, with dress(). */
export function createCover() {
  const uniforms = { textured: { value: 0 }, bushMap: { value: bushTile() } };
  for (const name of NAMES) {
    uniforms[`${name}Map`] = { value: null };
    uniforms[`${name}Relief`] = { value: null };
  }
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { seaTime: SEA.seaTime, seaHow: SEA.seaHow });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 cover; attribute vec3 vary; attribute vec3 tint; attribute vec2 swell; varying vec4 vCover; varying vec3 vVary, vTint, vPlace, vFacing, vSea;\n${WAVES}`)
      // The land's squares pack the rock's bed at a third of its size, and the colour as its square root: see tile.js.
      // For the waves on the shore: when the swell gets here, how far it is to the water, and whether the square knows.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCover = cover; vVary = vary * vec3(3.0, 1.0, 1.0); vTint = tint * tint; vPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = normalize(mat3(modelMatrix) * normal);
        vSea = vec3(swellTime(vPlace.xz, swell.x / 100.0), swell.y - 1000.0, step(500.0, swell.y) * seaHow.w);`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D rockMap, rockRelief, hillsMap, hillsRelief, grassMap, grassRelief, sandMap, sandRelief, gravelMap, gravelRelief, bushMap; uniform float textured;
        varying vec4 vCover; varying vec3 vVary, vTint, vPlace, vFacing, vSea;
        ${WAVES}
        ${SURFACE}
        // noise() of noise.js, the same to the last few digits, for the dirt that the tyres feel (see groundAt in land.js).
        float landHash(vec2 corner) {
          uvec2 u = uvec2(ivec2(corner));
          uint h = (u.x * 374761393u) ^ (u.y * 668265263u);
          h = (h ^ (h >> 13u)) * 1274126177u;
          return float(h ^ (h >> 16u)) / 4294967296.0;
        }
        float landNoise(vec2 p) {
          vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
          float a = landHash(i), b = landHash(i + vec2(1.0, 0.0)), c = landHash(i + vec2(0.0, 1.0)), d = landHash(i + vec2(1.0, 1.0));
          return (a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y) * 2.0 - 1.0;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `// With several samples a pixel, a pixel on the edge of a triangle is worked out as if it were
        // inside it, where what is passed on from the corners can go beyond its range: kept in it here.
        vec3 facing = dot(vFacing, vFacing) > 1e-8 ? normalize(vFacing) : vec3(0.0, 1.0, 0.0);
        vec3 colour = max(vTint, 0.0), bent = facing; float rough = 1.0, shiny = 1.0;
        if (textured > 0.0) {
          float far = distance(cameraPosition, vPlace);
          vec2 dx = dFdx(vPlace.xz), dy = dFdy(vPlace.xz); // here, where every pixel works them out
          vec4 share = clamp(vCover, 0.0, 1.0);
          // The edges between rock and the rest follow the rock's own light and dark, not the triangles.
          float grain = dot(texture2D(rockMap, vPlace.xz / 37.0).rgb, LUMA) / 0.165 - 1.0;
          share.x = clamp(share.x + grain * 3.2 * share.x * (1.0 - share.x), 0.0, 1.0);
          float rest = share.y + share.z + share.w;
          share.yzw = rest > 1e-3 ? share.yzw * (1.0 - share.x) / rest : vec3(1.0 - share.x, 0.0, 0.0);
          vec3 photo = vec3(0.0), tilt = vec3(0.0); float matte = 0.0, sheen = 0.0;
          if (share.x > 0.01) {
            // Sandstone: tan and ochre, in beds that run level along the cliffs, grey where it is weathered,
            // streaked where water runs down it and dark where the sea wets it. The photo is laid on at
            // two sizes: the larger for the big bumps, and for all of it far off, so that a long cliff
            // doesn't repeat itself.
            float wide = smoothstep(14.0, 60.0, far);
            Seen rock = sides(rockMap, rockRelief, vPlace / 23.0, facing);
            if (wide < 1.0) {
              Seen fine = sides(rockMap, rockRelief, vPlace / 3.4, facing);
              rock.colour = mix(fine.colour, rock.colour, wide);
              rock.normal = normalize(mix(fine.normal + (rock.normal - facing) * 1.5, rock.normal, wide));
              rock.rough = mix(fine.rough, rock.rough, wide);
            }
            vec3 stone = mix(rock.colour, vec3(dot(rock.colour, LUMA)), 0.3) * vec3(1.4, 1.34, 1.28);
            stone *= 1.0 + 0.07 * (sin(vPlace.y * 0.62 + vVary.x) + 0.5 * sin(vPlace.y * 2.6 + vVary.x * 3.0));
            stone = mix(stone, vec3(dot(stone, LUMA)) * vec3(0.95, 0.97, 1.0), smoothstep(0.55, 0.85, vVary.y) * 0.65);
            float streak = texture2D(rockMap, vec2((vPlace.x + vPlace.z) / 9.0, vPlace.y / 60.0)).r / 0.231;
            stone *= mix(1.0, clamp(streak, 0.4, 1.3), 0.45);
            stone *= mix(1.0, 0.45, smoothstep(3.5, 0.4, vPlace.y));
            photo += share.x * stone; tilt += share.x * rock.normal; matte += share.x * mix(rock.rough, 0.4, smoothstep(2.5, 0.4, vPlace.y)); sheen += share.x;
          }
          if (share.y > 0.01) {
            // Open ground: a photo from the air for the lie of the land, the near one for what is underfoot.
            Seen hills = tiled(hillsMap, hillsRelief, vPlace.xz, 70.0, dx, dy, facing);
            float broad = texture2D(hillsMap, vPlace.xz / 410.0 + 0.37).g / 0.078;
            vec3 green = hills.colour * vec3(1.05, 1.0, 1.4) * (0.55 + 0.45 * broad);
            green *= sqrt(max(dot(vTint, vec3(0.333)), 0.0) / 0.068) * (0.8 + 0.4 * clamp(vVary.y, 0.0, 1.0));
            // Bare dirt where the tyres find it, but not on the lawns in town.
            float lawn = clamp(-vVary.z, 0.0, 1.0);
            float dirt = smoothstep(0.27, 0.43, landNoise(vPlace.xz / 31.0 + vec2(7.7, 0.0))) * (1.0 - lawn);
            if (dirt > 0.01) {
              Seen ground = tiled(gravelMap, gravelRelief, vPlace.xz, 3.1, dx, dy, facing);
              green = mix(green, ground.colour * vec3(0.92, 0.8, 0.66) * (0.75 + 0.35 * clamp(vVary.y, 0.0, 1.0)), dirt);
              hills.normal = normalize(mix(hills.normal, ground.normal, dirt));
            }
            float close = (1.0 - smoothstep(8.0, 45.0, far)) * (1.0 - dirt);
            if (close > 0.0) {
              Seen near = above(grassMap, grassRelief, vPlace.xz / 1.9, facing);
              green *= mix(1.0, dot(near.colour, LUMA) / 0.232, 0.6 * close);
              hills.normal = normalize(mix(hills.normal, near.normal, close));
            }
            // Lawns: mown grass, greener and finer, a little patchy, browner where it is dry.
            if (lawn > 0.01) {
              Seen mown = tiled(grassMap, grassRelief, vPlace.xz, 2.4, dx, dy, facing);
              float blades = dot(mown.colour, LUMA) / 0.232;
              vec3 grass = max(vTint, 0.0) * vec3(0.93, 1.0, 0.78) * mix(1.0, blades, 0.65) * (0.82 + 0.3 * landNoise(vPlace.xz / 5.3) + 0.12 * landNoise(vPlace.xz / 1.3));
              // Dry patches, as the summer leaves them.
              float dry = smoothstep(0.15, 0.7, landNoise(vPlace.xz / 8.0 + vec2(3.1, 9.7)) + 0.35 * landNoise(vPlace.xz / 2.1));
              grass = mix(grass, vec3(dot(grass, vec3(0.333))) * vec3(1.35, 1.1, 0.62), 0.45 * dry);
              green = mix(green, grass, lawn);
              hills.normal = normalize(mix(hills.normal, mown.normal, lawn * 0.7));
            }
            float shine = 0.7;
            // Bush: the crowns of shrubs, small trees and big ones, each a size of the same tile, lit by
            // the sun from above and dark in the gaps between. Little of the sky's sheen gets off them.
            float bushy = clamp(vVary.z, 0.0, 1.0);
            if (bushy > 0.01) {
              vec4 shrubs = texture2D(bushMap, vPlace.xz / 11.0), small = texture2D(bushMap, vPlace.xz / 29.0 + 0.41), big = texture2D(bushMap, vPlace.xz / 83.0 + 0.73);
              float near = 1.0 - smoothstep(30.0, 120.0, far);
              vec2 lean = tilted(shrubs).xy * near + tilted(small).xy + tilted(big).xy * 0.8;
              float open = mix(1.0, shrubs.b, near) * small.b * mix(1.0, big.b, 0.85);
              float tone = mix(small.a, big.a, 0.45);
              vec3 leaves = mix(vec3(0.022, 0.045, 0.015), vec3(0.06, 0.085, 0.035), tone);
              leaves = mix(leaves, vec3(0.08, 0.095, 0.06), smoothstep(0.8, 0.9, tone));
              green = mix(green, leaves * (0.2 + 0.8 * open), bushy);
              hills.normal = normalize(mix(hills.normal, vec3(lean.x + facing.x, facing.y, lean.y + facing.z), bushy));
              shine = mix(shine, 0.25, bushy);
            }
            photo += share.y * green; tilt += share.y * hills.normal; matte += share.y * 0.95; sheen += share.y * shine;
          }
          if (share.z > 0.01) {
            // Sand, darker where the waves wet it. Close by, the photo again four times smaller, so
            // that its grains don't show as squares.
            Seen sand = tiled(sandMap, sandRelief, vPlace.xz, 9.0, dx, dy, facing);
            float close = 1.0 - smoothstep(5.0, 25.0, far);
            if (close > 0.0) {
              Seen fine = tiled(sandMap, sandRelief, vPlace.xz + 3.7, 2.3, dx, dy, facing);
              sand.colour = mix(sand.colour, fine.colour, 0.55 * close);
              sand.normal = normalize(mix(sand.normal, fine.normal, close));
            }
            photo += share.z * sand.colour * 2.2 * mix(0.55, 1.0, smoothstep(0.3, 2.0, vPlace.y)); tilt += share.z * sand.normal; matte += share.z * mix(0.4, sand.rough, smoothstep(0.3, 1.5, vPlace.y)); sheen += share.z;
          }
          if (share.w > 0.01) {
            // The verge, and the car parks: gravel.
            Seen verge = tiled(gravelMap, gravelRelief, vPlace.xz, 2.4, dx, dy, facing);
            photo += share.w * verge.colour * 0.9; tilt += share.w * verge.normal; matte += share.w * verge.rough; sheen += share.w * 0.8;
          }
          // The swash: each wave that gets to the shore runs up the sand, its edge white with foam,
          // and slides back down, leaving the sand wet and shining; up the rocks it splashes higher
          // and drains faster. It comes when the wave gets here, as the sea has it (see sea.js).
          if (vPlace.y < 2.2 && vSea.y > -40.0 && vSea.z > 0.0) {
            float since = (seaTime - vSea.x) / PERIOD;
            float n = floor(since);
            float rocky = share.x;
            float reach = mix(0.45, 1.5, rocky) * waveSize(n, vPlace.xz); // m above the sea it gets to
            float up = (since - n) * PERIOD / mix(7.0, 4.0, rocky); // from 0 as it gets to the water's edge to 1 once it has gone back
            float edge = reach * sin(3.14159 * clamp(up, 0.0, 1.0)) - 0.04;
            float under = smoothstep(edge + 0.02, edge - 0.02, vPlace.y) * vSea.z;
            // Its edge is white for half a metre or so, however steep the sand, while it runs up;
            // as it drains away, threads of foam are left on it, in a new pattern for each wave.
            float rise = sqrt(max(1.0 - facing.y * facing.y, 1e-4)) / max(facing.y, 0.2); // m up for each metre across
            float field = landNoise(vPlace.xz * 1.9 + n * 7.31) + 0.55 * landNoise(vPlace.xz * 4.7 - n * 3.17);
            float threads = 1.0 - smoothstep(0.0, 0.22, abs(field));
            float width = (0.25 + 0.5 * (0.5 + 0.5 * landNoise(vPlace.xz * 0.6 - n * 1.9))) * rise + 0.008;
            float rim = under * smoothstep(edge - width, edge - 0.004, vPlace.y) * (1.0 - smoothstep(0.3, 0.55, up));
            float froth = max(rim * smoothstep(0.1, 0.6, threads + 0.6 * smoothstep(edge - width * 0.5, edge, vPlace.y)), under * 0.6 * threads * smoothstep(0.3, 0.75, up));
            float wet = smoothstep(reach + 0.15, reach * 0.4, vPlace.y) * smoothstep(0.15, 0.45, vPlace.y) * vSea.z; // below 0.3 m the sand is wet anyway
            photo *= mix(1.0, 0.85, wet) * mix(1.0, 0.92, under);
            matte = mix(mix(matte, 0.3, wet), 0.14, under);
            tilt = mix(tilt, facing, under * 0.85); // the water fills the hollows
            photo = mix(photo, vec3(0.78, 0.8, 0.8), froth * 0.9); matte = mix(matte, 0.35, froth);
          }
          colour = mix(colour, photo, textured); bent = normalize(mix(facing, tilt, textured) + facing * 1e-3); rough = mix(1.0, matte, textured); shiny = mix(1.0, sheen, textured);
        }
        diffuseColor.rgb = colour;
        vec3 landNormal = bent;
        float landRough = rough;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = landRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * landNormal);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= shiny; material.specularColorBlended *= shiny; material.specularF90 *= shiny;');
  };
  material.customProgramCacheKey = () => 'land';
  breathe(material);

  /** surfaces: from pictures.js. The photos fade in over a second. */
  function dress(surfaces) {
    for (const name of NAMES) {
      uniforms[`${name}Map`].value = surfaces[name].colour;
      uniforms[`${name}Relief`].value = surfaces[name].relief;
    }
    const start = performance.now();
    const fade = () => {
      uniforms.textured.value = Math.min(1, (performance.now() - start) / 1000);
      if (uniforms.textured.value < 1) requestAnimationFrame(fade);
    };
    fade();
  }
  return { material, dress };
}
