/**
 * Why a repo sounds the way it does, in plain words, from its score alone. The rules are the
 * compiler's (docs/score-rules.md); every sentence here says one of them with this repo's
 * own numbers, so nothing is claimed that the music does not do.
 */
import { noteOf } from "@orchestration-city/compiler";
import {
  type EntryKind,
  type Instrument,
  type Mode,
  type Phrase,
  type Piece,
  type Score,
  splitSymbolId,
  type Tonic,
} from "@orchestration-city/schema";
import { plural } from "../lib.ts";
import { lettersKept } from "./notation.ts";

export const PIECE_NAME: Record<Piece, string> = {
  march: "March",
  waltz: "Waltz",
  barcarolle: "Barcarolle",
  invention: "Invention",
  etude: "Étude",
  nocturne: "Nocturne",
};

/** What the piece is, and why code that starts this way gets it. */
const PIECE_IS: Record<Piece, string> = {
  march: "four steps in a bar. It sets off and goes to the end, like a program you run",
  waltz: "three beats in a bar. A person and a screen take turns, like two dancers",
  barcarolle: "a boat song that rocks two and two. Requests come in to a service like waves",
  invention: "two voices sharing small ideas, like a library made for others to build with",
  etude: "a study piece. The only starting points found in this code are tests",
  nocturne: "slow night music. No starting point was found in this code",
};

const STARTS: Record<EntryKind, string> = {
  "ui-component": "screens",
  route: "web routes",
  "worker-handler": "worker handlers",
  "durable-object": "durable objects",
  script: "scripts you run",
  "cli-command": "commands you type",
  "package-entry": "a package others import",
  test: "tests",
};

/** The light beat that goes with each piece. */
const BEAT_IS: Record<Piece, string> = {
  march: "a soft drum on every step and a brush between",
  waltz: "a soft drum on one, and a brush on two and three",
  barcarolle: "a brush that rocks long and short, like an oar",
  invention: "a light bossa nova: shaker, soft drum and claves",
  etude: "a light bossa nova: shaker, soft drum and claves",
  nocturne: "a slow bossa nova: shaker, soft drum and claves",
};

/** How each mode sounds, from the brightest to the darkest. */
const MODE_IS: Record<Mode, string> = {
  lydian: "the brightest mode, a little dreamy",
  major: "bright and settled",
  mixolydian: "bright, with an open, folk-like edge",
  dorian: "dark, with some light in it",
  minor: "dark",
  phrygian: "the darkest and most tense mode",
};

const note = (letter: string) => "ABCDEFG"[noteOf(letter)] ?? "A";
/** Letters as the notes they are played as: "sage" is E A G E. */
export const spell = (letters: string): string => [...letters].map(note).join(" ");

export const keyName = (score: Pick<Score, "key">) => `${score.key.tonic} ${score.key.mode}`;

/** "Waltz in E minor" */
export const titleOf = (score: Pick<Score, "piece" | "key">) =>
  `${PIECE_NAME[score.piece]} in ${keyName(score)}`;

export interface Reason {
  /** What is heard: "A waltz". */
  heard: string;
  /** What in the code makes it so. */
  because: string;
}

export function reasons(score: Score): Reason[] {
  if (score.notes.length === 0) return [];
  const { facts, key, piece, bpm, layers } = score;
  const kept = lettersKept(score, 0);
  const melodies = score.phrases.filter((p) => p.role === "melody");
  const devices = (d: Phrase["devices"][number]) =>
    new Set(melodies.filter((p) => p.devices.includes(d)).map((p) => p.symbol)).size;
  const out: Reason[] = [
    {
      heard: PIECE_NAME[piece],
      because: `${upper(PIECE_IS[piece])}. ${
        facts.starts && facts.starts !== "test"
          ? `Most of what starts this code is ${STARTS[facts.starts]}.`
          : ""
      }`.trim(),
    },
    {
      heard: `Key: ${keyName(score)}`,
      because:
        `${key.tonic} is the first letter of the name, spelled in notes. ` +
        `${upper(key.mode)} is ${MODE_IS[key.mode]}: there are ${String(facts.decisions)} decisions ` +
        "(ifs, cases, ands and ors) in every hundred functions, and the more decisions, the darker the mode.",
    },
    {
      heard: `Speed: ${String(bpm)} beats a minute`,
      because: `Half the functions are ${plural(facts.typicalLines, "line")} or shorter. Short functions play faster.`,
    },
    {
      heard: `Opening tune: ${spell(score.phrases[0]?.letters ?? "")}`,
      because:
        `The name ${score.repo.name} spelled in notes. A to G are themselves, then the alphabet ` +
        "starts over (H is A, I is B), the way Ravel and Debussy spelled Haydn's name in 1909. " +
        (kept.kept === kept.all
          ? "Every letter kept its own note."
          : `${String(kept.kept)} of its ${String(kept.all)} letters kept their own notes; the ` +
            "others moved a little, so that the tune fits its chords."),
    },
    {
      heard: `Chords: ${key.tonic} and its neighbours`,
      because:
        "Each group of four bars asks a question and the next one answers it at home. The more " +
        "other functions the code calls, the further the chords travel in between.",
    },
  ];
  if (score.middle)
    out.push({
      heard: `Middle: up to ${fourthOver(key.tonic)}`,
      because:
        "Halfway, the key moves up a fourth and the music gets softer, as in the middle of a " +
        "march or a dance." +
        (score.middle.owners
          ? " Everyone's code plays in this piece. Others wrote most of it, so the middle is " +
            "kept for the code in my commits."
          : ""),
    });
  const parts = score.players.flatMap((p) => (p.kind === "section" ? [PART[p.instrument]] : []));
  out.push({
    heard: upper(listed(parts)),
    because:
      "Every folder has an instrument of its own. Web code asks for violins first, services and " +
      "compiled code for cellos, Python and Ruby for harps, tests for plucked violins. When a " +
      "larger folder has them already, it is the next free one.",
  });
  const special = SPECIAL.map(([d, one, many]) => [devices(d), one, many] as const);
  const heard = special.filter(([n]) => n > 0);
  if (heard.length > 0)
    out.push({
      heard: "Special turns",
      because: `${heard.map(([n, one, many]) => `${plural(n, "function")} ${n === 1 ? one : many}`).join("; ")}.`,
    });
  out.push({
    heard: `Fullness: ${FULLNESS[layers.fullness] ?? ""}`,
    because: "The more commits in the last 30 days, the more players hold notes behind the tune.",
  });
  const beat = score.players.some((p) => p.kind === "beat");
  out.push({
    heard: beat ? "A light beat" : "No beat",
    because: beat
      ? `There were commits in the last 30 days, so there is ${BEAT_IS[piece]}. ` +
        "It fills up with more of them."
      : "There were no commits in the last 30 days, so the strings and the harp play alone. " +
        "A light beat joins them with the next one.",
  });
  if (layers.ci === "failing")
    out.push({
      heard: "Still in tune",
      because:
        "The latest automatic checks on GitHub are failing. The orchestra plays right all the same: a failing repo is La Diva's business.",
    });
  return out;
}

