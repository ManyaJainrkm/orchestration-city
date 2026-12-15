/**
 * Attribution from git blame (PLAN 4.4, D10). Pure parsing; scripts run git.
 */

/**
 * Final line numbers (1-based) whose blame author email is one of `mine`.
 * Input: output of `git blame --line-porcelain`. Emails are compared lower-case and
 * never leave memory.
 */
export function ownerLines(porcelain: string, mine: ReadonlySet<string>): Set<number> {
  const out = new Set<number>();
  let line = 0;
  let mail = "";
  for (const row of porcelain.split("\n")) {
    const header = /^[0-9a-f]{40} \d+ (\d+)/.exec(row);
    if (header?.[1]) line = Number(header[1]);
    else if (row.startsWith("author-mail ")) {
      mail = row.slice("author-mail ".length).replace(/[<>]/g, "").trim().toLowerCase();
    } else if (row.startsWith("\t") && mine.has(mail)) out.add(line);
  }
  return out;
}
