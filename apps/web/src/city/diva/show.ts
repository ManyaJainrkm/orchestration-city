/**
 * La Diva's evening, as a function of time (docs/la-diva.md). The failing repo's hall starts
 * to glitch, the light goes, a shadow falls across the plaza. She rises from the canal, walks
 * past her own memorial, stops, comes back, looks at it, lifts one enormous heel and breaks
 * it, looking somewhere else. Then she sings, walks through the streets to the hall, taking
 * trees, lamps and kiosks with her (havoc.ts), and sings the hall the end of it. Her guitarist
 * answers, and she comes in over the end of his solo with one very long note. That is all the
 * singing there is: she stands there with a hand on her hip, tapping one heel, until the build
 * is fixed. Then she sings in tune, bows, walks to the water and sinks. The city panics; she
 * never does.
 *
 * Nothing is remembered between frames: `show(programme, seconds)` says everything about one
 * moment, so the evening can be tested, paused, stepped through, or shown as a still.
 */
import type { Incident } from "@orchestration-city/schema";
import type { V3 } from "../figureKit.ts";
import type { Thing } from "../kit.tsx";
import type { Lot, Solid } from "../layout.ts";
import { ease, GRIP, REST, type Side } from "./figure.ts";
import { type Hit, repaired, strolling, tempted, type Tread, treadsOf, wreckage } from "./havoc.ts";
import { type Footfall, footfalls, lengthOf, route, soleOn } from "./march.ts";
import { ANKLE, type DivaPose, type Hand, LEG, mix3, mixHand, type Sole } from "./pose.ts";
import { SOLO_BARS } from "../../sound/solo.ts";
import { BAR, BEAT, type Song, type Sung, voiceAt } from "./song.ts";
import {
  BALCONY,
  BEFORE_IT,
  MEMORIAL,
  PAST_IT,
  RISE,
  standBy,
  toStage,
  towards,
  WADING,
  waterNear,
  type XZ,
} from "./stage.ts";

const { PI, sin, cos, max, min, hypot, abs } = Math;

/** One step: which foot, when it leaves and lands, and where to. */
interface Step {
  side: Side;
  lift: number;
  land: number;
  to: Sole;
  high: number;
  /** The one that breaks the memorial. */
  stomp?: boolean;
  /** Taken back afterwards, and shaken: something has stuck to the shoe. */
  shake?: boolean;
}

/** How deep her soles are before she stands up in the water, and once she has left. */
const UNDER = -2.25;
/** The rubble under the shoe, and how high the heel goes first: over the statue's head. */
const RUBBLE = 0.075;
const ALOFT_AT = 0.63;
/** Longest step through the streets, in city metres, and the seconds each one takes. */
const STRIDE = 7.2;
const PACE = BEAT;
const HALF = abs(REST.footL[0]);
/** Where she comes up she is turned to the visitors. */
const FIRST_LOOK = towards(RISE, [BALCONY.x, BALCONY.z]);

export type Phase =
  | "coming"
  | "rising"
  | "looking"
  | "passing"
  | "noticing"
  | "turning"
  | "regarding"
  | "lifting"
  | "stomped"
  | "singing"
  | "marching"
  | "serenade"
  | "solo"
  | "holding"
  | "staying"
  | "mending"
  | "bowing"
  | "homeward"
  | "sinking"
  | "gone";
export const PHASES: readonly Phase[] = ["coming", "rising", "looking", "passing", "noticing", "turning", "regarding", "lifting", "stomped", "singing", "marching", "serenade", "solo", "holding", "staying", "mending", "bowing", "homeward", "sinking", "gone"]; // prettier-ignore

/** Something that happens at one moment: what splashes, shakes the ground and makes a noise. */
export interface Happening {
  kind: "splash" | "foot" | "stomp" | "plant" | "crash" | "tap";
  at: number;
  /** Where, in city metres. */
  x: number;
  z: number;
  size: number;
}

/** Words on the screen while she sings them. */
export interface Caption {
  at: number;
  until: number;
  words: string;
}

export interface Programme {
  song: Song;
  severity: Incident["severity"];
  steps: Step[];
  /** When each part begins, in seconds. */
  from: Record<Phase, number>;
  /** When the memorial breaks, and when it starts to put itself together again. */
  breaks: number;
  mends: number;
  /** When the bow is lowest. */
  low: number;
  lasts: number;
  /** Everything she sings, in order, at its time. */
  sung: Sung[];
  captions: Caption[];
  happenings: Happening[];
  /** When her left heel clicks on the paving while she waits. */
  taps: number[];
  /** What she knocks over on her way, in order, and when each gets up again. */
  hits: Hit[];
  /** Every footfall in the streets on her way to the hall. */
  treads: Tread[];
  /** The hall whose build is failing. */
  lot: Place["lot"];
  /** Where she stands by the hall, and the way she faces there. City metres. */
  hall: { at: XZ; heading: number };
  /** Her way there, and home. City metres. */
  there: XZ[];
  home: XZ[];
}

