/**
 * Makes La Diva's voice from the owner's recording (docs/la-diva.md section 5). Run on a Mac,
 * by hand, with the recording in .cache/voice/voice.wav (one channel, 44.1 kHz, never
 * committed):
 *   tsx scripts/encode-voice.ts
 * Finds the stretches that are held or glide clearly, and writes only those:
 *   apps/web/src/sound/voice.m4a    the stretches, one after another (AAC, by macOS's encoder)
 *   apps/web/src/sound/voice.json   where each begins and ends, and its pitch along the way
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Piece, STEP } from "../apps/web/src/sound/voice.ts";
import { peak, RATE, readWav, writeWav } from "./wav.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TO = join(ROOT, "apps/web/src/sound");
/** Seconds. A stretch is kept if it is this long, and no longer than that. */
const [SHORTEST, LONGEST] = [0.46, 1.6];
/** Semitones: within this of one note a stretch counts as held. */
const HELD = 0.75;
/** Silence between two stretches in the file, so that neither is heard in the other. */
const GAP = 0.06;

const x = readWav(join(ROOT, ".cache/voice/voice.wav")).left;

/**
 * The pitch of the voice round a sample, or null where there is none: the shift at which the
 * wave is most like itself (the YIN measure, de Cheveigné and Kawahara 2002).
 */
function pitchAt(at: number): number | null {
  const [WINDOW, LONG, SHORT] = [1100, 330, 40]; // 134 Hz to 1100 Hz
  const start = Math.round(at) - ((WINDOW + LONG) >> 1);
  if (start < 0 || start + WINDOW + LONG >= x.length) return null;
  let power = 0;
  for (let i = 0; i < WINDOW; i++) power += (x[start + i] ?? 0) ** 2;
  if (Math.sqrt(power / WINDOW) < 0.018) return null;
  const like = new Float64Array(LONG + 1).fill(1);
  let sum = 0;
  for (let shift = 1; shift <= LONG; shift++) {
    let off = 0;
    for (let i = 0; i < WINDOW; i++) off += ((x[start + i] ?? 0) - (x[start + i + shift] ?? 0)) ** 2; // prettier-ignore
    sum += off;
    like[shift] = (off * shift) / sum;
  }
  let best = SHORT;
  while (best < LONG && (like[best] ?? 1) > 0.1) best++;
  while (best < LONG && (like[best + 1] ?? 1) < (like[best] ?? 1)) best++;
  if (best >= LONG) return null;
  const [a, b, c] = [like[best - 1] ?? 1, like[best] ?? 1, like[best + 1] ?? 1];
  return RATE / (best + (a - c) / (2 * (a - 2 * b + c) || 1));
}

const HOP = STEP * RATE;
const track = Array.from({ length: Math.floor(x.length / HOP) }, (_, i) => pitchAt(i * HOP));
const semitones = (f: number) => 12 * Math.log2(f / 440);

// Stretches in which every moment lies near their middle note.
const stretches: { first: number; last: number }[] = [];
for (let first = 0; first < track.length;) {
  const held: number[] = [];
  let last = first;
  for (; last < track.length && (last - first) * STEP < LONGEST; last++) {
    const f = track[last];
    if (!f) break;
    held.push(semitones(f));
    if (Math.max(...held) - Math.min(...held) > 2 * HELD) break;
  }
  if ((last - first) * STEP >= SHORTEST) {
    stretches.push({ first, last: last - 1 });
    first = last;
  } else first++;
}

const pieces: Piece[] = [];
const out: Float32Array[] = [];
let at = GAP;
out.push(new Float32Array(Math.round(GAP * RATE)));
for (const { first, last } of stretches) {
  const cut = x.slice(Math.round(first * HOP), Math.round(last * HOP));
  const fade = Math.round(0.01 * RATE);
  out.push(cut.map((v, i) => v * Math.min(1, i / fade, (cut.length - i) / fade)));
  out.push(new Float32Array(Math.round(GAP * RATE)));
  pieces.push({
    from: Math.round(at * 1e4) / 1e4,
    to: Math.round((at + cut.length / RATE) * 1e4) / 1e4,
    pitch: track.slice(first, last + 1).map((f) => Math.round((f ?? 0) * 10) / 10),
  });
  at += cut.length / RATE + Math.round(GAP * RATE) / RATE;
}
const all = new Float32Array(out.reduce((n, c) => n + c.length, 0));
out.reduce((n, c) => (all.set(c, n), n + c.length), 0);

const work = mkdtempSync(join(tmpdir(), "voice-"));
const wav = join(work, "voice.wav");
const sound = { left: all, right: all };
writeWav(wav, sound, 0.9 / peak(sound));
const m4a = join(TO, "voice.m4a");
execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-c", "1", "-b", "96000", "-q", "127", wav, m4a]); // prettier-ignore
rmSync(work, { recursive: true });
writeFileSync(join(TO, "voice.json"), JSON.stringify(pieces) + "\n");

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
for (const p of pieces) {
  const n = 69 + semitones([...p.pitch].sort((a, b) => a - b)[p.pitch.length >> 1] ?? 440);
  console.log(`${(p.to - p.from).toFixed(2)} s  ${NAMES[Math.round(n) % 12] ?? ""}${String(Math.floor(Math.round(n) / 12) - 1)} (${n.toFixed(1)})`); // prettier-ignore
}
console.log(`${String(pieces.length)} stretches, ${at.toFixed(1)} s, ${(statSync(m4a).size / 1e3).toFixed(0)} kB`); // prettier-ignore
