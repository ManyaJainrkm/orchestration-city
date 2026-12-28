/**
 * Which workflow files count as CI. Pure, so a visitor's browser applies the same rule to a
 * city it builds itself (D48).
 */
import { parse as parseYaml } from "yaml";

const NOT_CI = /deploy|release|publish|pages/i;

/**
 * Whether a workflow file counts as CI (D14, D36): it runs on push or pull_request, and
 * neither its file name nor its name mentions deploy, release, publish or pages. A file
 * that does not parse does not count.
 */
export function isCiWorkflow(path: string, text: string): boolean {
  let doc: unknown;
  try {
    doc = parseYaml(text);
  } catch {
    return false;
  }
  if (typeof doc !== "object" || doc === null) return false;
  const { on, name } = doc as { on?: unknown; name?: unknown };
  const triggers =
    typeof on === "string"
      ? [on]
      : Array.isArray(on)
        ? on.map(String)
        : typeof on === "object" && on !== null
          ? Object.keys(on)
          : [];
  const runsOnChanges = triggers.includes("push") || triggers.includes("pull_request");
  const fileName = path.split("/").at(-1) ?? path;
  return (
    runsOnChanges && !NOT_CI.test(fileName) && !NOT_CI.test(typeof name === "string" ? name : "")
  );
}
