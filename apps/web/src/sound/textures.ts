/**
 * The city's own sounds, worked out here as samples: water, rain, steps on stone, and the
 * street musicians' tunes. No recordings, so nothing to download and nobody else's to credit.
 * Pure: given the same random numbers it makes the same sound, so it is tested as numbers.
 */

/** Samples a second. Enough for all of these, and half the work of a full one. */
export const RATE = 24000;

export type Chance = () => number;
type Samples = Float32Array<ArrayBuffer>;

/** The loudest sample brought to `peak`. */
export function level(out: Samples, peak: number): Samples {
  let most = 0;
  for (const v of out) most = Math.max(most, Math.abs(v));
  if (most > 0) for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) * peak) / most;
  return out;
}

/** Noise between two pitches that goes round without a seam. */
function bed(length: number, low: number, high: number, chance: Chance): Samples {
  const seam = Math.floor(RATE * 0.4);
  const raw = new Float32Array(length + seam);
  const a = 1 - Math.exp((-2 * Math.PI * high) / RATE);
  const b = 1 - Math.exp((-2 * Math.PI * low) / RATE);
  let [top, top2, bottom] = [0, 0, 0];
  for (let i = 0; i < raw.length; i++) {
    top += (chance() * 2 - 1 - top) * a;
    top2 += (top - top2) * a;
    bottom += (top2 - bottom) * b;
    raw[i] = top2 - bottom;
  }
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const v = raw[i] ?? 0;
    // The end runs on into the beginning.
    if (i >= seam) out[i] = v;
    else {
      const t = (i / seam) * (Math.PI / 2);
      out[i] = v * Math.sin(t) + (raw[length + i] ?? 0) * Math.cos(t);
    }
  }
  return out;
}

/** Water: a rush of noise and, over it, hundreds of drops, each a little rising ring. */
export function water(
  {
    seconds,
    low,
    high,
    drops,
  }: { seconds: number; low: number; high: number; /** a second */ drops: number },
  chance: Chance,
): Samples {
  const length = Math.floor(seconds * RATE);
  const out = level(bed(length, low, high, chance), 0.45);
  for (let n = 0; n < drops * seconds; n++) {
    const at = Math.floor(chance() * length);
    const pitch = 450 + 2100 * chance() ** 1.6;
    const rise = 1 + chance() * 0.7;
    const lasts = 0.006 + 0.02 * chance();
    const loud = 0.35 * chance() ** 2;
    const size = Math.floor(lasts * 5 * RATE);
    let turn = 0;
    for (let i = 0; i < size; i++) {
      const t = i / RATE;
      turn += (2 * Math.PI * pitch * (1 + (rise - 1) * (i / size))) / RATE;
      const k = (at + i) % length;
      out[k] = (out[k] ?? 0) + Math.sin(turn) * loud * Math.exp(-t / lasts) * Math.min(1, i / 12);
    }
  }
  return level(out, 0.8);
}

/**
 * One step on stone in a soft shoe: the heel, a dull thud, then the sole rolling down after it,
 * and the little that is left. Nothing in it rings and nothing clicks: nine tenths of it lie
 * between 120 and 500 hertz, as in a recording of somebody walking on concrete.
 */
export function step(chance: Chance): Samples {
  const out = new Float32Array(Math.floor(0.32 * RATE));
  const keep = (hertz: number) => 1 - Math.exp((-2 * Math.PI * hertz) / RATE);
  const dull = keep(470 + 130 * chance());
  const deep = keep(120);
  const sole = 0.045 + 0.02 * chance();
  const rolls = 0.11 + 0.05 * chance();
  const low = [0, 0, 0, 0];
  const under = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // Noise with its top taken off four times over, and then its very bottom twice.
    let v = chance() * 2 - 1;
    for (let k = 0; k < low.length; k++) v = low[k] = (low[k] ?? 0) + (v - (low[k] ?? 0)) * dull;
    for (let k = 0; k < under.length; k++) v -= under[k] = (under[k] ?? 0) + (v - (under[k] ?? 0)) * deep; // prettier-ignore
    const down = Math.min(1, t / 0.004);
    const heel = Math.exp(-t / 0.012) + 0.13 * Math.exp(-t / 0.05);
    const after = t - sole;
    const roll = after > 0 ? Math.min(1, after / 0.02) * Math.exp(-Math.max(0, after - 0.045) / 0.026) : 0; // prettier-ignore
    const rest = 0.035 * Math.max(0, 1 - t / 0.32);
    out[i] = v * down * (heel + rolls * roll + rest);
  }
  // Back to silence, so there is no click at the end either.
  for (let i = 0; i < 200; i++) {
    const end = out.length - 1 - i;
    out[end] = ((out[end] ?? 0) * i) / 200;
  }
  return level(out, 0.8);
}

