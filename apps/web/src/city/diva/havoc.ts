/**
 * What La Diva does to the street furniture on her way (docs/la-diva.md). She means none of it.
 * Her shins take trees with them, kiosks and stalls are under the shoe before she has seen
 * them, chairs and bicycles fly, lamps lean, and every tree she passes shakes. When the build
 * is fixed it all gets up again behind her. Worked out once from her footfalls, then a function
 * of time like everything else about the evening. Pure.
 */
import { Matrix4, Quaternion, Vector3 } from "three";
import type { V3 } from "../figureKit.ts";
import type { Thing } from "../kit.tsx";
import { distanceToCanal, CANAL_HALF_WIDTH, type Solid } from "../layout.ts";
import { ease, type Side } from "./figure.ts";
import { type Footfall, gap } from "./march.ts";
import { toCity, toStage, type XZ } from "./stage.ts";

const { sin, cos, min, max, hypot, abs, PI, exp } = Math;

export interface Hit {
  /** Which thing, by its place in the city's list. */
  i: number;
  at: number;
  /** Knocked over, flattened, sent flying, left leaning, or only shaken. */
  how: "topple" | "crush" | "fling" | "lean" | "shake";
  /** Which way, in the city. */
  dir: XZ;
  /** How far it flies, in metres. */
  far: number;
  /** When it stands up again. */
  back: number;
}

/** A foot on its way through the city: from one place on the ground to the next. */
export interface Tread {
  side: Side;
  lift: number;
  land: number;
  from: XZ;
  to: XZ;
  yaw: number;
}

