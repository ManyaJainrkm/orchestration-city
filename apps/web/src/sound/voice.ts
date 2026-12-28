/**
 * La Diva's voice (docs/la-diva.md section 5): a real one, the owner's own humming, put on the
 * notes of her song. Nothing is synthesized. The recording is cut at every cycle of its wave
 * and the cycles are laid out again at the pitch of each note (packages/player, cycles.ts), so
 * the breath, the wobble and the colour are the singer's own.
 *
 * What a singer does between and on the notes is written here: she slides from one to the next,
 * scoops up into the first, waits before the vibrato, and swells on a long one. Pure.
 */
import { type Cycles, laid, loudnessAlong, marksIn } from "@orchestration-city/player";
import type { Sung } from "../city/diva/song.ts";

/** A stretch of the recording on one note or gliding: its pitch in hertz, every STEP seconds. */
export interface Piece {
  from: number;
  to: number;
  pitch: readonly number[];
}
export const STEP = 0.02;

/** Notes sung in one breath, at their times from its beginning. */
export interface Phrase {
  at: number;
  lasts: number;
  notes: readonly Sung[];
}

/** A rest shorter than this is no breath: the notes on either side are joined. */
const BREATH = 0.14;
/** Heard after the last note is over. */
const TAIL = 0.14;

export function phrasesOf(sung: readonly Sung[]): Phrase[] {
  const out: { at: number; notes: Sung[] }[] = [];
  let end = -Infinity;
  for (const n of sung) {
    const last = out.at(-1);
    if (last && n.at - end < BREATH) last.notes.push(n);
    else out.push({ at: n.at, notes: [n] });
    end = n.at + n.lasts;
  }
  return out.map(({ at, notes }) => {
    const last = notes.at(-1);
    const lasts = last ? last.at + last.lasts - at + TAIL : 0;
    return { at, lasts, notes: notes.map((n) => ({ ...n, at: n.at - at })) };
  });
}

const eased = (a: number, b: number, x: number) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const note = (f: number) => 69 + 12 * Math.log2(f / 440);

/** Which note she is on at a moment of a phrase: a slide belongs to the note it goes to. */
function onAt(notes: readonly Sung[], t: number): number {
  let i = 0;
  while (i + 1 < notes.length && t >= (notes[i + 1]?.at ?? Infinity) - 0.02) i++;
  return i;
}

/** Her pitch at a moment of a phrase, as a MIDI number with a fraction. */
export function pitchAt({ notes }: Phrase, t: number): number {
  const i = onAt(notes, t);
  const n = notes[i];
  if (!n) return 60;
  const full = n.pitch + n.cents / 100;
  const before = notes[i - 1];
  // From the note before in a slide, or up into the first one from under it.
  const slide = Math.min(0.1, n.lasts * 0.35);
  const from = before ? before.pitch + before.cents / 100 : full - 1.6;
  const there = eased(before ? -0.02 : 0, before ? slide - 0.02 : 0.13, t - n.at);
  // She waits, and then the vibrato grows; the longer the note, the wider.
  const wide = 0.34 * eased(0.28, 0.9, t - n.at) * (n.lasts > 0.7 ? 1 : 0) * Math.min(1.5, 0.8 + n.lasts * 0.12); // prettier-ignore
  return from + (full - from) * there + wide * Math.sin(2 * Math.PI * 5.4 * (t - n.at));
}

/** How loud she is at a moment of a phrase, 0 to 1. */
export function loudAt({ notes, lasts }: Phrase, t: number): number {
  const i = onAt(notes, t);
  const n = notes[i];
  if (!n || t < 0 || t > lasts) return 0;
  const breath = eased(0, 0.07, t) * (1 - eased(lasts - TAIL - 0.05, lasts, t));
  // A new note begins with a little less: much less when it is the same one again.
  const again = notes[i - 1]?.pitch === n.pitch;
  const into = i ? 1 - (again ? 0.75 : 0.18) * (1 - eased(0, 0.07, Math.abs(t - n.at + 0.02))) : 1;
  // Long notes swell; high ones ring.
  const long = Math.min(1, n.lasts / 1.6);
  const swell = 1 - 0.24 * long + 0.24 * long * Math.sin(Math.PI * Math.max(0, Math.min(1, (t - n.at) / n.lasts)) ** 0.8); // prettier-ignore
  const high = 0.82 + 0.18 * Math.max(0, Math.min(1, (n.pitch - 62) / 18));
  return breath * into * swell * high;
}

