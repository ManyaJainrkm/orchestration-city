/**
 * Gives a recording of one voice, or of one string, another pitch, without making it faster or
 * turning it into somebody else. The method is known as PSOLA (pitch-synchronous overlap and
 * add, Moulines and Charpentier 1990): the recording is cut at every cycle of its wave, and the
 * cycles are laid out again, closer together for a higher note, further apart for a lower one.
 * Pure: numbers in, numbers out.
 */

export interface Cycles {
  samples: Float32Array;
  rate: number;
  /** Where each cycle of the wave has its peak, in seconds, in order. */
  marks: readonly number[];
}

/** Everything over a frequency taken out, forwards and backwards so that nothing moves. */
function smoothed(x: Float32Array, rate: number, frequency: number): Float32Array {
  const a = 1 - Math.exp((-2 * Math.PI * frequency) / rate);
  const out = Float32Array.from(x);
  for (let pass = 0; pass < 2; pass++) {
    let v = 0;
    for (let i = 0; i < out.length; i++) out[i] = v += a * ((out[i] ?? 0) - v);
    v = 0;
    for (let i = out.length - 1; i >= 0; i--) out[i] = v += a * ((out[i] ?? 0) - v);
  }
  return out;
}

/**
 * The peaks of a recording's cycles from one moment to another, when its pitch is known:
 * `pitchAt` gives it in hertz at a time in seconds, near enough to find the next peak by.
 */
export function marksIn(
  samples: Float32Array,
  rate: number,
  from: number,
  to: number,
  pitchAt: (t: number) => number,
): number[] {
  // Only what is near is looked at: a long recording has many short pieces.
  const start = Math.max(0, Math.floor((from - 0.05) * rate));
  const near = samples.slice(start, Math.ceil((to + 0.05) * rate));
  const x = smoothed(near, rate, 1.2 * pitchAt((from + to) / 2));
  const peak = (a: number, b: number) => {
    let best = Math.max(1, Math.round(a));
    for (let i = best; i <= Math.min(x.length - 2, b); i++)
      if ((x[i] ?? 0) > (x[best] ?? 0)) best = i;
    // Between two samples: the top of the curve through the three highest.
    const [l, m, r] = [x[best - 1] ?? 0, x[best] ?? 0, x[best + 1] ?? 0];
    const bend = l - 2 * m + r;
    return best + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * bend))) : 0);
  };
  const first = from * rate - start;
  const marks = [peak(first, first + rate / pitchAt(from))];
  for (;;) {
    const last = marks.at(-1) ?? 0;
    const period = rate / pitchAt((last + start) / rate);
    const next = peak(last + 0.78 * period, last + 1.22 * period);
    if (next >= to * rate - start || next <= last) break;
    marks.push(next);
  }
  return marks.map((m) => (m + start) / rate);
}

/** The mark nearest to a time. */
function nearestMark(marks: readonly number[], t: number): number {
  let [low, high] = [0, marks.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((marks[middle] ?? 0) <= t) low = middle;
    else high = middle;
  }
  return t - (marks[low] ?? 0) <= (marks[high] ?? 0) - t ? low : high;
}

/** How long the cycle at a mark is, in seconds. */
export function cycleAt(marks: readonly number[], i: number): number {
  const at = Math.max(1, Math.min(marks.length - 2, i));
  return ((marks[at + 1] ?? 0) - (marks[at - 1] ?? 0)) / 2;
}

/**
 * Lays cycles out for some seconds. At every moment `pitchAt` says how high it sounds, in
 * hertz, and `placeAt` which moment of the recording is heard. `colour` says how much of the
 * change of pitch the sound's colour goes along with: 0 is the same mouth on another note, 1 is
 * a tape run faster.
 */
export function laid(
  from: Cycles,
  seconds: number,
  pitchAt: (t: number) => number,
  placeAt: (t: number) => number,
  colour = 0,
): Float32Array {
  const { samples, rate, marks } = from;
  const out = new Float32Array(Math.ceil(seconds * rate));
  if (marks.length < 3) return out;
  for (let t = 0; t < seconds; t += 1 / pitchAt(t)) {
    const i = nearestMark(marks, placeAt(t));
    const mark = (marks[i] ?? 0) * rate;
    const cycle = cycleAt(marks, i) * rate;
    const speed = ((pitchAt(t) * cycle) / rate) ** colour;
    const half = cycle / speed;
    const at = t * rate;
    const turn = Math.PI / half;
    for (let k = Math.ceil(at - half); k <= at + half; k++) {
      if (k < 0 || k >= out.length) continue;
      const where = mark + (k - at) * speed;
      const whole = Math.floor(where);
      const part = where - whole;
      const v = (samples[whole] ?? 0) * (1 - part) + (samples[whole + 1] ?? 0) * part;
      out[k] = (out[k] ?? 0) + v * (0.5 + 0.5 * Math.cos(turn * (k - at)));
    }
  }
  return out;
}

/** How loud a sound is around each moment, over a window of some seconds: its root mean square. */
export function loudnessAlong(x: Float32Array, rate: number, seconds: number): Float32Array {
  const half = Math.max(1, Math.round((seconds * rate) / 2));
  const sums = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) sums[i + 1] = (sums[i] ?? 0) + (x[i] ?? 0) ** 2;
  return x.map((_, i) => {
    const [a, b] = [Math.max(0, i - half), Math.min(x.length, i + half)];
    return Math.sqrt(((sums[b] ?? 0) - (sums[a] ?? 0)) / (b - a));
  });
}
