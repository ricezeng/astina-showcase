import { CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';

// Shots: bright bolts that fly straight until they hit a machine, a wall or the ground. Each is
// drawn as a streak from where it was a moment ago to where it is, facing the camera.

/** most: how many can fly at once. plan: the city, for what is in the way. */
export function createShots(most, plan) {
  const list = Array.from({ length: most }, () => ({
    live: false, x: 0, y: 0, z: 0, wx: 0, wy: 0, wz: 0, speed: 0, gone: 0, range: 0, side: 0,
    damage: 0, splash: 0, long: 0, wide: 0, colour: [1, 1, 1], sx: 0, sy: 0, sz: 0,
  }));
  const base = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.attributes.position);
  const heads = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage); // head, width
  const tails = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage); // tail, brightness
  const colours = new InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('head', heads);
  geometry.setAttribute('tail', tails);
  geometry.setAttribute('colour', colours);
  geometry.instanceCount = 0;
  const material = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog]),
    vertexShader: `
      attribute vec4 head, tail; attribute vec3 colour; varying vec2 vAt; varying vec4 vLook;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 h = (viewMatrix * vec4(head.xyz, 1.0)).xyz, t = (viewMatrix * vec4(tail.xyz, 1.0)).xyz;
        vec3 along = h - t; float span = length(along); along = span > 0.0001 ? along / span : vec3(0.0, 0.0, -1.0);
        float s = position.y + 0.5; // 0 at the tail, 1 at the head
        vec3 mvp = mix(t, h, s) + along * (s * 2.0 - 1.0) * head.w; // round ends
        vec3 across = normalize(cross(along, mvp + vec3(0.0, 0.0, 0.0001)));
        mvp += across * position.x * 2.0 * head.w;
        vec4 mvPosition = vec4(mvp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vAt = vec2(position.x * 2.0, s); vLook = vec4(colour, tail.w);
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec2 vAt; varying vec4 vLook;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float core = exp(-vAt.x * vAt.x * 9.0), halo = exp(-vAt.x * vAt.x * 2.2) * 0.35;
        float fade = smoothstep(0.0, 0.7, vAt.y) * (1.0 - smoothstep(0.92, 1.0, vAt.y));
        gl_FragColor = vec4((vLook.rgb * (core + halo) + vec3(core * core * 1.4)) * fade * vLook.a, 0.0); // adds light
        #ifdef USE_FOG
          // Fainter in the haze, rather than the colour of it.
          #ifdef FOG_EXP2
            gl_FragColor.rgb *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        #endif
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide, // the streak is turned to the camera, but its corners go round the other way
    fog: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  const hit = { nx: 0, ny: 1, nz: 0 };
  let next = 0;

  /**
   * from: where it starts, way: which way it goes (length 1). side: 0 for the robot's, 1 for the
   * machines'. damage, and splash: how far round its blast hurts, in metres. long and wide: the
   * size of its streak. colour: [r, g, b], over 1 for a glow.
   */
  function fire({ from, way, speed, side, damage, splash = 0, range = 300, long = 3, wide = 0.08, colour }) {
    const shot = list[next];
    next = (next + 1) % most;
    Object.assign(shot, {
      live: true, x: from.x, y: from.y, z: from.z, sx: from.x, sy: from.y, sz: from.z, wx: way.x, wy: way.y, wz: way.z,
      speed, gone: 0, range, side, damage, splash, long, wide, colour,
    });
    return shot;
  }

  /**
   * Moves them on. spheres: what they can hit, each { x, y, z, r, side, what }. Shots don't hit
   * their own side. onHit(shot, what or null, x, y, z, normal): what null is a wall or the ground.
   */
  function update(seconds, spheres, onHit) {
    let shown = 0;
    for (const shot of list) {
      if (!shot.live) continue;
      const step = Math.min(shot.speed * seconds, shot.range - shot.gone);
      let best = step;
      let what = null;
      for (const s of spheres) {
        if (s.side === shot.side) continue;
        // Where the line from here meets the sphere, if it does within this step.
        const [dx, dy, dz] = [shot.x - s.x, shot.y - s.y, shot.z - s.z];
        const b = dx * shot.wx + dy * shot.wy + dz * shot.wz;
        const c = dx * dx + dy * dy + dz * dz - s.r * s.r;
        if (c > 0 && b > 0) continue;
        const d = b * b - c;
        if (d < 0) continue;
        const t = Math.max(0, -b - Math.sqrt(d));
        if (t < best) [best, what] = [t, s];
      }
      const wall = plan.flight(shot.x, shot.y, shot.z, shot.wx, shot.wy, shot.wz, best, hit);
      const ended = wall < best - 1e-4 || what || shot.gone + step >= shot.range;
      if (wall < best - 1e-4) {
        best = wall;
        what = null;
      }
      shot.x += shot.wx * best;
      shot.y += shot.wy * best;
      shot.z += shot.wz * best;
      shot.gone += best;
      if (ended) {
        shot.live = false;
        if (shot.gone < shot.range) onHit(shot, what?.what ?? null, shot.x, shot.y, shot.z, what ? normalOf(shot, what) : hit);
        continue;
      }
      const long = Math.min(shot.long, shot.gone);
      const k = shown++;
      heads.array.set([shot.x, shot.y, shot.z, shot.wide], k * 4);
      tails.array.set([shot.x - shot.wx * long, shot.y - shot.wy * long, shot.z - shot.wz * long, 1], k * 4);
      colours.array.set(shot.colour, k * 3);
    }
    geometry.instanceCount = shown;
    mesh.visible = shown > 0;
    heads.needsUpdate = tails.needsUpdate = colours.needsUpdate = shown > 0;
  }

  const normal = { nx: 0, ny: 0, nz: 0 };
  function normalOf(shot, s) {
    const [x, y, z] = [shot.x - s.x, shot.y - s.y, shot.z - s.z];
    const l = Math.hypot(x, y, z) || 1;
    return Object.assign(normal, { nx: x / l, ny: y / l, nz: z / l });
  }

  /** None left in the air. */
  function clear() {
    for (const shot of list) shot.live = false;
    geometry.instanceCount = 0;
    mesh.visible = false;
  }

  return { mesh, fire, update, clear };
}
