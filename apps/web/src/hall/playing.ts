/**
 * How the players move to the music. The performance (sound/performance.ts) takes the stage,
 * and each frame everyone on it asks what they should be doing at that moment of the sound.
 * Everything is worked out from the score and the time alone, so a dropped frame never puts
 * the players out of step with the sound (PLAN 4.8).
 */
import { secondsPerTick } from "@orchestration-city/player";
import { BEAT, type Note, type Score } from "@orchestration-city/schema";
import { type Beater, BEATERS } from "../city/instruments.ts";

/** One movement: a bow stroke, a pluck or a hand's fall. */
export interface Stroke {
  from: number;
  to: number;
  velocity: number;
}

export interface Move {
  /** -1 to 1: the bow's place on the string, or a hand on it or away from it. */
  bow: number;
  /** Radians the player leans. */
  sway: number;
}

/** A player of the score by index, someone who plays the beat, or the conductor. */
type Role = number | Beater | "conductor";

/** What the stage needs from a performance. */
interface Heard {
  score: Score;
  /** Seconds into the score of what is heard now. */
  time: () => number;
  state: { kind: string };
}

/** What is being played, if anything, and how far the players have taken it up, 0 to 1. */
const stage = {
  heard: null as Heard | null,
  strokes: new Map<Role, Stroke[]>(),
  taken: 0,
  at: 0,
};

export function takeStage(heard: Heard) {
  stage.heard = heard;
  stage.strokes = new Map<Role, Stroke[]>(strokesOf(heard.score).entries());
  for (const who of BEATERS) stage.strokes.set(who, beatOf(heard.score, who));
}

export function leaveStage() {
  stage.heard = null;
  stage.strokes = new Map();
  stage.taken = 0;
}

/** Bows come up, and down again at the end, over about half a second; once a frame. */
function settle(t: number) {
  const dt = Math.min(0.1, Math.max(0, t - stage.at));
  if (dt === 0) return;
  stage.at = t;
  const kind = stage.heard?.state.kind;
  // Paused, everyone holds still where they are, as when a conductor stops them.
  const to = kind === "playing" || (kind === "paused" && stage.taken > 0) ? 1 : 0;
  stage.taken += (to - stage.taken) * (1 - Math.exp(-dt * 6));
}

/** Every player's movements in order. */
export const strokesOf = (score: Score): Stroke[][] =>
  score.players.map((_, player) =>
    movements(
      score,
      score.notes.filter((n) => n.player === player),
    ),
  );

/** What each beat player strikes. The low drum is felt, not seen: it goes with the congas. */
const STRIKES: Record<Beater, readonly number[]> = {
  shaker: [BEAT.shaker],
  congas: [BEAT.drum, BEAT.mutedConga, BEAT.highConga, BEAT.lowConga],
  claves: [BEAT.claves],
};
/** The movements of one of those who play the beat; none when the piece has no beat. */
export const beatOf = (score: Score, who: Beater): Stroke[] =>
  movements(
    score,
    score.notes.filter(
      (n) => score.players[n.player]?.kind === "beat" && STRIKES[who].includes(n.pitch),
    ),
  );

/** Notes that start together are one movement. */
function movements(score: Score, notes: readonly Note[]): Stroke[] {
  const tick = secondsPerTick(score);
  const out: Stroke[] = [];
  for (const n of notes) {
    const from = n.start * tick;
    const to = (n.start + n.length) * tick;
    const last = out.at(-1);
    if (last && last.from === from) {
      last.to = Math.max(last.to, to);
      last.velocity = Math.max(last.velocity, n.velocity);
    } else out.push({ from, to, velocity: n.velocity });
  }
  return out;
}

