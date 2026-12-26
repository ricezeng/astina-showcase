import { DataTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';
import { random } from './noise.js';

// The breeze's ripples on the sea, as one tile that repeats: a patch of sea under a light wind,
// made from the mix of wave sizes that such a wind raises (Phillips's spectrum, as Tessendorf
// used it in 2001), turned into the slope of the water by a Fourier transform. Made here, so there
// is nothing to download. Crests come short and broken, as they do on the sea, rather than as
// long straight lines.

const N = 256; // points along each side
const SIDE = 20; // metres the tile spans, in the units its waves are worked out in
const WIND = 6.5; // m/s
const GRAVITY = 9.81;

/**
 * A tile of N pixels. Red and green: how steeply the water slopes along x and z, from -2 to 2
 * times the typical slope, packed from 0 to 1. Blue: how high it is, from -2 to 2 times the
 * typical height, packed the same way.
 */
export function rippleTile() {
  const next = random(1717);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(next(), 1e-9))) * Math.cos(6.2831853 * next());
  const reach = (WIND * WIND) / GRAVITY; // the longest waves the wind raises
  const [wx, wz] = [Math.cos(2.4), Math.sin(2.4)];
  const amplitude = new Float64Array(N * N * 2);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const kx = ((i < N / 2 ? i : i - N) * 6.2831853) / SIDE;
      const kz = ((j < N / 2 ? j : j - N) * 6.2831853) / SIDE;
      const k = Math.hypot(kx, kz);
      if (k === 0) continue;
      const along = (kx * wx + kz * wz) / k;
      // Mostly with the wind, some across it, and the smallest ripples damped.
      const energy = (Math.exp(-1 / (k * reach) ** 2) / k ** 4) * (0.15 + 0.85 * along * along) * Math.exp(-((k * 0.12) ** 2));
      const scale = Math.sqrt(energy / 2);
      amplitude[(j * N + i) * 2] = gauss() * scale;
      amplitude[(j * N + i) * 2 + 1] = gauss() * scale;
    }
  }
  // The slopes as one complex field: along x in the real part, along z in the imaginary part; and the height.
  const slope = new Float64Array(N * N * 2);
  const height = new Float64Array(N * N * 2);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const kx = ((i < N / 2 ? i : i - N) * 6.2831853) / SIDE;
      const kz = ((j < N / 2 ? j : j - N) * 6.2831853) / SIDE;
      const at = (j * N + i) * 2;
      // A real surface: each wave with its twin going the other way.
      const twin = ((((N - j) % N) * N + ((N - i) % N)) * 2);
      const re = amplitude[at] + amplitude[twin];
      const im = amplitude[at + 1] - amplitude[twin + 1];
      // i·kx·h + i·(i·kz·h)
      slope[at] = -kx * im - kz * re;
      slope[at + 1] = kx * re - kz * im;
      height[at] = re;
      height[at + 1] = im;
    }
  }
  transform(slope);
  transform(height);
  let spread = 0;
  let tall = 0;
  for (let k = 0; k < N * N; k++) {
    spread += slope[k * 2] ** 2 + slope[k * 2 + 1] ** 2;
    tall += height[k * 2] ** 2;
  }
  spread = Math.sqrt(spread / (2 * N * N));
  tall = Math.sqrt(tall / (N * N));
  const pack = (v) => Math.round(Math.max(0, Math.min(1, 0.5 + v / 4)) * 255);
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    data[k * 4] = pack(slope[k * 2] / spread);
    data[k * 4 + 1] = pack(slope[k * 2 + 1] / spread);
    data[k * 4 + 2] = pack(height[k * 2] / tall);
    data[k * 4 + 3] = 255;
  }
  const texture = new DataTexture(data, N, N, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace;
  texture.name = 'ripples';
  texture.needsUpdate = true;
  return texture;
}

/** A Fourier transform in two dimensions, in place, of N × N complex numbers (real, imaginary, ...); unscaled. */
function transform(field) {
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let a = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        const at = (pass ? b * N + a : a * N + b) * 2;
        re[b] = field[at];
        im[b] = field[at + 1];
      }
      line(re, im);
      for (let b = 0; b < N; b++) {
        const at = (pass ? b * N + a : a * N + b) * 2;
        field[at] = re[b];
        field[at + 1] = im[b];
      }
    }
  }
}

const COS = Float64Array.from({ length: N / 2 }, (_, k) => Math.cos((6.2831853 * k) / N));
const SIN = Float64Array.from({ length: N / 2 }, (_, k) => Math.sin((6.2831853 * k) / N));

/** One line of the transform: radix 2, Cooley and Tukey. */
function line(re, im) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let size = 2; size <= N; size <<= 1) {
    const stride = N / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const cos = COS[k * stride];
        const sin = SIN[k * stride];
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * cos - im[b] * sin;
        const ti = re[b] * sin + im[b] * cos;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}
