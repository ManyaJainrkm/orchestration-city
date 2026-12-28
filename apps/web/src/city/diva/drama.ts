/**
 * The evening that is on, if one is: the one clock that La Diva, her memorial, the storm, the
 * crowd, the sound and the words on the screen all read. Held outside React because it moves
 * every frame. Only the player in Diva.tsx moves it on; pausing and stepping (the developer's
 * replay) change nothing but this.
 */
import type { Incident } from "@orchestration-city/schema";
import type { shotsOf } from "./camera.ts";
import { type Programme, waiting } from "./show.ts";
import { CALM, type Storm, stormAt } from "./storm.ts";

/** How an evening is shown, and whether it is the real thing. */
export type Mode =
  | "arrival"
  | "stay"
  | "recovery"
  /** Something that once happened, played again from the record. */
  | "flashback"
  /** The developer's: a real incident or a made-up one, never recorded. */
  | "replay";

export interface Evening {
  incident: Incident;
  mode: Mode;
  /** Made up for testing: nothing like it ever happened. */
  synthetic: boolean;
}

export const drama: {
  on: Evening | null;
  p: Programme | null;
  t: number;
  /** Seconds she has been waiting at the hall, with nothing left to sing. */
  settled: number;
  paused: boolean;
  storm: Storm;
  /** The film of it, and whether the visitor is watching that instead of walking. */
  shots: ReturnType<typeof shotsOf>;
  watching: boolean;
  /** When the visitor last moved or looked round, in milliseconds since the page opened. */
  steered: number;
  /** Where her soles are in the city, in metres, for whoever has to get out of their way. */
  soles: readonly (readonly [x: number, y: number, z: number])[];
} = {
  on: null,
  p: null,
  t: 0,
  settled: 0,
  paused: false,
  storm: CALM,
  shots: [],
  watching: false,
  steered: 0,
  soles: [],
};

/** Whether she stays at the hall until the build is fixed, instead of going home. */
export const stays = (mode: Mode) => mode === "arrival" || mode === "stay";

/** Where an evening begins in its programme. */
export const beginsAt = (mode: Mode, p: Programme) =>
  mode === "stay" ? waiting(p).again : mode === "recovery" ? p.from.mending - 1 : 0;

/**
 * Where it ends. A failure that nobody has fixed has no recovery to show, so a flashback to it
 * stops while she is still waiting. A developer's replay goes through all of it.
 */
export const endsAt = ({ mode, incident }: Evening, p: Programme) =>
  mode !== "recovery" && mode !== "replay" && incident.resolvedAt === null
    ? waiting(p).until
    : p.lasts;

/** Whoever has not touched anything for this long is only looking, in milliseconds. */
export const LOOKING_ON = 4000;

/**
 * Starts an evening, or with null puts the city back as it was. `idle` is for how long the
 * visitor has let the city be.
 */
export function begin(
  on: Evening | null,
  p: Programme | null,
  shots: typeof drama.shots = [],
  idle = 0,
) {
  drama.on = on;
  drama.p = p;
  drama.shots = shots;
  // Asked for, it is watched. What comes by itself never takes the eyes of somebody who is
  // walking about: it is shown only to those who are looking on, and any key ends that.
  drama.watching =
    on?.mode === "flashback" ||
    on?.mode === "replay" ||
    (on?.mode === "arrival" && idle >= LOOKING_ON);
  drama.t = on && p ? beginsAt(on.mode, p) : 0;
  drama.settled = on?.mode === "stay" ? 60 : 0;
  drama.paused = false;
  drama.soles = [];
  drama.storm = on && p ? stormAt(p, drama.t, drama.settled) : CALM;
}

/**
 * She has come and sung it, once: from now on she is simply here, and silent, until the build
 * is fixed. Whoever was shown her coming has their own eyes back after a round of waiting.
 */
export function settle(): Evening | null {
  const { on, p } = drama;
  if (on?.mode !== "arrival" || !p) return null;
  const { again, until } = waiting(p);
  if (drama.settled < until - again) return null;
  drama.watching = false;
  return (drama.on = { ...on, mode: "stay" });
}

/** Moves the evening on; true once, when it is over. */
export function advance(dt: number): boolean {
  const { on, p } = drama;
  if (!on || !p) return false;
  const by = drama.paused ? 0 : dt;
  drama.t += by;
  if (stays(on.mode)) {
    // Only her waiting goes round. What she sings she sings once.
    const { again, until } = waiting(p);
    if (drama.t >= again) drama.settled += by;
    if (drama.t >= until) drama.t = again + (drama.t - until);
  } else drama.t = Math.min(drama.t, endsAt(on, p));
  drama.storm = stormAt(p, drama.t, drama.settled);
  return !stays(on.mode) && !drama.paused && drama.t >= endsAt(on, p);
}
