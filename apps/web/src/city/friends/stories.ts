/**
 * What there is to tell about a city, for the guide (guide.ts). Every story is a fact counted
 * from the repo or stated by GitHub, with how it is known. A fact that is not there makes no
 * story: nothing here is guessed or made up. Pure.
 */
import type { City, Incident, RepoCard } from "@orchestration-city/schema";
import { LANGUAGES, startsOf } from "../../hall/project.ts";
import { date, plural } from "../../lib.ts";
import type { Lot } from "../layout.ts";
import { COY } from "./gossip.ts";
import type { First } from "./talk.ts";

export type Kind =
  | "failing"
  | "hub"
  | "diva"
  | "languages"
  | "biggest"
  | "busy"
  | "uncalled"
  | "gallery"
  | "forks"
  | "private"
  | "start"
  | "passing"
  | "small";

export interface Story {
  /** What it is about and at which commit, so that it is told once and is new when it changes. */
  id: string;
  kind: Kind;
  /** The building it is told in front of; null for the memorial in the plaza. */
  lot: string | null;
  /** The place, as he calls it. */
  place: string;
  says: string;
  /** How that is known. */
  how: string;
}

/** The languages somebody would name, most used first: TSX is TypeScript to anybody. */
export function spoken(repo: Pick<RepoCard, "languages">): string[] {
  return [...new Set(repo.languages.map((l) => LANGUAGES[l.language].replace(/ \(.*\)$/, "")))];
}

/** "a", "a and b", "a, b and c". */
export const listed = (words: readonly string[]) =>
  words.length < 2
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;

/** Names that say nothing without their folder. */
const PLAIN = /^(index|main|mod|app|config|client|server|utils?|types?|__init__|page|route)\.\w+$/i;

/** A file, short enough to say aloud. */
export function called(path: string): string {
  const parts = path.split("/");
  const name = parts.at(-1) ?? path;
  const folder = parts.at(-2);
  return folder && PLAIN.test(name) ? `${folder}/${name}` : name;
}

