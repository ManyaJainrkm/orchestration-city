/**
 * Stage 1 of the analyzer: decide which files are worth parsing.
 * Pure functions on paths and text. No Node APIs, so this also runs in a browser.
 */

import type { Language, SkipReason } from "@orchestration-city/schema";

export type { Language, SkipReason };

export type PathVerdict =
  { analyze: true; language: Language } | { analyze: false; reason: SkipReason };

export interface FilterOptions {
  /** Files larger than this are skipped. Default 512 KiB. */
  maxFileBytes?: number;
  /**
   * Folders, as repo paths ending in "/", that hold hand-written source even though a folder
   * name says build output (such as a site served straight from `dist/`). Files under them
   * skip the build-folder check only; every other check still applies.
   */
  sourceFolders?: readonly string[];
}

const DEFAULT_MAX_FILE_BYTES = 512 * 1024;

const EXTENSIONS: Record<string, Language> = {
  py: "python",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
};

/** Folders holding someone else's code. Matched as whole path segments. */
const VENDORED_DIRS = new Set([
  "node_modules",
  "vendor",
  "third_party",
  "bower_components",
  "site-packages",
  ".venv",
  "venv",
  "__pycache__",
  ".git",
]);

/** Folders holding build output. Matched as whole path segments. */
const GENERATED_DIRS = new Set([
  "dist",
  "build",
  "out",
  ".next",
  ".output",
  ".wrangler",
  ".svelte-kit",
  "coverage",
]);

/** File name patterns of generated code. */
const GENERATED_FILES = [/\.gen\.[cm]?[jt]sx?$/, /_pb2(_grpc)?\.py$/];

/** Type declaration files hold no function bodies, so there is nothing to play. */
const DECLARATION_FILES = /\.d\.[cm]?ts$/;

const MINIFIED_FILES = /\.min\.[cm]?js$/;

export function languageOf(path: string): Language | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  return EXTENSIONS[name.slice(dot + 1).toLowerCase()] ?? null;
}

/** "vendored" or "generated" if any folder in the path marks it so, else null. Any file type. */
export function folderSkipReason(
  path: string,
  sourceFolders: readonly string[] = [],
): "vendored" | "generated" | null {
  const dirs = path.split("/").slice(0, -1);
  if (dirs.some((d) => VENDORED_DIRS.has(d))) return "vendored";
  if (sourceFolders.some((folder) => path.startsWith(folder))) return null;
  if (dirs.some((d) => GENERATED_DIRS.has(d))) return "generated";
  return null;
}

export function classifyPath(
  path: string,
  sizeBytes: number,
  options: FilterOptions = {},
): PathVerdict {
  const name = path.slice(path.lastIndexOf("/") + 1);

  const folderReason = folderSkipReason(path, options.sourceFolders);
  if (folderReason) return { analyze: false, reason: folderReason };
  if (GENERATED_FILES.some((re) => re.test(name))) return { analyze: false, reason: "generated" };
  if (DECLARATION_FILES.test(name)) return { analyze: false, reason: "declarations" };
  if (MINIFIED_FILES.test(name)) return { analyze: false, reason: "minified" };

  const language = languageOf(path);
  if (language === null) return { analyze: false, reason: "unsupported-language" };

  if (sizeBytes > (options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES)) {
    return { analyze: false, reason: "too-large" };
  }
  return { analyze: true, language };
}

/** Markers that tools write at the top of generated files. Only the first lines are checked. */
const GENERATED_MARKERS = [/@generated\b/i, /\bDO NOT EDIT\b/i, /\bauto-?generated\b/i];
const MARKER_SCAN_LINES = 10;

/** A line this long almost never comes from a human. */
const MINIFIED_LINE_LENGTH = 1000;

/** Content checks, run once a file's text is available. Returns a skip reason or null. */
export function classifyContent(text: string): "generated" | "minified" | null {
  const lines = text.split("\n");
  const head = lines.slice(0, MARKER_SCAN_LINES);
  if (head.some((line) => GENERATED_MARKERS.some((re) => re.test(line)))) return "generated";
  if (lines.some((line) => line.length > MINIFIED_LINE_LENGTH)) return "minified";
  return null;
}

const TEST_DIRS = new Set(["test", "tests", "__tests__", "e2e", "spec"]);
const TEST_FILES = [
  /^test_.+\.py$/,
  /^.+_test\.py$/,
  /^conftest\.py$/,
  /\.(test|spec)\.[cm]?[jt]sx?$/,
];

/** True for files that hold tests, by the naming conventions of pytest, unittest, Vitest and Jest. */
export function isTestPath(path: string): boolean {
  const segments = path.split("/");
  const name = segments[segments.length - 1] ?? "";
  if (segments.slice(0, -1).some((d) => TEST_DIRS.has(d))) return true;
  return TEST_FILES.some((re) => re.test(name));
}
