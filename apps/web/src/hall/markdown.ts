/**
 * A README as plain blocks to draw: headings, paragraphs, lists, code, quotes and tables.
 * READMEs are written by strangers, so this never makes HTML: tags are dropped, everything
 * is text for React to escape, links are kept only when they lead to the web, and pictures
 * are named, not loaded. Pure, so it is tested without a browser.
 */

export type Inline =
  | { kind: "text" | "code"; text: string }
  | { kind: "strong" | "em"; children: Inline[] }
  | { kind: "link"; href: string; children: Inline[] }
  | { kind: "picture"; alt: string };

export type Block =
  | { kind: "heading"; level: number; children: Inline[] }
  | { kind: "para" | "quote"; children: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "list"; ordered: boolean; items: { depth: number; children: Inline[] }[] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] }
  | { kind: "rule" };

/** Longer than this is cut: nobody reads on, and the page stays quick. */
export const LONGEST = 120_000;

/** Turns a link as written into an address, or null to leave it out. */
export type Resolve = (href: string) => string | null;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  nbsp: " ",
  copy: "\u00a9",
  "#39": "'",
};
const plain = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|nbsp|copy|#39);/g, (_, name: string) => ENTITIES[name] ?? "");

/** One line of text with its links, code and emphasis. */
export function inline(source: string, resolve: Resolve, refs: ReadonlyMap<string, string>) {
  const out: Inline[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ kind: "text", text: plain(text) });
    text = "";
  };
  const link = (label: string, href: string | undefined) => {
    flush();
    const children = inline(label, () => null, refs);
    const to = href === undefined ? null : resolve(href);
    if (to) out.push({ kind: "link", href: to, children });
    else out.push(...children);
  };
  let rest = source;
  while (rest) {
    let m: RegExpExecArray | null;
    if ((m = /^\\([\\`*_{}[\]()#+\-.!|<>~])/.exec(rest))) text += m[1] ?? "";
    else if ((m = /^(`+)(?!`)([\s\S]*?[^`])\1(?!`)/.exec(rest))) {
      flush();
      out.push({ kind: "code", text: (m[2] ?? "").trim() });
    } else if ((m = /^!\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/.exec(rest))) {
      flush();
      out.push({ kind: "picture", alt: plain(m[1] ?? "") });
    } else if ((m = /^\[((?:!\[[^\]]*\]\([^)]*\)|[^[\]])*)\]\(\s*<?([^\s)>]*)>?[^)]*\)/.exec(rest)))
      link(m[1] ?? "", m[2]);
    else if ((m = /^\[([^[\]]+)\](?:\[([^\]]*)\])/.exec(rest)))
      link(m[1] ?? "", refs.get(((m[2] ?? "") || (m[1] ?? "")).toLowerCase()));
    else if ((m = /^<(https?:\/\/[^\s>]+)>/.exec(rest))) link(m[1] ?? "", m[1]);
    else if ((m = /^https?:\/\/[^\s<>()[\]]*[^\s<>()[\].,;:!?'"*_`]/.exec(rest))) {
      flush();
      const to = resolve(m[0]);
      const children: Inline[] = [{ kind: "text", text: m[0] }];
      if (to) out.push({ kind: "link", href: to, children });
      else out.push(...children);
    } else if ((m = /^(\*\*|__)(?=\S)([\s\S]*?\S)\1/.exec(rest))) {
      flush();
      out.push({ kind: "strong", children: inline(m[2] ?? "", resolve, refs) });
    } else if (
      (m =
        /^\*(?=[^\s*])([^*]*[^\s*])\*(?!\*)/.exec(rest) ??
        (/\w$/.test(text) ? null : /^_(?=[^\s_])([^_]*[^\s_])_(?!\w)/.exec(rest)))
    ) {
      flush();
      out.push({ kind: "em", children: inline(m[1] ?? "", resolve, refs) });
    } else if ((m = /^<\/?[a-zA-Z][^<>]*>/.exec(rest))) {
      const alt = /^<img\b[^>]*\balt=["']([^"']*)["']/i.exec(m[0]);
      if (alt) {
        flush();
        out.push({ kind: "picture", alt: plain(alt[1] ?? "") });
      } else if (/^<br/i.test(m[0])) text += " ";
    } else {
      m = /^[A-Za-z0-9 ,;:]+/.exec(rest) ?? /^[\s\S]/u.exec(rest);
      // Addresses in running text start in the middle of a word run.
      const run = m?.[0] ?? "";
      const at = run.search(/https?:$/);
      text += at > 0 ? run.slice(0, at) : run;
      rest = rest.slice(at > 0 ? at : run.length || 1);
      continue;
    }
    rest = rest.slice(m[0].length);
  }
  flush();
  return out;
}

