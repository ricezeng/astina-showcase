import { BoxGeometry, BufferAttribute, CustomBlending, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, Vector4 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The gas in each cylinder of the engine cut open, as it goes round its four strokes: fresh air and
// fuel coming in blue, squeezed thicker, lit by the spark, burning orange, cooling, and pushed out
// grey-brown. It fills the open half of the bore above the piston and the chamber in the head, and
// is worked out along each line of sight (ray marching), so it has depth from any side. Where the
// line of sight meets iron, the head or the piston, it stops.

const STEPS = 28; // samples along each line of sight
const SPREAD = 45; // degrees of the crankshaft the flame takes to cross the chamber from the plug

/**
 * cylinders: [{ x, fires }] in the engine's axes, fires being when each one fires, in radians of the
 * crankshaft. sizes: from the model file (see plugs() in scripts/model/engine/parts/inside.mjs):
 * the bore's radius, the top of the block, the chamber's roof and the head's cut, where the plug's
 * tip is, and the lowest the pistons' crowns go. spark: radians before the top that the plug fires.
 */
export function createGas(cylinders, { bore, deck, face, tilt, tip, low }, spark) {
  const lean = Math.tan(tilt);
  const top = face[0] + face[1] * lean; // the highest point of the chamber's roof
  const front = face[1] + lean * (top - face[0]); // the head is cut this far forward at that height
  // A box round each cylinder's gas, drawn from the front: where it shows, the gas is worked out.
  const boxes = cylinders.map(({ x }, i) => {
    const box = new BoxGeometry(2 * bore, top - low + 0.002, bore + front).translate(x, (top + low) / 2, (front - bore) / 2);
    box.setAttribute('cylinder', new BufferAttribute(new Float32Array(box.attributes.position.count).fill(i), 1));
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    return box;
  });
  const geometry = mergeGeometries(boxes);
  for (const box of boxes) box.dispose();
  const uniforms = {
    angle: { value: 0 },
    burning: { value: 1 },
    fires: { value: new Vector4(...cylinders.map((cylinder) => cylinder.fires)) },
    xs: { value: new Vector4(...cylinders.map((cylinder) => cylinder.x)) },
    crowns: { value: new Vector4() },
    eye: { value: new Vector3() },
  };
  const n = (value) => value.toFixed(6);
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute float cylinder;
      varying vec3 vPlace;
      varying float vCylinder;
      void main() {
        vPlace = position;
        vCylinder = cylinder;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float angle, burning;
      uniform vec4 fires, xs, crowns;
      uniform vec3 eye;
      varying vec3 vPlace;
      varying float vCylinder;
      const float R = ${n(bore)}, DECK = ${n(deck)}, FACE_Y = ${n(face[0])}, FACE_Z = ${n(face[1])}, LEAN = ${n(lean)};
      const float LOW = ${n(low)}, TOP = ${n(top + 0.001)}, FRONT = ${n(front)};
      const vec3 FRESH = vec3(0.12, 0.36, 1.0) * 0.6;
      const vec3 FLAME = vec3(1.0, 0.66, 0.24) * 3.2;
      const vec3 HOT = vec3(1.0, 0.36, 0.08) * 1.4;
      const vec3 SPENT = vec3(0.46, 0.41, 0.37) * 0.62;

      float pick(vec4 v, int i) {
        return i == 0 ? v.x : i == 1 ? v.y : i == 2 ? v.z : v.w;
      }

      void main() {
        int i = int(vCylinder + 0.5);
        float x = pick(xs, i);
        float crown = pick(crowns, i);
        float deg = mod(degrees(angle - pick(fires, i)), 720.0); // 0 as it fires, at the top
        float lit = mod(deg + ${n((spark * 180) / Math.PI)}, 720.0); // degrees since the spark

        // How thick the gas is: squeezed into the chamber it is thicker, and once the exhaust
        // valves open the burnt gas rushes out and thins.
        float room = DECK - crown + 0.008;
        float squeeze = sqrt(0.094 / room);
        float thin = mix(1.0, 0.45, smoothstep(130.0, 185.0, deg) * (1.0 - smoothstep(340.0, 420.0, deg)));
        float thickness = 4.5 * squeeze * thin;
        // What it is: burnt from the top of the power stroke until the fresh charge has taken its
        // place, round the top of the exhaust stroke, and fresh from then until the spark. The flame
        // spreads from the plug, and the burnt gas cools as it expands.
        float burnt = burning * (deg < 400.0 ? 1.0 - smoothstep(340.0, 400.0, deg) : 0.0);
        vec3 old = mix(SPENT, HOT, exp(-max(0.0, lit - 30.0) / 70.0));
        float flaming = burning * (lit < ${n(SPREAD + 20)} ? 1.0 : 0.0);
        float reach = 0.054 * clamp(lit / ${n(SPREAD)}, 0.0, 1.0);
        vec3 tipAt = vec3(x, ${n(tip[0])}, ${n(tip[1])});

        vec3 way = normalize(vPlace - eye);
        vec3 lo = vec3(x - R, LOW, -R), hi = vec3(x + R, TOP, FRONT);
        vec3 across3 = max((lo - vPlace) / way, (hi - vPlace) / way);
        float far = max(0.0, min(min(across3.x, across3.y), across3.z));
        float stride = far / float(${STEPS});
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 colour = vec3(0.0);
        float alpha = 0.0;
        for (int k = 0; k < ${STEPS}; k++) {
          vec3 p = vPlace + way * (stride * (float(k) + jitter));
          float across = p.x - x;
          bool inBore = across * across + p.z * p.z < R * R;
          if (p.y < DECK) {
            if (p.z >= 0.0) continue; // in front of the cut
            if (!inBore || p.y < crown) break; // the iron, or the piston
          } else {
            if (p.z > FRONT || p.z > FACE_Z + LEAN * (p.y - FACE_Y)) continue; // in front of the head's cut
            if (!inBore || p.y > FACE_Y + (FACE_Z - abs(p.z)) * LEAN) break; // the head
          }
          // A slow tumble in the gas, turning with the crankshaft
          float swirl = 0.75 + 0.35 * sin(across * 150.0 + angle * 2.0) * sin(p.y * 130.0 - angle) * sin(p.z * 140.0 + angle * 3.0);
          vec3 here = mix(FRESH, old, burnt);
          float dense = thickness * swirl;
          if (flaming > 0.0) {
            // Inside the flame, burning; at its edge, brightest; beyond it, still fresh
            float d = distance(p, tipAt);
            float inFlame = 1.0 - smoothstep(reach - 0.004, reach, d);
            float edge = inFlame * (1.0 - smoothstep(0.0, 0.009, reach - d)) * (1.0 - smoothstep(${n(SPREAD - 15)}, ${n(SPREAD + 20)}, lit));
            here = mix(mix(FRESH, old, inFlame), FLAME, edge);
            dense *= 1.0 + 2.0 * edge;
          }
          float a = 1.0 - exp(-dense * stride);
          colour += (1.0 - alpha) * a * here;
          alpha += (1.0 - alpha) * a;
          if (alpha > 0.97) break;
        }
        gl_FragColor = vec4(colour, alpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'gas';
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2; // after the glass, before the flames
  let frame = null;
  const toLocal = new Matrix4();
  // Drawn in the engine's own axes, wherever it is: see follow().
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (frame) mesh.matrixWorld.copy(frame.matrixWorld);
    uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toLocal.copy(mesh.matrixWorld).invert());
  };

  return {
    mesh,
    /** node: a part of the engine in its own axes, which the gas moves with. */
    follow(node) {
      frame = node;
    },
    /** angle: of the crankshaft. crowns: how high each piston's crown is. burning: false while the fuel is cut. */
    update(angle, crowns, burning) {
      uniforms.angle.value = angle;
      uniforms.crowns.value.set(...crowns);
      uniforms.burning.value = burning ? 1 : 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
