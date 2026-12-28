/**
 * The one concert that can be heard, inside its hall or through its open doors. Walking up to
 * a hall starts its music, faint and dull; walking in, the same performance opens up round
 * the visitor without starting again; walking out, it stays behind the doors.
 */
import type { Score } from "@orchestration-city/schema";
import { unlock } from "./mixer.ts";
import { Performance } from "./performance.ts";

/** Heard from this many metres in front of the gates, and let go of a little further away. */
export const EARSHOT = 17;
const GONE = 23;
/** The visitor stays this long near a hall before its music is fetched, in seconds. */
const LINGER = 0.5;
/** Leaving a hall for a page without a street, the music fades after this, in ms. */
const ALONE = 1500;

let now: { key: string; performance: Performance } | null = null;
let alone = 0;

/** What the street hears of a hall: how open its doors sound, and how loud, both 0 to 1. */
export function throughDoors(metres: number): { open: number; loud: number } {
  const near = Math.max(0, Math.min(1, 1 - metres / EARSHOT));
  return { open: 0.14 + 0.36 * near, loud: near === 0 ? 0 : 0.07 + 0.43 * near ** 1.5 };
}

/** One hall of one city: a visitor's city may play another version of the same repo. */
export const concertKey = (login: string | null, r: { owner: string; name: string }) =>
  `${login ?? ""}:${r.owner}/${r.name}`.toLowerCase();

/** The hall's own concert: the one already heard from the street, or a new one. */
export function enter(key: string, score: Score): Performance {
  window.clearTimeout(alone);
  if (now?.key !== key || now.performance.state.kind === "failed") {
    now?.performance.close();
    now = { key, performance: new Performance(score, unlock()) };
    now.performance.door(0, 0);
    void now.performance.begin();
  } else if (!now.performance.playing && now.performance.state.kind !== "loading")
    now.performance.play();
  now.performance.near(1);
  return now.performance;
}

/** The visitor goes out: the doors close on the music, and the street takes over. */
export function goOut() {
  if (!now) return;
  now.performance.feature(null);
  now.performance.door(0.2, 0.8);
  now.performance.near(0.4);
  window.clearTimeout(alone);
  alone = window.setTimeout(silence, ALONE);
}

export function silence() {
  window.clearTimeout(alone);
  now?.performance.close();
  now = null;
}

/** A hall in the street, with its music when it has some. */
export interface Door {
  key: string;
  /** Metres from the visitor to its gates. */
  metres: number;
  score: () => Promise<Score | null>;
}

/** What the street hears of the halls' music, asked every frame. */
export class Doors {
  #near = { key: "", for: 0 };
  readonly #asked = new Map<string, Score | null>();
  #closed = false;

  /** The nearest door, and the seconds since last time. Returns how loud the music is. */
  follow(door: Door | null, dt: number): number {
    window.clearTimeout(alone);
    if (now && (!door || now.key !== door.key || door.metres > GONE)) silence();
    if (!door || door.metres > EARSHOT) {
      this.#near = { key: "", for: 0 };
      now?.performance.near(0);
      return 0;
    }
    if (this.#near.key !== door.key) this.#near = { key: door.key, for: 0 };
    this.#near.for += dt;
    if (!now) {
      const score = this.#asked.get(door.key);
      if (score) this.#start(door.key, score);
      else if (score === undefined && this.#near.for > LINGER) {
        this.#asked.set(door.key, null);
        door.score().then(
          (found) => {
            if (found && found.notes.length > 0) this.#asked.set(door.key, found);
          },
          () => undefined,
        );
      }
      return 0;
    }
    const { open, loud } = throughDoors(door.metres);
    now.performance.door(open, 0.4);
    now.performance.near(loud);
    // Between two concerts the hall is still for a moment, then the piece begins again.
    if (now.performance.state.kind === "ended") now.performance.play();
    return now.performance.playing ? loud : 0;
  }

  #start(key: string, score: Score) {
    if (this.#closed) return;
    now = { key, performance: new Performance(score, unlock()) };
    now.performance.door(0.1, 0);
    now.performance.near(0);
    void now.performance.begin();
  }

  /** The street goes away: into a hall, which takes the music over, or to another page. */
  close() {
    this.#closed = true;
    window.clearTimeout(alone);
    alone = window.setTimeout(silence, ALONE * 5);
  }
}