/** What a programme needs to know of the city. */
export interface Place {
  lot: Pick<Lot, "x" | "z" | "rotY">;
  /** Buildings and bridges, to walk round; trees and lamps, to avoid if she can. */
  solids: readonly Solid[];
  posts?: readonly Solid[];
  /** What stands in the streets to be knocked over. */
  things?: readonly Thing[];
}

/** Bars she waits, the first of them for the band's last chord to die away. */
const WAITS = 4;
/** Beats of a round of waiting: three clicks of the heel, a breath, three more, and a stamp. */
const TAPS = [0, 1, 2, 4, 5, 6] as const;
const STAMP = 8;

/** The next beat at or after a time, so that everything falls on the music. */
const onBeat = (t: number, every = 1) => Math.ceil(t / (BEAT * every) - 1e-6) * BEAT * every;

/**
 * The first bar line at or after a time. Bars are counted from the moment the memorial breaks:
 * that is where the band comes in with everything it has (sound/band.ts).
 */
const onBar = (t: number, breaks: number) => breaks + Math.ceil((t - breaks) / BAR - 1e-6) * BAR;

/** The order of the evening, for one failing repo. */
export function programme(
  song: Song,
  { lot, solids, posts = [], things = [] }: Place,
  severity: Incident["severity"] = "serious",
): Programme {
  const from = { coming: 0, rising: 4 * BEAT, looking: 8 * BEAT } as Record<Phase, number>;
  const steps: Step[] = [];
  /** Footfalls landing one after another, the first `pace` after `at`; gives the last landing. */
  const walk = (feet: readonly Footfall[], at: number, pace: number, high: number) => {
    feet.forEach((f, i) => {
      const land = at + pace * (i + 1);
      const climbs = f.at[1] < 0 ? 0.05 : 0;
      steps.push({
        side: f.side,
        lift: land - pace * 0.86,
        land,
        to: { at: f.at, yaw: f.yaw, tip: 0 },
        high: high + climbs,
      });
    });
    return at + pace * feet.length;
  };
  /** Turned on the spot, or nearly: the feet go one by one from one heading to another. */
  const pivot = (where: XZ, was: number, to: number, n: number, first: Side): Footfall[] =>
    Array.from({ length: n + 1 }, (_, i): Footfall => {
      const side = i % 2 === 0 ? first : first === "L" ? "R" : "L";
      const yaw = i >= n - 1 ? to : was + ((to - was) * (i + 1)) / n;
      return { side, at: soleOn(where, yaw, side, HALF), yaw };
    });
  const lastSide = () => (steps.at(-1)?.side === "L" ? "R" : "L");

  // Past the memorial, and back to it.
  from.passing = 5.4;
  const past = footfalls(PAST_IT, 5.7, "R", HALF);
  let t = walk(past, from.passing, PACE, 0.09);
  from.noticing = onBeat(t + 0.2);
  from.turning = from.noticing + 0.9;
  const was = past.at(-1)?.yaw ?? 0;
  const heading = towards(BEFORE_IT, [MEMORIAL.x, MEMORIAL.z]);
  // The short way round is over her left shoulder.
  const back = nearest(heading, was);
  t = walk(pivot(BEFORE_IT, was, back, 3, lastSide()), from.turning, 0.36, 0.06);
  from.regarding = onBeat(t);
  const breaks = from.regarding + BAR;
  from.lifting = breaks - 1.5;
  steps.push({
    side: "L",
    lift: from.lifting,
    land: breaks,
    to: { at: [cos(back) * 0.03, RUBBLE, -sin(back) * 0.03], yaw: back, tip: 0 },
    high: ALOFT_AT - RUBBLE,
    stomp: true,
  });
  from.stomped = breaks;
  steps.push({
    side: "L",
    lift: breaks + 1,
    land: breaks + 2.2,
    to: { at: soleOn(BEFORE_IT, back, "L", HALF), yaw: back, tip: 0 },
    high: 0.12,
    shake: true,
  });
  from.singing = breaks + BAR;

  // To the hall, a step to every beat; the first steps turn her the way she has to go. She
  // looks out for buildings, and for nothing else.
  const hall = standBy(lot);
  const there = strolling(BEFORE_IT, hall.at, things, (a, b) => route(a, b, solids));
  const go = nearest(towards(BEFORE_IT, there[1] ?? hall.at), back);
  from.marching = from.singing + 4 * BEAT;
  const turns = max(1, Math.ceil(abs(go - back) / 1.1));
  const aside = pivot(BEFORE_IT, back, go, turns, "R").slice(0, turns);
  const straight = footfalls(there, STRIDE, turns % 2 ? "L" : "R", HALF, hall.heading);
  const onward = tempted(straight, things, solids);
  unwind([...aside, ...onward], back);
  const arrives = walk([...aside, ...onward], from.marching, PACE, 0.11);

  const sung: Sung[] = [];
  const captions: Caption[] = [];
  const sing = (lines: Song["verse"], at: number, until = Infinity) => {
    let now = at;
    lines.forEach((l, i) => {
      // A couplet is sung to its end or not begun.
      const couplet = l.lasts + (i % 2 === 0 ? (lines[i + 1]?.lasts ?? 0) : 0);
      if (now + couplet > until && i > 1) return;
      if (now > until) return;
      for (const n of l.notes) sung.push({ ...n, at: n.at + now });
      captions.push({ at: now, until: now + l.lasts, words: l.words });
      now += l.lasts;
    });
    return now;
  };
  // At least her first two lines, then as many as the way is long.
  const said = sing(song.verse, from.singing, max(arrives, from.singing + 16 * BEAT));
  from.serenade = onBar(max(arrives + 1.9, said + BEAT), breaks);
  const asked = sing(song.hall, from.serenade);
  // She has said it, and lets her guitarist speak (sound/solo.ts). She keeps the time with one
  // heel and then the other, and the street jumps.
  from.solo = onBar(asked, breaks);
  from.holding = from.solo + SOLO_BARS * BAR;
  const stamp = (at: number, side: Side, high: number) => {
    const to = [...steps].reverse().find((s) => s.side === side)?.to;
    if (to) steps.push({ side, lift: at - 0.52, land: at, to, high });
  };
  for (let at = from.solo; at < from.holding - 0.01; at += 2 * BEAT) stamp(at, lastSide(), 0.17);
  sung.push({ ...song.high, at: from.holding });
  from.staying = onBar(from.holding + song.high.lasts, breaks);
  // Not another note until it is fixed.
  const waits = from.staying + BAR;
  const taps = TAPS.map((beat) => waits + beat * BEAT);
  stamp(waits + STAMP * BEAT, "R", 0.24);
  from.mending = from.staying + WAITS * BAR;

  // The build is fixed.
  const done = sing(song.reprise, from.mending);
  from.bowing = onBeat(done);
  const low = from.bowing + 1.7;
  from.homeward = from.bowing + 4.2;
  const water = waterNear(hall.at);
  const home = route(hall.at, water, solids, posts);
  const off = nearest(towards(hall.at, home[1] ?? water), hall.heading);
  const outward = max(1, Math.ceil(abs(off - hall.heading) / 1.1));
  const around = pivot(hall.at, hall.heading, off, outward, lastSide()).slice(0, outward);
  const next: Side = around.at(-1)?.side === "L" ? "R" : "L";
  const away = footfalls(home, STRIDE, next, HALF, towards(water, hall.at));
  unwind([...around, ...away], hall.heading);
  const ashore = walk([...around, ...away], from.homeward, PACE, 0.1);
  from.sinking = onBeat(ashore + 0.6);
  // The memorial puts itself together once she is out of sight.
  const mends = from.sinking + 3;
  const lasts = mends + 6;
  from.gone = lasts;

  // What she does to the streets, and when it is put back: behind her, as she goes home.
  const start = { L: soleOn(RISE, FIRST_LOOK, "L", HALF), R: soleOn(RISE, FIRST_LOOK, "R", HALF) };
  const treads = treadsOf(steps, start);
  const wrecks = treads.filter((s) => s.land <= from.serenade);
  const hits = wreckage(wrecks, { at: breaks, x: MEMORIAL.x, z: MEMORIAL.z }, things, solids);
  const goes = treads.filter((s) => s.lift >= from.homeward - 0.1);
  repaired(hits, things, hall.at, goes, from.mending + 0.8, from.sinking + 0.6);

  const [rx, rz] = RISE;
  const happenings: Happening[] = [
    { kind: "splash", at: from.rising + 0.1, x: rx, z: rz, size: 0.6 },
    { kind: "splash", at: from.rising + 0.8, x: rx, z: rz, size: 1 },
    { kind: "splash", at: from.rising + 1.6, x: rx, z: rz, size: 0.8 },
    ...steps.map((s): Happening => ({
      kind: s.stomp ? "stomp" : s.to.at[1] < 0 ? "splash" : "foot",
      at: s.land,
      x: MEMORIAL.x + s.to.at[0] * 13,
      z: MEMORIAL.z + s.to.at[2] * 13,
      size: s.stomp ? 1 : 0.5,
    })),
    ...hits.flatMap((h): Happening[] => {
      const thing = things[h.i];
      if (!thing || h.how === "shake" || h.how === "lean") return [];
      const [falls, out] = h.how === "topple" ? [thing.kind === "tree" ? 0.85 : 0.6, thing.h * 0.6] : [0, 0]; // prettier-ignore
      return [{ kind: "crash", at: h.at + falls, x: thing.x + h.dir[0] * out, z: thing.z + h.dir[1] * out, size: min(1, thing.h / 6) }]; // prettier-ignore
    }),
    ...taps.map((at): Happening => ({ kind: "tap", at, x: hall.at[0], z: hall.at[1], size: 0.1 })),
    { kind: "plant", at: from.serenade - 0.95, x: hall.at[0], z: hall.at[1], size: 0.3 },
    { kind: "splash", at: from.sinking + 0.8, x: water[0], z: water[1], size: 0.6 },
    { kind: "splash", at: from.sinking + 2.4, x: water[0], z: water[1], size: 0.9 },
  ];
  happenings.sort((a, b) => a.at - b.at);
  return { song, severity, lot, steps, from, breaks, mends, low, lasts, sung, captions, happenings, taps, hits, treads: wrecks, hall, there, home }; // prettier-ignore
}

