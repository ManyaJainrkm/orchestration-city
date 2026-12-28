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
 * Sounds: .cache/sounds, written by scripts/encode-sounds.ts from the same recordings as the
 * site's own.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { control, excerpt, type Orchestra, plan, type Trigger } from "@orchestration-city/player";
import { Score } from "@orchestration-city/schema";
import { peak, RATE, readWav, type Stereo, writeWav } from "./wav.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOUNDS = join(ROOT, ".cache/sounds");
const SOUNDS_LIST = join(ROOT, "apps/web/src/sound/sounds.json");
const TAIL_SECONDS = 2;
/** Peak level after the shared gain of a pair: -1 dBFS. */
const PEAK = 10 ** (-1 / 20);

/** Decoded samples, read once per run. */
const cache = new Map<string, Stereo>();

const { values: args } = parseArgs({
  options: { clips: { type: "boolean" }, score: { type: "string" }, out: { type: "string" } },
});

const orchestra = JSON.parse(readFileSync(SOUNDS_LIST, "utf8")) as Orchestra;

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
      `pair ${n}: ${String(real.notes.length)} notes each, ${String(Math.round((real.lengthTicks * 15) / real.bpm))} s`,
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
  const sample = cache.get(t.sample) ?? readWav(join(SOUNDS, `${t.sample}.wav`));
  cache.set(t.sample, sample);
  const start = Math.round(t.time * RATE);
  const hold = Math.round(t.hold * RATE);
  const release = Math.max(1, Math.round(t.release * RATE));
  // Equal power, so a section is as loud at the side as in the middle.
  const angle = ((t.pan + 1) * Math.PI) / 4;
  const [left, right] = [Math.SQRT2 * Math.cos(angle), Math.SQRT2 * Math.sin(angle)];
  for (let k = 0; k < hold + release; k++) {
    const pos = k * t.rate;
    const i = Math.floor(pos);
    if (i + 1 >= sample.left.length || start + k >= out.left.length) break;
    const frac = pos - i;
    const env = (k < hold ? 1 : 1 - (k - hold) / release) * t.gain;
    const at = (ch: Float32Array) => (ch[i] ?? 0) + ((ch[i + 1] ?? 0) - (ch[i] ?? 0)) * frac;
    out.left[start + k] = (out.left[start + k] ?? 0) + at(sample.left) * env * left;
    out.right[start + k] = (out.right[start + k] ?? 0) + at(sample.right) * env * right;
  }
}

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const c of Buffer.from(text, "utf8")) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h;
}
