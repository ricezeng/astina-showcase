import { DataTexture, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4 } from 'three';
import { AIR, THROUGH } from './air.js';
import { foamTile } from './foam.js';
import { rippleTile } from './ripples.js';
import { FAR, FAR_SHADE } from './shade.js';
import { LIGHT, SKY_COLOUR, skyUniforms } from './sky.js';
import { SEA, SEABED, WAVES } from './swell.js';

// The sea. Where it is shallow, the bottom shows through it: sand, turquoise under a metre or two
// of water, or dark rock with weed on it, with the sunlight that the waves focus playing over it;
// further out the water's own deep blue takes over. Red light goes first in water, then green;
// blue gets furthest. The swell rolls in from the open sea (see seabed.js and swell.js), its
// crests turning to meet the shore and growing as the water gets shallower, until each wave breaks
// and rolls in as white water, leaving a sheet of foam behind it. It washes white round the
// rocks and the foot of the cliffs, and round the bridge's piers, with a wake behind each. The
// surface mirrors the sky, more so at a glancing angle, and catches the sun, except where the
// cliffs or the bridge shade it. Far out it fades into the haze, as the land does.
//
// The waves are in its shading only: the surface itself stays flat. In the last few centimetres
// of water it fades out over the sand, which shows the swash (see cover.js), so that the water's
// edge follows the smooth map of the sea bed rather than the triangles of the land.