/** The recording, ready to be sung with. */
export interface Recording {
  cycles: Cycles;
  /**
   * Every piece: where its cycles lie, its middle note, how many semitones it glides over, and
   * how it wavers round its own path.
   */
  pieces: { from: number; to: number; note: number; glides: number; waver: (t: number) => number }[]; // prettier-ignore
}

/** What is needed of one recording: its cycles, evenly loud, piece by piece. */
export function recordingOf(raw: Float32Array, rate: number, pieces: readonly Piece[]): Recording {
  const loud = loudnessAlong(raw, rate, 0.06);
  const loudest = loud.reduce((a, b) => Math.max(a, b), 0);
  const samples = raw.map((v, i) => (0.2 * v) / Math.max(0.12 * loudest, loud[i] ?? 0));
  const along = ({ pitch }: Piece, x: number) => {
    const at = Math.max(0, Math.min(pitch.length - 1.001, x / STEP));
    const [a, b] = [pitch[Math.floor(at)] ?? 440, pitch[Math.floor(at) + 1] ?? 440];
    return a + (b - a) * (at % 1);
  };
  const marks = pieces.flatMap((p) => marksIn(samples, rate, p.from, p.to, (t) => along(p, t - p.from))); // prettier-ignore
  return {
    cycles: { samples, rate, marks },
    pieces: pieces.map((p) => {
      const notes = p.pitch.map(note);
      // How far each moment is off the quarter second round it: the singer's own unsteadiness.
      const off = notes.map((n, i) => {
        const near = notes.slice(Math.max(0, i - 6), i + 7);
        return n - near.reduce((a, b) => a + b, 0) / near.length;
      });
      const sorted = [...notes].sort((a, b) => a - b);
      const share = (u: number) => sorted[Math.floor(u * (sorted.length - 1))] ?? 60;
      return {
        from: p.from,
        to: p.to,
        note: share(0.5),
        glides: share(0.9) - share(0.1),
        waver: (t) => Math.max(-0.4, Math.min(0.4, off[Math.round((t - p.from) / STEP)] ?? 0)),
      };
    }),
  };
}

/** Of all pieces the one to sing a note with: near it, steady, and long enough to last. */
export function pieceFor<P extends { from: number; to: number; note: number; glides: number }>(
  pieces: readonly P[],
  n: Pick<Sung, "pitch" | "lasts">,
): P | null {
  const cost = (p: P) =>
    Math.abs(p.note - n.pitch) +
    2 * p.glides +
    1.5 * Math.max(0, Math.min(1.2, n.lasts) - (p.to - p.from));
  return pieces.reduce<P | null>((a, b) => (a && cost(a) <= cost(b) ? a : b), null);
}

/** There and back again within a piece, for a note longer than it. */
const toAndFro = (x: number, length: number) => {
  const u = x % (2 * length);
  return u < length ? u : 2 * length - u;
};

/** One phrase, sung: numbers for a loudspeaker. */
export function sing(phrase: Phrase, { cycles, pieces }: Recording): Float32Array {
  const with_ = phrase.notes.map((n) => pieceFor(pieces, n));
  const placeAt = (t: number) => {
    const i = onAt(phrase.notes, t);
    const [n, p] = [phrase.notes[i], with_[i]];
    if (!n || !p) return 0;
    // Not from its very ends, where the pitch is on its way somewhere else.
    const length = (p.to - p.from) * 0.84;
    return p.from + (p.to - p.from) * 0.08 + toAndFro(Math.max(0, t - n.at + 0.02), length);
  };
  const waver = (t: number) => with_[onAt(phrase.notes, t)]?.waver(placeAt(t)) ?? 0;
  const out = laid(
    cycles,
    phrase.lasts,
    (t) => hertz(pitchAt(phrase, t) + 0.5 * waver(t)),
    placeAt,
    0.15,
  );
  // How loud she is changes slowly: worked out now and then, and drawn straight between.
  const every = 48;
  const loud = Float32Array.from({ length: Math.ceil(out.length / every) + 1 }, (_, k) =>
    loudAt(phrase, Math.min(phrase.lasts, (k * every) / cycles.rate)),
  );
  for (let i = 0; i < out.length; i++) {
    const k = Math.floor(i / every);
    const a = loud[k] ?? 0;
    out[i] = (out[i] ?? 0) * (a + ((loud[k + 1] ?? 0) - a) * ((i % every) / every));
  }
  return out;
}
