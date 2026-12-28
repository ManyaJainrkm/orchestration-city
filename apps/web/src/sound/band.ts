/**
 * What La Diva's band plays (docs/la-diva.md section 5): two electric guitars, a bass and a
 * drummer, written out for one evening. Everything lies on her beat, a step to a beat, and bars
 * are counted from the moment the memorial breaks. Pure: the same evening gives the same music.
 *
 * Where the notes come from:
 * - the key is the failing repo's own, turned minor;
 * - under her singing, each half bar gets the chord that best fits the notes she sings then
 *   (`harmonise`), chosen for the whole song at once so the chords also follow each other well;
 * - none of it is taken from the repo's own music: that is for the orchestra in the hall (D68);
 * - then one of the guitarists has a solo (solo.ts), made out of the end of her tune;
 * - the worse the failure, the busier the feet of the drummer.
 */
import type { Incident } from "@orchestration-city/schema";
import type { Programme } from "../city/diva/show.ts";
import { BAR, BEAT, type Sung } from "../city/diva/song.ts";
import { type LeadNote, soloTo, under, UNDER_SOLO } from "./solo.ts";

export type Part = "chug" | "power" | "bass" | "pluck" | "kick" | "snare" | "highTom" | "lowTom" | "crash" | "hat" | "lead"; // prettier-ignore

/** One thing struck: when, on what, which MIDI note (0 for a drum), for how long, how hard. */
export interface Strike {
  at: number;
  part: Part;
  key: number;
  lasts: number;
  loud: number;
  /** On the solo guitar: how it is bent, shaken and made to sound. */
  how?: Pick<LeadNote, "bend" | "shake" | "by">;
}

const HALF = BAR / 2;
const TICK = BEAT / 4;
/** The guitars' lowest string is the E two octaves under middle C's own; the bass lies under it. */
const LOW_E = 40;

/** A scale step above the tonic as the lowest guitar note that has it, from the low E up. */
export const lowKey = (tonic: number, up: number) => LOW_E + ((((tonic + up - LOW_E) % 12) + 12) % 12); // prettier-ignore

// ---------------------------------------------------------------- harmony

/**
 * The chords a half bar can have, as steps above the tonic, and how gladly each is used, less
 * being better. The band plays them without thirds, which is what makes them hard: her voice
 * says whether they are minor.
 */
const CHORDS: readonly (readonly [up: number, cost: number])[] = [
  [0, 0], // the tonic
  [8, 0.1], // the flat sixth
  [5, 0.14], // the fourth
  [7, 0.14], // the fifth
  [3, 0.18], // the minor third
  [10, 0.18], // the flat seventh
  [1, 0.3], // the flat second: the sound of something coming up behind you
];
/** How badly a sung note sits on a chord, by its distance above the chord's root. */
const AGAINST = [0, 1.3, 0.6, 0.08, 0.12, 0.7, 1.3, 0, 0.85, 0.8, 0.45, 1] as const;

/**
 * One chord for each half bar from a time on: the cheapest way through all of them together,
 * counting how her notes sit on each and how each leads to the next (Viterbi's algorithm).
 */