/** The same heading as `to`, in turns that put it nearest to `was`. */
export const nearest = (to: number, was: number) => to + 2 * PI * Math.round((was - to) / (2 * PI));

/** Headings along a walk without a jump of a whole turn between two of them. */
function unwind(feet: Footfall[], was: number) {
  let yaw = was;
  for (const f of feet) yaw = f.yaw = nearest(f.yaw, yaw);
}

/** One moment of the evening. */
export interface Moment {
  phase: Phase;
  pose: DivaPose;
  /** The foot of the microphone's stand, in the stage's frame. */
  stand: V3;
}

/** 0 before `a`, 1 after `b`, eased between. */
const by = (a: number, b: number, t: number) => ease(a, b, t);
/** Up and down again: 1 from `b` to `c`. */
const during = (a: number, b: number, c: number, d: number, t: number) => by(a, b, t) - by(c, d, t);

/** Which part of the evening a moment is in. */
export const phaseAt = (p: Programme, t: number): Phase =>
  PHASES.findLast((k) => t >= p.from[k]) ?? "coming";

/** How far up out of the water she is. */
const risen = (p: Programme, t: number) =>
  UNDER + (WADING - UNDER) * by(p.from.rising, p.from.looking - 0.4, t);

/** How far the left heel is up while she waits: it comes down on the beat, like a clock. */
function tapping(taps: readonly number[], t: number): number {
  const next = taps.find((at) => at > t);
  const u = next === undefined ? 0 : 1 - (next - t) / 0.3;
  return u > 0 ? 0.3 * sin(PI * u) ** 0.7 : 0;
}

