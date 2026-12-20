import { MathUtils, Raycaster, Vector2, Vector3 } from 'three';

// Only with ?edit in the address. Click the car to get the numbers for a hotspot in
// content.json, and save the stills that show before the 3D car has loaded.

export function startEditing({ root, canvas, camera, controls, car, stage, scene, lenses }) {
  const panel = document.createElement('form');
  panel.className = 'stage-edit';
  panel.innerHTML = `<p>Click the car, then copy the lines into content.json.</p><textarea rows="5" readonly></textarea>
    <p><button type="button" data-copy>Copy</button> <button type="button" data-lens="wide">Save wide still</button> <button type="button" data-lens="tall">Save tall still</button></p>`;
  root.append(panel);
  const output = panel.querySelector('textarea');
  const list = (vector) => `[${vector.toArray().map((n) => Number(n.toFixed(3))).join(', ')}]`;

  let hit = null;
  const write = () => {
    output.value = [
      ...(hit ? [`"position": ${list(hit.point)},`, `"facing": ${list(hit.facing)},`] : []),
      `"camera": ${list(camera.position)},`,
      `"target": ${list(controls.target)}`,
    ].join('\n');
  };
  controls.addEventListener('change', write);
  write();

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

  /** A still with a see-through background, taken from where the camera is now. */
  function still(name, width = 2400) {
    const { shape, angle } = lenses[name];
    const height = Math.round(width / shape);
    const { renderer } = stage;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.clearViewOffset();
    camera.aspect = shape;
    camera.fov = angle;
    camera.updateProjectionMatrix();
    const { grain } = stage.scene.getObjectByName('floor').material.uniforms;
    grain.value = 0; // grain would make the file several times larger
    renderer.render(stage.scene, camera);
    grain.value = 1;
    const picture = canvas.toDataURL('image/png');
    stage.resize();
    return picture;
  }

  panel.addEventListener('click', ({ target }) => {
    if (target.dataset.lens) Object.assign(document.createElement('a'), { download: `poster-${target.dataset.lens}.png`, href: still(target.dataset.lens) }).click();
    if ('copy' in target.dataset) navigator.clipboard.writeText(output.value);
  });
  window.editing = { still, scene, stage, camera, controls, car, Vector3, MathUtils };
}