export function harmonise(
  sung: readonly Pick<Sung, "at" | "lasts" | "pitch">[],
  from: number,
  halves: number,
  tonic: number,
): number[] {
  const cost = (h: number, up: number) => {
    const [start, end] = [from + h * HALF, from + (h + 1) * HALF];
    let sum = 0;
    for (const n of sung) {
      const heard = Math.min(end, n.at + n.lasts) - Math.max(start, n.at);
      if (heard > 0) sum += (heard / HALF) * (AGAINST[(((n.pitch - tonic - up) % 12) + 12) % 12] ?? 1); // prettier-ignore
    }
    // It begins at home, and every second line comes back there, if what she sings lets it: a
    // line that ends on another note is a question and stays open.
    const home = up === 0 && (h === 0 ? sum < 0.3 : h % 8 === 7 && sum < 0.15);
    return 2 * sum - (home ? 0.4 : 0);
  };
  const leads = (a: number, b: number) =>
    a === b ? 0.1 : b === 0 && (a === 7 || a === 1) ? -0.15 : a === 7 && b === 5 ? 0.25 : 0;
  let best = CHORDS.map(([up, dear]) => ({ sum: cost(0, up) + dear, way: [up] }));
  for (let h = 1; h < halves; h++)
    best = CHORDS.map(([up, dear]) => {
      const ways = best.map((b) => ({ sum: b.sum + leads(b.way.at(-1) ?? 0, up), way: b.way }));
      const least = ways.reduce((a, b) => (b.sum < a.sum ? b : a));
      return { sum: least.sum + cost(h, up) + dear, way: [...least.way, up] };
    });
  return halves < 1 ? [] : best.reduce((a, b) => (b.sum < a.sum ? b : a)).way;
}

// ---------------------------------------------------------------- the band

/** Her own riff, two bars of sixteenths: "0" damped on the low string, others let ring. */
const RIFF = [
  "0.000.003..02.1.", // down by half steps to just over the tonic
  "0.000.006..05.3.", // and the same through the tritone
] as const;
/** Under her voice: one half bar on its chord, "o" let ring and "x" damped. */
const UNDER: Record<Incident["severity"], string> = {
  brief: "o.....x.",
  serious: "o.x.x.xx",
  severe: "o.xxx.xx",
};
/** The drummer's feet in the march, a beat of sixteenths: the first is always her step. */
const FEET: Record<Incident["severity"], readonly [string, string]> = {
  brief: ["x...", "x.x."],
  serious: ["x.x.", "x.xx"],
  severe: ["x.xx", "xxxx"],
};
const CHORDS_AT_THE_TOP = [0, 8, 5, 0, 8, 1] as const;

