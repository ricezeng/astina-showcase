import { takeDrawing } from '../../three/drawing.js';

// Only with ?edit in the address. Holds the film at any moment, gives the numbers of its camera for
// content.json, and saves a still of each shot, for where the film can't run, and the drawing of the
// car that shows while it loads.

/** hold(t): keeps the film at that moment, or lets it go with null. */
export function startEditing({ root, canvas, scene, shots, starts, hold }) {
  const { stage, camera, car } = scene;
  const panel = document.createElement('form');
  panel.className = 'stage-edit reel-edit';
  panel.innerHTML = `<p>Hold the film at a moment, then copy its camera into content.json.</p>
    <input type="range" min="0" max="${scene.length}" step="0.05" value="0" aria-label="Moment" /><textarea rows="3" readonly></textarea>
    <p><button type="button" data-copy>Copy</button> <button type="button" data-free>Let go</button> <button type="button" data-stills>Save the stills</button> <button type="button" data-drawings>Save the drawings</button></p>`;
  root.querySelector('.reel-screen').append(panel);
  const [slider, output] = panel.querySelectorAll('input, textarea');
  const list = (numbers) => `[${numbers.map((n) => Number(n.toFixed(2))).join(', ')}]`;

  slider.addEventListener('input', () => {
    const t = Number(slider.value);
    hold(t);
    scene.show(t);
    const i = starts.findLastIndex((start) => t >= start);
    const { position, target, lens, tall } = scene.path(t);
    output.value = `${shots[i].kind}, ${(t - starts[i]).toFixed(2)} s into it:\n{ "at": ${Number((t - starts[i]).toFixed(1))}, "from": ${list(position)}, "to": ${list(target)}, "lens": ${Number(lens.toFixed(1))}, "tall": ${Number(tall.toFixed(2))} }`;
  });

  /** A still of the film at t seconds, without the words. */
  function still(t, width = 1920, height = 1080) {
    const { renderer, film } = stage;
    scene.stop();
    stage.resize(width, height);
    renderer.setPixelRatio(1);
    film.pixels = Infinity;
    film.look.grain.value = 0; // grain would make the file several times larger
    scene.show(t);
    stage.drawSettled();
    film.look.grain.value = 1;
    const picture = canvas.toDataURL('image/jpeg', 0.95);
    stage.resize();
    scene.start();
    return picture;
  }

  /** The car as a technical drawing, where the camera has it as the film starts. */
  function drawing(shape, t = 0) {
    const [width, height, weight] = shape === 'wide' ? [2400, 1350, 2] : [1300, 2600, 2.4];
    scene.stop();
    stage.resize(width, height);
    scene.show(t);
    const style = getComputedStyle(document.documentElement);
    const picture = takeDrawing(stage.renderer, camera, car, {
      width, height, weight, colours: { paper: style.getPropertyValue('--background').trim(), ink: style.getPropertyValue('--text').trim(), haze: '#5b86b8' },
    }).toDataURL('image/jpeg', 0.92);
    stage.resize();
    scene.start();
    return picture;
  }

  panel.addEventListener('click', ({ target: { dataset } }) => {
    if ('copy' in dataset) navigator.clipboard.writeText(output.value);
    if ('free' in dataset) hold(null);
    if ('drawings' in dataset) for (const shape of ['wide', 'tall']) Object.assign(document.createElement('a'), { download: `drawing-${shape}.jpg`, href: drawing(shape) }).click();
    if ('stills' in dataset) {
      shots.forEach(({ kind, seconds, stillAt = seconds / 2 }, i) => {
        Object.assign(document.createElement('a'), { download: `${kind}.jpg`, href: still(starts[i] + stillAt) }).click();
      });
    }
  });
  window.reel = { scene, stage, camera, hold, still, drawing, shots, starts };
}
