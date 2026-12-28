/**
 * Makes La Diva's band from the recordings (docs/la-diva.md section 5). Run once on a Mac, by
 * hand, with the recordings in .cache/band (listed below):
 *   tsx scripts/encode-band.ts
 * Trims each one, measures how loud and how far off its note it is, and writes
 *   apps/web/src/sound/band/<name>.m4a  the sound (AAC, by macOS's own encoder)
 *   apps/web/src/sound/band.json        what it is, its note, and how to play it in tune
 *
 * All three libraries are CC0, from github.com/sfzinstruments:
 *   guitar  karoryfer.black-and-green-guitars  b3b3249d37dc  the clean signal of the strings:
 *           the site's own amplifier (sound/amp.ts) makes it metal
 *   bass    karoryfer.growlybass               4f483268fc66
 *   drums   virtuosity_drums                   9f04cf9a7345
 *
 * The solo goes far higher than the notes recorded here. Its notes are made from the highest of
 * them: the same string's wave, cycle by cycle, laid out closer together (packages/player,
 * cycles.ts), so the stroke of the pick keeps its speed and the note rings on.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { laid, loudness, marksIn } from "@orchestration-city/player";
import { centsOff } from "./pitch.ts";
import { peak, RATE, readWav, type Stereo, writeWav } from "./wav.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FROM = join(ROOT, ".cache/band");
const TO = join(ROOT, "apps/web/src/sound");

/** What each recording is for, which takes are used, and how much of it is kept. */
const PLAYED = [
  { part: "chug", from: "guitar", takes: /^staccato_([a-g]b?)(\d)_rr([1-3])/, seconds: 0.7, fade: 0.2, bits: 80 },
  { part: "power", from: "guitar", takes: /^twang_([a-g]b?)(\d)_f_rr([12])/, seconds: 3.2, fade: 0.8, bits: 80 },
  { part: "bass", from: "bass", takes: /^([a-g]b?)(\d)_ff_rr([1])/, seconds: 2.8, fade: 0.6, bits: 72 },
  { part: "pluck", from: "bass", takes: /^([a-g]b?)(\d)_staccato_rr([12])/, seconds: 0.6, fade: 0.2, bits: 72 },
] as const; // prettier-ignore
const STRUCK = [
  { part: "kick", takes: ["kick_snoff_vl4_rr1", "kick_snoff_vl4_rr2", "kick_snoff_vl4_rr3"], seconds: 0.5 },
  { part: "snare", takes: ["snare_center_vl34", "snare_center_vl35", "snare_center_vl36"], seconds: 0.6 },
  { part: "highTom", takes: ["htom_center_vl15", "htom_center_vl16"], seconds: 0.9 },
  { part: "lowTom", takes: ["ltom_center_vl15", "ltom_center_vl16"], seconds: 1.2 },
  { part: "crash", takes: ["crash_crash_vl3_rr1", "crash_crash_vl3_rr3"], seconds: 2.8 },
  { part: "hat", takes: ["hh_closed_vl4_rr1", "hh_closed_vl4_rr2", "hh_closed_vl4_rr3"], seconds: 0.22 },
] as const; // prettier-ignore

/** The solo's notes: from which, up to which, and how many semitones apart. */
const LEAD = { from: "twang_bb4_f_rr", key: 58, first: 61, last: 85, apart: 3, seconds: 2.4 };

interface Take {
  part: string;
  /** Its file, and its MIDI note: 0 for a drum. */
  file: string;
  key: number;
  /** Hundredths of a semitone it is sharp. */
  cents: number;
  /** Decibels that bring it to the level all of them share. */
  db: number;
}
/** Decibels, by the player's own measure. */
const SHARED = -20;

const work = mkdtempSync(join(tmpdir(), "band-"));
rmSync(join(TO, "band"), { recursive: true, force: true });
mkdirSync(join(TO, "band"), { recursive: true });
const takes: Take[] = [];

for (const { part, from, takes: named, seconds, fade, bits } of PLAYED)
  for (const file of readdirSync(join(FROM, from)).sort()) {
    const [, letter, octave, take] = named.exec(file) ?? [];
    if (!letter || !octave || !take) continue;
    const semitone = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[letter[0] ?? ""] ?? 0;
    // Both libraries call the low E of their instrument an octave higher than it sounds.
    const key = semitone - (letter.length > 1 ? 1 : 0) + 12 * Number(octave);
    make(part, key, Number(take), join(FROM, from, file), { seconds, fade, bits, channels: 1 });
  }
