/**
 * Offline render of scores to WAV, from the same trigger plan the browser plays.
 *
 * Usage:
 *   tsx scripts/render.ts --clips
 *     Listening test (PLAN 6.2): for three repos, the first 16 bars of the real score and a
 *     control with the same notes in shuffled pitch order, as .cache/clips/pair-N-A.wav and
 *     -B.wav in a seeded random order. The answer key is .cache/clips/key.txt.
 *   tsx scripts/render.ts --score .cache/score/x.json --out x.wav
 *
 * Samples: .cache/samples (downloaded with the owner's OK; never committed).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  control,
  excerpt,
  parseSfz,
  plan,
  type Orchestra,
  type Trigger,
} from "@orchestration-city/player";
import { Score } from "@orchestration-city/schema";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SAMPLES = join(ROOT, ".cache/samples");
const RATE = 44100;
const TAIL_SECONDS = 2;
/** Peak level after the shared gain of a pair: -1 dBFS. */
const PEAK = 10 ** (-1 / 20);

interface Stereo {
  left: Float32Array;
  right: Float32Array;
}

/** Decoded samples, read once per run. */
const cache = new Map<string, Stereo>();

const { values: args } = parseArgs({
  options: { clips: { type: "boolean" }, score: { type: "string" }, out: { type: "string" } },
});

const sfz = (name: string) => parseSfz(readFileSync(join(SAMPLES, "sfz", name), "utf8"));
const orchestra: Orchestra = {
  violin: sfz("ViolinEnsSusVib.sfz"),
  viola: sfz("ViolaEnsSusVib.sfz"),
  violaShort: sfz("ViolaEnsSpic.sfz"),
  cello: sfz("CelloEnsSusVib.sfz"),
  bass: sfz("ContrabassSusVB.sfz"),
};

if (args.clips) {
  const repos = [
    "f1-t__agentic-ai",
    "ManyaJainrkm__venn-connections",
    "ManyaJainrkm__Sage-Project",
  ];
  const dir = join(ROOT, ".cache/clips");
  mkdirSync(dir, { recursive: true });
  const key: string[] = [
    "Answer key: which clip in each pair is the real score. Keep it from listeners.",
    "",
  ];
  repos.forEach((repo, i) => {
    const real = excerpt(loadScore(join(ROOT, ".cache/score", `${repo}.json`)), 16);
    const ctrl = control(real, 1000 + i);
    const [mixReal, mixCtrl] = [render(real), render(ctrl)];
    const gain = PEAK / Math.max(peak(mixReal), peak(mixCtrl)); // one gain per pair: equal loudness
    const realIsA = (hash(repo) & 1) === 0;
    const n = String(i + 1);
    writeWav(join(dir, `pair-${n}-A.wav`), realIsA ? mixReal : mixCtrl, gain);
    writeWav(join(dir, `pair-${n}-B.wav`), realIsA ? mixCtrl : mixReal, gain);
    key.push(`pair ${n}: real is ${realIsA ? "A" : "B"} (${repo}, first 16 bars)`);
    console.log(
      `pair ${n}: ${String(real.notes.length)} notes each, ${String(real.lengthTicks / 8)} s`,
    );
  });
  writeFileSync(join(dir, "key.txt"), key.join("\n") + "\n");
} else if (args.score !== undefined && args.out !== undefined) {
  const mix = render(loadScore(args.score));
  writeWav(args.out, mix, PEAK / peak(mix));
} else {
  throw new Error("use --clips, or --score <file> --out <file>");
}

function loadScore(path: string): Score {
  return Score.parse(JSON.parse(readFileSync(path, "utf8")));
}

// ---------------------------------------------------------------- mixing

function render(score: Score): Stereo {
  const triggers = plan(score, orchestra);
  const seconds = (score.lengthTicks * 60) / score.bpm / 4 + TAIL_SECONDS;
  const out = {
    left: new Float32Array(Math.ceil(seconds * RATE)),
    right: new Float32Array(Math.ceil(seconds * RATE)),
  };
  for (const t of triggers) mixIn(out, t);
  return out;
}

/** Adds one note: the sample read at its playback rate, held, then faded out linearly. */
function mixIn(out: Stereo, t: Trigger): void {
  const sample = cache.get(t.sample) ?? readWav(join(SAMPLES, t.sample));
  cache.set(t.sample, sample);
  const start = Math.round(t.time * RATE);
  const hold = Math.round(t.hold * RATE);
  const release = Math.max(1, Math.round(t.release * RATE));
  for (let k = 0; k < hold + release; k++) {
    const pos = k * t.rate;
    const i = Math.floor(pos);
    if (i + 1 >= sample.left.length || start + k >= out.left.length) break;
    const frac = pos - i;
    const env = (k < hold ? 1 : 1 - (k - hold) / release) * t.gain;
    const at = (ch: Float32Array) => (ch[i] ?? 0) + ((ch[i + 1] ?? 0) - (ch[i] ?? 0)) * frac;
    out.left[start + k] = (out.left[start + k] ?? 0) + at(sample.left) * env;
    out.right[start + k] = (out.right[start + k] ?? 0) + at(sample.right) * env;
  }
}

function peak(s: Stereo): number {
  let p = 0;
  for (const ch of [s.left, s.right]) for (const v of ch) p = Math.max(p, Math.abs(v));
  return p || 1;
}

// ---------------------------------------------------------------- WAV files

/** Reads 16- or 24-bit PCM WAV (mono or stereo, 44.1 kHz) into floats. */
function readWav(path: string): Stereo {
  const b = readFileSync(path);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE")
    throw new Error(`not WAV: ${path}`);
  let channels = 0;
  let bits = 0;
  let rate = 0;
  for (let off = 12; off + 8 <= b.length;) {
    const id = b.toString("ascii", off, off + 4);
    const size = b.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") {
      channels = b.readUInt16LE(body + 2);
      rate = b.readUInt32LE(body + 4);
      bits = b.readUInt16LE(body + 14);
    } else if (id === "data") {
      if (rate !== RATE || (bits !== 16 && bits !== 24) || channels < 1 || channels > 2) {
        throw new Error(
          `unsupported WAV format in ${path}: ${String(channels)} ch, ${String(bits)} bit, ${String(rate)} Hz`,
        );
      }
      const step = (bits / 8) * channels;
      const frames = Math.floor(Math.min(size, b.length - body) / step);
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      const read = (o: number) =>
        bits === 16 ? b.readInt16LE(o) / 32768 : b.readIntLE(o, 3) / 8388608;
      for (let f = 0; f < frames; f++) {
        const o = body + f * step;
        left[f] = read(o);
        right[f] = channels === 2 ? read(o + bits / 8) : (left[f] ?? 0);
      }
      return { left, right };
    }
    off = body + size + (size % 2);
  }
  throw new Error(`no data chunk in ${path}`);
}

/** Writes 16-bit stereo PCM at 44.1 kHz. */
function writeWav(path: string, s: Stereo, gain: number): void {
  const frames = s.left.length;
  const b = Buffer.alloc(44 + frames * 4);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(36 + frames * 4, 4);
  b.write("WAVEfmt ", 8, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii");
  b.writeUInt32LE(frames * 4, 40);
  const int = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * gain * 32767)));
  for (let f = 0; f < frames; f++) {
    b.writeInt16LE(int(s.left[f] ?? 0), 44 + f * 4);
    b.writeInt16LE(int(s.right[f] ?? 0), 46 + f * 4);
  }
  writeFileSync(path, b);
}

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const c of Buffer.from(text, "utf8")) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h;
}
