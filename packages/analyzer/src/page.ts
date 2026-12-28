/**
 * Web pages read as code (D56): the scripts written inside an HTML page, or inside a Vue or
 * Svelte component. Each line of script keeps its own line number and everything else
 * becomes blank, as in a notebook (notebook.ts), so a permalink still lands on the code.
 */

export const isPage = (path: string) => /\.(html?|vue|svelte)$/i.test(path);

/** What `type` may say on a script that holds code. Templates and data are not code. */
const CODE = /^(module|text\/babel|text\/jsx|(text|application)\/(java|ecma|type)script)$/i;

function holdsCode(tag: string): boolean {
  // A script loaded from an address has nothing inside it.
  if (/\ssrc\s*=/i.test(tag)) return false;
  const type = /\stype\s*=\s*["']?([^"'\s>]*)/i.exec(tag)?.[1] ?? "";
  return type === "" || CODE.test(type);
}

const blank = (text: string) => text.replace(/[^\n]+/g, "");

/** The scripts inside a page, line for line, or null when it holds none. */
export function pageCode(html: string): string | null {
  const lower = html.toLowerCase();
  const find = (what: string, from: number) => {
    const at = lower.indexOf(what, from);
    return at < 0 ? html.length : at;
  };
  let out = "";
  let at = 0;
  let found = false;
  // Looked for again only once passed, or a long page would be searched over and over.
  let comment = -1;
  while (at < html.length) {
    const script = find("<script", at);
    if (comment < at) comment = find("<!--", at);
    if (comment < script) {
      const end = find("-->", comment + 4);
      out += blank(html.slice(at, end));
      at = end;
      if (end < html.length) at += 3;
      continue;
    }
    const open = find(">", script);
    const start = Math.min(open + 1, html.length);
    out += blank(html.slice(at, start));
    const end = find("</script", start);
    const code = html.slice(start, end);
    if (holdsCode(html.slice(script, open)) && /\S/.test(code)) {
      out += code;
      found = true;
    } else out += blank(code);
    at = end;
    if (end < html.length) {
      // Two scripts on one line stay two statements.
      out += ";";
      at += "</script".length;
    }
  }
  return found ? out : null;
}