/** A bicycle's bell, struck twice: a small dome of steel, bright and quickly gone. */
export function bell(): Samples {
  const out = new Float32Array(Math.floor(1.1 * RATE));
  // The partials of a little dome, not quite in tune with each other, which is its shimmer.
  const partials = [
    [2310, 1, 0.26],
    [2322, 0.7, 0.3],
    [4480, 0.5, 0.12],
    [6910, 0.28, 0.06],
  ] as const;
  for (const [at, loud] of [
    [0, 1],
    [0.17, 0.85],
  ] as const)
    for (let i = Math.floor(at * RATE); i < out.length; i++) {
      const t = i / RATE - at;
      let v = 0;
      for (const [pitch, much, lasts] of partials)
        v += much * Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t / lasts);
      out[i] = (out[i] ?? 0) + v * loud * Math.min(1, t / 0.001);
    }
  for (let i = 0; i < 400; i++)
    out[out.length - 1 - i] = ((out[out.length - 1 - i] ?? 0) * i) / 400;
  return level(out, 0.8);
}

/** A wheel ticking round while the feet rest: one second at five metres a second. */
export function freewheel(chance: Chance): Samples {
  const out = new Float32Array(RATE);
  const ticks = 24;
  for (let n = 0; n < ticks; n++) {
    const at = Math.floor((n / ticks) * RATE);
    const loud = 0.75 + 0.25 * chance();
    for (let i = 0; i < 160 && at + i < out.length; i++) {
      const t = i / RATE;
      const click = Math.sin(2 * Math.PI * 3400 * t) + 0.6 * (chance() * 2 - 1);
      out[at + i] = click * loud * Math.exp(-t / 0.0011) * Math.min(1, i / 4);
    }
  }
  return level(out, 0.8);
}

// ---------------------------------------------------------------- street musicians

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A tune: a pitch (MIDI) and its length in beats. Written for this city, in A minor. */
type Tune = readonly (readonly [pitch: number, beats: number])[];

// prettier-ignore
const WALTZ: Tune = [
  [69, 1], [72, 1], [76, 1], [76, 2], [74, 1], [77, 1], [76, 1], [74, 1], [81, 3],
  [71, 1], [74, 1], [80, 1], [77, 1], [76, 2], [76, 0.5], [74, 0.5], [72, 1], [71, 1], [69, 3],
  [72, 1], [76, 1], [81, 1], [79, 2], [77, 1], [77, 1], [81, 1], [77, 1], [76, 1], [74, 2],
  [72, 0.5], [74, 0.5], [76, 1], [69, 1], [71, 1], [74, 1], [72, 1], [71, 1], [68, 1], [71, 1], [69, 3],
  [67, 1], [72, 1], [76, 1], [79, 3], [77, 1], [74, 1], [71, 1], [79, 2], [77, 1],
  [77, 0.5], [76, 0.5], [74, 1], [71, 1], [74, 3], [72, 1], [76, 1], [79, 1], [76, 3],
  [81, 1], [79, 0.5], [77, 0.5], [76, 1], [77, 2], [74, 1], [76, 1], [79, 1], [72, 1], [76, 2], [74, 1],
  [71, 1], [74, 1], [68, 1], [72, 0.5], [71, 0.5], [69, 1], [64, 1], [68, 1], [71, 1], [74, 1], [69, 3],
];
/** The chord of each bar: its bass, then the two notes over it. */
const A_MINOR = [45, 60, 64] as const;
const D_MINOR = [50, 62, 65] as const;
const E_SEVEN = [40, 62, 68] as const;
const C_MAJOR = [48, 60, 64] as const;
const G_SEVEN = [43, 59, 65] as const;
const F_MAJOR = [41, 60, 65] as const;
// prettier-ignore
const WALTZ_BARS = [
  A_MINOR, A_MINOR, D_MINOR, D_MINOR, E_SEVEN, E_SEVEN, A_MINOR, A_MINOR,
  A_MINOR, C_MAJOR, D_MINOR, D_MINOR, A_MINOR, E_SEVEN, E_SEVEN, A_MINOR,
  C_MAJOR, C_MAJOR, G_SEVEN, G_SEVEN, G_SEVEN, G_SEVEN, C_MAJOR, C_MAJOR,
  A_MINOR, F_MAJOR, C_MAJOR, C_MAJOR, E_SEVEN, A_MINOR, E_SEVEN, A_MINOR,
];

