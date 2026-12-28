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
  java: {
    file: "tree-sitter-java/tree-sitter-java.wasm", // 0.23.5
    sha256: "4fdeac4ca6ca089f06c6f7e562abcac1733cd465728cc7031ebb73c2019122c4",
  },
  kotlin: {
    file: "@tree-sitter-grammars/tree-sitter-kotlin/tree-sitter-kotlin.wasm", // 1.1.0
    sha256: "7009d69453bc8735e438b2818a633efb21c88f99782769abba60dffedfab73f7",
  },
  csharp: {
    file: "tree-sitter-c-sharp/tree-sitter-c_sharp.wasm", // 0.23.1
    sha256: "d7fe0bf8e8b8d26b2b253f375e3c43386b332d23f7b7b3e15d49fff180fe46e3",
  },
  go: {
    file: "tree-sitter-go/tree-sitter-go.wasm", // 0.25.0
    sha256: "9504573f352b20be7f2f1911754d710622aedc15afff16d5ed8fb5645681aee7",
  },
  rust: {
    file: "tree-sitter-rust/tree-sitter-rust.wasm", // 0.24.0
    sha256: "f65f354215611fd94ad34134b3427eb3d58cbb745df7b6509ba722184db73d57",
  },
  c: {
    file: "tree-sitter-c/tree-sitter-c.wasm", // 0.24.1
    sha256: "c852c2a85ebf2beb636aa3b0ef7f7e70458684d74f6741b20dcb296885bed9f9",
  },
  cpp: {
    file: "tree-sitter-cpp/tree-sitter-cpp.wasm", // 0.23.4
    sha256: "174eb0deb75b2ec7881bcacda9f995648d8e683956e5c2267e69ab6dc503fcbf",
  },
  ruby: {
    file: "tree-sitter-ruby/tree-sitter-ruby.wasm", // 0.23.1
    sha256: "09a96427d7c72f0613ed470cd9812223fc4a91d6a9c025c0235cc6bd59ff96f4",
  },
  php: {
    file: "tree-sitter-php/tree-sitter-php.wasm", // 0.24.2, with the HTML around the code
    sha256: "d4df6a6ff08c87c3ec4f9cbb785fe09998a0cb570e03f57d7b19b3acfb146aa7",
  },
} as const;

/** The grammar files by name, as the browser's list must match them (a test compares). */
export const GRAMMAR_FILES = Object.fromEntries(
  Object.entries(PINNED).map(([name, p]) => [name, p.file]),
);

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
  const names = Object.keys(PINNED).filter((n): n is GrammarName => n !== "runtime");
  const grammars = Object.fromEntries(
    await Promise.all(names.map(async (n) => [n, await readPinned(n)] as const)),
  ) as Record<GrammarName, Uint8Array>;
  return loadParsers(await readPinned("runtime"), grammars);
}
