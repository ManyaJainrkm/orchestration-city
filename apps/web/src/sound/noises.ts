/**
 * What La Diva's evening sounds like apart from its music (docs/la-diva.md): a platform heel on
 * paving, stone and wood breaking, water thrown up, thunder. Worked out as samples like the
 * city's other sounds (textures.ts), and pure in the same way.
 */
import { type Chance, level, RATE } from "./textures.ts";

type Samples = Float32Array<ArrayBuffer>;

/** Noise with everything above `high` taken off, and below `low`: hertz, at a moment. */
function hiss(chance: Chance) {
  let [top, bottom] = [0, 0];
  return (low: number, high: number) => {
    top += (chance() * 2 - 1 - top) * (1 - Math.exp((-2 * Math.PI * high) / RATE));
    bottom += (top - bottom) * (1 - Math.exp((-2 * Math.PI * low) / RATE));
    return top - bottom;
  };
}

/** From silence and back to it, so there is no click at either end. */
function hemmed(out: Samples, peak: number): Samples {
  level(out, peak);
  const ends = Math.min(600, out.length >> 2);
  for (let i = 0; i < ends; i++) {
    out[i] = (out[i] ?? 0) * Math.min(1, i / 24);
    const k = out.length - 1 - i;
    out[k] = ((out[k] ?? 0) * i) / ends;
  }
  return out;
}

/** One enormous heel: the ground gives a low thud, and the paving cracks a little. */
export function heel(chance: Chance): Samples {
  const out = new Float32Array(Math.floor(0.7 * RATE));
  const noise = hiss(chance);
  let turn = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // The pitch falls as the ground settles.
    turn += (2 * Math.PI * (38 + 70 * Math.exp(-t / 0.035))) / RATE;
    const crack = noise(500, 4200) * (Math.exp(-t / 0.012) + 0.18 * Math.exp(-t / 0.09));
    out[i] = Math.sin(turn) * Math.exp(-t / 0.16) + 1.1 * crack;
  }
  return hemmed(out, 0.9);
}

/** Something breaking: a crack, then pieces landing, fewer and fewer. */
export function shatter(
  { seconds, pieces, hard }: { seconds: number; pieces: number; /** 0 wood to 1 stone */ hard: number }, // prettier-ignore
  chance: Chance,
): Samples {
  const out = new Float32Array(Math.floor(seconds * RATE));
  const noise = hiss(chance);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = 1.6 * noise(160 + 500 * hard, 2600 + 2800 * hard) * Math.exp(-t / 0.07);
    out[i] = (out[i] ?? 0) + 0.7 * noise(60, 700) * Math.exp(-t / 0.3);
  }
  for (let n = 0; n < pieces; n++) {
    const at = Math.floor(chance() ** 1.8 * 0.85 * out.length);
    const ring = (260 + 1500 * chance()) * (0.6 + 0.9 * hard);
    const lasts = 0.008 + 0.03 * chance();
    const loud = (0.12 + 0.4 * chance() ** 2) * (1 - at / out.length);
    for (let i = 0; i < lasts * 6 * RATE && at + i < out.length; i++) {
      const t = i / RATE;
      const v = Math.sin(2 * Math.PI * ring * t) + 0.5 * Math.sin(2 * Math.PI * ring * 2.71 * t);
      out[at + i] = (out[at + i] ?? 0) + v * loud * Math.exp(-t / lasts) * Math.min(1, i / 8);
    }
  }
  return hemmed(out, 0.85);
}

/** Water thrown up and falling back. */
export function splash(chance: Chance): Samples {
  const out = new Float32Array(Math.floor(1.8 * RATE));
  const noise = hiss(chance);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const up = Math.min(1, t / 0.05) * Math.exp(-t / 0.22);
    const back = Math.min(1, Math.max(0, t - 0.25) / 0.2) * Math.exp(-Math.max(0, t - 0.4) / 0.4);
    out[i] = noise(180, 1500 + 3200 * Math.exp(-t / 0.5)) * (up + 0.55 * back);
  }
  return hemmed(out, 0.8);
}

/** Thunder, some way off: a tear, then a long uneven roll. */
export function thunder(chance: Chance): Samples {
  const out = new Float32Array(Math.floor(3.6 * RATE));
  const noise = hiss(chance);
  const rolls = Array.from({ length: 6 }, () => ({ at: 0.2 + 2.2 * chance(), loud: chance() }));
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let much = 0.9 * Math.exp(-t / 0.22);
    for (const r of rolls) much += r.loud * Math.exp(-(((t - r.at) / 0.22) ** 2));
    out[i] = noise(24, 90 + 900 * Math.exp(-t / 0.25)) * much * Math.min(1, t / 0.01);
  }
  return hemmed(out, 0.85);
}