/** One turn of a reed: its first harmonics, bright but not harsh. */
const REED = (() => {
  const turn = new Float32Array(1024);
  for (let i = 0; i < turn.length; i++)
    for (const [h, loud] of [1, 0.62, 0.5, 0.26, 0.2, 0.1, 0.07].entries())
      turn[i] = (turn[i] ?? 0) + loud * Math.sin((2 * Math.PI * (h + 1) * i) / turn.length);
  return turn;
})();

/** An accordion's waltz: three reeds to a note, a little apart, which is its tremble. */
export function accordion(): Samples {
  const beat = 60 / 172;
  const beats = WALTZ_BARS.length * 3;
  const out = new Float32Array(Math.floor(beats * beat * RATE));
  const play = (pitch: number, from: number, lasts: number, loud: number, reeds: number[]) => {
    const first = Math.floor(from * beat * RATE);
    const size = Math.floor(lasts * beat * RATE);
    for (const cents of reeds) {
      const speed = (hertz(pitch) * 2 ** (cents / 1200) * REED.length) / RATE;
      for (let i = 0; i < size; i++) {
        const swell = Math.min(1, i / 500, (size - i) / 900);
        const k = (first + i) % out.length;
        out[k] = (out[k] ?? 0) + (REED[Math.floor(i * speed) % REED.length] ?? 0) * swell * loud;
      }
    }
  };
  let at = 0;
  for (const [pitch, lasts] of WALTZ) {
    play(pitch, at, lasts * 0.94, 0.2, [-11, 0, 11]);
    at += lasts;
  }
  WALTZ_BARS.forEach(([bass, ...over], bar) => {
    play(bass, bar * 3, 0.8, 0.26, [0]);
    for (const b of [1, 2]) for (const p of over) play(p, bar * 3 + b, 0.45, 0.09, [-6, 6]);
  });
  return level(out, 0.8);
}

/** A guitar picking slow chords: each string a plucked loop of noise that dies away. */
export function guitar(chance: Chance): Samples {
  const each = 0.31;
  const chords = [
    [45, 52, 57, 60, 64, 60, 57, 52],
    [41, 48, 53, 57, 65, 57, 60, 53],
    [48, 55, 60, 64, 67, 64, 60, 55],
    [43, 50, 55, 59, 62, 67, 59, 55],
    [50, 57, 62, 65, 69, 65, 62, 57],
    [45, 52, 57, 60, 69, 64, 60, 57],
    [40, 47, 52, 56, 64, 62, 59, 56],
    [45, 52, 57, 60, 64, 57, 52, 45],
  ];
  const picks = chords.flat();
  const out = new Float32Array(Math.floor(picks.length * each * RATE));
  picks.forEach((pitch, n) => {
    const size = Math.max(2, Math.round(RATE / hertz(pitch)));
    const string = new Float32Array(size);
    let soft = 0;
    for (let i = 0; i < size; i++) string[i] = soft += (chance() * 2 - 1 - soft) * 0.5;
    const loud = n % 8 === 0 ? 1 : 0.7;
    const first = Math.floor(n * each * RATE);
    const rings = Math.floor(1.7 * RATE);
    for (let i = 0; i < rings; i++) {
      const [here, next] = [i % size, (i + 1) % size];
      const v = string[here] ?? 0;
      string[here] = (v + (string[next] ?? 0)) * 0.4985;
      const k = (first + i) % out.length;
      out[k] = (out[k] ?? 0) + v * loud * Math.min(1, i / 20, (rings - i) / 2000);
    }
  });
  return level(out, 0.8);
}

/** The tune's length in beats, for the test that melody and chords end together. */
export const waltzBeats = {
  tune: WALTZ.reduce((n, [, b]) => n + b, 0),
  chords: WALTZ_BARS.length * 3,
};