/** One pixel of a colour, as bytes. */
function plain(colour) {
  const texture = new DataTexture(new Uint8Array(colour), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

/** piers: where the bridge's piers stand in the water (see structures.js). phone: less to work out for each pixel. */
export function createSea({ piers = [], phone = false } = {}) {
  const standing = piers.length ? piers : [{ x: 1e6, z: 1e6, tx: 1, tz: 0, width: 0.1, length: 0.1 }];
  const box = new Vector4(Infinity, Infinity, -Infinity, -Infinity);
  for (const pier of piers) {
    box.x = Math.min(box.x, pier.x - 40);
    box.y = Math.min(box.y, pier.z - 40);
    box.z = Math.max(box.z, pier.x + 40);
    box.w = Math.max(box.w, pier.z + 40);
  }
  const vertexShader = /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  // The patterns of the foam and the ripples are made a moment later, so as not to hold up the
  // rest: until then the water is smooth, with no foam.
  const foamMap = { value: plain([0, 0, 0, 255]) };
  const rippleMap = { value: plain([128, 128, 128, 255]) };
  setTimeout(() => {
    for (const [uniform, make] of [[foamMap, foamTile], [rippleMap, rippleTile]]) {
      uniform.value.dispose();
      uniform.value = make();
    }
  }, 0);
  const material = new ShaderMaterial({
    defines: { PIERS: standing.length, PHONE: phone ? 1 : 0 },
    transparent: true,
    uniforms: {
      ...skyUniforms(), ...AIR, ...FAR, ...SEA,
      sunStrength: { value: LIGHT.strength },
      foamMap,
      rippleMap,
      sandMap: { value: null },
      textured: { value: 0 },
      pierAt: { value: standing.map((p) => new Vector4(p.x, p.z, p.tx, p.tz)) },
      pierSize: { value: standing.map((p) => new Vector2(p.width / 2, p.length / 2)) },
      pierBox: { value: piers.length ? box : new Vector4(1, 1, -1, -1) },
    },
    vertexShader,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorld;
      uniform float sunStrength, textured;
      uniform sampler2D foamMap, rippleMap, sandMap;
      uniform vec4 pierAt[PIERS];
      uniform vec2 pierSize[PIERS];
      uniform vec4 pierBox;
      ${SKY_COLOUR}
      ${THROUGH}
      ${FAR_SHADE}
      ${WAVES}
      ${SEABED}
      const float PI = 3.14159265;
      // How much of the light each metre of water takes: red first, then green; blue gets furthest.
      const vec3 EXTINCTION = vec3(0.42, 0.075, 0.05);
      // How much of the light that gets in the deep water scatters back out: its own colour.
      const vec3 WATER = vec3(0.008, 0.058, 0.1);

      // How far p is from the nearest of the bridge's piers, and how much it is in the wake of one,
      // behind it from waves going this way.
      vec2 piers(vec2 p, vec2 way) {
        if (p.x < pierBox.x || p.x > pierBox.z || p.y < pierBox.y || p.y > pierBox.w) return vec2(100.0, 0.0);
        float nearest = 100.0, wake = 0.0;
        for (int i = 0; i < PIERS; i++) {
          vec2 q = p - pierAt[i].xy, along = pierAt[i].zw;
          vec2 outside = abs(vec2(dot(q, vec2(along.y, -along.x)), dot(q, along))) - pierSize[i];
          nearest = min(nearest, length(max(outside, 0.0)) + min(max(outside.x, outside.y), 0.0));
          float behind = dot(q, way), aside = abs(q.x * way.y - q.y * way.x);
          wake = max(wake, step(0.0, behind) * exp(-behind / 16.0) * (1.0 - smoothstep(pierSize[i].x * 0.6, pierSize[i].x + 1.0 + behind * 0.12, aside)));
        }
        return vec2(nearest, wake);
      }

      // The sand's photo laid down in hexagons, as on the beach (see SURFACE in cover.js).
      vec3 sand(vec2 place, vec2 dx, vec2 dy) {
        #if PHONE
          return textureGrad(sandMap, place / 9.0, dx / 9.0, dy / 9.0).rgb;
        #else
          vec2 at = place / 9.0;
          dx /= 9.0; dy /= 9.0;
          vec2 skewed = mat2(1.0, -0.57735027, 0.0, 1.15470054) * at * 3.4641016;
          vec2 base = floor(skewed);
          vec3 t = vec3(fract(skewed), 0.0); t.z = 1.0 - t.x - t.y;
          float s = step(0.0, -t.z), s2 = 2.0 * s - 1.0;
          vec3 w = vec3(-t.z * s2, s - t.y * s2, s - t.x * s2);
          vec2 cells[3] = vec2[3](base + vec2(s), base + vec2(s, 1.0 - s), base + vec2(1.0 - s, s));
          vec3 sum = vec3(0.0); float total = 0.0;
          for (int i = 0; i < 3; i++) {
            vec2 shift = fract(sin(vec2(dot(cells[i], vec2(127.1, 311.7)), dot(cells[i], vec2(269.5, 183.3)))) * 43758.5453);
            vec3 colour = textureGrad(sandMap, at + shift, dx, dy).rgb;
            float k = mix(1.0, dot(colour, vec3(0.2126, 0.7152, 0.0722)), 0.6) * pow(w[i], 7.0);
            sum += colour * k; total += k;
          }
          return sum / total;
        #endif
      }

      // The bottom's own colour at a place: wet sand, or dark rock with weed on it, in patches.
      vec3 bottom(vec2 at, float rock, vec2 dx, vec2 dy) {
        vec3 grains = vec3(0.37, 0.29, 0.165);
        if (textured > 0.0) grains = mix(grains, (length(dx) + length(dy) < 0.6 ? sand(at, dx, dy) : textureGrad(sandMap, at / 9.0, dx / 9.0, dy / 9.0).rgb) * 2.2 * 0.55, textured);
        float patches = textureGrad(foamMap, at / 27.0, dx / 27.0, dy / 27.0).r;
        vec3 rocky = mix(vec3(0.075, 0.062, 0.045), vec3(0.03, 0.036, 0.018), smoothstep(0.35, 0.7, patches));
        return mix(grains, rocky, smoothstep(0.35, 0.75, rock + (patches - 0.5) * 0.5));
      }

      void main() {
        vec3 toEye = cameraPosition - vWorld;
        float far = length(toEye);
        vec3 view = toEye / far;
        vec2 p = vWorld.xz;
        vec2 dx = dFdx(p), dy = dFdy(p);
        float pixel = max(length(dx), length(dy)); // metres from one pixel to the next, here
        vec2 slow;
        vec4 bed = seabed(p, slow);
        float depth = max(-bed.x, 0.0);
        float shallow = clamp(depth, 0.05, 9.0);

        // The swell: which way it goes here, and how fast (m/s).
        float pace = clamp(length(slow), 1.0 / seaHow.z, 1.4);
        vec2 way = slow / max(length(slow), 1e-6);
        float speed = 1.0 / pace;
        float since = (seaTime - swellTime(p, bed.z)) / PERIOD;
        float n = floor(since + 0.15);
        float f = since - n; // from -0.15 to 0.85: 0 as the crest of wave n passes, below 0 just ahead of it
        // Each wave breaks sooner in some places along its crest than in others.
        float size = waveSize(n, p) * (0.75 + 0.5 * textureLod(foamMap, p / 260.0 + vec2(n * 0.37, n * 0.61), 5.0).r);
        float grown = pow(9.0 / shallow, 0.25); // a wave grows as the water gets shallower
        float steep = SWELL_HEIGHT * size * grown / max(depth, 0.05);
        float broken = smoothstep(0.62, 0.86, steep); // it breaks once it is about four fifths as high as the water is deep
        float height = min(SWELL_HEIGHT * size * grown, 0.78 * depth); // and after that it is no higher than that
        float sharp = 0.7 + 3.0 * smoothstep(0.2, 0.7, steep); // its crest gets sharper first
        float phase = 6.2831853 * f;
        float crest = exp(sharp * (cos(phase) - 1.0)); // 1 at the crest, falling away into the trough
        float k = 6.2831853 / (PERIOD * speed); // its waves a metre, here
        float seen = smoothstep(3.0, 12.0, PERIOD * speed / pixel); // only where a wave is longer than a few pixels
        vec2 tilt = way * (height / (1.0 - exp(-2.0 * sharp)) * sharp * sin(phase) * crest * k * seen * (1.0 - 0.6 * broken));
        // Two more trains in the swell: a longer one that comes in with it, and out at sea a
        // shorter one from further south, which the shallows calm.
        float longer = 6.2831853 * (seaTime - swellTime(p, bed.z)) / 14.3;
        tilt += way * min(0.14 * grown, 0.3 * depth) * sin(longer) * 6.2831853 / (14.3 * speed) * smoothstep(3.0, 12.0, 14.3 * speed / pixel);
        vec2 south = normalize(vec2(-0.55, -0.83));
        float shorter = 6.2831853 * (seaTime / 7.6 - dot(p, south) / (7.6 * 8.6));
        tilt += south * 0.12 * sin(shorter) * 6.2831853 / (7.6 * 8.6) * smoothstep(4.0, 9.0, depth) * smoothstep(3.0, 12.0, 65.0 / pixel);
        // The breeze's ripples (see ripples.js): two sizes of the same patch of sea, turned and
        // drifting different ways; calmer and rougher in patches that drift across the water,
        // and churned up where the waves break.
        const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
        vec2 chop = (texture(rippleMap, p / 19.0 + seaTime * vec2(0.021, 0.009)).rg * 4.0 - 2.0) * 0.085;
        #if !PHONE
          if (pixel < 0.12) { // further off, the smaller ones are too small to see
            vec2 small = textureGrad(rippleMap, TURN * p / 6.1 + seaTime * vec2(-0.017, 0.031), TURN * dx / 6.1, TURN * dy / 6.1).rg * 4.0 - 2.0;
            chop += (small * TURN) * 0.05 * (1.0 - smoothstep(0.06, 0.12, pixel));
          }
        #endif
        float patches = 0.6 + 0.4 * sin(p.x * 0.011 + p.y * 0.019 + seaTime * 0.07) * sin(p.x * 0.017 - p.y * 0.013 - seaTime * 0.05);
        tilt += chop * patches * (1.0 + 0.8 * broken) / (1.0 + far * 0.002);
        vec3 normal = normalize(vec3(-tilt.x, 1.0, -tilt.y));

        // White water. A broken wave rolls in as a wall of it, which leaves a sheet of foam behind
        // that thins out; where it first breaks it throws the most. Old foam drifts about in the surf.
        float behind = f * PERIOD * speed; // m behind the crest of wave n; below 0 ahead of it
        float roll = smoothstep(-0.3 - 0.5 * height, 0.2, behind) * (1.0 - smoothstep(0.5 + height, 1.5 + 5.0 * height, behind));
        float sheet = exp(-max(behind, 0.0) / (3.0 + 12.0 * height)) * smoothstep(-0.5, 0.5, behind);
        float white = broken * max(roll, 0.65 * sheet) * (1.0 + 0.5 * smoothstep(0.62, 0.72, steep) * (1.0 - smoothstep(0.8, 1.0, steep)));
        white = max(white, 0.25 * smoothstep(0.8, 1.3, steep) * smoothstep(0.05, 0.5, depth));
        // Each wave washes up round the rocks and the foot of the cliffs and drains away.
        float hit = step(-0.02, f) * exp(-max(f, 0.0) * PERIOD / 2.2);
        white = max(white, exp(-max(bed.y, 0.0) / (1.5 + 6.0 * hit * size)) * (0.35 + 0.65 * hit) * smoothstep(0.0, 0.6, depth + 0.6 * bed.w));
        // Round the piers, where each wave breaks on them and its foam swirls round for a while, and
        // in their wakes.
        vec2 pier = piers(p, way);
        white = max(white, exp(-max(pier.x, 0.0) / (1.2 + 4.0 * hit)) * (0.6 + 0.4 * hit) + 0.35 * exp(-max(pier.x, 0.0) / 7.0) + 0.3 * pier.y);
        // What the rocks have churned up drifts out from them in streaks, for tens of metres.
        vec2 drift = seaTime * vec2(0.13, 0.08);
        if (bed.w > 0.25 && bed.y < 60.0) {
          vec2 across = vec2(-way.y, way.x);
          float streaks = textureGrad(foamMap, vec2(dot(p, way) * 0.35, dot(p, across)) / 16.0 + drift * 0.02, vec2(dot(dx, way) * 0.35, dot(dx, across)) / 16.0, vec2(dot(dy, way) * 0.35, dot(dy, across)) / 16.0).g;
          white = max(white, 0.5 * exp(-max(bed.y, 0.0) / 12.0) * smoothstep(0.25, 0.6, bed.w) * smoothstep(0.45, 0.85, streaks));
        }
        // The foam in threads round holes, drifting slowly. Far off, its threads are too fine to
        // see and it is a paler patch.
        float cover = clamp(white * (0.7 + 0.6 * textureLod(foamMap, p / 70.0 - drift * 0.3, 4.0).g), 0.0, 1.0);
        float foam = cover * 0.8;
        if (cover > 0.0 && pixel < 0.4) {
          float lace = textureGrad(foamMap, (p - drift) / 9.0, dx / 9.0, dy / 9.0).r * 0.65 + textureGrad(foamMap, (p + drift.yx) / 3.1, dx / 3.1, dy / 3.1).g * 0.35;
          foam = mix(smoothstep(1.0 - cover, 1.3 - cover, lace + 0.25 * cover), foam, smoothstep(0.05, 0.4, pixel));
        }

        // The light. The sun's, where neither the cliffs nor the bridge shade the water, and the sky's from above.
        float lit = farLit(vWorld, vec3(0.0, 1.0, 0.0));
        vec3 sun = sunColour * sunStrength;
        float high = max(sunDirection.y, 0.0);
        vec3 above = 0.5 * (airColour(normalize(vec3(sunDirection.x, 1.2, sunDirection.z))) + airColour(normalize(vec3(-sunDirection.x, 1.2, -sunDirection.z))));
        float facing = max(dot(normal, view), 0.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
        vec3 mirrored = reflect(-view, normal);
        mirrored.y = abs(mirrored.y);
        // The sun itself is left out of the mirrored sky (it would be thousands of times too bright
        // for the picture) and comes back as a glint whose spread the waves set. Far off, the waves
        // are too small to see but still blur what the sea mirrors: the blurred sky that the air is
        // made from (see air.js) takes over.
        vec3 sky = mix(min(skyColour(mirrored, 0.0), vec3(6.0)), airColour(mirrored), smoothstep(40.0, 700.0, far));

        // Under the surface: the water's own colour, and where it is shallow enough, the bottom,
        // seen through it bent by the waves, with the sunlight they focus playing over it.
        vec3 water = WATER * (sun * high * lit / PI + above);
        vec3 under = water;
        if (depth < 16.0) {
          vec3 into = refract(-view, normalize(normal + vec3(0.0, 1.0, 0.0)), 0.75);
          float down = max(-into.y, 0.5);
          vec2 at = p + into.xz / down * depth * 0.8;
          float sunDown = sqrt(1.0 - (1.0 - high * high) * 0.5625); // how steeply the sunlight goes down in the water
          float caustic = 1.0;
          #if !PHONE
            if (pixel < 0.5 && depth > 0.1 && depth < 9.0) {
              float net = min(textureGrad(foamMap, at / 2.6 + seaTime * vec2(0.031, 0.017), dx / 2.6, dy / 2.6).b, textureGrad(foamMap, at / 3.3 - seaTime * vec2(0.019, 0.029), dx / 3.3, dy / 3.3).b);
              caustic += (net * 2.6 - 0.5) * smoothstep(0.1, 0.8, depth) * (1.0 - smoothstep(2.0, 9.0, depth)) * (1.0 - smoothstep(0.25, 0.5, pixel));
            }
          #endif
          vec3 light = sun * high * lit / PI * caustic * exp(-EXTINCTION * depth / sunDown) + above * exp(-EXTINCTION * depth * 1.3);
          vec3 kept = exp(-EXTINCTION * depth / down); // of the light from the bottom, on its way up
          under = bottom(at, bed.w, dx, dy) * light * kept + water * (1.0 - kept);
        }
        vec3 colour = mix(under, sky, fresnel);
        colour += sunColour * pow(max(dot(mirrored, sunDirection), 0.0), 700.0) * 12.0 * lit;
        // With the sun behind a wave, it shines green through its thin top.
        float against = pow(max(dot(normalize(-view.xz + vec2(1e-6)), normalize(sunDirection.xz + vec2(1e-6))), 0.0), 3.0);
        colour += sun * lit * vec3(0.012, 0.05, 0.04) * crest * smoothstep(0.15, 0.6, steep) * (1.0 - broken) * against * (1.0 - fresnel);
        // The foam, lit by the sun and the sky.
        vec3 froth = vec3(0.82) * (sun * max(dot(normal, sunDirection), 0.0) * lit / PI + above);
        colour = mix(colour, froth, foam);
        colour = through(colour, vWorld);
        gl_FragColor = vec4(colour, smoothstep(0.0, 0.3, depth));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), material);
  mesh.name = 'sea';
  // After the land, so that the sand shows through its edge; before anything else that lets light
  // through, which might be in front of it.
  mesh.renderOrder = -5;
  // Before the land: how far away the water is, where it is too deep to see through, so that the
  // land under it is never worked out.
  const deep = new Mesh(mesh.geometry, new ShaderMaterial({
    uniforms: { ...SEA },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      ${WAVES}
      ${SEABED}
      void main() {
        vec2 slow;
        if (seabed(vWorld.xz, slow).x > -0.35) discard;
        gl_FragColor = vec4(0.0);
      }`,
    colorWrite: false,
  }));
  deep.name = 'deep water';
  deep.renderOrder = -9;
  mesh.add(deep);
  return {
    mesh,
    /** surfaces: from pictures.js. The sand on the bottom, which fades in with the beach's. */
    dress(surfaces) {
      material.uniforms.sandMap.value = surfaces.sand.colour;
      const start = performance.now();
      const fade = () => {
        material.uniforms.textured.value = Math.min(1, (performance.now() - start) / 1000);
        if (material.uniforms.textured.value < 1) requestAnimationFrame(fade);
      };
      fade();
    },
    /** After the sky's photo has come, which sets the sun's strength. */
    relight() {
      material.uniforms.sunStrength.value = LIGHT.strength;
    },
    update(seconds) {
      SEA.seaTime.value = seconds;
    },
  };
}