function soleAt(p: Programme, side: Side, t: number): Sole {
  let from: Sole = { at: soleOn(RISE, FIRST_LOOK, side, HALF), yaw: FIRST_LOOK, tip: 0 };
  from.at[1] = risen(p, t);
  for (const s of p.steps) {
    if (s.side !== side) continue;
    if (t >= s.land) {
      from = s.to;
      continue;
    }
    // Just before it leaves, the heel comes up.
    const lasts = s.land - s.lift;
    const heel = by(s.lift - min(0.3, lasts * 0.29), s.lift + 0.1 * lasts, t) * (s.stomp ? 0.5 : 0.36); // prettier-ignore
    if (t <= s.lift) return { ...from, tip: heel + (side === "L" ? tapping(p.taps, t) : 0) };
    const u = (t - s.lift) / lasts;
    if (s.stomp) {
      // Up, over the statue's head, a long wait, and down all at once.
      const at = mix3(from.at, s.to.at, ease(0.02, 0.5, u));
      const top = s.to.at[1] + s.high;
      at[1] = from.at[1] + (top - from.at[1]) * ease(0, 0.42, u);
      at[1] -= s.high * max(0, (u - 0.93) / 0.07) ** 2;
      return { at, yaw: s.to.yaw, tip: heel * 0.5 * (1 - ease(0.3, 0.6, u)) - 0.12 * during(0.4, 0.6, 0.93, 0.98, u) }; // prettier-ignore
    }
    const over = s.shake ? ease(0, 0.4, u) : ease(0, 1, u);
    const at = mix3(from.at, s.to.at, over);
    at[1] += s.high * (s.shake ? during(0, 0.3, 0.75, 1, u) : sin(PI * u));
    const shaken = s.shake ? during(0.35, 0.42, 0.68, 0.74, u) * sin(t * 2 * PI * 4.2) : 0;
    return {
      at: [at[0], at[1], at[2] + 0.012 * shaken],
      yaw: from.yaw + (s.to.yaw - from.yaw) * over + 0.1 * shaken,
      tip: heel * (1 - by(0.2, 0.6, u)) - (s.shake ? 0.3 * during(0.1, 0.4, 0.75, 1, u) : 0.14 * sin(PI * u) * u), // prettier-ignore
    };
  }
  const gone = (UNDER - from.at[1]) * by(p.from.sinking + 0.3, p.from.sinking + 3.6, t);
  return { ...from, at: [from.at[0], from.at[1] + gone, from.at[2]] };
}