export function bandOf(
  p: Pick<Programme, "from" | "breaks" | "low" | "sung" | "severity" | "song">,
): Strike[] {
  // prettier-ignore
  const { from, breaks, severity, song } = p;
  const out: Strike[] = [];
  const add = (part: Part, at: number, loud: number, lasts = 0, key = 0) =>
    out.push({ at, part, key, lasts, loud });
  const low = (up: number) => lowKey(song.tonic, up);

  /** A chord of root and fifth, let ring, with the bass under it. */
  const power = (at: number, up: number, lasts: number, loud = 1) => {
    const root = low(up);
    add("power", at, loud, lasts, root);
    add("power", at, loud * 0.8, lasts, root + 7);
    add("bass", at, loud, lasts, root - 12);
  };
  /** The low string struck and damped with the side of the hand. */
  const chug = (at: number, up: number, loud = 0.8) => {
    add("chug", at, loud, TICK * 1.4, low(up));
    add("pluck", at, loud * 0.9, TICK * 1.3, low(up) - 12);
  };
  const riff = (at: number, which: 0 | 1, loud = 1) => {
    const line = RIFF[which];
    [...line].forEach((c, i) => {
      if (c === ".") return;
      if (c === "0") return chug(at + i * TICK, 0, i % 4 === 0 ? loud : loud * 0.8);
      const rest = [...line].slice(i + 1).findIndex((d) => d !== ".");
      power(at + i * TICK, Number(c), TICK * (rest < 0 ? 16 - i : rest + 1) * 0.92, loud);
    });
  };
  /** From the high drum to the low one, in sixteenths, louder and louder. */
  const fill = (at: number, beats: number, loud = 0.9) => {
    const n = beats * 4;
    for (let i = 0; i < n; i++)
      add(i < n * 0.3 ? "snare" : i < n * 0.65 ? "highTom" : "lowTom", at + i * TICK, loud * (0.6 + (0.4 * (i + 1)) / n)); // prettier-ignore
  };
  const pulse = (at: number, beats: number, pattern: (beat: number) => string, loud = 0.95) => {
    for (let b = 0; b < beats; b++)
      [...pattern(b)].forEach((c, i) => {
        if (c === "x") add("kick", at + b * BEAT + i * TICK, i === 0 ? loud : loud * 0.72);
      });
  };

  // She rises: one chord out of nowhere, held to the first bar line, with a slow beating under it.
  const first = breaks - Math.floor((breaks - from.rising) / BAR) * BAR;
  power(from.rising, 0, first - from.rising);
  add("crash", from.rising, 0.8);
  for (let t = from.rising, k = 0; t < first - 0.01; t += BEAT, k++)
    add(k ? "lowTom" : "kick", t, 0.7 + 0.1 * k);

  // She walks past the memorial and comes back: the riff at half speed, a kick to every step.
  const regards = breaks - BAR;
  for (let bar = first, k = 0; bar < regards - 0.01; bar += BAR, k++) {
    riff(bar, k % 2 ? 1 : 0, 0.9);
    const last = bar + BAR > regards - 0.01;
    pulse(bar, last ? 3 : 4, (b) => (b === 1 ? "x.x." : "x..."));
    add("snare", bar + 2 * BEAT, 1);
    for (let b = 0; b < 4; b++) add("hat", bar + b * BEAT, 0.6);
    if (last) fill(bar + 3 * BEAT, 1);
  }

  // She looks at it. One stroke, and then nothing at all: the heel is in the air.
  power(regards, 1, BEAT * 1.5, 0.95);
  add("crash", regards, 0.7);
  add("kick", regards, 1);

  // The heel comes down.
  power(breaks, 0, BEAT * 2.6, 1);
  for (const [part, loud] of [["crash", 1], ["kick", 1], ["lowTom", 1], ["snare", 0.8]] as const)
    add(part, breaks, loud); // prettier-ignore
  fill(breaks + 2 * BEAT, 2);

  // She sings, on her way to the hall.
  const march = (at: number, k: number, until: number) => {
    const feet = FEET[severity];
    const beats = Math.round((Math.min(at + BAR, until) - at) / BEAT);
    pulse(at, beats, (b) => (b % 4 === 3 || (severity === "severe" && k % 2 === 1) ? feet[1] : feet[0])); // prettier-ignore
    for (let b = 0; b < beats; b++) {
      if (b % 2 === 1) add("snare", at + b * BEAT, 0.95);
      for (const e of [0, 0.5]) add("hat", at + (b + e) * BEAT, e ? 0.4 : 0.6);
    }
    if (k % 2 === 0) add("crash", at, k === 0 ? 0.9 : 0.6);
  };
  const said = p.sung.filter((n) => n.at < from.serenade - 0.01);
  const sungTo = said.reduce((end, n) => Math.max(end, n.at + n.lasts), from.singing);
  const bars = Math.ceil((sungTo - from.singing) / BAR - 0.01);
  /** The guitars under her voice, on the chords her notes ask for. */
  const beneath = (sung: readonly Sung[], since: number, halves: number) => {
    harmonise(sung, since, halves, song.tonic).forEach((up, h) => {
      const at = since + h * HALF;
      [...UNDER[severity]].forEach((c, i) => {
        if (c === "o") power(at + i * TICK, up, i + 2 < 8 && severity !== "brief" ? TICK * 1.8 : TICK * 5.5, 0.85); // prettier-ignore
        if (c === "x") chug(at + i * TICK, up, i === 4 ? 0.8 : 0.66);
      });
    });
  };
  beneath(said, from.singing, bars * 2);
  for (let k = 0; k < bars; k++) march(from.singing + k * BAR, k, from.serenade);
  // The last of the way: her riff again, and round into what comes next.
  for (let bar = from.singing + bars * BAR, k = 0; bar < from.serenade - 0.01; bar += BAR, k++) {
    riff(bar, k % 2 ? 1 : 0, 0.95);
    const last = bar + BAR > from.serenade - 0.01;
    march(bar, k, last ? from.serenade - BEAT : from.serenade);
    if (last) fill(from.serenade - BEAT, 1);
  }

  // At the hall, the end of her tune: the same, and every bar with a crash.
  const bitter = Math.round((from.solo - from.serenade) / HALF);
  beneath(p.sung.filter((n) => n.at > from.serenade - 0.01 && n.at < from.solo - 0.01), from.serenade, bitter); // prettier-ignore
  for (let at = from.serenade, k = 0; at < from.solo - 0.01; at += BAR, k++) {
    march(at, k, from.solo);
    add("crash", at, 0.8);
  }

  // The solo. The others leave it room: the march under it, and for its last bar one stroke and
  // the drums alone, louder and louder, until she comes in.
  const lead = (notes: readonly LeadNote[], at: number, loud: number) => {
    for (const { at: after, lasts, pitch, by, bend, shake } of notes) {
      const beat = after / BEAT;
      const accent = Math.abs(beat - Math.round(beat)) < 1e-6 || lasts > BEAT / 2;
      out.push({
        at: at + after,
        part: "lead",
        key: pitch,
        lasts,
        loud: loud * (accent ? 1 : by === "pick" ? 0.86 : 0.78),
        how: { by, ...(bend && { bend }), ...(shake && { shake }) },
      });
    }
  };
  lead(soloTo(song.high.pitch), from.solo, 1);
  lead(under(song.high.pitch), from.holding, 0.8);
  UNDER_SOLO.forEach((up, h) => {
    const at = from.solo + h * HALF;
    if (h >= UNDER_SOLO.length - 2) {
      if (h % 2 === 0) {
        power(at, up, BAR * 0.95, 0.9);
        add("crash", at, 0.8);
        pulse(at, 2, () => "x...");
      } else fill(at, 2, 1);
      return;
    }
    [...UNDER[severity]].forEach((c, i) => {
      if (c === "o") power(at + i * TICK, up, TICK * (severity === "brief" ? 5.5 : 1.8), 0.85);
      if (c === "x") chug(at + i * TICK, up, i === 4 ? 0.8 : 0.66);
    });
    if (h % 2 === 0) march(at, h / 2, from.holding);
  });

  // One very long note, and everybody as fast as they can.
  const top = Math.round((from.staying - from.holding) / HALF);
  for (let h = 0; h < top; h++) {
    const at = from.holding + h * HALF;
    const up = CHORDS_AT_THE_TOP[h % CHORDS_AT_THE_TOP.length] ?? 0;
    power(at, up, TICK * 1.8, 1);
    const step = severity === "brief" ? 2 : 1;
    for (let i = 2; i < 8; i += step) chug(at + i * TICK, up, i % 2 ? 0.6 : 0.8);
    for (let i = 0; i < 8; i += step) add("kick", at + i * TICK, i % 4 === 0 ? 0.95 : 0.7);
    for (const b of [0.5, 1.5]) add("snare", at + b * BEAT, 0.95);
    if (h % 2 === 0) add("crash", at, 0.75);
  }
  power(from.staying, 0, BAR * 0.9, 1);
  for (const part of ["crash", "kick", "lowTom"] as const) add(part, from.staying, 1);

  // The build is fixed: the same chords let ring, half as fast, and home.
  const back = p.sung.filter((n) => n.at >= from.mending - 0.01);
  const homeward = Math.round((from.bowing - from.mending) / HALF);
  harmonise(back, from.mending, homeward, song.tonic).forEach((up, h) => {
    const at = from.mending + h * HALF;
    power(at, up, HALF * 0.96, 0.75);
    add(h % 2 ? "snare" : "kick", at, h % 2 ? 0.7 : 0.8);
    for (const b of [0, 1]) add("hat", at + b * BEAT, 0.4);
  });
  // One last chord as she bends, and the drum when she is lowest.
  power(from.bowing, 0, from.homeward - from.bowing - 0.4, 0.8);
  add("crash", from.bowing, 0.6);
  add("kick", from.bowing, 0.9);
  add("lowTom", p.low, 0.8);
  return out.sort((a, b) => a.at - b.at);
}
