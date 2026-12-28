/**
 * One repo's files in, its card and its score out: the same analyzer, compiler and site
 * rules as the daily pipeline, on files held in memory (D11, D48). It runs in a worker, so
 * the page stays quick, and in Node, so it can be tested.
 */
import {
  analyzeRepo,
  classifyPath,
  type GrammarName,
  GRAMMAR_FOR,
  needsContent,
  type Parsers,
  type RepoFile,
} from "@orchestration-city/analyzer";
import { compile } from "@orchestration-city/compiler";
import { type CiResult, repoCard, repoFiles } from "@orchestration-city/pipeline/browser";
import type { RepoCard, RepoFiles, Score } from "@orchestration-city/schema";
import { rawUrl } from "../lib.ts";
import { filesToRead, WINDOW_DAYS } from "./rules.ts";

export interface ReadRequest {
  owner: string;
  name: string;
  commit: string;
  files: { path: string; size: number }[];
  /** Whether other people have commits in it too. */
  shared: boolean;
  description: string | null;
  live: string | null;
  commitsInWindow: number;
  orMore: boolean;
  ci: CiResult;
}

export interface ReadResult {
  /** null when the repo has no function the analyzer can read: then it is a room, not a hall. */
  card: RepoCard | null;
  score: Score | null;
  files: RepoFiles | null;
}

/** Files listed for one hall: twelve halls of them still fit in the tab's own storage. */
const MOST_LISTED = 1500;

/** A path the stable IDs can hold (packages/schema/src/ir.ts). */
const plain = (path: string) => /^(?!\/)(?!.*::)[^\n]+$/.test(path);

export async function readRepo(
  ask: ReadRequest,
  tools: {
    /** Loads what is missing and gives the parsers. */
    parsers: (grammars: ReadonlySet<GrammarName>) => Promise<Parsers>;
    download: (
      urls: readonly string[],
      onArrive: (count: number) => void,
    ) => Promise<(Uint8Array | null)[]>;
    onProgress?: (done: number, of: number) => void;
  },
): Promise<ReadResult> {
  const files = ask.files.filter((f) => plain(f.path));
  const source = filesToRead(files);
  if (source.length === 0) return { card: null, score: null, files: null };
  const chosen = new Set(source);
  // The small files that say where a program starts (package.json and the like), nearest the
  // top first; a repo can hold hundreds of them.
  const settings = files
    .filter((f) => !classifyPath(f.path, f.size).analyze && needsContent(f.path, f.size))
    .filter((f) => f.size < 200_000 && !/(^|\/)node_modules\//.test(f.path))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)
    .slice(0, 20)
    .map((f) => f.path);
  const wanted = [...source, ...settings];

  const grammars = new Set<GrammarName>();
  for (const f of files) {
    const verdict = classifyPath(f.path, f.size);
    if (chosen.has(f.path) && verdict.analyze) grammars.add(GRAMMAR_FOR[verdict.language]);
  }
  tools.onProgress?.(0, wanted.length);
  const [bytes, parsers] = await Promise.all([
    tools.download(
      wanted.map((path) => rawUrl(ask, ask.commit, path)),
      (count) => tools.onProgress?.(count, wanted.length),
    ),
    tools.parsers(grammars),
  ]);
  const got = new Map(wanted.map((path, i) => [path, bytes[i] ?? null]));
  const contents = files.map((f): RepoFile => {
    const b = got.get(f.path);
    return b ? { ...f, bytes: b } : { ...f, notRead: true };
  });

  const ir = analyzeRepo({
    repo: { owner: ask.owner, name: ask.name, commit: ask.commit },
    files: contents,
    parsers,
    // Who wrote which line needs a GitHub sign-in, so all of the code counts alike.
    isOwnerLine: () => true,
  });
  const card = repoCard(
    { owner: ask.owner, name: ask.name, ownership: ask.shared ? "team" : "own", included: true },
    ir,
    {
      commitsInWindow: ask.commitsInWindow,
      orMore: ask.orMore,
      windowDays: WINDOW_DAYS,
      ci: ask.ci,
    },
    { summary: ask.description, capabilities: [], live: ask.live ?? undefined },
  );
  if (card.evidence.length === 0) return { card: null, score: null, files: null };
  const score = compile(ir, {
    commitsInWindow: ask.commitsInWindow,
    ci: { state: ask.ci.state, consecutiveFailures: ask.ci.consecutiveFailures ?? 0 },
  });
  return { card, score, files: repoFiles(ir, MOST_LISTED) };
}
