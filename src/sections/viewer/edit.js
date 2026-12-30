import {
  CubeCamera, HalfFloatType, MathUtils, Mesh, OrthographicCamera, PlaneGeometry, Raycaster, ShaderMaterial, Vector2,
  Vector3, WebGLCubeRenderTarget,
} from 'three';
import { takeDrawing } from '../../three/drawing.js';

// Only with ?edit in the address. Click the car to get the numbers for a hotspot in
// content.json, and save the stills that show before the 3D car has loaded. In the
// driver's seat it also saves a 360° picture of the modelled cabin.

export function startEditing({ root, canvas, camera, controls, car, stage, scene, eye, look, lens, inside, engine }) {
  const panel = document.createElement('form');
  panel.className = 'stage-edit';
  panel.innerHTML = `<p>Click the car, then copy the lines into content.json.</p><textarea rows="5" readonly></textarea>
    <p><button type="button" data-copy>Copy</button> <button type="button" data-shape="wide">Save wide still and drawing</button> <button type="button" data-shape="tall">Save tall still and drawing</button>
    <button type="button" data-round hidden>Save 360° picture</button></p>`;
  root.append(panel);
  const output = panel.querySelector('textarea');
  const round = panel.querySelector('[data-round]');
  const list = (vector) => `[${vector.toArray().map((n) => Number(n.toFixed(3))).join(', ')}]`;

  let hit = null;
  const write = () => {
    const seat = inside();
    round.hidden = !seat || !eye;
    output.value = seat
      ? [...(hit ? [`"position": ${list(hit.point)},`] : []), `"eye": ${list(eye)},`, `"look": ${list(look.direction().add(eye))},`, `"lens": ${Math.round(camera.fov)}`].join('\n')
      : [
          ...(hit ? [`"position": ${list(hit.point)},`, `"facing": ${list(hit.facing)},`] : []),
          `"camera": ${list(camera.position)},`,
          `"target": ${list(controls.target)}`,
        ].join('\n');
  };
  // The camera moves in two ways, so this simply checks after every frame.
  let seen = '';
  (function watch() {
    const now = camera.matrixWorld.elements.join() + inside();
    if (now !== seen) write();
    seen = now;
    requestAnimationFrame(watch);
  })();

  const ray = new Raycaster();
  let down = null;
  canvas.addEventListener('pointerdown', ({ offsetX, offsetY }) => (down = [offsetX, offsetY]));
  canvas.addEventListener('pointerup', ({ offsetX, offsetY }) => {
    if (!down || Math.hypot(offsetX - down[0], offsetY - down[1]) > 4) return;
    ray.setFromCamera(new Vector2((offsetX / canvas.clientWidth) * 2 - 1, 1 - (offsetY / canvas.clientHeight) * 2), camera);
    const found = ray.intersectObjects(car.children.filter((part) => part.name !== 'ground'), true)[0];
    if (!found) return;
    hit = { point: found.point, facing: found.normal.clone().transformDirection(found.object.matrixWorld) };
    if (hit.facing.dot(ray.ray.direction) > 0) hit.facing.negate();
    write();
  });

  /** Draws one picture at a given size, then puts the stage back. */
  function snapshot(width, height, draw) {
    const { renderer } = stage;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    const { grain } = stage.film.look;
    grain.value = 0; // grain would make the file several times larger
    draw();
    grain.value = 1;
    const picture = canvas.toDataURL('image/jpeg', 0.95);
    stage.resize();
    return picture;
  }

  /** A still, taken from where the camera is now, with the lens of the stage. */
  function still(shape, width = 2400) {
    const aspect = shape === 'wide' ? 16 / 9 : 4 / 5;
    const fov = lens(shape);
    return snapshot(width, Math.round(width / aspect), () => {
      camera.clearViewOffset();
      Object.assign(camera, { aspect, fov });
      camera.updateProjectionMatrix();
      stage.drawSettled();
    });
  }

  /** The same picture as a technical drawing, which the page turns into the still. */
  function drawing(shape, width = 2400, more = {}) {
    const aspect = shape === 'wide' ? 16 / 9 : 4 / 5;
    camera.clearViewOffset();
    Object.assign(camera, { aspect, fov: lens(shape) });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const style = getComputedStyle(document.documentElement);
    const picture = takeDrawing(stage.renderer, camera, car, {
      width, height: Math.round(width / aspect), weight: shape === 'wide' ? 2 : 3.2, gridOn: inside() ? /^paint/ : undefined,
      colours: { paper: style.getPropertyValue('--background').trim(), ink: style.getPropertyValue('--text').trim(), haze: '#5b86b8' }, ...more,
    }).toDataURL('image/jpeg', 0.92);
    stage.resize();
    return picture;
  }

  /** The view all round from the driver's eye, laid out like a photo from a 360° camera: the front in the middle. */
  function seat360(width = 4096) {
    const cube = new WebGLCubeRenderTarget(1536, { type: HalfFloatType });
    const lens360 = new CubeCamera(0.03, 700, cube);
    lens360.position.copy(eye);
    lens360.update(stage.renderer, stage.scene);
    const flat = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: { map: { value: cube.texture } },
        vertexShader: 'varying vec2 place; void main() { place = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform samplerCube map; varying vec2 place;
          void main() {
            float across = (place.x - 0.5) * 6.2831853, up = (place.y - 0.5) * 3.1415927;
            gl_FragColor = textureCube(map, vec3(-sin(across) * cos(up), sin(up), cos(across) * cos(up)));
          }`,
      }),
    );
    const { corners } = stage.film.look;
    const kept = corners.value;
    corners.value = 0; // a picture all round has none
    const picture = snapshot(width, width / 2, () => {
      stage.film.pixels = Infinity;
      stage.film.draw(flat, new OrthographicCamera());
    });
    corners.value = kept;
    cube.dispose();
    flat.geometry.dispose();
    flat.material.dispose();
    return picture;
  }

  const save = (name, picture) => Object.assign(document.createElement('a'), { download: name, href: picture }).click();
  panel.addEventListener('click', ({ target }) => {
    const { shape } = target.dataset;
    if (shape) {
      const seat = inside() ? 'inside-' : '';
      save(`poster-${seat}${shape}.jpg`, still(shape));
      save(`drawing-${seat}${shape}.jpg`, drawing(shape));
    }
    if ('round' in target.dataset) save('seat-360.jpg', seat360());
    if ('copy' in target.dataset) navigator.clipboard.writeText(output.value);
  });
  window.editing = { still, drawing, seat360, scene, stage, camera, controls, car, look, engine, Vector3, MathUtils, Raycaster };
}