for (const take of [1, 2])
  for (let key = LEAD.first; key <= LEAD.last; key += LEAD.apart)
    make("lead", key, take, join(FROM, "guitar", `${LEAD.from}${String(take)}.wav`), { seconds: LEAD.seconds, fade: 0.5, bits: 64, channels: 1 }, higher(key)); // prettier-ignore
for (const { part, takes: named, seconds } of STRUCK)
  named.forEach((name, i) => {
    const file = join(FROM, "drums", `mid_${name}.flac`);
    make(part, 0, i + 1, file, { seconds, fade: seconds * 0.4, bits: 112, channels: 2 });
  });

writeFileSync(join(TO, "band.json"), JSON.stringify(takes) + "\n");
rmSync(work, { recursive: true });
const bytes = readdirSync(join(TO, "band")).reduce((n, f) => n + statSync(join(TO, "band", f)).size, 0); // prettier-ignore
const off = takes.filter((t) => t.cents !== 0).map((t) => Math.abs(t.cents));
console.log(`${String(takes.length)} sounds, ${(bytes / 1e6).toFixed(2)} MB`);
console.log(`${String(off.length)} put in tune, by up to ${String(Math.max(0, ...off))} cents`);

function make(
  part: string,
  key: number,
  take: number,
  from: string,
  { seconds, fade, bits, channels }: { seconds: number; fade: number; bits: number; channels: number }, // prettier-ignore
  shape: (s: Stereo) => Stereo = (s) => s,
) {
  const wav = join(work, "in.wav");
  execFileSync("afconvert", ["-f", "WAVE", "-d", `LEI16@${String(RATE)}`, from, wav]);
  const sound = trim(shape(readWav(wav)), seconds, fade);
  const db = SHARED - loudness([sound.left, sound.right], RATE) + 20 * Math.log10(peak(sound) / 0.9); // prettier-ignore
  // A plucked bass note is over before its pitch can be measured: the same string held says it.
  const held = part === "pluck" ? takes.find((t) => t.part === "bass" && t.key === key) : null;
  const cents = held ? held.cents : key ? centsOff(sound, key) : 0;
  const file = [part, key || "", take].filter((v) => v !== "").join("-");
  const out = join(work, "out.wav");
  writeWav(out, sound, 0.9 / peak(sound));
  const m4a = join(TO, "band", `${file}.m4a`);
  execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-c", String(channels), "-b", String(bits * 1000), "-q", "127", out, m4a]); // prettier-ignore
  takes.push({ part, file, key, cents, db: Math.round(db * 10) / 10 });
}

/** Turns the solo's own string into one stopped higher up: the stroke as it was, then ringing on. */
function higher(key: number) {
  return (s: Stereo): Stereo => {
    const raw = trim(s, 4, 0.1);
    const mono = raw.left.map((v, i) => (v + (raw.right[i] ?? 0)) / 2);
    const own = 440 * 2 ** ((LEAD.key - 69 + centsOff(raw, LEAD.key) / 100) / 12);
    const marks = marksIn(mono, RATE, 0.002, mono.length / RATE - 0.05, () => own);
    const wanted = 440 * 2 ** ((key - 69) / 12);
    const made = laid({ samples: mono, rate: RATE, marks }, LEAD.seconds + 0.1, () => wanted, (t) => (t < 0.08 ? t : 0.08 + (t - 0.08) * 0.45), 0.5); // prettier-ignore
    return { left: made, right: made };
  };
}

/** From just before it sounds, for that long at most, fading over its last part. */
function trim(s: Stereo, seconds: number, fade: number): Stereo {
  const floor = 0.02 * peak(s);
  let start = 0;
  while (
    start < s.left.length &&
    Math.max(Math.abs(s.left[start] ?? 0), Math.abs(s.right[start] ?? 0)) < floor
  )
    start++;
  start = Math.max(0, start - Math.round(0.002 * RATE));
  const length = Math.min(s.left.length - start, Math.round(seconds * RATE));
  const last = Math.min(length, Math.round(fade * RATE));
  const cut = (ch: Float32Array) =>
    ch.slice(start, start + length).map((v, i) => v * Math.min(1, (length - i) / last) ** 1.5);
  return { left: cut(s.left), right: cut(s.right) };
}
