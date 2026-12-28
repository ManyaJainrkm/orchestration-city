/**
 * Measures how sharp or flat a recorded note is.
 *
 * How: a note's partials lie at whole multiples of its pitch. For every pitch within a
 * quarter tone of the right one, add up how strong the sound is at its first partials: the
 * pitch where they are strongest is the one that sounds.
 */
import { RATE, type Stereo } from "./wav.ts";

/** The transform's length: at 44.1 kHz its lines lie a sixth of a hertz apart. */
const SIZE = 1 << 18;
const SEARCH = 60;
/** Nearer than this is as well in tune as anyone can hear, or measure. */
const ENOUGH = 3;

/** How many hundredths of a semitone a recorded note is off, up to a quarter tone. */
export function centsOff({ left, right }: Stereo, key: number): number {
  const spectrum = strengths(left.map((v, i) => v + (right[i] ?? 0)));
  // Once with four partials and once with eight: when they disagree, the recording is not
  // clear enough to be sure, and the smaller correction is taken.
  const [few, many] = [4, 8].map((n) => strongest(spectrum, key, n)) as [number, number];
  const c = Math.abs(few) < Math.abs(many) ? few : many;
  return Math.abs(c) < ENOUGH || few * many < 0 ? 0 : c;
}

function strongest(spectrum: Float64Array, key: number, partials: number): number {
  const right = 440 * 2 ** ((key - 69) / 12);
  let [best, at] = [-1, 0];
  for (let cents = -SEARCH; cents <= SEARCH; cents++) {
    const pitch = right * 2 ** (cents / 1200);
    let sum = 0;
    for (let n = 1; n <= partials; n++)
      sum += Math.sqrt(spectrum[Math.round((pitch * n * SIZE) / RATE)] ?? 0);
    if (sum > best) [best, at] = [sum, cents];
  }
  return at;
}

/** How strong each frequency is, once the bow or the finger has settled. */
function strengths(sound: Float32Array): Float64Array {
  const from = Math.floor(Math.min(0.2, (0.15 * sound.length) / RATE) * RATE);
  const length = Math.min(sound.length - from, Math.floor(1.6 * RATE), SIZE);
  const [re, im] = [new Float64Array(SIZE), new Float64Array(SIZE)];
  for (let i = 0; i < length; i++)
    re[i] = (sound[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
  transform(re, im);
  return re.map((v, i) => Math.hypot(v, im[i] ?? 0)).subarray(0, SIZE / 2);
}

/** The fast Fourier transform, in place. */
function transform(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  const at = (a: Float64Array, i: number) => a[i] ?? 0;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [at(re, j), at(re, i)];
      [im[i], im[j]] = [at(im, j), at(im, i)];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const angle = (-2 * Math.PI * k) / size;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let a = k; a < n; a += size) {
        const b = a + half;
        const x = at(re, b) * c - at(im, b) * s;
        const y = at(re, b) * s + at(im, b) * c;
        re[b] = at(re, a) - x;
        im[b] = at(im, a) - y;
        re[a] = at(re, a) + x;
        im[a] = at(im, a) + y;
      }
    }
  }
}
