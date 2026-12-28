/**
 * Names spelled as notes (docs/score-rules.md section 4). Composers have carved tunes out of
 * names since the 1500s; this is the French way of doing it, used by Ravel and Debussy for
 * Haydn's name in 1909: a to g are the notes themselves, and the alphabet then starts over,
 * so h is A, i is B, and so on.
 */
import { splitSymbolId } from "@orchestration-city/schema";

/** 0 is the note A, 6 is G. */
export const noteOf = (letter: string): number => (letter.charCodeAt(0) - 97) % 7;

/** The letters of a name in order, small, without accents, digits or signs. */
export const plainLetters = (name: string): string =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/**
 * The letters of a function's name, one from each of its words in turn, so that
 * "handleSubmitClick" starts h, s, c and not like every other "handle".
 */
export function wordLetters(name: string): string {
  const words = (name.normalize("NFD").match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g) ?? []).map((w) =>
    w.toLowerCase(),
  );
  let out = "";
  for (let i = 0; words.some((w) => i < w.length); i++)
    out += words.map((w) => w[i] ?? "").join("");
  return out;
}

/** What spells a symbol's tune: its name, or its file's when it has none. */
export function lettersOf(id: string): string {
  const { path, qualname } = splitSymbolId(id);
  const name = qualname.split("/").at(-1) ?? "";
  const file = path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]*$/, "");
  return (name.startsWith("<") ? "" : wordLetters(name)) || wordLetters(file) || "a";
}
