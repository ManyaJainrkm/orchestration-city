/**
 * The exact parser files the analyzer runs on (D4). Each is read from its pinned npm package
 * and checked against the hash below, so a changed file can never slip in unnoticed.
 * The combined hash is the parser version recorded in the manifest.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { loadParsers, type GrammarName, type Parsers } from "@orchestration-city/analyzer";

const PINNED = {
  runtime: {
    file: "web-tree-sitter/web-tree-sitter.wasm", // web-tree-sitter 0.27.2
    sha256: "488beeff7adb7fd7e21e97cc29a43dc6d031977755eda892d6d96c7f456cfdec",
  },
  python: {
    file: "tree-sitter-python/tree-sitter-python.wasm", // 0.25.0
    sha256: "16108b50df4ee9a30168794252ab55e7c93bfc5765d7fa0aa3e335752c515f47",
  },
  javascript: {
    file: "tree-sitter-javascript/tree-sitter-javascript.wasm", // 0.25.0
    sha256: "5fb488d0cabb4775a594bab85682de5ad6ce83c0d6ac997a9f82dd084d571240",
  },
  typescript: {
    file: "tree-sitter-typescript/tree-sitter-typescript.wasm", // 0.23.2
    sha256: "778025db5a8be0e70f8ccc3671e486dfeddd048c25d9e8a70c26de2e1bf6f97d",
  },
  tsx: {
    file: "tree-sitter-typescript/tree-sitter-tsx.wasm", // 0.23.2
    sha256: "79e5da75ea62855a0cd67177685f0164eac87d5f630b3cbe1e0a099751ad30f8",
  },
} as const;

const require = createRequire(import.meta.url);

async function readPinned(name: keyof typeof PINNED): Promise<Uint8Array> {
  const { file, sha256 } = PINNED[name];
  const bytes = await readFile(require.resolve(file));
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) throw new Error(`${file}: sha256 ${actual}, expected ${sha256}`);
  return bytes;
}

/** Hash of all pinned parser hashes, for manifest.parserVersion. */
export function parserVersion(): string {
  const all = Object.values(PINNED)
    .map((p) => `${p.file} ${p.sha256}`)
    .join("\n");
  return createHash("sha256").update(all).digest("hex");
}

export async function loadPinnedParsers(): Promise<Parsers> {
  const names: GrammarName[] = ["python", "javascript", "typescript", "tsx"];
  const grammars = Object.fromEntries(
    await Promise.all(names.map(async (n) => [n, await readPinned(n)] as const)),
  ) as Record<GrammarName, Uint8Array>;
  return loadParsers(await readPinned("runtime"), grammars);
}
