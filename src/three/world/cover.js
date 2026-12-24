import { MeshStandardMaterial } from 'three';
import { breathe } from './air.js';
import { bushTile } from './bush.js';

// What covers the land: sandstone where it is steep, in layers of lighter and darker rock; grass
// and scrub on the slopes and tops; sand down by the sea; gravel and grass along the road. Each
// is a photographed surface (see pictures.js), laid on from the sides where the land is steep, so
// that cliffs show no stretched streaks. Until the photos are here, each corner has its colour.

/** GLSL shared with the road and the concrete. A relief picture holds the bumps in red and green and the roughness in blue. */
export const SURFACE = /* glsl */ `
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
  Seen blend(Seen a, Seen b, float share) {
    Seen seen;
    seen.colour = mix(a.colour, b.colour, share); seen.normal = normalize(mix(a.normal, b.normal, share)); seen.rough = mix(a.rough, b.rough, share);
    return seen;
  }
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);`;

/** The land's material. Its photos come later, with dress(). */
export function createCover() {
  const uniforms = { textured: { value: 0 }, time: { value: 0 }, bushMap: { value: bushTile() } };
  for (const name of ['rock', 'hills', 'grass', 'sand']) {
    uniforms[`${name}Map`] = { value: null };
    uniforms[`${name}Relief`] = { value: null };
  }
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 cover; attribute vec3 vary; attribute vec3 tint; varying vec4 vCover; varying vec3 vVary, vTint, vPlace, vFacing;')
      // The land's squares pack the rock's bed at a third of its size, and the colour as its square root: see tile.js.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover; vVary = vary * vec3(3.0, 1.0, 1.0); vTint = tint * tint; vPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D rockMap, rockRelief, hillsMap, hillsRelief, grassMap, grassRelief, sandMap, sandRelief, bushMap; uniform float textured, time;
        varying vec4 vCover; varying vec3 vVary, vTint, vPlace, vFacing;
        ${SURFACE}`,
      )
      .replace(
        '#include <map_fragment>',
        `// With several samples a pixel, a pixel on the edge of a triangle is worked out as if it were
        // inside it, where what is passed on from the corners can go beyond its range: kept in it here.
        vec3 facing = dot(vFacing, vFacing) > 1e-8 ? normalize(vFacing) : vec3(0.0, 1.0, 0.0);
        vec3 colour = max(vTint, 0.0), bent = facing; float rough = 1.0, shiny = 1.0;
        if (textured > 0.0) {
          float far = distance(cameraPosition, vPlace);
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
            Seen hills = above(hillsMap, hillsRelief, vPlace.xz / 70.0, facing);
            float broad = texture2D(hillsMap, vPlace.xz / 410.0 + 0.37).g / 0.078;
            vec3 green = hills.colour * vec3(1.05, 1.0, 1.4) * (0.55 + 0.45 * broad);
            green *= sqrt(max(dot(vTint, vec3(0.333)), 0.0) / 0.068) * (0.8 + 0.4 * clamp(vVary.y, 0.0, 1.0));
            float close = 1.0 - smoothstep(8.0, 45.0, far);
            if (close > 0.0) {
              Seen near = above(grassMap, grassRelief, vPlace.xz / 1.9, facing);
              green *= mix(1.0, dot(near.colour, LUMA) / 0.232, 0.6 * close);
              hills.normal = normalize(mix(hills.normal, near.normal, close));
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
            // Sand, darker where the waves wet it.
            Seen sand = above(sandMap, sandRelief, vPlace.xz / 9.0, facing);
            photo += share.z * sand.colour * 2.2 * mix(0.55, 1.0, smoothstep(0.3, 2.0, vPlace.y)); tilt += share.z * sand.normal; matte += share.z * mix(0.4, sand.rough, smoothstep(0.3, 1.5, vPlace.y)); sheen += share.z;
          }
          if (share.w > 0.01) {
            // The verge: gravel and patchy grass.
            Seen verge = above(grassMap, grassRelief, vPlace.xz / 1.9, facing);
            photo += share.w * verge.colour * 0.9; tilt += share.w * verge.normal; matte += share.w * verge.rough; sheen += share.w * 0.8;
          }
          // Foam where the waves wash up, coming and going.
          float wash = 0.32 + 0.24 * sin(time * 0.8 + vVary.x * 4.0 + vPlace.z * 0.07);
          float foam = smoothstep(wash + 0.3, wash - 0.05, vPlace.y) * smoothstep(-0.4, -0.05, vPlace.y);
          foam *= smoothstep(0.25, 0.65, texture2D(sandMap, vPlace.xz / 4.0 + time * 0.01).r / 0.45);
          photo = mix(photo, vec3(0.78, 0.8, 0.8), foam * 0.85); matte = mix(matte, 0.3, foam);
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
    for (const name of ['rock', 'hills', 'grass', 'sand']) {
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
  return { material, dress, update: (seconds) => (uniforms.time.value = seconds) };
}
