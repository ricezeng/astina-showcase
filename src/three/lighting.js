import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat } from 'three';
import { canvas } from './textures.js';

/**
 * A photographed light set, as scripts/media.mjs saves it: a colour picture and a map of how
 * many stops brighter each point really is (0 to range). Returns the full-range panorama.
 */
export async function loadLighting({ url, range }) {
  const [colour, stops] = await Promise.all([pixels(`${url}.webp`), pixels(`${url}-gain.webp`)]);
  const { width, height } = colour;
  const linear = new Float32Array(256).map((_, v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const scale = new Float32Array(256).map((_, q) => 2 ** ((q / 255) * range));
  const data = new Uint16Array(width * height * 4);
  const one = DataUtils.toHalfFloat(1);
  for (let y = 0; y < height; y++) {
    const row = (height - 1 - y) * width; // the texture starts at the bottom
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = (row + x) * 4;
      const k = scale[stops.data[from]];
      for (let c = 0; c < 3; c++) data[to + c] = DataUtils.toHalfFloat(linear[colour.data[from + c]] * k);
      data[to + 3] = one;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  Object.assign(texture, {
    mapping: EquirectangularReflectionMapping,
    colorSpace: LinearSRGBColorSpace,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    needsUpdate: true,
  });
  return texture;
}

/** The stored values of a picture, untouched by colour management. */
async function pixels(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const picture = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { width, height } = picture;
  const [, g] = canvas(width, height);
  g.drawImage(picture, 0, 0);
  picture.close();
  return g.getImageData(0, 0, width, height);
}
