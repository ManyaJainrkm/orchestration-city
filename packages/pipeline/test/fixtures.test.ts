/**
 * The fixture gate (PLAN 6.1): every fixture's analyzer output must equal its hand-written
 * expected IR exactly. Fingerprints are written as tokens ("@dup"): the expected file says
 * which functions share a fingerprint, not the hash itself. Equal tokens must get equal hashes
 * and different tokens different hashes.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeRepo, type Parsers, type RepoFile } from "@orchestration-city/analyzer";
import { CodebaseIR } from "@orchestration-city/schema";
import { loadPinnedParsers } from "../src/grammars.ts";

const ROOT = fileURLToPath(new URL("../../../fixtures/", import.meta.url));
const NAMES = readdirSync(ROOT).filter((n) => statSync(join(ROOT, n)).isDirectory());

interface FixtureOptions {
  notOwner?: Record<string, [number, number][]>;
  template?: { paths: string[]; symbols: string[] };
  maxFileBytes?: number;
}

function readTree(dir: string): RepoFile[] {
  const out: RepoFile[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const bytes = new Uint8Array(readFileSync(full));
        out.push({ path: relative(dir, full), size: bytes.length, bytes });
      }
    }
  };
  walk(dir);
  return out;
}

const FINGERPRINT_TOKEN = /^@[a-z0-9-]+$/;

/** Replaces fingerprint tokens with the hashes the analyzer produced, checking they pair up. */
function resolveTokens(expected: CodebaseIR, actual: CodebaseIR): CodebaseIR {
  const actualById = new Map(actual.symbols.map((s) => [s.id, s.fingerprint]));
  const hashOf = new Map<string, string>();
  for (const s of expected.symbols) {
    const token = s.fingerprint;
    const hash = actualById.get(s.id);
    if (token !== null && FINGERPRINT_TOKEN.test(token) && typeof hash === "string") {
      if (!hashOf.has(token)) hashOf.set(token, hash);
    }
  }
  const tokens = [...hashOf.keys()];
  const hashes = new Set(hashOf.values());
  expect(hashes.size, `different tokens share a hash: ${tokens.join(", ")}`).toBe(tokens.length);
  return {
    ...expected,
    symbols: expected.symbols.map((s) => ({
      ...s,
      fingerprint: s.fingerprint === null ? null : (hashOf.get(s.fingerprint) ?? s.fingerprint),
    })),
  };
}

function readExpected(name: string): CodebaseIR {
  return JSON.parse(readFileSync(join(ROOT, name, "expected.json"), "utf8")) as CodebaseIR;
}

describe("fixture expected IR", () => {
  it.each(NAMES)("%s is a valid, consistent IR", (name) => {
    const ir = readExpected(name);
    const tokens = [...new Set(ir.symbols.flatMap((s) => (s.fingerprint ? [s.fingerprint] : [])))];
    const withHex = {
      ...ir,
      symbols: ir.symbols.map((s) => ({
        ...s,
        fingerprint:
          s.fingerprint === null
            ? null
            : tokens.indexOf(s.fingerprint).toString(16).padStart(16, "0"),
      })),
    };
    expect(CodebaseIR.safeParse(withHex).error?.issues ?? []).toEqual([]);
  });
});

describe("fixture gate", () => {
  let parsers: Parsers;
  beforeAll(async () => {
    parsers = await loadPinnedParsers();
  });

  it.each(NAMES)("%s matches its expected IR", (name) => {
    const optionsPath = join(ROOT, name, "fixture.json");
    const options: FixtureOptions = statSync(optionsPath, { throwIfNoEntry: false })
      ? (JSON.parse(readFileSync(optionsPath, "utf8")) as FixtureOptions)
      : {};
    const notOwner = options.notOwner ?? {};
    const actual = analyzeRepo({
      repo: { owner: "fixtures", name, commit: "0".repeat(40) },
      files: readTree(join(ROOT, name, "repo")),
      parsers,
      isOwnerLine: (path, line) => !(notOwner[path] ?? []).some(([a, b]) => line >= a && line <= b),
      ...(options.template ? { template: options.template } : {}),
      ...(options.maxFileBytes ? { maxFileBytes: options.maxFileBytes } : {}),
    });
    expect(CodebaseIR.safeParse(actual).error?.issues ?? []).toEqual([]);
    expect(actual).toEqual(resolveTokens(readExpected(name), actual));
  });
});
