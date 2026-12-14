/**
 * Pure helpers for the Day 1 repo audit (scripts/audit.ts does the I/O).
 */
import {
  classifyPath,
  isTestPath,
  type Language,
  type SkipReason,
} from "@orchestration-city/analyzer";

export interface TreeEntry {
  path: string;
  size: number;
  type: "blob" | "tree" | "commit";
}

export interface TreeSummary {
  totalFiles: number;
  analyzable: Partial<Record<Language, number>>;
  analyzableTotal: number;
  skipped: Partial<Record<SkipReason, number>>;
  /** Analyzable files that hold tests. */
  testFiles: number;
  /** Workflow files present in the tree, sorted. */
  workflows: string[];
}

export function summarizeTree(entries: readonly TreeEntry[]): TreeSummary {
  const s: TreeSummary = {
    totalFiles: 0,
    analyzable: {},
    analyzableTotal: 0,
    skipped: {},
    testFiles: 0,
    workflows: [],
  };
  for (const e of entries) {
    if (e.type !== "blob") continue;
    s.totalFiles += 1;
    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(e.path)) s.workflows.push(e.path);
    const v = classifyPath(e.path, e.size);
    if (v.analyze) {
      s.analyzable[v.language] = (s.analyzable[v.language] ?? 0) + 1;
      s.analyzableTotal += 1;
      if (isTestPath(e.path)) s.testFiles += 1;
    } else {
      s.skipped[v.reason] = (s.skipped[v.reason] ?? 0) + 1;
    }
  }
  s.workflows.sort();
  return s;
}

const JS_TEST_DEPS: Record<string, string> = {
  vitest: "vitest",
  jest: "jest",
  mocha: "mocha",
  ava: "ava",
  cypress: "cypress",
  "@playwright/test": "playwright",
};

const PY_MANIFEST =
  /(^|\/)(requirements[^/]*\.txt|pyproject\.toml|setup\.cfg|setup\.py|tox\.ini|Pipfile)$/;
const PYTEST_WORD = /(^|[^\w-])pytest([^\w-]|$)/m;

/** Test frameworks named in manifests. Callers pass only non-vendored files. */
export function detectTestFrameworks(files: readonly { path: string; text: string }[]): string[] {
  const found = new Set<string>();
  for (const f of files) {
    const name = f.path.slice(f.path.lastIndexOf("/") + 1);
    if (name === "conftest.py" || name === "pytest.ini") found.add("pytest");
    if (PY_MANIFEST.test(f.path) && PYTEST_WORD.test(f.text)) found.add("pytest");
    if (name === "package.json") {
      let pkg: { dependencies?: object; devDependencies?: object; scripts?: object };
      try {
        pkg = JSON.parse(f.text) as typeof pkg;
      } catch {
        continue;
      }
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const [dep, framework] of Object.entries(JS_TEST_DEPS)) {
        if (dep in deps) found.add(framework);
      }
      if (Object.values(pkg.scripts ?? {}).some((cmd) => /\bnode\b.*--test\b/.test(String(cmd)))) {
        found.add("node:test");
      }
    }
  }
  return [...found].sort();
}

/** The `rel="next"` URL of a GitHub Link header, or null. */
export function parseNextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const m = /<([^>]+)>;\s*rel="next"/.exec(part);
    if (m?.[1]) return m[1];
  }
  return null;
}

/**
 * Share of non-blank lines whose blame author email is one of `mine`.
 * Input: output of `git blame --line-porcelain`. Emails are compared lower-case.
 */
export function blameShare(
  porcelain: string,
  mine: ReadonlySet<string>,
): { mine: number; total: number } {
  let mail = "";
  let total = 0;
  let own = 0;
  for (const line of porcelain.split("\n")) {
    if (line.startsWith("author-mail ")) {
      mail = line.slice("author-mail ".length).replace(/[<>]/g, "").trim().toLowerCase();
    } else if (line.startsWith("\t")) {
      if (line.slice(1).trim() === "") continue;
      total += 1;
      if (mine.has(mail)) own += 1;
    }
  }
  return { mine: own, total };
}

/** Bodies of inline `<script>` elements (those without a src attribute). */
export function extractInlineScripts(html: string): string[] {
  const out: string[] = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    if (/\bsrc\s*=/i.test(m[1] ?? "")) continue;
    out.push(m[2] ?? "");
  }
  return out;
}

/**
 * Rough size of some JavaScript: non-blank lines, and functions counted by `function` keywords
 * and arrows. Approximate on purpose (class methods are missed); the parser gives exact counts.
 */
export function jsStats(js: string): { lines: number; functionsApprox: number } {
  const lines = js.split("\n").filter((l) => l.trim() !== "").length;
  const functionsApprox = (js.match(/\bfunction\b/g)?.length ?? 0) + (js.match(/=>/g)?.length ?? 0);
  return { lines, functionsApprox };
}