/** Which way the hips are over the feet, and which way they face, following every step. */
function centreAt(p: Programme, t: number): { x: number; z: number; yaw: number } {
  const now: Record<Side, V3> = {
    L: soleOn(RISE, FIRST_LOOK, "L", HALF),
    R: soleOn(RISE, FIRST_LOOK, "R", HALF),
  };
  let yaw = FIRST_LOOK;
  let x = (now.L[0] + now.R[0]) / 2;
  let z = (now.L[2] + now.R[2]) / 2;
  for (const s of p.steps) {
    const lasts = s.land - s.lift;
    const early = min(0.4, lasts * 0.38);
    if (t < s.lift - early) break;
    now[s.side] = s.to.at;
    const nx = (now.L[0] + now.R[0]) / 2;
    const nz = (now.L[2] + now.R[2]) / 2;
    // She goes over with the step; when she stomps, only as the shoe comes down.
    const w = s.stomp ? by(s.land - 0.3, s.land + 0.05, t) * 0.8 : by(s.lift - early * 0.75, s.land + min(0.2, lasts * 0.2), t); // prettier-ignore
    // While a foot is in the air, her weight is over the other one.
    const over = now[s.side === "L" ? "R" : "L"];
    const u = min(1, max(0, (t - s.lift) / (s.land - s.lift)));
    const air = s.stomp ? 0.8 * during(0, 0.2, 0.82, 1, u) : 0.28 * sin(PI * u);
    x += (nx - x) * w;
    z += (nz - z) * w;
    x += (over[0] - x) * air;
    z += (over[2] - z) * air;
    yaw += (s.to.yaw - yaw) * by(s.lift - early * 0.5, s.land + min(0.3, lasts * 0.3), t);
  }
  return { x, z, yaw };
}

/** The height of the hips over a planted sole, with the knee all but straight. */
const reach = (sole: Sole, x: number, z: number) => {
  // The ankle is a little behind the point under the arch.
  const ax = sole.at[0] - sin(sole.yaw) * 0.035;
  const az = sole.at[2] - cos(sole.yaw) * 0.035;
  const flat = hypot(ax - x, az - z);
  return sole.at[1] + ANKLE + Math.sqrt(max(0.05, LEG ** 2 - flat ** 2)) + 0.02;
};
/** The smaller of two, without a corner where they cross. */
const soft = (a: number, b: number) => {
  const k = 0.05;
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - (h * h * k) / 4;
};

// ------------------------------------------------------------------------------ hands

