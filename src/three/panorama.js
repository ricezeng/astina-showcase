import { MathUtils, Mesh, MeshBasicMaterial, SphereGeometry, SRGBColorSpace, TextureLoader } from 'three';
import { calm, gsap } from '../lib/motion.js';

/**
 * A 360° photo taken from the driver's seat, shown round the camera in place of the
 * modelled cabin. onChange is told how far it has faded in, 0 to 1. files: "url width, url width", as written by the page. The middle of
 * the photo faces the front of the car. turn, in degrees, corrects that if it doesn't.
 */
export function createPanorama(files, { at, turn = 0, car, renderer, onChange }) {
  const material = new MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
  const sphere = new Mesh(new SphereGeometry(4, 72, 36).scale(-1, 1, 1), material);
  sphere.position.copy(at);
  sphere.rotation.y = MathUtils.degToRad(90 - turn);
  sphere.renderOrder = 10; // over the cabin, which it fades into
  sphere.visible = false;

  let loading = null;
  let fading = null;
  let wanted = false;

  /** The largest size the graphics chip can hold, at most 4096 pixels wide. */
  function pick() {
    const sizes = files.split(',').map((entry) => entry.trim().split(' ')).map(([url, width]) => ({ url, width: Number(width) }));
    const most = Math.min(4096, renderer.capabilities.maxTextureSize);
    return (sizes.filter(({ width }) => width <= most).sort((a, b) => b.width - a.width)[0] ?? sizes[0]).url;
  }

  function load() {
    loading ??= new TextureLoader().loadAsync(pick()).then((map) => {
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 4;
      material.map = map;
      material.needsUpdate = true;
    });
    return loading;
  }

  function fade(opacity, done) {
    fading?.kill();
    sphere.visible = true;
    fading = gsap.to(material, {
      opacity,
      duration: calm ? 0 : 0.6,
      ease: 'power1.inOut',
      onUpdate: () => onChange(material.opacity),
      onComplete() {
        sphere.visible = opacity > 0;
        done?.();
        onChange(opacity);
      },
    });
  }

  return {
    sphere,
    /** Fades the photo in once it has loaded, and hides the model behind it. Or the other way round. */
    show(on) {
      if (on === wanted) return;
      wanted = on;
      if (!on) {
        car.visible = true;
        fade(0);
        return;
      }
      load()
        .then(() => wanted && fade(1, () => wanted && (car.visible = false)))
        .catch((error) => console.error('The 360° photo did not load, so the modelled cabin stays.', error));
    },
  };
}
