/**
 * Duplicate fingerprints (docs/analyzer-rules.md section 7): a hash of a function's syntax
 * shape, so copies with renamed variables or changed literals hash the same.
 */
import type { Node } from "web-tree-sitter";
import type { Sym } from "./symbols.ts";

/** Smaller functions are too generic for a match to mean duplication. */
export const MIN_FINGERPRINT_LINES = 4;

export function fingerprintOf(sym: Sym): string | null {
  if (sym.kind !== "function" && sym.kind !== "method") return null;
  if (sym.lines < MIN_FINGERPRINT_LINES) return null;
  return fnv1a64(shape(sym.node, sym));
}

/** Named node types in order; comments dropped; each nested symbol one placeholder. */
function shape(node: Node, sym: Sym): string {
  if (node.id !== sym.node.id && sym.file.byNode.has(node.id)) return "#";
  const parts = node.namedChildren.filter((c) => c.type !== "comment").map((c) => shape(c, sym));
  return parts.length > 0 ? `${node.type}(${parts.join(",")})` : node.type;
}

const OFFSET = 0xcbf29ce484222325n;
const PRIME = 0x100000001b3n;
const MASK = 0xffffffffffffffffn;

/** 64-bit FNV-1a, as 16 hex digits. Pure arithmetic, so it runs anywhere. */
export function fnv1a64(text: string): string {
  let h = OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    h ^= BigInt(byte);
    h = (h * PRIME) & MASK;
  }
  return h.toString(16).padStart(16, "0");
}
