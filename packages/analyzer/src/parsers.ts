/**
 * Loads the parser runtime and grammars from bytes the caller supplies (D4).
 * No file or network access here, so this runs in Node and in a browser alike.
 */
import { Language as Grammar, Parser } from "web-tree-sitter";
import type { Language } from "@orchestration-city/schema";

/** One grammar per language. JSX is parsed by the JavaScript grammar. */
export type GrammarName = "python" | "javascript" | "typescript" | "tsx";

export const GRAMMAR_FOR: Record<Language, GrammarName> = {
  python: "python",
  javascript: "javascript",
  jsx: "javascript",
  typescript: "typescript",
  tsx: "tsx",
};

export interface Parsers {
  parserFor(language: Language): Parser;
}

export async function loadParsers(
  runtimeWasm: Uint8Array,
  grammarWasm: Record<GrammarName, Uint8Array>,
): Promise<Parsers> {
  await Parser.init({ wasmBinary: runtimeWasm });
  const parsers = new Map<GrammarName, Parser>();
  for (const name of Object.keys(grammarWasm) as GrammarName[]) {
    const parser = new Parser();
    parser.setLanguage(await Grammar.load(grammarWasm[name]));
    parsers.set(name, parser);
  }
  return {
    parserFor(language) {
      const parser = parsers.get(GRAMMAR_FOR[language]);
      if (!parser) throw new Error(`no grammar loaded for ${language}`);
      return parser;
    },
  };
}
