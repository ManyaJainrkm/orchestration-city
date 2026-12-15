/**
 * The analyzer entry point: one repo's files in, one codebase IR out (docs/analyzer-rules.md).
 * Pure: the caller supplies file bytes, parsers and blame. No Node APIs.
 */
import type { CodebaseIR } from "@orchestration-city/schema";
import type { Parsers } from "./parsers.ts";

export interface RepoFile {
  path: string;
  size: number;
  /** Present for files the analyzer reads (see needsContent). */
  bytes?: Uint8Array;
}

export interface AnalyzeInput {
  repo: { owner: string; name: string; commit: string };
  files: readonly RepoFile[];
  parsers: Parsers;
  /** True if git blame credits this 1-based line of this file to the owner. */
  isOwnerLine: (path: string, line: number) => boolean;
  /** Starter-template code from the repo config (D19). */
  template?: { paths: readonly string[]; symbols: readonly string[] };
  maxFileBytes?: number;
  parseTimeoutMs?: number;
}

export function analyzeRepo(input: AnalyzeInput): CodebaseIR {
  void input;
  throw new Error("not implemented");
}