/** The file that most other files call into, and how many do. */
export function hubOf(repo: Pick<RepoCard, "files" | "links">) {
  const callers = new Map<number, Set<number>>();
  for (const l of repo.links)
    if (l.from !== l.to) callers.set(l.to, (callers.get(l.to) ?? new Set<number>()).add(l.from));
  let best: { path: string; callers: number } | null = null;
  for (const [to, from] of [...callers].sort((a, b) => a[0] - b[0])) {
    const file = repo.files[to];
    if (file && from.size > (best?.callers ?? 0)) best = { path: file.path, callers: from.size };
  }
  return best;
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
/** A number, as somebody would say it at the start of a sentence. */
export const count = (n: number) => NUMBERS[n] ?? n.toLocaleString("en-US");

/** A story and how much it is worth telling next to others of its kind. */
type Weighed = Story & { worth: number };

function ofRepo(r: RepoCard, tallest: boolean): Weighed[] {
  const lot = `${r.owner}/${r.name}`;
  const out: Weighed[] = [];
  const tell = (kind: Kind, worth: number, says: string, how: string) =>
    out.push({
      id: `${kind}:${lot.toLowerCase()}@${r.commit.slice(0, 7)}`,
      kind,
      lot,
      place: r.name,
      says,
      how,
      worth,
    });
  const tongues = spoken(r);
  if (r.ci.state === "failing")
    tell(
      "failing",
      r.ci.consecutiveFailures,
      `See the rain? It only falls on ${r.name}. Its tests have failed since ${date(r.ci.failingSince)}.`,
      "GitHub runs them after a push and says how it went. Leave it like that for days and La Diva comes to complain. In person.",
    );
  if (r.ci.state === "passing")
    tell(
      "passing",
      1,
      `Not one cloud over ${r.name}. Its tests pass.`,
      `GitHub ran them on ${date(r.ci.lastCompletedAt)}. Enjoy it.`,
    );
  const hub = hubOf(r);
  if (hub && hub.callers >= 5 && hub.callers >= r.files.length * 0.15)
    tell(
      "hub",
      hub.callers,
      `One file holds this whole place up: ${called(hub.path)}. ${count(hub.callers)} other files call it. I walk softly in there.`,
      `Out of ${String(r.files.length)} files with functions. Every call is followed to the file it lands in, and only the sure ones count.`,
    );
  if (tongues.length >= 3)
    tell(
      "languages",
      tongues.length,
      `They speak ${count(tongues.length).toLowerCase()} languages in here: ${listed(tongues)}.`,
      "Each one is read by its own rules. Then they all have to play in the same orchestra. It works out.",
    );
  if (tallest)
    tell(
      "biggest",
      r.code.lines,
      `This is the big one. ${r.code.lines.toLocaleString("en-US")} lines of code, most of it ${tongues[0] ?? "code"}.`,
      "The more code, the taller the hall. Blank lines are not counted. I asked.",
    );
  const { commitsInWindow: commits, windowDays, orMore } = r.activity;
  if (commits >= 5)
    tell(
      "busy",
      commits,
      `Nobody sleeps in this one. ${orMore ? "At least " : ""}${String(commits)} commits in ${String(windowDays)} days.`,
      "You can hear it, too. A hall with new commits has a beat under its music. The quiet ones have none.",
    );
  const uncalled = r.evidence.filter((e) => e.reach === "unreferenced").length;
  if (uncalled >= 5)
    tell(
      "uncalled",
      uncalled,
      `There are ${String(uncalled)} functions in here that nothing seems to call. They still get to play.`,
      "Unreferenced, not useless. Something may call them in a way that cannot be read from the code. So they keep their chairs.",
    );
  const starts = startsOf(r).filter((s) => s.what !== "Tests");
  const only = starts.length === 1 && starts[0]?.paths.length === 1 ? starts[0].paths[0] : null;
  if (only && r.files.length > 2)
    tell(
      "start",
      r.files.length,
      `Everything in ${r.name} begins in one file: ${called(only)}.`,
      "So that is where the music begins, too. Then it goes where the calls go.",
    );
  if (r.code.lines > 0)
    tell(
      "small",
      1 / r.code.lines,
      `A small one: ${plural(r.code.lines, "line")} of ${tongues[0] ?? "code"}. Small halls sound the best.`,
      "Every line that is not blank. I had time.",
    );
  return out;
}

/**
 * The statue. When she last came is on the plaque right beside him, and depends on what this
 * visitor has already watched, so he leaves the date to it.
 */
function ofRecord(record: readonly Incident[], last: Incident): Weighed {
  const n = record.length;
  const plaque = record.some((i) => i.resolvedAt !== null) ? " The plaque has the last one." : "";
  return {
    id: `diva:${last.id}`,
    kind: "diva",
    lot: null,
    place: "the statue in the plaza",
    says: `That is La Diva. She turns up when tests stay broken. This city has given her ${count(n).toLowerCase()} ${n === 1 ? "reason" : "reasons"}, on record.${plaque}`,
    how: "The dates are GitHub's. The size of her shoes, you will have to see for yourself.",
    worth: 1,
  };
}

/** What hangs in the Conservatoire: every project, and films only of the owner's own sites. */
export function picturesIn(city: City): { pictures: number; moves: boolean } {
  const all = [...city.halls.flatMap((h) => h.repos), ...city.conservatoire, ...city.bandstand];
  return { pictures: all.length, moves: !city.visitor && all.some((r) => r.live !== null) };
}

/** Everything there is to tell, best first within each kind. */
export function storiesOf(city: City, lots: readonly Lot[], owner: string): Story[] {
  const repos = city.halls.flatMap((h) => h.repos);
  const most = Math.max(0, ...repos.map((r) => r.code.lines));
  const all = repos.flatMap((r) => ofRepo(r, repos.length > 1 && r.code.lines === most));
  const failed = city.incidents.record.filter((i) => i.kind === "tests");
  if (failed[0]) all.push(ofRecord(failed, failed[0]));
  const { pictures, moves } = picturesIn(city);
  for (const lot of lots) {
    const rooms = lot.rooms.length;
    if (lot.kind === "conservatoire")
      all.push({
        id: `gallery:${String(pictures)}`,
        kind: "gallery",
        lot: lot.key,
        place: "the Conservatoire",
        says: `Every project in the city has a picture in here. ${count(pictures)} gold ${pictures === 1 ? "frame" : "frames"}${moves ? ", and some of the pictures move" : ""}. Go in, go in!`,
        how: city.visitor
          ? "The city looks for a picture a project already has, like its front page or a poster. The rest get a painted one. Nobody is left out."
          : "A project with a website shows its front page. One with a poster shows that. The rest got a painted one. Nobody is left out.",
        worth: rooms,
      });
    if (lot.kind === "bandstand")
      all.push({
        id: `forks:${String(rooms)}`,
        kind: "forks",
        lot: lot.key,
        place: "the bandstand",
        says: `Other people's songs, played by ${owner}. ${count(rooms)} ${rooms === 1 ? "fork" : "forks"}.`,
        how: "A fork is a copy of somebody else's project, to work on. The original still belongs to them.",
        worth: rooms,
      });
    if (lot.classified)
      all.push({
        id: `private:${lot.key}`,
        kind: "private",
        lot: lot.key,
        place: "the one with frosted windows",
        says: "And this one? CLASSIFIED. That is all I am allowed to say, and I think I just said too much.",
        how: COY,
        worth: 1,
      });
  }
  return all.sort((a, b) => b.worth - a.worth).map(({ worth: _, ...story }) => story);
}

/**
 * The order kinds are thought of: what is going on first, plain sizes last. The Conservatoire
 * is not among them, because it is on the first walk anyway.
 */
const ORDER: readonly Kind[] = [
  "hub",
  "failing",
  "languages",
  "diva",
  "uncalled",
  "busy",
  "biggest",
  "private",
  "start",
  "passing",
  "forks",
  "small",
];

/** How many places a walk has. */
export const STOPS = 4;

/**
 * A walk: up to four stories nobody has told this visitor yet, each of another kind and at
 * another place, then put in the order of a short walk from where they stand. Until they have
 * been shown the Conservatoire it is one of them, because it is what people miss: the first
 * stop, or the last when they would rather see the halls first.
 */
export function walkOf(
  stories: readonly Story[],
  told: ReadonlySet<string>,
  spot: (s: Story) => readonly [number, number],
  from: readonly [number, number],
  first: First = "gallery",
): Story[] {
  const picked: Story[] = [];
  const gallery = stories.find((s) => s.kind === "gallery" && !told.has(s.id));
  for (const kind of ORDER) {
    if (picked.length === (gallery ? STOPS - 1 : STOPS)) break;
    const next = stories.find(
      (s) => s.kind === kind && !told.has(s.id) && !picked.some((p) => p.lot === s.lot),
    );
    if (next) picked.push(next);
  }
  const out: Story[] = [];
  let [x, z] = from;
  if (gallery && first === "gallery") {
    out.push(gallery);
    [x, z] = spot(gallery);
  }
  while (picked.length > 0) {
    const far = (s: Story) => Math.hypot(spot(s)[0] - x, spot(s)[1] - z);
    const next = picked.reduce((a, b) => (far(b) < far(a) ? b : a));
    picked.splice(picked.indexOf(next), 1);
    out.push(next);
    [x, z] = spot(next);
  }
  if (gallery && first === "halls") out.push(gallery);
  return out;
}
