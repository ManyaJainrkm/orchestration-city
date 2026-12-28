/**
 * Makes the site's sounds from the recordings (D42). Run once on a Mac, by hand:
 *   tsx scripts/encode-sounds.ts
 * For each recording the scores can use: trims the silence before it, cuts it to a few
 * seconds with a fade, and measures how loud it is, so that every instrument comes out
 * equally loud at the same velocity (the library's own levels differ by up to 20 dB). Writes
 *   .cache/sounds/<name>.wav              for the offline renderer
 *   apps/web/src/sound/samples/<name>.m4a for the site (AAC, by macOS's own encoder)
 *   apps/web/src/sound/sounds.json        which one plays which notes, and its level
 * Then run scripts/tune-sounds.ts, which measures how sharp or flat each one is.
 * The recordings: VSCO 2 Community Edition (CC0, D7), commit 440300901dfe, .cache/samples.
 */
import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  LEVEL,
  loudness,
  type Orchestra,
  parseSfz,
  type Region,
  type Samples,
} from "@orchestration-city/player";
import { BEAT } from "@orchestration-city/schema";
import { peak, RATE, readWav, type Stereo, writeWav } from "./wav.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FROM = join(ROOT, ".cache/samples");
const WAVS = join(ROOT, ".cache/sounds");
const SITE = join(ROOT, "apps/web/src/sound");
const BITS_PER_SECOND = "80000";
/** Takes of one sound take turns; counted to a number that all their counts fit well into. */
const TURNS = 10;

/** Bowed: the mapping file each comes with, and how long it can be held, the slowest bar. */
const BOWED = {
  violin: { sfz: "ViolinEnsSusVib.sfz", seconds: 5.2 },
  viola: { sfz: "ViolaEnsSusVib.sfz", seconds: 5.2 },
  violaShort: { sfz: "ViolaEnsSpic.sfz", seconds: 1 },
  cello: { sfz: "CelloEnsSusVib.sfz", seconds: 5.2 },
  bass: { sfz: "ContrabassSusVB.sfz", seconds: 5.2 },
};
const HARP = "Strings/Harp";
const PIZZICATO = "Strings/Violin Section/Pizz";
const DRUMS = "Percussion";
const SHAKER = "VSCO 1 Percussion/varWood/Camo's Shaker";

/**
 * What the beat strikes, and how many decibels under a string note as strong: a click is
 * over at once, so at the same loudness it would stick out. Only the takes that were
 * recorded well above the room's own hiss are used, and shakes that come at once.
 */
const STRUCK: Record<keyof typeof BEAT, { takes: string[]; under: number; seconds: number }> = {
  drum: { takes: two("BDrumNewhit_v2"), under: 6, seconds: 1.2 },
  mutedConga: { takes: two("Quinto-HitN_v2"), under: 9, seconds: 0.35 },
  highConga: { takes: two("Conga-HitN_v2"), under: 8, seconds: 0.8 },
  lowConga: { takes: two("Tumba-HitN_v3"), under: 8, seconds: 0.7 },
  claves: { takes: two("Claves1_Hit_v2"), under: 13, seconds: 0.5 },
  triangle: { takes: two("Triangle6-HitM_v1"), under: 13, seconds: 1.2 },
  shaker: {
    takes: [1, 2, 4, 5, 7].map((n) => `${SHAKER}/shake${String(n)}`),
    under: 14,
    seconds: 0.25,
  },
};

mkdirSync(WAVS, { recursive: true });
mkdirSync(join(SITE, "samples"), { recursive: true });
const run = promisify(execFile);
const jobs: (() => Promise<unknown>)[] = [];
const names = new Set<string>();

const list: Orchestra = {
  ...(Object.fromEntries(
    Object.entries(BOWED).map(([name, { sfz, seconds }]) => {
      const source = parseSfz(readFileSync(join(FROM, "sfz", sfz), "utf8"));
      const regions = source.regions.map((r) => {
        const parts = [name, r.keycenter, r.lovel === 0 ? "soft" : "loud", r.seq || ""];
        const wav = join(FROM, source.folder, r.sample);
        return { ...r, ...encode(parts, wav, seconds) };
      });
      return [name, { ...source, folder: "", regions } satisfies Samples];
    }),
  ) as Record<keyof typeof BOWED, Samples>),
  harp: plucked("harp", HARP, 0, 4, 1.4, () => ({ lovel: 0, hivel: 127, seq: 0 })),
  // The library names these an octave under what they sound.
  pizzicato: plucked("pizzicato", PIZZICATO, 12, 1.4, 0.5, (file) => ({
    lovel: file.includes("_v1_") ? 0 : 63,
    hivel: file.includes("_v1_") ? 62 : 127,
    seq: file.includes("_rr1") ? 1 : 2,
  })),
  beat: {
    folder: "",
    release: 1.2,
    seqLength: TURNS,
    regions: Object.entries(STRUCK).flatMap(([name, { takes, under, seconds }]) => {
      const key = BEAT[name as keyof typeof BEAT];
      const made = takes.map((take, i) =>
        encode([name, i + 1], join(FROM, `${take}.wav`), seconds, under),
      );
      return Array.from({ length: TURNS }, (_, i) => ({
        ...{ lokey: key, hikey: key, keycenter: key, lovel: 0, hivel: 127, seq: i + 1 },
        ...(made[i % made.length] ?? { sample: "", volumeDb: 0 }),
      }));
    }),
  },
};
writeFileSync(join(SITE, "sounds.json"), JSON.stringify(list, null, 1) + "\n");
// Nothing stays that is not used any more.
for (const file of readdirSync(join(SITE, "samples")))
  if (!names.has(file.replace(".m4a", ""))) unlinkSync(join(SITE, "samples", file));