// Her left hand round the stand: low while she walks, over her head as she rises, and up so
// that the microphone is at her mouth. Her right hangs, sweeps, goes up, and rests on a hip.
const CARRY: Hand = { at: [0.222, 0.27, 0.17], fingers: [0, 0, 1], palm: [-1, 0, 0], elbow: [0.6, -1, -0.4] }; // prettier-ignore
const ALOFT: Hand = { at: [0.2, 0.85, 0.07], fingers: [0, 0, 1], palm: [-1, 0, 0], elbow: [0.8, -0.3, -0.3] }; // prettier-ignore
const TO_LIPS: Hand = { at: [0.105, 0.355, 0.175], fingers: [-0.25, 0, 1], palm: [-1, 0, -0.25], elbow: [0.8, -1, -0.1] }; // prettier-ignore
const HANG: Hand = { at: [-0.222, -0.045, 0.02], fingers: [-0.06, -1, 0.1], palm: [1, 0, 0.1], elbow: [-0.5, 0, -1] }; // prettier-ignore
const ON_HIP: Hand = { at: [-0.19, 0.035, 0.045], fingers: [0.55, -0.65, 0.45], palm: [0.9, 0.3, -0.2], elbow: [-1, 0, -0.35] }; // prettier-ignore
const SWEEP: Hand = { at: [-0.6, 0.455, 0.13], fingers: [-1, 0.22, 0.22], palm: [0.1, 1, 0.25], elbow: [-0.15, -1, -0.25] }; // prettier-ignore
const HIGH: Hand = { at: [-0.545, 0.66, 0.13], fingers: [-0.8, 0.7, 0.2], palm: [0.55, 0.7, 0.35], elbow: [-0.35, -1, -0.2] }; // prettier-ignore
const BALANCE: Hand = { at: [-0.52, 0.2, 0.06], fingers: [-1, -0.05, 0.25], palm: [0.05, -1, 0.1], elbow: [-0.3, -0.4, -1] }; // prettier-ignore
const FOLD_R: Hand = { at: [0.03, 0.13, 0.245], fingers: [1, -0.25, 0], palm: [-0.1, 0.2, -1], elbow: [-1, 0.15, 0.25] }; // prettier-ignore
const FOLD_L: Hand = { at: [-0.02, 0.085, 0.265], fingers: [-1, -0.25, 0], palm: [0.1, 0.2, -1], elbow: [1, 0.15, 0.25] }; // prettier-ignore

/** Turns a point round the upright axis. */
const spin = ([x, y, z]: V3, yaw: number): V3 => [
  x * cos(yaw) + z * sin(yaw),
  y,
  -x * sin(yaw) + z * cos(yaw),
];
/** From the wrist to the stand inside her fist: across the palm, and along the fingers. */
const FIST = { palm: 0.024, fingers: 0.068 };
const fist = (h: Hand): V3 => [
  h.at[0] + h.palm[0] * FIST.palm + h.fingers[0] * FIST.fingers,
  h.at[1] + h.palm[1] * FIST.palm + h.fingers[1] * FIST.fingers,
  h.at[2] + h.palm[2] * FIST.palm + h.fingers[2] * FIST.fingers,
];
/** Where the stand is put down by the hall, from between her feet. */
const PLANTED: V3 = [0.125, 0, 0.3];

// ------------------------------------------------------------------------------- eyes

/** How high her eyes are, standing. */
const EYES = 1.6;
/** Turns toward a point: how far down, and how far round from the way her hips face. */
function aim(x: number, z: number, yaw: number, y0: number, at: V3): [down: number, round: number] {
  const flat = hypot(at[0] - x, at[2] - z);
  const round = nearest(Math.atan2(at[0] - x, at[2] - z), yaw) - yaw;
  return [Math.atan2(y0 - at[1], max(0.15, flat)), max(-1.9, min(1.9, round))];
}

// ----------------------------------------------------------------------------- moment

