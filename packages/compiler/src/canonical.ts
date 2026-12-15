/**
 * Canonical JSON: object keys in sorted order, no whitespace, one trailing newline.
 * Arrays keep their order (the schema already requires it to be sorted).
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value)) + "\n";
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isInteger(value)) {
      throw new Error(`not an integer: ${String(value)}`);
    }
    return value;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(entries.map(([k, v]) => [k, sortKeys(v)]));
}