const chance = (i: number, k: number) => {
  const v = sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** How much she would rather step on it than beside it. */
const TEMPTING: Record<Thing["kind"], number> = {
  kiosk: 5,
  column: 4.5,
  tree: 5.5,
  stall: 4,
  lamp: 3,
  bench: 2.4,
  small: 1.6,
};

/**
 * Moves her footfalls onto whatever stands just beside her way: the foot on that side goes out
 * for it, never into a building or the water. A tree is not trodden on: the foot goes past it,
 * so that the shin takes it along.
 */
export function tempted(
  feet: readonly Footfall[],
  things: readonly Thing[],
  solids: readonly Solid[],
): Footfall[] {
  // prettier-ignore
  const used = new Set<number>();
  return feet.map((f, n) => {
    // The last two put her where she stands by the hall.
    if (f.at[1] < 0 || n >= feet.length - 2) return f;
    const [x, z] = toCity(f.at[0], f.at[2]);
    const [dx, dz] = [sin(f.yaw), cos(f.yaw)];
    const out = f.side === "L" ? 1 : -1;
    const [sx, sz] = [cos(f.yaw) * out, -sin(f.yaw) * out];
    let best = 0;
    let to: XZ | null = null;
    let which = -1;
    things.forEach((t, i) => {
      if (used.has(i) || abs(t.x - x) > 6 || abs(t.z - z) > 6) return;
      const past = t.kind === "tree" ? 1.6 : 0;
      const qx = t.x + dx * past - x;
      const qz = t.z + dz * past - z;
      const along = qx * dx + qz * dz;
      const aside = qx * sx + qz * sz;
      if (along < -2.4 || along > 2.6 || aside < -1 || aside > (t.kind === "tree" ? 4.2 : 3))
        return;
      const worth = TEMPTING[t.kind] - hypot(along, aside) * 0.6;
      if (worth <= best) return;
      const spot: XZ = [x + qx, z + qz];
      if (solids.some((s) => gap(s, ...spot) < 1.7)) return;
      if (distanceToCanal(...spot) < CANAL_HALF_WIDTH + 1.6) return;
      [best, to, which] = [worth, spot, i];
    });
    if (!to) return f;
    used.add(which);
    const [ax, az] = toStage(...(to as XZ));
    return { ...f, at: [ax, f.at[1], az] };
  });
}

/**
 * Her way through the streets, a little out of it: by one or two of the largest things that
 * stand near it, if that is hardly any further. `way` finds a walk between two places.
 */
export function strolling(
  from: XZ,
  to: XZ,
  things: readonly Thing[],
  way: (a: XZ, b: XZ) => XZ[],
): XZ[] {
  const lengthOf = (path: readonly XZ[]) =>
    path.slice(1).reduce((n, b, i) => n + hypot(b[0] - (path[i]?.[0] ?? 0), b[1] - (path[i]?.[1] ?? 0)), 0); // prettier-ignore
  let path = way(from, to);
  const straight = lengthOf(path);
  const large = things.filter((t) => ["tree", "kiosk", "column", "stall"].includes(t.kind));
  const met: Thing[] = [];
  for (let n = 0; n < 2; n++) {
    let best: { path: XZ[]; thing: Thing; score: number } | null = null;
    // Nearest first, and only a few: every try is a walk to be found.
    const by = large
      .filter((t) => !met.includes(t) && hypot(t.x - to[0], t.z - to[1]) > 9)
      .filter((t) => hypot(t.x - from[0], t.z - from[1]) > 7)
      .filter((t) => met.every((m) => hypot(t.x - m.x, t.z - m.z) > 14))
      .map((t) => ({ t, d: hypot(t.x - from[0], t.z - from[1]) + hypot(t.x - to[0], t.z - to[1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
    for (const { t } of by) {
      const stops = [...met, t].sort(
        (a, b) => hypot(a.x - from[0], a.z - from[1]) - hypot(b.x - from[0], b.z - from[1]),
      );
      const legs = [from, ...stops.map((s): XZ => [s.x, s.z]), to];
      const whole = legs.slice(1).flatMap((b, i) => way(legs[i] as XZ, b).slice(i > 0 ? 1 : 0));
      const longer = lengthOf(whole) - straight;
      if (longer > max(9, straight * 0.28)) continue;
      const score = longer - TEMPTING[t.kind];
      if (!best || score < best.score) best = { path: whole, thing: t, score };
    }
    if (!best) break;
    path = best.path;
    met.push(best.thing);
  }
  return path;
}

/** How far a point is from a line between two others, and how far along it that is. */
function near([ax, az]: XZ, [bx, bz]: XZ, x: number, z: number): [off: number, along: number] {
  const [dx, dz] = [bx - ax, bz - az];
  const long = dx * dx + dz * dz;
  const u = long > 0 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / long)) : 0;
  return [hypot(ax + dx * u - x, az + dz * u - z), u];
}

/** Half the width of her shoe and of her shin, in city metres. */
const SHOE = 0.75;
const SHIN = 0.9;
/** How near a trunk her legs can pass without taking the crown with them. */
const CANOPY = 2.6;
/** How far from a footfall lamps lean and trees shake. */
const JOLT = 5;
const SHAKES = 8;

/** The way something falls: as it was kicked, but not onto a building if there is a choice. */
function clearWay(t: Thing, [dx, dz]: XZ, side: number, far: number, solids: readonly Solid[]): XZ {
  const was = Math.atan2(dx, dz);
  for (const turn of [0.5, 0.15, 0.9, -0.3, 1.3, -0.8, 1.8, -1.3, 2.4, PI]) {
    const a = was + turn * side;
    const way: XZ = [sin(a), cos(a)];
    const free = [0.35, 0.7, 1].every((k) =>
      solids.every((s) => gap(s, t.x + way[0] * far * k, t.z + way[1] * far * k) > 0.6),
    );
    if (free) return way;
  }
  return [dx, dz];
}

/** Everything her feet do to the things in the streets, in order. */
export function wreckage(
  treads: readonly Tread[],
  stomp: { at: number; x: number; z: number },
  things: readonly Thing[],
  solids: readonly Solid[],
): Hit[] {
  const hits: Hit[] = [];
  const down = new Set<number>();
  const leaning = new Set<number>();
  const base = { far: 0, back: Infinity };
  /** Things round a point jump or lean when the ground does. */
  const jolt = (x: number, z: number, at: number, hard: number) =>
    things.forEach((t, i) => {
      const [dx, dz] = [t.x - x, t.z - z];
      const d = hypot(dx, dz);
      if (down.has(i) || d > SHAKES * hard) return;
      const dir: XZ = [dx / (d || 1), dz / (d || 1)];
      if (t.kind === "lamp" && d < JOLT * hard && !leaning.has(i)) {
        leaning.add(i);
        hits.push({ ...base, i, at: at + d * 0.02, how: "lean", dir });
      } else if (!leaning.has(i) && t.kind !== "kiosk")
        hits.push({ ...base, i, at: at + d * 0.02, how: "shake", dir });
    });
  for (const s of treads) {
    const [ax, az] = s.from;
    const [bx, bz] = s.to;
    const long = hypot(bx - ax, bz - az);
    const d: XZ = long > 0.4 ? [(bx - ax) / long, (bz - az) / long] : [sin(s.yaw), cos(s.yaw)];
    const [hx, hz] = [sin(s.yaw), cos(s.yaw)];
    things.forEach((t, i) => {
      if (down.has(i) || abs(t.x - bx) > 14 || abs(t.z - bz) > 14) return;
      const [under] = near(
        [bx - hx * 1.5, bz - hz * 1.5],
        [bx + hx * 1.9, bz + hz * 1.9],
        t.x,
        t.z,
      );
      const [off, along] = near(s.from, s.to, t.x, t.z);
      // Which side of her way it is on, so that it falls out of it.
      const side = (t.x - ax) * d[1] - (t.z - az) * d[0] >= 0 ? 1 : -1;
      const light = t.kind === "small" || t.kind === "bench";
      if (t.kind !== "tree" && under < SHOE + t.r * 0.7) {
        down.add(i);
        hits.push({ ...base, i, at: s.land, how: "crush", dir: d });
      } else if (
        off < SHIN + (t.kind === "tree" ? CANOPY : t.r) &&
        (t.h > 1.3 || along < 0.25 || along > 0.75)
      ) {
        // prettier-ignore
        down.add(i);
        const far = light ? 6 + 5 * chance(i, 1) : t.h * 0.9;
        const at = min(s.land - 0.04, s.lift + (s.land - s.lift) * (0.15 + 0.8 * along));
        hits.push({ i, at, how: light ? "fling" : "topple", dir: clearWay(t, d, side, far, solids), far, back: Infinity }); // prettier-ignore
      }
    });
    jolt(bx, bz, s.land, 1);
  }
  jolt(stomp.x, stomp.z, stomp.at, 2.2);
  return hits.sort((a, b) => a.at - b.at);
}

/**
 * When each thing gets up again: from the hall back towards the water between two times, but
 * never under her shoe on her way home.
 */
export function repaired(
  hits: readonly Hit[],
  things: readonly Thing[],
  [hx, hz]: XZ,
  home: readonly Tread[],
  from: number,
  until: number,
) {
  // prettier-ignore
  const far = (i: number) => hypot((things[i]?.x ?? 0) - hx, (things[i]?.z ?? 0) - hz);
  const most = hits.reduce((m, h) => max(m, far(h.i)), 1);
  for (const h of hits) {
    const t = things[h.i];
    if (!t) continue;
    let back = from + (until - from) * (far(h.i) / most);
    for (const s of home) {
      const [off] = near(s.from, s.to, t.x, t.z);
      if (off < 3.4 + t.r) back = max(back, s.land + 0.9);
    }
    h.back = back;
  }
}

/** How long a thing takes to get up, in seconds. */
export const RISES = 0.7;

const Y = new Vector3(0, 1, 0);
const work = {
  axis: new Vector3(),
  turn: new Quaternion(),
  there: new Matrix4(),
  back: new Matrix4(),
  shape: new Vector3(),
  at: new Vector3(),
  one: new Vector3(1, 1, 1),
};

/**
 * Where a thing is `t` seconds into the evening after being hit, as a matrix to put before
 * every one of its parts. False when it stands as it always did.
 */
export function lieOf(h: Hit, thing: Thing, t: number, out: Matrix4): boolean {
  const s = t - h.at;
  const up = (t - h.back) / RISES;
  if (s <= 0 || up >= 1) return false;
  // Up again a little too far, and back: 1 lying, 0 standing.
  const u = max(0, up);
  const lies = u <= 0 ? 1 : 1 - (1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2);
  let angle = 0;
  let squash = 0;
  let hop = 0;
  let slide = 0;
  // What it turns about: how far out along its fall, and how high.
  let edge = thing.r;
  let high = 0;
  if (h.how === "shake") {
    const heavy = thing.kind === "tree" || thing.kind === "column";
    if (s > 1.4) return false;
    if (heavy) angle = 0.09 * sin(s * 15) * exp(-s * 2.6);
    else hop = max(0, sin(s * 9)) * 0.45 * exp(-s * 3);
    if (heavy) edge = 0;
  } else if (h.how === "lean") {
    const rest = 0.16 + 0.2 * chance(h.i, 3);
    angle = rest * (1 - exp(-s * 7) * cos(s * 13));
    edge = 0;
  } else if (h.how === "crush") {
    squash = ease(0, 0.1, s);
  } else if (h.how === "topple") {
    const takes = thing.kind === "tree" ? 0.85 : 0.6;
    const rest = thing.kind === "tree" ? 1.32 : 1.5;
    const k = min(1, s / takes);
    const after = max(0, s - takes);
    angle = rest * (0.12 * min(1, s / 0.1) + 0.88 * k ** 2.4) - 0.12 * abs(sin(after * 9)) * exp(-after * 4.5); // prettier-ignore
    slide = (thing.kind === "tree" ? 0.7 : 1.6) * ease(0, takes, s);
  } else {
    const takes = 0.95;
    const k = min(1, s / takes);
    const after = max(0, s - takes);
    angle = (2 + (chance(h.i, 5) > 0.5 ? 1 : 0) * 2 + 0.5) * PI * k;
    slide = h.far * k + 0.8 * (1 - exp(-after * 4));
    high = thing.h / 2;
    hop =
      4 * (1.6 + 2 * chance(h.i, 6)) * k * (1 - k) + 0.3 * abs(sin(after * 10)) * exp(-after * 5);
    // On its side in the end, as wide as it is.
    hop += (thing.r - high) * ease(0.7, 1, k);
    edge = 0;
  }
  if (u > 0) hop = hop * lies + 0.5 * sin(PI * min(1, u)) ** 2;
  // Nobody needs to see it spin all the way back.
  if (u > 0 && h.how === "fling") angle = angle % PI;
  angle *= lies;
  slide *= lies;
  squash *= max(0, min(1, lies));

  const [dx, dz] = h.dir;
  work.axis.crossVectors(Y, work.at.set(dx, 0, dz)).normalize();
  work.turn.setFromAxisAngle(work.axis, angle);
  const px = thing.x + dx * edge;
  const pz = thing.z + dz * edge;
  work.at.set(px + dx * slide, high + hop, pz + dz * slide);
  work.shape.set(1 + 0.35 * squash, 1 - 0.9 * squash, 1 + 0.35 * squash);
  out.compose(work.at, work.turn, work.shape);
  out.multiply(work.back.makeTranslation(-px, -high, -pz));
  return true;
}

/** What each thing is doing at a moment: the last hit it has taken. */
export function latestHit(hits: readonly Hit[], t: number): Hit | null {
  let last: Hit | null = null;
  for (const h of hits) if (h.at < t) last = last && last.how === "lean" && h.how === "shake" ? last : h; // prettier-ignore
  return last;
}

/** Her soles in the city, for what they do there. */
export const treadsOf = (
  steps: readonly { side: Side; lift: number; land: number; to: { at: V3; yaw: number } }[],
  start: Record<Side, V3>,
): Tread[] => {
  const at = { ...start };
  return steps.flatMap(({ side, lift, land, to }) => {
    const from = at[side];
    at[side] = to.at;
    if (to.at[1] < 0) return [];
    return [{ side, lift, land, from: toCity(from[0], from[2]), to: toCity(to.at[0], to.at[2]), yaw: to.yaw }]; // prettier-ignore
  });
};

/** How one person runs from her: when, which way and how far, and when they come back. */
export interface Flight {
  at: number;
  way: XZ;
  far: number;
  back: number;
}

/** She is this near, in metres, when people run; the memorial breaking is heard further off. */
const TOO_NEAR = 17;
const HEARD = 34;
const RUN = 5.2;

/**
 * Whether and how somebody at a place runs: from the first of her footfalls that comes too
 * near, the way that is most open. `free` tells how far one can run a way, in metres.
 */
export function flightOf(
  [x, z]: XZ,
  treads: readonly Tread[],
  stomp: { at: number; x: number; z: number },
  ends: number,
  free: (way: XZ) => number,
  seed: number,
): Flight | null {
  const scare = [
    ...treads.map(({ land, to }) => ({ at: land - 1.1, x: to[0], z: to[1], r: TOO_NEAR })),
    { ...stomp, at: stomp.at + 0.15, r: HEARD },
  ]
    .filter((s) => hypot(s.x - x, s.z - z) < s.r)
    .sort((a, b) => a.at - b.at)[0];
  if (!scare) return null;
  const off = Math.atan2(x - scare.x, z - scare.z);
  let best: { way: XZ; far: number; score: number } | null = null;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const way: XZ = [sin(off + turn), cos(off + turn)];
    const far = min(26, free(way));
    const score = far - abs(turn) * 5;
    if (!best || score > best.score) best = { way, far, score };
  }
  if (!best || best.far < 2) return null;
  const { way, far } = best;
  return { at: scare.at + 0.4 * chance(seed, 8), way, far, back: ends + 2.5 * chance(seed, 9) };
}

/** Where somebody running is: metres from where they were, and whether they still run. */
export function fleeing(f: Flight, t: number): { off: number; runs: boolean; home: boolean } {
  if (t <= f.at) return { off: 0, runs: false, home: false };
  if (t < f.back) return { off: min(f.far, RUN * (t - f.at)), runs: RUN * (t - f.at) < f.far, home: false }; // prettier-ignore
  const off = max(0, f.far - 3 * (t - f.back));
  return { off, runs: off > 0, home: off > 0 };
}
