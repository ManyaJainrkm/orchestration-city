/**
 * Loads the parser runtime and grammars from bytes the caller supplies (D4).
 * No file or network access here, so this runs in Node and in a browser alike.
 */
import { Language as Grammar, Parser } from "web-tree-sitter";
import type { Language } from "@orchestration-city/schema";

/** One grammar per language. JSX is parsed by the JavaScript grammar. */
export type GrammarName =
  | "python"
  | "javascript"
  | "typescript"
  | "tsx"
  | "java"
  | "kotlin"
  | "csharp"
  | "go"
  | "rust"
  | "c"
  | "cpp"
  | "ruby"
  | "php";

export const GRAMMAR_FOR: Record<Language, GrammarName> = {
  python: "python",
  javascript: "javascript",
  jsx: "javascript",
  typescript: "typescript",
  tsx: "tsx",
  java: "java",
  kotlin: "kotlin",
  csharp: "csharp",
  go: "go",
  rust: "rust",
  c: "c",
  cpp: "cpp",
  ruby: "ruby",
  php: "php",
};

export interface Parsers {
  /** Throws when that language's grammar is not loaded. */
  parserFor(language: Language): Parser;
  /** Loads one more grammar, for a caller that loads each only when a repo needs it. */
  addGrammar(name: GrammarName, wasm: Uint8Array): Promise<void>;
}

export async function loadParsers(
  runtimeWasm: Uint8Array,
  grammarWasm: Partial<Record<GrammarName, Uint8Array>>,
): Promise<Parsers> {
  await Parser.init({ wasmBinary: runtimeWasm });
  const parsers = new Map<GrammarName, Parser>();
  const addGrammar = async (name: GrammarName, wasm: Uint8Array) => {
    const grammar = await Grammar.load(wasm);
    const parser = new Parser();
    parser.setLanguage(grammar);
    parsers.set(name, parser);
  };
  for (const [name, wasm] of Object.entries(grammarWasm) as [GrammarName, Uint8Array][])
    await addGrammar(name, wasm);
  return {
    parserFor(language) {
      const parser = parsers.get(GRAMMAR_FOR[language]);
      if (!parser) throw new Error(`no grammar loaded for ${language}`);
      return parser;
    },
    addGrammar,
  };
}
