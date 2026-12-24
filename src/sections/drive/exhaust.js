import { BufferAttribute, Color, Group, LatheGeometry, MathUtils, Mesh, MeshStandardMaterial, PointLight, Vector2, Vector4 } from 'three';
import { REFLECTED } from '../../three/layers.js';
import { createFlame } from './flame.js';
import { createHalo } from '../../three/glow.js';

// The twin muffler: two silencers with wide tips of burnt metal, and the fire that comes out.

const PLACE = [0.43, 0.243, -1.93]; // the mouth of the tip on the car's left, in the car
const WIDE = 0.049; // metres from the middle of the tip to its rim
const RISE = 0.03; // the fire blows a little upwards, radians
const FLASH = 0.13; // seconds a bang burns

/** holder: what its light hangs on, which is never hidden: a lamp that comes or goes holds up the picture. standard: whether a mesh of the car belongs to its own exhaust tip, which makes room. */
export function createExhaust(body, holder, { standard = (mesh) => /^(exhaust|soot)$/.test(mesh.material.name) } = {}) {
  const own = [];
  body.traverse((mesh) => mesh.isMesh && standard(mesh) && own.push(mesh));

  const group = new Group();
  group.name = 'twin muffler';
  const metal = new MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.24 });
  const can = new MeshStandardMaterial({ color: '#8d8b88', metalness: 1, roughness: 0.42 });
  const inside = new MeshStandardMaterial({ color: '#0c0b0a', roughness: 0.9, emissive: '#ff5a1c', emissiveIntensity: 0 });
  const sides = [1, -1].map((side) => {
    const tip = new Group();
    tip.position.set(PLACE[0] * side, PLACE[1], PLACE[2]);
    tip.rotation.set(-0.07, Math.PI, 0); // its mouth faces backwards, a little down
    tip.add(burnt(), new Mesh(silencer(), can), new Mesh(throat(), inside));
    tip.traverse((mesh) => mesh.isMesh && (mesh.castShadow = true));
    const flame = createFlame({ floor: new Vector4(0, Math.cos(RISE), -Math.sin(RISE), PLACE[1] - 0.01) });
    flame.mesh.position.z = -0.03;
    flame.mesh.rotation.x = -0.07 - RISE; // level with the road, and up
    tip.add(flame.mesh);
    const halo = createHalo('#ff7a2a');
    halo.position.z = 0.16;
    tip.add(halo);
    group.add(tip);
    return { flame, halo, flash: 0, strength: 0 };
  });
  // One lamp for both.
  const lamp = new PointLight('#ff8a3c', 0, 9, 1.6);
  lamp.layers.enable(REFLECTED); // every light is, so that what the car mirrors needs no other programs
  lamp.position.set(0, 0.34, PLACE[2] - 0.75);
  body.add(group);
  holder.add(lamp);
  group.visible = false;

  function burnt() {
    const outline = [[0.03, 0.128], [WIDE, 0.11], [WIDE + 0.0005, 0.016], [WIDE + 0.004, 0.006], [WIDE + 0.0035, 0], [WIDE, -0.0015], [WIDE - 0.004, 0.002], [WIDE - 0.005, 0.012]];
    const geometry = new LatheGeometry(outline.map(([r, z]) => new Vector2(r, z)), 48).rotateX(-Math.PI / 2);
    // Heat leaves its colours: blue at the mouth, then purple and straw.
    const { position } = geometry.attributes;
    const colours = new Float32Array(position.count * 3);
    const steps = [[0, '#4d6fa8'], [0.022, '#5f5c9c'], [0.042, '#8d6a86'], [0.062, '#b8966a'], [0.09, '#c9c2b6'], [0.2, '#c6c4c0']].map(([at, colour]) => [at, new Color(colour)]);
    const colour = new Color();
    for (let i = 0; i < position.count; i++) {
      const deep = Math.abs(position.getZ(i));
      const next = steps.findIndex(([at]) => at >= deep);
      const [from, to] = [steps[Math.max(0, next - 1)], steps[Math.max(1, next)]];
      colour.copy(from[1]).lerp(to[1], MathUtils.clamp((deep - from[0]) / (to[0] - from[0]), 0, 1)).toArray(colours, i * 3);
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    return new Mesh(geometry, metal);
  }
  function silencer() {
    const outline = [[0.024, 0.5], [0.05, 0.485], [0.078, 0.455], [0.08, 0.44], [0.08, 0.17], [0.078, 0.155], [0.045, 0.128], [0.03, 0.12]];
    return new LatheGeometry(outline.map(([r, z]) => new Vector2(r, z)), 40).rotateX(-Math.PI / 2);
  }
  function throat() {
    return new LatheGeometry([[0.0001, 0.12], [WIDE - 0.006, 0.12], [WIDE - 0.005, 0.01]].map(([r, z]) => new Vector2(r, z)), 32).rotateX(-Math.PI / 2);
  }

  let heat = 0;
  let time = 0;

  function fit(on) {
    group.visible = on;
    for (const mesh of own) mesh.visible = !on;
    if (!on) lamp.intensity = 0;
  }

  /** A bang on one side: 1 is the car's left. */
  function pop(strength, side) {
    if (!group.visible) return;
    const pipe = sides[side > 0 ? 0 : 1];
    pipe.flash = FLASH * (0.7 + 0.6 * strength);
    pipe.strength = strength;
    pipe.flame.reseed();
  }

  /** burn: how strongly the boost burns, 0 to 1. */
  function update(seconds, burn) {
    if (!group.visible) return;
    time += seconds;
    heat += (Math.max(burn, sides[0].flash > 0 || sides[1].flash > 0 ? 0.5 : 0) - heat) * (1 - Math.exp(-seconds / (burn > heat ? 0.3 : 1.4)));
    inside.emissiveIntensity = 2.2 * heat;
    let bright = 0;
    for (const pipe of sides) {
      pipe.flash = Math.max(0, pipe.flash - seconds);
      const bang = pipe.flash > 0 ? Math.sin(Math.min(1, pipe.flash / FLASH) * Math.PI * 0.8 + 0.35) * pipe.strength : 0;
      const flicker = 0.9 + 0.1 * Math.sin(time * 61 + pipe.strength * 9) + 0.06 * Math.sin(time * 143);
      if (burn > bang) pipe.flame.set({ width: WIDE * (1 + 0.45 * burn), length: (0.5 + 2.1 * burn) * flicker, strength: 1.3 * burn, torn: 0.45, time });
      else pipe.flame.set({ width: WIDE * 1.5, length: 0.4 + 0.85 * bang, strength: 1.6 * bang, torn: 1, time });
      const glow = Math.max(burn * flicker, bang);
      pipe.halo.visible = glow > 0.01;
      pipe.halo.scale.setScalar(0.26 + 0.2 * glow); // small enough not to touch the road
      pipe.halo.material.opacity = 0.75 * glow;
      bright = Math.max(bright, burn * flicker, bang * 0.8);
    }
    lamp.intensity = 13 * bright;
  }

  return { fit, pop, update };
}
