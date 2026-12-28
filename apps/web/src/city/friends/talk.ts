/**
 * How people in the street talk (docs/friends.md): somebody says one thing, the visitor has up
 * to three answers, and each answer leads to the next thing said or ends the talk. A talk is
 * plain data, so every line can be read, checked and tested without the city.
 */
import type { VisitorLook } from "../visitorFigure.ts";

export type Who = "theo" | "colette" | "margot";

/** What a walk begins with. */
export type First = "gallery" | "halls";

/** What an answer does besides being said. */
export type Deed =
  /**
   * They lead the way to the next place of the walk, or take them there at once. A walk that
   * begins with this goes to the Conservatoire first, or to the halls and there at the end.
   */
  | { kind: "lead" | "straight-there"; first?: First }
  /** The walk is over for now. */
  | { kind: "stop" }
  /** Into the hall they stand in front of, or into the one named. */
  | { kind: "enter"; lot?: string }
  /** To somebody else who can tell them more. */
  | { kind: "meet"; who: Who }
  /** He tells something else, which he will not tell again soon. */
  | { kind: "chat"; id: string }
  /** They say whether this is their city. */
  | { kind: "claim"; as: "mayor" | "guest" }
  /** She walks with them to the fountain. */
  | { kind: "stroll" }
  /** She remembers what they said about somebody with the same nose. */
  | { kind: "tell"; said: Said };

/** What somebody said about the other look: nothing, that they are family, or a line back. */
export type Said = "ignored" | "sibling" | "flirted";

export interface Answer {
  say: string;
  /** What is said next. Without it the talk is over. */
  to?: string;
  does?: Deed;
}

export interface Beat {
  says: string;
  answers: readonly Answer[];
  /** What it means to walk away from this instead of answering. */
  ifLeft?: Deed;
}

export interface Talk {
  start: string;
  beats: Readonly<Record<string, Beat>>;
}

/** The longest line, so that it can be read at a glance and fits a phone. */
export const LONGEST_LINE = 190;
export const LONGEST_ANSWER = 44;

/** What is wrong with a talk, if anything: answers that lead nowhere, lines nobody can reach. */
export function faults(talk: Talk): string[] {
  const out: string[] = [];
  const met = new Set<string>();
  const visit = (id: string, from: string) => {
    const beat = talk.beats[id];
    if (!beat) return void out.push(`${from} leads to ${id}, which is not there`);
    if (met.has(id)) return;
    met.add(id);
    if (beat.answers.length < 1 || beat.answers.length > 3) out.push(`${id}: 1 to 3 answers`);
    if (beat.says.length > LONGEST_LINE) out.push(`${id} is too long: ${String(beat.says.length)}`);
    for (const a of beat.answers) {
      if (a.say.length > LONGEST_ANSWER) out.push(`${id}: "${a.say}" is too long`);
      if (a.to) visit(a.to, id);
    }
  };
  visit(talk.start, "the start");
  for (const id of Object.keys(talk.beats)) if (!met.has(id)) out.push(`nobody gets to ${id}`);
  return out;
}

/** The other one. */
export const otherLook = (look: VisitorLook): VisitorLook => (look === "girl" ? "boy" : "girl");