/** Whether there is anything to read: a row of badges is not. */
const says = (parts: readonly Inline[]): boolean =>
  parts.some((p) => {
    if (p.kind === "picture") return false;
    return "text" in p ? p.text.trim() !== "" : says(p.children);
  });

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());

const FENCE = /^\s{0,3}(```+|~~~+)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^(\s*)(?:([-*+])|(\d{1,9})[.)])\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const DEFINED = /^\s{0,3}\[([^\]]+)\]:\s*<?([^\s>]+)>?.*$/;

export function blocks(source: string, resolve: Resolve): Block[] {
  const refs = new Map<string, string>();
  const lines = source
    .slice(0, LONGEST)
    .replace(/\r\n?/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .split("\n");
  for (const line of lines) {
    const m = DEFINED.exec(line);
    if (m) refs.set((m[1] ?? "").toLowerCase(), m[2] ?? "");
  }
  const parts = (text: string) => inline(text, resolve, refs);
  const out: Block[] = [];
  let para: string[] = [];
  const close = () => {
    const children = parts(para.join(" ").trim());
    if (says(children)) out.push({ kind: "para", children });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const next = lines[i + 1] ?? "";
    let m: RegExpExecArray | null;
    if ((m = FENCE.exec(line))) {
      close();
      const fence = (m[1] ?? "").slice(0, 3);
      const text = [];
      for (i++; i < lines.length && !(lines[i] ?? "").trim().startsWith(fence); i++)
        text.push(lines[i] ?? "");
      out.push({ kind: "code", text: text.join("\n") });
    } else if ((m = HEADING.exec(line))) {
      close();
      const children = parts(m[2] ?? "");
      if (says(children)) out.push({ kind: "heading", level: (m[1] ?? "#").length, children });
    } else if (para.length === 1 && /^\s{0,3}(=+|-{2,})\s*$/.test(line)) {
      const children = parts(para[0] ?? "");
      para = [];
      if (says(children))
        out.push({ kind: "heading", level: line.trim().startsWith("=") ? 1 : 2, children });
    } else if (RULE.test(line)) {
      close();
      if (out.length > 0 && out.at(-1)?.kind !== "rule") out.push({ kind: "rule" });
    } else if (line.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(next)) {
      close();
      const rows = [];
      const head = cells(line).map(parts);
      for (i += 2; i < lines.length && (lines[i] ?? "").includes("|"); i++)
        rows.push(cells(lines[i] ?? "").map(parts));
      i--;
      out.push({ kind: "table", head, rows });
    } else if ((m = ITEM.exec(line)) && (para.length === 0 || m[2] !== undefined)) {
      close();
      const ordered = m[3] !== undefined;
      const items: { depth: number; text: string }[] = [];
      for (; i < lines.length; i++) {
        const own = lines[i] ?? "";
        const item = ITEM.exec(own);
        if (item)
          items.push({
            depth: Math.min(3, Math.floor((item[1] ?? "").replace(/\t/g, "  ").length / 2)),
            text: item[4] ?? "",
          });
        else if (/^\s+\S/.test(own) && !FENCE.test(own)) {
          const last = items.at(-1);
          if (last) last.text += ` ${own.trim()}`;
        } else break;
      }
      i--;
      const kept = items
        .map((it) => ({ depth: it.depth, children: parts(it.text.replace(/^\[[ xX]\]\s+/, "")) }))
        .filter((it) => says(it.children));
      if (kept.length > 0) out.push({ kind: "list", ordered, items: kept });
    } else if (/^\s{0,3}>/.test(line)) {
      close();
      const text = [];
      for (; i < lines.length && /^\s{0,3}>/.test(lines[i] ?? ""); i++)
        text.push((lines[i] ?? "").replace(/^\s{0,3}>\s?/, "").replace(/^\[![A-Z]+\]$/, ""));
      i--;
      const children = parts(text.join(" ").trim());
      if (says(children)) out.push({ kind: "quote", children });
    } else if (line.trim() === "" || DEFINED.test(line)) close();
    else para.push(line.trim());
  }
  close();
  return out;
}
