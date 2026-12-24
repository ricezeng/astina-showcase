import { AdditiveBlending, DoubleSide, Group, MathUtils, Mesh, ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { createPuffs } from '../puffs.js';
import { KINDS } from './foes.js';

// A nuke: a flash brighter than the sun, a ball of fire that grows, rises and cools into the head
// of a mushroom cloud on a stem of smoke and dust, and a shock wave that runs out over the city
// and wrecks every machine it reaches. All of it is made in advance; one goes off at a time.

const REACH = 135; // metres within which every machine is destroyed
const HURTS = 250; // and within which they are damaged, less the further out
const SHOCK = { far: 560, time: 1.3 }; // the front: r(t) = far (1 - e^(-t / time)), at first 430 m/s
const BALL = 34; // metres across the fireball grows, at first
const LONG = 26; // seconds until the last of it has gone
const { clamp, lerp, smoothstep } = MathUtils;
const between = (low, high) => low + Math.random() * (high - low);

// A little noise for the fireball: value noise in three dimensions, a few layers of it.
const NOISE = `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float billows(vec3 p, int layers) {
    float sum = 0.0, part = 0.5;
    for (int k = 0; k < 4; k++) { if (k >= layers) break; sum += part * noise3(p); p = p * 2.03 + 1.7; part *= 0.5; }
    return sum;
  }`;

/** plan: the city. foes, blasts: see their files. on: boom(at), reach(strength) when the shock wave gets to the player, hit(result, at). */
export function createNuke({ plan, foes, phone = false, on = {} }) {
  const group = new Group();
  group.name = 'nuke';

  // ---------------------------------------------------------------- the fireball
  const ball = new Mesh(new SphereGeometry(1, phone ? 40 : 64, phone ? 24 : 40), new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { time: { value: 0 }, heat: { value: 1 }, fade: { value: 1 } }]),
    defines: { LAYERS: phone ? 2 : 3 },
    vertexShader: `
      uniform float time; varying vec3 vPlace; varying vec3 vNormal; varying float vLump;
      #include <common>
      #include <fog_pars_vertex>
      ${NOISE}
      void main() {
        vec3 p = position;
        float lump = billows(p * 2.6 + vec3(0.0, -time * 0.4, time * 0.1), 3);
        vLump = lump;
        p *= 1.0 + (lump - 0.5) * 0.46;
        vPlace = position * 3.0 + vec3(0.0, -time * 0.5, time * 0.1);
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float time, heat, fade; varying vec3 vPlace; varying vec3 vNormal; varying float vLump;
      #include <common>
      #include <fog_pars_fragment>
      ${NOISE}
      void main() {
        float grain = billows(vPlace, LAYERS);
        float rim = 1.0 - abs(vNormal.z);
        // Hotter in the folds that face us and in the middle, cooler at the edge as it cools down.
        float hot = clamp(heat * (0.55 + 0.9 * grain + 0.35 * vLump) - rim * 0.35 * (1.0 - heat), 0.0, 1.2);
        vec3 colour = mix(vec3(0.05, 0.04, 0.035), vec3(1.6, 0.32, 0.06), smoothstep(0.08, 0.35, hot));
        colour = mix(colour, vec3(6.0, 2.4, 0.55), smoothstep(0.3, 0.65, hot));
        colour = mix(colour, vec3(14.0, 11.0, 7.0), smoothstep(0.7, 1.05, hot));
        // The smoke of it is lit from inside by what still burns.
        colour += vec3(0.25, 0.08, 0.02) * smoothstep(0.0, 0.3, hot) * grain;
        gl_FragColor = vec4(colour, fade);
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float thin = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * 0.35);
          #else
            float thin = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb = mix(fogColor, gl_FragColor.rgb, thin);
        #endif
      }`,
    transparent: true,
    fog: true,
  }));
  ball.visible = false;
  ball.frustumCulled = false;
  ball.renderOrder = 3;

  // ---------------------------------------------------------------- the shock wave
  const dome = new Mesh(new SphereGeometry(1, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2), new ShaderMaterial({
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying vec3 vNormal; varying vec3 vView;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal); vView = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: `
      uniform float strength; varying vec3 vNormal; varying vec3 vView;
      void main() {
        float edge = pow(1.0 - abs(dot(vNormal, vView)), 5.0);
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.85) * edge * strength * 2.4, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }));
  dome.visible = false;
  dome.frustumCulled = false;
  dome.renderOrder = 6;

  const cloud = createPuffs(phone ? 240 : 520);
  group.add(ball, dome, cloud.mesh);

  // ---------------------------------------------------------------- one going off
  const at = new Vector3();
  const [spot, speed, middle] = [new Vector3(), new Vector3(), new Vector3()];
  const reached = new Set(); // what the front has passed
  let t = Infinity;
  let player = null; // where the player was, for the shock wave
  let felt = false;
  const spawn = { cap: 0, stem: 0, surge: 0, ring: 0 };
  const rate = phone ? 0.45 : 1; // how many puffs, of all there would be

  /** The bomb goes off here. */
  function detonate(where, who) {
    at.copy(where);
    at.y = Math.max(at.y, plan.ground(at.x, at.z));
    t = 0;
    felt = false;
    player = who;
    reached.clear();
    Object.assign(spawn, { cap: 0, stem: 0, surge: 0, ring: 0 });
    ball.visible = dome.visible = true;
    on.boom?.(at);
  }

  const front = (time) => SHOCK.far * (1 - Math.exp(-time / SHOCK.time));
  /** The fireball's size and how high its middle is, at this time. */
  function fireball(time) {
    const size = BALL * (1 - Math.exp(-time / 0.32)) + 0.9 * Math.max(0, time - 1);
    const rise = time < 0.9 ? 0 : 15 * 6.5 * (1 - Math.exp(-(time - 0.9) / 6.5));
    return { size, y: at.y + size * 0.55 + rise };
  }

  function update(seconds) {
    if (t > LONG) return;
    t += seconds;
    const { size, y } = fireball(t);
    // The ball: white-hot, then orange, red, and smoke; flatter as it becomes the head of the cloud.
    const flat = lerp(1, 0.62, smoothstep(1.4, 5, t));
    ball.position.set(at.x, y, at.z);
    ball.scale.set(size, size * flat, size);
    ball.material.uniforms.time.value = t;
    ball.material.uniforms.heat.value = Math.exp(-t / 2.6);
    ball.material.uniforms.fade.value = 1 - smoothstep(6, 11, t);
    ball.visible = t < 11;
    // The shock wave, out from where it went off; the machines it reaches.
    const r = front(t);
    dome.position.copy(at);
    dome.scale.set(r, r * 0.55, r);
    dome.material.uniforms.strength.value = (1 - smoothstep(60, SHOCK.far * 0.85, r)) * Math.min(1, t * 12);
    dome.visible = r < SHOCK.far * 0.85;
    knock(r);
    if (player && !felt) {
      const far = Math.hypot(player.x - at.x, player.y - at.y, player.z - at.z);
      if (r >= far) {
        felt = true;
        on.reach?.(clamp(1.3 - far / 400, 0.35, 1));
      }
    }
    puffs(seconds, size, y);
    cloud.update(seconds);
    if (t > LONG) clear();
  }

  /** Every machine the front has got to: wrecked close by, damaged further out. */
  function knock(r) {
    for (const foe of foes.all) {
      if (!foe.live || foe.dead || reached.has(foe)) continue;
      const far = Math.max(0, foes.middle(foe, middle).distanceTo(at) - KINDS[foe.kind].body);
      if (far > r) continue;
      reached.add(foe);
      if (far > HURTS) continue;
      const damage = far < REACH ? 1e5 : KINDS[foe.kind].life * 1.4 * (1 - (far - REACH) / (HURTS - REACH));
      on.hit?.(foes.hit(foe, damage), middle);
    }
  }

  /** The cloud: its head round the fireball, its stem, the dust it throws out at the bottom, and a ring of dust at the front. */
  function puffs(seconds, size, y) {
    const hot = Math.exp(-t / 2.2);
    if (t < 13) {
      for (spawn.cap += seconds * 34 * rate; spawn.cap > 1; spawn.cap--) {
        // On a ring round the middle of the ball, rolling out and up with it.
        const angle = Math.random() * Math.PI * 2;
        const ring = size * between(0.55, 1.05);
        const up = size * between(-0.3, 0.45);
        spot.set(at.x + Math.cos(angle) * ring, y + up, at.z + Math.sin(angle) * ring);
        speed.set(Math.cos(angle) * between(1, 4), between(4, 9) * Math.exp(-t / 7) + 1, Math.sin(angle) * between(1, 4));
        // Lit from inside while the fire burns, then smoke.
        const shade = between(0.1, 0.17);
        const lit = hot * between(0.6, 1);
        cloud.add({ at: spot, speed, life: between(11, 16), size: size * between(0.36, 0.52), grow: 0.05, colour: [shade * 1.25 + 2.4 * lit, shade + 0.9 * lit, shade * 0.82 + 0.22 * lit], solid: 0.68, drag: 0.25, lift: 0.1 });
      }
    }
    if (t > 0.5 && t < 11) {
      for (spawn.stem += seconds * 18 * rate; spawn.stem > 1; spawn.stem--) {
        const angle = Math.random() * Math.PI * 2;
        const r = between(2, 10);
        spot.set(at.x + Math.cos(angle) * r, at.y + Math.random() * Math.max(4, y - size * 0.5 - at.y), at.z + Math.sin(angle) * r);
        speed.set(-Math.cos(angle) * 1.5, between(5, 11), -Math.sin(angle) * 1.5);
        const shade = between(0.12, 0.2);
        cloud.add({ at: spot, speed, life: between(8, 12), size: between(8, 13), grow: 0.12, colour: [shade * 1.3, shade * 1.05, shade * 0.8], solid: 0.55, drag: 0.35, lift: 0.4 });
      }
    }
    if (t < 3.5) {
      // Dust thrown out along the ground under it.
      for (spawn.surge += seconds * 40 * rate; spawn.surge > 1; spawn.surge--) {
        const angle = Math.random() * Math.PI * 2;
        const r = between(5, 30);
        spot.set(at.x + Math.cos(angle) * r, 0, at.z + Math.sin(angle) * r);
        spot.y = plan.ground(spot.x, spot.z) + 2;
        const out = between(14, 38) * Math.exp(-t / 2);
        speed.set(Math.cos(angle) * out, between(1, 4), Math.sin(angle) * out);
        const shade = between(0.16, 0.24);
        cloud.add({ at: spot, speed, life: between(5, 8), size: between(7, 12), grow: 0.35, colour: [shade * 1.3, shade * 1.05, shade * 0.78], solid: 0.5, drag: 0.5, lift: 0.3 });
      }
    }
    const r = front(t);
    if (r < 300) {
      // A ring of dust where the front runs along the ground.
      for (spawn.ring += seconds * 70 * rate; spawn.ring > 1; spawn.ring--) {
        const angle = Math.random() * Math.PI * 2;
        spot.set(at.x + Math.cos(angle) * r, 0, at.z + Math.sin(angle) * r);
        spot.y = plan.floorAt(spot.x, spot.z, 60) + 1.5;
        speed.set(Math.cos(angle) * 22, between(2, 6), Math.sin(angle) * 22);
        const shade = between(0.2, 0.28);
        cloud.add({ at: spot, speed, life: between(2.5, 4), size: between(5, 9), grow: 0.6, colour: [shade * 1.25, shade * 1.05, shade * 0.85], solid: 0.4, drag: 0.9, lift: 0.4 });
      }
    }
  }

  /** How bright the flash still is, 0 to 1: for the film and the screen. */
  const flash = () => (t > 3 ? 0 : Math.exp(-t / 0.35) + 0.25 * Math.exp(-t / 1.6) * (t < 3 ? 1 : 0));

  function clear() {
    t = Infinity;
    ball.visible = dome.visible = false;
    cloud.clear();
    reached.clear();
    player = null;
  }

  return {
    group, detonate, update, clear, flash, ball, dome, cloud,
    /** Whether one is going off. */
    get active() { return t < LONG; },
    /** Whether its shock wave is still out there, wrecking things. */
    get spreading() { return t < 4; },
    get time() { return t; },
    at,
  };
}