/** Everything about her at `t` seconds into the evening. */
export function show(p: Programme, t: number): Moment {
  const { from } = p;
  const phase = phaseAt(p, t);
  const footL = soleAt(p, "L", t);
  const footR = soleAt(p, "R", t);
  const { x, z, yaw } = centreAt(p, t);

  // What her voice is doing: how open the mouth, how high the note.
  const voice = voiceAt(p.sung, t);
  const high = t - from.holding;
  const long = p.song.high.lasts;
  const held = during(0, 0.35, long - 0.25, long, high);
  const quiver = held * by(0.8, 2.4, high) * sin(high * 2 * PI * 5.4);

  const last = p.sung.at(-1);
  const sungOut = last ? last.at + last.lasts : from.bowing;
  // Between the last line on the way and the first at the hall her arm comes down once.
  const singing = max(
    during(from.singing - 0.8, from.singing, from.serenade - 1.9, from.serenade - 1, t),
    during(from.serenade - 0.9, from.serenade - 0.1, from.solo - 0.6, from.solo + 0.3, t),
    during(from.holding - 1, from.holding - 0.1, from.staying, from.staying + 1.2, t),
    during(from.mending - 0.4, from.mending + 0.6, sungOut - 0.3, sungOut + 0.9, t) * 0.7,
  );
  const bowed = during(from.bowing + 0.3, p.low, p.low + 0.8, p.low + 2, t);
  const looking = during(from.looking, from.looking + 0.3, from.passing - 0.4, from.passing + 0.1, t); // prettier-ignore

  // Hips: over the feet, as high as the legs reach.
  const air = (side: Side) => {
    const s = p.steps.find((k) => k.side === side && t > k.lift && t < k.land);
    return s ? 0.4 * sin((PI * (t - s.lift)) / (s.land - s.lift)) ** 0.5 : 0;
  };
  const breath = sin(t * 1.5) * 0.004;
  // A stomp goes through her: down with the shoe, and up again.
  const jolt = t > p.breaks ? 0.035 * Math.exp(-(t - p.breaks) * 5) * cos((t - p.breaks) * 14) : 0;
  const hips: V3 = [
    x - sin(yaw) * 0.07 * bowed,
    soft(reach(footL, x, z) + air("L"), reach(footR, x, z) + air("R")) - 0.012 * bowed + breath - jolt, // prettier-ignore
    z - cos(yaw) * 0.07 * bowed,
  ];
  // The foot in front takes its side of the hips with it.
  const ahead = (s: Sole) => s.at[2] * cos(yaw) + s.at[0] * sin(yaw);
  const swing = max(-1, min(1, (ahead(footL) - ahead(footR)) / 0.34));
  const stomping = during(from.lifting, from.lifting + 0.4, p.breaks + 0.9, p.breaks + 2, t);
  const stride = swing * (1 - stomping);
  const sway = sin((t * PI) / (2 * BEAT)) * singing;

  // Where she looks: about her as she rises, at the memorial over her shoulder and then down
  // at it, and at the visitors, not at the shoe, while she breaks it.
  const glance = looking * sin(((t - from.looking) / 1.2) * PI * 2 - 0.2) * 0.6;
  const eyes = hips[1] + EYES - 0.97;
  const statue: V3 = [0, 0.42 - 0.3 * by(p.breaks, p.breaks + 0.3, t), 0];
  const [bx, bz] = toStage(BALCONY.x, BALCONY.z);
  const [down, round] = aim(x, z, yaw, eyes, statue);
  const [, out] = aim(x, z, yaw, eyes, [bx, 0.3, bz]);
  const atIt = during(from.noticing + 0.1, from.noticing + 0.6, from.lifting + 0.3, from.lifting + 0.7, t); // prettier-ignore
  const atYou = during(from.lifting + 0.3, from.lifting + 0.7, p.breaks + 0.8, p.breaks + 1.2, t);
  // One look at what is on the shoe.
  const atShoe = during(p.breaks + 0.9, p.breaks + 1.3, p.breaks + 2, p.breaks + 2.5, t);
  // To the solo she nods, exactly on the beat and with no other sign of pleasure: with every
  // heel in its first half, twice as often in the second.
  const soloing = during(
    from.solo - 0.4,
    from.solo + 0.1,
    from.holding - 1.2,
    from.holding - 0.5,
    t,
  );
  const often = t < from.solo + 4 * BAR - BEAT / 2 ? 2 : 1;
  const bang = soloing * ((1 + cos((2 * PI * (t - from.solo)) / (often * BEAT))) / 2) ** 4;
  const nod = down * atIt + 0.05 * atYou + 0.75 * atShoe + 0.42 * bang;
  // Waiting, she shakes her head at it, slowly, between the clicks and the stamp.
  const waits = from.staying + BAR;
  const shakes = during(waits + 3 * BEAT, waits + 4 * BEAT, waits + 7 * BEAT, waits + 8 * BEAT, t);
  const twist = round * atIt + out * atYou + glance + 0.3 * shakes * sin((PI * (t - waits)) / BEAT); // prettier-ignore

  const lift = voice.open * (voice.height - 0.4);
  const turn: V3 = [
    0.38 * bowed - 0.03 * singing - 0.06 * stomping,
    yaw - 0.13 * stride,
    0.02 * sway - 0.05 * stomping,
  ];

  // The microphone's stand is carried, brought to her lips to sing, put down by the hall, let
  // go for the bow, taken again, and goes under last of all.
  const lips = during(from.singing - 0.9, from.singing - 0.1, from.serenade - 1.85, from.serenade - 0.95, t); // prettier-ignore
  const planted = during(from.serenade - 1.85, from.serenade - 0.95, from.homeward - 0.6, from.homeward + 0.2, t); // prettier-ignore
  const letGo = during(from.bowing + 0.1, from.bowing + 0.8, p.low + 1.1, p.low + 1.9, t);
  const up = 1 - during(from.rising + 1.1, from.looking - 0.1, from.sinking + 0.2, from.sinking + 1.2, t); // prettier-ignore
  const carry = mixHand(mixHand(CARRY, ALOFT, up), TO_LIPS, lips);
  const carried = fist(carry);
  const inHand = spin(carried, turn[1]);
  const [hx, hz] = toStage(...p.hall.at);
  const put = spin(PLANTED, p.hall.heading);
  const stand: V3 = mix3(
    [hips[0] + inHand[0], hips[1] + inHand[1] - GRIP, hips[2] + inHand[2]],
    [hx + put[0], 0, hz + put[2]],
    planted,
  );
  const grip = spin([stand[0] - hips[0], stand[1] + GRIP - hips[1], stand[2] - hips[2]], -turn[1]);
  const holdL: Hand = {
    ...carry,
    at: [
      carry.at[0] + grip[0] - carried[0],
      carry.at[1] + grip[1] - carried[1],
      carry.at[2] + grip[2] - carried[2],
    ],
  };
  const handL = mixHand(holdL, FOLD_L, letGo);

  const walk: Hand = {
    ...HANG,
    at: [HANG.at[0] - 0.012, HANG.at[1] + 0.03 * abs(stride), HANG.at[2] + 0.15 * stride],
  };
  const sung = mixHand(SWEEP, HIGH, max(held, 0.55 * max(0, lift)));
  const swept: Hand = {
    ...sung,
    at: [sung.at[0], sung.at[1] + 0.012 * sway + 0.004 * quiver, sung.at[2] + 0.02 * sway],
  };
  const hip = during(from.regarding - 0.6, from.regarding + 0.1, from.lifting, from.lifting + 0.5, t) + // prettier-ignore
    during(from.solo - 0.3, from.solo + 0.5, from.holding - 1.3, from.holding - 0.7, t) + // prettier-ignore
    during(from.staying + 0.4, from.staying + 1.2, from.mending - 0.9, from.mending - 0.3, t); // prettier-ignore
  const handR = mixHand(
    mixHand(mixHand(mixHand(walk, ON_HIP, hip), BALANCE, stomping), swept, singing),
    FOLD_R,
    bowed,
  );

  // Between two blinks, a long time. She does not blink when it breaks.
  const blink = t % 5.3 < 0.16 && stomping < 0.5 ? 0.1 : 1;
  const shut = max(bowed, during(from.holding + 1.2, from.holding + 1.8, from.staying - 0.5, from.staying, t)); // prettier-ignore

  return {
    phase,
    stand,
    pose: {
      hips,
      turn,
      chest: [
        0.62 * bowed - 0.05 * singing - 0.1 * held - 0.03 * max(0, lift) + 0.12 * nod - 0.05 * stomping, // prettier-ignore
        0.22 * stride + 0.06 * singing + 0.3 * twist,
        -0.03 * sway,
      ],
      neck: [0.14 * bowed - 0.05 * held + 0.32 * nod, 0.06 * singing + 0.26 * twist, 0],
      head: [
        0.2 * bowed - 0.16 * held - 0.1 * lift * singing + 0.012 * quiver + 0.03 + 0.5 * nod,
        0.08 * singing + 0.44 * twist,
        0.03 * sway + 0.04 * singing - 0.03 * looking + 0.05 * atIt,
      ],
      bun: [
        0.05 * sin(t * 2.1) + 0.08 * stride - 0.12 * bowed + 1.6 * jolt - 0.16 * bang,
        0,
        0.05 * sin(t * 1.7) + 0.05 * sway,
      ],
      footL,
      footR,
      handL,
      handR,
      mouth: max(voice.open, held * (0.94 + 0.06 * quiver)),
      eyes: min(blink, 1 - shut) * (1 - 0.35 * voice.open * voice.height),
    },
  };
}