/** What a function's shape does to the music, for one function and for several. */
const SPECIAL: readonly (readonly [Phrase["devices"][number], one: string, many: string])[] = [
  [
    "canon",
    "calls itself, so another section follows with the same tune, a canon",
    "call themselves, so another section follows with the same tune, a canon",
  ],
  [
    "trade",
    "calls in a circle with others, so two sections trade bars",
    "call each other in circles, so two sections trade bars",
  ],
  [
    "unison",
    "has a twin of the same shape, so their sections play together",
    "have twins of the same shape, so their sections play together",
  ],
  [
    "ostinato",
    "has loops, so a small figure goes round and round under it",
    "have loops, so a small figure goes round and round under them",
  ],
];
/** By the score's fullness level, 0 to 4. */
const FULLNESS = [
  "only the tune, the harp and the bass",
  "one line of held notes, very soft",
  "one line of held notes",
  "two lines of held notes",
  "two lines of held notes, full",
];
const PART: Record<Instrument, string> = {
  violin: "violins",
  pizzicato: "plucked violins",
  viola: "violas",
  cello: "cellos",
  bass: "double bass",
  harp: "harps",
};
const listed = (words: readonly string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
/** The key note a fourth up. Over F that is a black key. */
const fourthOver = (tonic: Tonic) =>
  tonic === "F" ? "B flat" : (NOTES[NOTES.indexOf(tonic) + 3] ?? "");
const NOTES = "ABCDEFGABC";
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What is being played at a moment, for the panel that follows the music. */
export interface Playing {
  phrase: number;
  /** The function's name, or the repo's while its theme plays. */
  name: string;
  /** null for the theme. */
  path: string | null;
  symbol: string | null;
  /** The player that leads it, as an index into score.players. */
  player: number;
  /** Why it sounds as it does, or null when nothing special happens. */
  turn: string | null;
}

const TURN: Record<Phrase["devices"][number], string> = {
  canon: "It calls itself: another section follows with the same tune.",
  trade: "It calls in a circle: two sections trade bars.",
  unison: "It has a twin of the same shape: their sections play together.",
  ostinato: "It has loops: a figure goes round and round under it.",
};

/** The phrase that leads at a tick: the theme or a melody, not what accompanies it. */
export function leadAt(score: Score, tick: number): Playing | null {
  let found = -1;
  for (const [i, p] of score.phrases.entries()) {
    if (p.start > tick) break;
    if (p.role !== "accompaniment" && p.start + p.length > tick) found = i;
  }
  const p = score.phrases[found];
  if (!p) return null;
  const at = p.symbol === null ? null : splitSymbolId(p.symbol);
  const turn = p.devices[0];
  return {
    phrase: found,
    name: at ? nameOf(at) : score.repo.name,
    path: at?.path ?? null,
    symbol: p.symbol,
    player: p.player,
    turn: turn ? TURN[turn] : null,
  };
}

/** A function without a name of its own is called by its file. */
function nameOf({ path, qualname }: { path: string; qualname: string }): string {
  const last = qualname.split("/").at(-1) ?? qualname;
  return last.startsWith("<") || last === "" ? path.slice(path.lastIndexOf("/") + 1) : last;
}
