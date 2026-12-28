/**
 * Serves the development score player on localhost only: the page, its bundle, the
 * compiled scores (.cache/score) and the string samples (.cache/samples).
 *
 * Usage: pnpm player   (after pnpm compile:repos)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT ?? 5180);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".wav": "audio/wav",
  ".sfz": "text/plain; charset=utf-8",
};

const bundle = await build({
  entryPoints: [join(ROOT, "apps/player/main.ts")],
  bundle: true,
  platform: "browser",
  format: "esm",
  write: false,
});
const js = bundle.outputFiles[0]?.contents ?? new Uint8Array();

/** A file under `base`, or null if the path would leave it. */
function inside(base: string, rest: string): string | null {
  const path = normalize(join(base, decodeURIComponent(rest)));
  return path.startsWith(base + sep) ? path : null;
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const send = (body: string | Uint8Array, type: string) => {
    res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
  };
  try {
    if (url.pathname === "/")
      return send(readFileSync(join(ROOT, "apps/player/index.html")), TYPES[".html"] ?? "");
    if (url.pathname === "/main.js") return send(js, TYPES[".js"] ?? "");
    if (url.pathname === "/sounds.json")
      return send(readFileSync(join(ROOT, "apps/web/src/sound/sounds.json")), TYPES[".json"] ?? "");
    if (url.pathname === "/score/") {
      const files = readdirSync(join(ROOT, ".cache/score"))
        .filter((f) => f.endsWith(".json"))
        .sort();
      return send(JSON.stringify(files), TYPES[".json"] ?? "");
    }
    for (const [prefix, base] of [
      ["/score/", join(ROOT, ".cache/score")],
      ["/samples/", join(ROOT, ".cache/sounds")],
    ] as const) {
      if (!url.pathname.startsWith(prefix)) continue;
      const path = inside(base, url.pathname.slice(prefix.length));
      if (path !== null && statSync(path, { throwIfNoEntry: false })?.isFile()) {
        return send(readFileSync(path), TYPES[extname(path)] ?? "application/octet-stream");
      }
    }
    res.writeHead(404).end("not found");
  } catch (err) {
    res.writeHead(500).end(String(err));
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`score player: http://localhost:${String(PORT)}/`);
});