/**
 * While the build is still failing she waits, and nobody plays or sings: from the end of one
 * round of tapping (`until`) back to the start of the next (`again`), her pose the same at both.
 */
export const waiting = (p: Pick<Programme, "from">) => ({
  // Half a second before the first click, with both heels down.
  again: p.from.staying + BAR - BEAT,
  until: p.from.mending - BEAT,
});

/** The moment that says it all, for a still picture: she looks at you, the heel over it. */
export const pictureOf = (p: Programme) => p.breaks - 0.35;

/** Her long note, for a still picture: her mouth is open and her hand is up. */
export const noteOf = (from: Programme["from"]) => from.holding + 1.5;

/**
 * The evening in a few still pictures, for those who asked for less motion: the moments worth
 * one, in order, up to where this evening ends.
 */
export const stillsOf = ({ from, breaks, low, mends }: Programme, until: number): number[] =>
  [
    from.looking + 1.2,
    from.regarding + 0.7,
    breaks - 0.35,
    breaks + 0.6,
    from.marching + 4 * BEAT,
    from.serenade + 2 * BEAT,
    noteOf(from),
    low,
    mends + 5.6,
  ].filter((t) => t < until);

/** How long the way through the streets is, in city metres. */
export const marchOf = (p: Programme) => lengthOf(p.there);
