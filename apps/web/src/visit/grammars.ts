/**
 * The parser runtime and grammars as files of this site, each fetched only when a repo needs
 * it. They come from the same pinned packages as the pipeline's, which checks their hashes
 * (packages/pipeline/src/grammars.ts).
 */
import { type GrammarName, loadParsers, type Parsers } from "@orchestration-city/analyzer";
import kotlin from "@tree-sitter-grammars/tree-sitter-kotlin/tree-sitter-kotlin.wasm?url";
import csharp from "tree-sitter-c-sharp/tree-sitter-c_sharp.wasm?url";
import c from "tree-sitter-c/tree-sitter-c.wasm?url";
import cpp from "tree-sitter-cpp/tree-sitter-cpp.wasm?url";
import go from "tree-sitter-go/tree-sitter-go.wasm?url";
import java from "tree-sitter-java/tree-sitter-java.wasm?url";
import javascript from "tree-sitter-javascript/tree-sitter-javascript.wasm?url";
import php from "tree-sitter-php/tree-sitter-php.wasm?url";
import python from "tree-sitter-python/tree-sitter-python.wasm?url";
import ruby from "tree-sitter-ruby/tree-sitter-ruby.wasm?url";
import rust from "tree-sitter-rust/tree-sitter-rust.wasm?url";
import tsx from "tree-sitter-typescript/tree-sitter-tsx.wasm?url";
import typescript from "tree-sitter-typescript/tree-sitter-typescript.wasm?url";
import runtime from "web-tree-sitter/web-tree-sitter.wasm?url";

const FILES: Record<GrammarName, string> = {
  python,
  javascript,
  typescript,
  tsx,
  java,
  kotlin,
  csharp,
  go,
  rust,
  c,
  cpp,
  ruby,
  php,
};

async function bytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`);
  return new Uint8Array(await res.arrayBuffer());
}

let started: Promise<Parsers> | null = null;
const loaded = new Map<GrammarName, Promise<void>>();

export async function parsersFor(wanted: ReadonlySet<GrammarName>): Promise<Parsers> {
  started ??= bytes(runtime).then((wasm) => loadParsers(wasm, {}));
  const parsers = await started;
  await Promise.all(
    [...wanted].map((name) => {
      const load =
        loaded.get(name) ?? bytes(FILES[name]).then((wasm) => parsers.addGrammar(name, wasm));
      loaded.set(name, load);
      return load;
    }),
  );
  return parsers;
}