// A few at a time, so the laptop stays usable.
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }),
);

function two(take: string): string[] {
  return [1, 2].map((n) => `${DRUMS}/${take}_rr${String(n)}_Sum`);
}

/** Recordings named by their note, each playing the keys nearest to it. */
function plucked(
  name: string,
  folder: string,
  up: number,
  seconds: number,
  release: number,
  layer: (file: string) => Pick<Region, "lovel" | "hivel" | "seq">,
): Samples {
  const takes = readdirSync(join(FROM, folder))
    .sort()
    .map((file) => ({ file, key: keyOf(file) + up }));
  const keys = [...new Set(takes.map((t) => t.key))].sort((a, b) => a - b);
  const regions = takes.map(({ file, key }) => {
    const i = keys.indexOf(key);
    const [below, above] = [keys[i - 1], keys[i + 1]];
    const at = layer(file);
    return {
      lokey: below === undefined ? 0 : Math.floor((below + key) / 2) + 1,
      hikey: above === undefined ? 127 : Math.floor((key + above) / 2),
      keycenter: key,
      ...at,
      ...encode(
        [name, key, at.hivel < 127 ? "soft" : at.lovel > 0 ? "loud" : "", at.seq || ""],
        join(FROM, folder, file),
        seconds,
      ),
    };
  });
  return { folder: "", release, seqLength: Math.max(1, ...regions.map((r) => r.seq)), regions };
}

/** "KSHarp_C4_mf.wav" is middle C, 60. */
function keyOf(file: string): number {
  const [, letter = "", sharp, octave] = /_([A-G])(#?)(\d)_/.exec(file) ?? [];
  const semitone = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter];
  if (semitone === undefined) throw new Error(`no note in the name ${file}`);
  return semitone + (sharp ? 1 : 0) + 12 * (Number(octave) + 1);
}

/** Cuts a recording, writes it as WAV, queues its AAC, and says how to make it as loud. */
function encode(parts: (string | number)[], from: string, seconds: number, under = 0) {
  let file = parts.filter((part) => part !== "").join("-");
  if (names.has(file)) file += "-b"; // two recordings of one note, for different keys
  names.add(file);
  const sound = trim(readWav(from), seconds);
  const top = peak(sound);
  const loud = loudness([sound.left, sound.right], RATE);
  const wav = join(WAVS, `${file}.wav`);
  writeWav(wav, sound, 0.9 / top);
  const m4a = join(SITE, "samples", `${file}.m4a`);
  jobs.push(() =>
    run("afconvert", ["-f", "m4af", "-d", "aac", "-b", BITS_PER_SECOND, "-q", "127", wav, m4a]),
  );
  // The file is written near full scale, and played back down to its place.
  const volumeDb = LEVEL - loud + 20 * Math.log10(top) + 0.9 - under;
  return { sample: file, volumeDb: Math.round(10 * volumeDb) / 10 };
}

/** From just before the sound starts, for that long at most, with a fade at the end. */
function trim(s: Stereo, seconds: number): Stereo {
  const threshold = 0.02 * peak(s);
  let start = 0;
  while (
    start < s.left.length &&
    Math.max(Math.abs(s.left[start] ?? 0), Math.abs(s.right[start] ?? 0)) < threshold
  )
    start++;
  start = Math.max(0, start - Math.round(0.004 * RATE));
  const length = Math.min(s.left.length - start, Math.round(seconds * RATE));
  const fade = Math.min(length, Math.round(0.25 * RATE));
  const cut = (ch: Float32Array) =>
    ch.slice(start, start + length).map((v, i) => v * Math.min(1, (length - i) / fade));
  return { left: cut(s.left), right: cut(s.right) };
}
