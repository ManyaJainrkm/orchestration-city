/**
 * An electric guitar's amplifier: the recordings are of the strings alone, and this is what
 * makes them metal. Two valves in a row, each bending the wave until its tops are flat, with
 * the lows taken out before (or the sound turns to mud) and a loudspeaker's box after, which
 * lets nothing shrill through. That is on purpose: in her band only La Diva is shrill
 * (docs/la-diva.md section 5).
 *
 * Root and fifth go through one amplifier together, so the bent wave also holds the note an
 * octave under the root. That low third note is why two strings sound so heavy.
 */

/** What a valve does to a wave: near straight when soft, flat at the top when loud. */
export function valve(push: number, lean: number): Float32Array<ArrayBuffer> {
  const size = 2049; // odd, so that silence is a point on it
  const rest = Math.tanh(lean);
  return Float32Array.from({ length: size }, (_, i) => {
    const x = (2 * i) / (size - 1) - 1;
    return (Math.tanh(push * x + lean) - rest) / (1 + rest);
  });
}

export interface Amp {
  in: AudioNode;
  /** How hard the strings push it: the gain before the first valve. */
  gain: AudioParam;
}

const filter = (
  ctx: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  more: { Q?: number; gain?: number } = {},
) => new BiquadFilterNode(ctx, { type, frequency, ...more });

const bend = (ctx: BaseAudioContext, push: number, lean: number) =>
  new WaveShaperNode(ctx, { curve: valve(push, lean), oversample: "4x" });

/** One after another. */
function chain(nodes: readonly AudioNode[], to: AudioNode) {
  nodes.forEach((n, i) => n.connect(nodes[i + 1] ?? to));
}

export function guitarAmp(ctx: BaseAudioContext, to: AudioNode): Amp {
  const input = filter(ctx, "highpass", 95, { Q: 0.7 });
  const push = new GainNode(ctx);
  chain(
    [
      input,
      filter(ctx, "peaking", 700, { Q: 0.6, gain: 5 }),
      push,
      bend(ctx, 2.2, 0.18),
      filter(ctx, "highpass", 70),
      bend(ctx, 3, -0.1),
      // The box: a thump, a hollow above it, a bark, and then a wall.
      filter(ctx, "highpass", 72, { Q: 0.8 }),
      filter(ctx, "peaking", 115, { Q: 1.1, gain: 4 }),
      filter(ctx, "peaking", 430, { Q: 0.9, gain: -5 }),
      filter(ctx, "peaking", 1700, { Q: 0.9, gain: 3 }),
      filter(ctx, "lowpass", 3700, { Q: 0.8 }),
      filter(ctx, "lowpass", 4200, { Q: 0.6 }),
      new GainNode(ctx, { gain: 0.5 }),
    ],
    to,
  );
  return { in: input, gain: push.gain };
}

/**
 * The solo guitar's: pushed harder, so that a note rings on and on, and with its tone turned
 * down, so that it is round like a voice and leaves what is bright to hers.
 */
export function leadAmp(ctx: BaseAudioContext, to: AudioNode): Amp {
  const input = filter(ctx, "highpass", 150, { Q: 0.7 });
  const push = new GainNode(ctx);
  chain(
    [
      input,
      filter(ctx, "peaking", 850, { Q: 0.6, gain: 6 }),
      push,
      bend(ctx, 2.4, 0.22),
      filter(ctx, "highpass", 90),
      bend(ctx, 3, -0.08),
      filter(ctx, "highpass", 130, { Q: 0.7 }),
      filter(ctx, "peaking", 1250, { Q: 0.8, gain: 4 }),
      filter(ctx, "lowpass", 2700, { Q: 0.7 }),
      filter(ctx, "lowpass", 3900, { Q: 0.6 }),
      new GainNode(ctx, { gain: 0.5 }),
    ],
    to,
  );
  return { in: input, gain: push.gain };
}

/**
 * Her microphone, chrome and older than she is: one valve, hardly pushed, which gives a voice
 * as pure as a flute an edge to be heard by, and the two places where a voice that is sung
 * through the nose is strong.
 */
export function microphone(ctx: BaseAudioContext, to: AudioNode): AudioNode {
  const input = filter(ctx, "highpass", 190, { Q: 0.7 });
  const even = new DynamicsCompressorNode(ctx, { threshold: -22, knee: 10, ratio: 3, attack: 0.008, release: 0.14 }); // prettier-ignore
  chain(
    [
      input,
      new GainNode(ctx, { gain: 1.6 }),
      bend(ctx, 1.1, 0.35),
      filter(ctx, "highpass", 190, { Q: 0.7 }),
      filter(ctx, "peaking", 1050, { Q: 1.3, gain: 4 }),
      filter(ctx, "peaking", 2700, { Q: 1, gain: 7 }),
      filter(ctx, "lowpass", 9000, { Q: 0.5 }),
      even,
    ],
    to,
  );
  return input;
}

/** The bass keeps its low end clean and growls over it. */
export function bassAmp(ctx: BaseAudioContext, to: AudioNode): Amp {
  const input = new GainNode(ctx);
  const push = new GainNode(ctx);
  chain([input, filter(ctx, "lowpass", 190, { Q: 0.6 }), new GainNode(ctx, { gain: 1.3 })], to);
  chain(
    [
      input,
      push,
      filter(ctx, "highpass", 160),
      bend(ctx, 2.6, 0.25),
      filter(ctx, "lowpass", 1900, { Q: 0.7 }),
      new GainNode(ctx, { gain: 0.32 }),
    ],
    to,
  );
  return { in: input, gain: push.gain };
}
