/**
 * What the visitor's friends remember of them: kept in this browser only, never sent anywhere.
 * Every change makes a new memory, so a talk can be worked out from one and tested.
 */
import type { VisitorLook } from "../visitorFigure.ts";
import { otherLook, type Said } from "./talk.ts";

export interface Memory {
  /** Whether they have agreed to be shown around, ever. */
  met: boolean;
  /** Stories he has told, by id: each is told once, and again when its repo has changed. */
  told: readonly string[];
  /** How often she has talked with each look. */
  seen: Readonly<Record<VisitorLook, number>>;
  /** What each look said of the other, until the other has heard about it. */
  said: Readonly<Record<VisitorLook, Said | null>>;
  /** Whether she has asked each look about the other. */
  asked: Readonly<Record<VisitorLook, boolean>>;
  /** Usernames whose city they said is theirs, and those they said they only visit. */
  mayorOf: readonly string[];
  guestOf: readonly string[];
  /** What Théo has said in passing (gossip.ts), the latest last; HELLO once he has said his name. */
  gossip: readonly string[];
}

export const HELLO = "hello";

export const STRANGERS: Memory = {
  met: false,
  told: [],
  seen: { girl: 0, boy: 0 },
  said: { girl: null, boy: null },
  asked: { girl: false, boy: false },
  mayorOf: [],
  guestOf: [],
  gossip: [],
};

/** How many stories are remembered: far more than any city has. */
const TOLD = 400;
/** And how many cities. */
const CITIES = 60;
/** And of what he said in passing. */
const GOSSIP = 100;

const SAID: readonly Said[] = ["ignored", "sibling", "flirted"];
const record = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

/** Reads a stored memory; anything that is not one is a stranger's. */
export function recall(text: string | null): Memory {
  let raw: Record<string, unknown>;
  try {
    raw = record(JSON.parse(text ?? "null"));
  } catch {
    return STRANGERS;
  }
  const [seen, said, asked] = [record(raw.seen), record(raw.said), record(raw.asked)];
  const times = (v: unknown) => (typeof v === "number" && v > 0 ? Math.min(Math.floor(v), 999) : 0);
  const texts = (v: unknown, most: number, long: number) =>
    Array.isArray(v)
      ? v.filter((t): t is string => typeof t === "string" && t.length < long).slice(-most)
      : [];
  const word = (v: unknown) => SAID.find((s) => s === v) ?? null;
  return {
    met: raw.met === true,
    told: texts(raw.told, TOLD, 400),
    seen: { girl: times(seen.girl), boy: times(seen.boy) },
    said: { girl: word(said.girl), boy: word(said.boy) },
    asked: { girl: asked.girl === true, boy: asked.boy === true },
    mayorOf: texts(raw.mayorOf, CITIES, 101),
    guestOf: texts(raw.guestOf, CITIES, 101),
    gossip: texts(raw.gossip, GOSSIP, 40),
  };
}

export const befriended = (m: Memory): Memory => ({ ...m, met: true });
export const heard = (m: Memory, story: string): Memory => ({
  ...m,
  told: [...m.told.filter((t) => t !== story), story].slice(-TOLD),
});

/** He has said this in passing. */
export const chatted = (m: Memory, id: string): Memory => ({
  ...m,
  gossip: [...m.gossip.filter((g) => g !== id), id].slice(-GOSSIP),
});

/** What they said they are in the city of this account; null if nobody has asked them. */
export function whose(m: Memory, login: string): "mayor" | "guest" | null {
  const who = login.toLowerCase();
  return m.mayorOf.includes(who) ? "mayor" : m.guestOf.includes(who) ? "guest" : null;
}

/** They say whether it is their city. */
export function claimed(m: Memory, login: string, as: "mayor" | "guest"): Memory {
  const who = login.toLowerCase();
  const not = (list: readonly string[]) => list.filter((l) => l !== who);
  const [mayorOf, guestOf] = [not(m.mayorOf), not(m.guestOf)];
  (as === "mayor" ? mayorOf : guestOf).push(who);
  return { ...m, mayorOf: mayorOf.slice(-CITIES), guestOf: guestOf.slice(-CITIES) };
}

/** She has begun to talk with somebody of this look, and has given them any message. */
export function talked(m: Memory, look: VisitorLook): Memory {
  return {
    ...m,
    seen: { ...m.seen, [look]: m.seen[look] + 1 },
    said: { ...m.said, [otherLook(look)]: null },
  };
}

/** What this look answered when she asked about the other. */
export const told = (m: Memory, look: VisitorLook, said: Said): Memory => ({
  ...m,
  asked: { ...m.asked, [look]: true },
  said: { ...m.said, [look]: said },
});

const KEY = "orchestration-city.friends";

export function load(): Memory {
  try {
    return recall(localStorage.getItem(KEY));
  } catch {
    return STRANGERS;
  }
}

export function save(m: Memory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // Private mode: they remember until the page closes.
  }
}
