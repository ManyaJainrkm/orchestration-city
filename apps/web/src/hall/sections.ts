/**
 * The orchestra's sections as the hall shows them (docs/hall-design.md). Which folder is a
 * section, and what it plays, is the score compiler's own rule (packages/compiler,
 * sections.ts), so what a visitor sees playing is what they hear. Every name is a folder or
 * file the analyzer read; nothing is given a role ("Backend") the code does not state.
 *   - a section counts every function in its folder, whoever wrote it, and says how many are
 *     the owner's (D46);
 *   - the largest section seats one musician for every three functions, 3 to 6, and the
 *     others fewer in proportion (by square root, as areas are compared), at least 3;
 *   - harps are two, whatever the size: each takes the room of two chairs.
 * Pure: no DOM, no WebGL.
 */
import { LIKES, MAX_SECTIONS, planSections, type Work } from "@orchestration-city/compiler";
import {
  splitSymbolId,
  type EvidenceSymbol,
  type Instrument,
  type RepoCard,
} from "@orchestration-city/schema";

export { MAX_SECTIONS };

export interface SectionFile {
  path: string;
  /** Every function in it, by anyone. */
  total: number;
  /** The ones the owner wrote. */
  functions: EvidenceSymbol[];
}

export interface Section {
  key: string;
  /** The folder (or file) as the repo names it, short enough for a sign: its last part. */
  label: string;
  /** The whole path, "" for the repo's top level; null for "Other". */
  path: string | null;
  /** Its files: those the owner wrote in first, then the largest. */
  files: SectionFile[];
  /** Every function in the section, by anyone. */
  functions: number;
  /** How many of them the owner wrote. */
  mine: number;
  /** What kind of code it is, which picks its instrument. */
  work: Work;
  instrument: Instrument;
  /** How the section is called on its card, such as "Violins". */
  part: string;
  musicians: number;
}

const PER_MUSICIAN = 3;
const FEWEST = 3;
const MOST = 6;
export const HARPS = 2;

/** What each instrument's players are called together. */
export const PARTS: Record<Instrument, string> = {
  violin: "Violins",
  pizzicato: "Plucked violins",
  viola: "Violas",
  cello: "Cellos",
  bass: "Double bass",
  harp: "Harps",
};

const ASKS: Record<Work, string> = {
  web: "Web code asks for the violins first",
  services: "Services and compiled code ask for the cellos first",
  scripts: "Python and Ruby ask for the harps first",
  tests: "Tests ask for the plucked violins first: short, exact taps",
};
/** Why a folder has the instrument it has, for its card. */
export const whyPart = ({ work, instrument }: Pick<Section, "work" | "instrument">): string =>
  LIKES[work][0] === instrument
    ? `${ASKS[work]}.`
    : `${ASKS[work]}. Another folder has them, so this one has the next free on its list.`;

const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function sectionsOf(repo: Pick<RepoCard, "files" | "evidence">): Section[] {
  // The project's files. Older data lists none, and then only the owner's are known.
  const mine = new Map<string, EvidenceSymbol[]>();
  for (const e of repo.evidence) {
    const { path } = splitSymbolId(e.symbol);
    mine.set(path, [...(mine.get(path) ?? []), e]);
  }
  const listed = new Set(repo.files.map((f) => f.path));
  const missing = [...mine.keys()].filter((path) => !listed.has(path));
  const plan = planSections(
    [...repo.files, ...missing.map((path) => ({ path, functions: 0, starts: null }))].map((f) => {
      const own = mine.get(f.path)?.length ?? 0;
      return { ...f, functions: Math.max(f.functions, own), mine: own };
    }),
  );
  if (plan.length === 0) return [];

  const largest = Math.max(...plan.map((s) => s.functions));
  const most = Math.min(MOST, Math.max(FEWEST, Math.round(largest / PER_MUSICIAN)));
  // Two folders can end in the same name ("src/api" and "web/api"): those keep their paths.
  const names = plan.map((s) => (s.path === null ? "Other" : lastPart(s.path) || "top level"));
  return plan.map((s, i) => {
    const short = names[i] ?? "";
    const share = Math.max(FEWEST, Math.round(most * Math.sqrt(s.functions / largest)));
    return {
      key: s.path ?? "*other",
      label: s.path !== null && names.filter((n) => n === short).length > 1 ? s.path : short,
      path: s.path,
      files: s.files.map((f) => ({
        path: f.path,
        total: f.functions,
        functions: mine.get(f.path) ?? [],
      })),
      functions: s.functions,
      mine: s.mine,
      work: s.work,
      instrument: s.instrument,
      part: PARTS[s.instrument],
      musicians: s.instrument === "harp" ? HARPS : share,
    };
  });
}