/** The last movement begun by a time, as an index; -1 before the first. */
export function strokeAt(strokes: readonly Stroke[], time: number): number {
  let [low, high] = [0, strokes.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((strokes[mid]?.from ?? 0) <= time) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** How long before a note a hand starts to fall, or the bow gets into place. */
const READY = 0.16;

/**
 * Where a player's bow is, or hands that take turns. Strokes go one way and then the other:
 * each note's movement ends where the next one starts, so there is never a jump. Struck
 * and plucked, a hand lands at the moment the note sounds.
 */
export function bowAt(strokes: readonly Stroke[], time: number, struck: boolean): number {
  const k = strokeAt(strokes, time);
  const way = (i: number) => (i % 2 === 0 ? 1 : -1);
  const now = strokes[k];
  const next = strokes[k + 1];
  if (struck) {
    const here = k < 0 ? 0 : way(k);
    if (!next) return here * (1 - ease(clamp((time - (now?.from ?? 0) - 0.3) / 0.6)));
    const start = Math.max(next.from - READY, now?.from ?? -Infinity);
    return here + (way(k + 1) - here) * ease(clamp((time - start) / (next.from - start || 1)));
  }
  if (!now) return 0.9 * ease(clamp(1 + (time - (next?.from ?? Infinity)) / 0.6));
  const reach = 0.5 + 0.5 * clamp((now.to - now.from) / 0.7);
  return way(k) * reach * (1 - 2 * ease(clamp((time - now.from) / (now.to - now.from))));
}

/** How long a hand takes to spring away from what it struck. */
const AWAY = 0.14;

/** One hand that strikes every note: -1 as it sounds, and up to 1, well away, in between. */
export function tapAt(strokes: readonly Stroke[], time: number): number {
  const k = strokeAt(strokes, time);
  const since = time - (strokes[k]?.from ?? -Infinity);
  const until = (strokes[k + 1]?.from ?? Infinity) - time;
  return 2 * ease(clamp(Math.min(since / AWAY, until / READY))) - 1;
}

/** How strongly a player plays at a time, 0 to 1, easing out as they stop. */
export function energyAt(strokes: readonly Stroke[], time: number): number {
  const s = strokes[strokeAt(strokes, time)];
  return s ? (s.velocity / 110) * (1 - ease(clamp((time - s.to) / 0.8))) : 0;
}

/** The conductor's hands: down on the bar's first beat, smaller on the others. */
export function beatAt(score: Pick<Score, "bpm" | "barTicks" | "piece">, time: number): number {
  // Barcarolles sway in two, waltzes go in three, everything else in four.
  const beatTicks = score.piece === "barcarolle" ? 6 : 4;
  const beat = time / (beatTicks * secondsPerTick(score));
  const first = Math.floor(beat) % (score.barTicks / beatTicks) === 0;
  return Math.cos(2 * Math.PI * (beat % 1)) * (first ? -1 : -0.55);
}

/** What someone on stage is doing now; `k` tells neighbours apart, `t` is the city's clock. */
export function moves(who: Role, k: number, t: number): Move {
  settle(t);
  const rest =
    who === "conductor"
      ? { bow: 0.5 * Math.sin(t * 0.8), sway: 0 }
      : { bow: 0.12 * Math.sin(t * 0.9 + k), sway: 0.015 * Math.sin(t * 0.6 + k) };
  const { heard, taken } = stage;
  if (!heard || taken < 0.001) return rest;
  const now = played(who, k, heard.time(), heard.score);
  return {
    bow: rest.bow + (now.bow - rest.bow) * taken,
    sway: rest.sway + (now.sway - rest.sway) * taken,
  };
}

function played(who: Role, k: number, time: number, score: Score): Move {
  if (who === "conductor") return { bow: beatAt(score, time), sway: 0.03 * Math.sin(time * 1.3) };
  const strokes = stage.strokes.get(who) ?? [];
  const energy = energyAt(strokes, time);
  // Neighbours are never quite together, by a few hundredths of a second.
  const own = time - 0.018 * ((k * 7) % 3);
  const bar = (score.barTicks * secondsPerTick(score)) / Math.PI;
  const sway = (0.012 + 0.05 * energy) * Math.sin(time / bar + k * 0.4);
  const player = typeof who === "number" ? score.players[who] : undefined;
  const plays = player && player.kind !== "beat" ? player.instrument : who;
  if (plays === "pizzicato" || plays === "claves") return { bow: tapAt(strokes, own), sway };
  const struck = plays === "harp" || plays === "congas" || plays === "shaker";
  return { bow: bowAt(strokes, own, struck), sway };
}
