/**
 * Writes the visitor preview sheet for the owner to approve (checklist 4.1).
 *
 * Usage:
 *   tsx scripts/avatar-preview.ts
 *
 * Output, in references/progress/avatar-preview (local only, never committed):
 *   visitor-sheet.png       the sheet at its real size, one animation per row
 *   visitor-sheet-x6.png    the same, six times larger, on the cobble colour
 *   index.html              a contact sheet: every frame enlarged and labelled, and each
 *                           animation playing as a loop (self-contained, no network)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import {
  VISITOR_ANIMATIONS,
  VISITOR_H,
  VISITOR_W,
  drawVisitor,
  visitorSheet,
} from "../apps/web/src/city/visitorArt.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "references", "progress", "avatar-preview");

/** A minimal PNG encoder: 8-bit RGBA, one IDAT chunk. */
function png(width: number, height: number, rgba: Uint8Array): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, "latin1"), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typed));
    return Buffer.concat([len, typed, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Nearest-neighbour enlargement onto a solid background. */
function enlarge(
  width: number,
  height: number,
  rgba: Uint8Array,
  k: number,
  bg: readonly [number, number, number],
): Uint8Array {
  const out = new Uint8Array(width * k * height * k * 4);
  for (let y = 0; y < height * k; y++)
    for (let x = 0; x < width * k; x++) {
      const s = (Math.floor(y / k) * width + Math.floor(x / k)) * 4;
      const d = (y * width * k + x) * 4;
      const a = rgba[s + 3] ?? 0;
      out.set(a ? [rgba[s] ?? 0, rgba[s + 1] ?? 0, rgba[s + 2] ?? 0, 255] : [...bg, 255], d);
    }
  return out;
}

const dataUrl = (buf: Buffer) => `data:image/png;base64,${buf.toString("base64")}`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

mkdirSync(OUT, { recursive: true });
const sheet = visitorSheet();
writeFileSync(join(OUT, "visitor-sheet.png"), png(sheet.width, sheet.height, sheet.data));
const COBBLE = [0xd4, 0x93, 0x74] as const;
writeFileSync(
  join(OUT, "visitor-sheet-x6.png"),
  png(sheet.width * 6, sheet.height * 6, enlarge(sheet.width, sheet.height, sheet.data, 6, COBBLE)),
);

const anims = VISITOR_ANIMATIONS.map((a) => ({
  name: a.name,
  label: a.label,
  fps: a.fps,
  frames: a.frames.map((fr) => ({
    label: fr.label,
    src: dataUrl(png(VISITOR_W, VISITOR_H, drawVisitor(fr.pose))),
  })),
}));
const total = anims.reduce((n, a) => n + a.frames.length, 0);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Visitor preview sheet</title>
<style>
  :root { --sky1: #7e5b70; --sky2: #f79a7a; --ground: #d49374; --ink: #17132a; --cream: #fce3ba; }
  body { margin: 0; background: #1e234a; color: var(--cream); font: 15px/1.45 system-ui, sans-serif; }
  main { max-width: 1180px; margin: 0 auto; padding: 28px 24px 60px; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  h2 { margin: 36px 0 10px; font-size: 18px; }
  p { margin: 6px 0; max-width: 820px; }
  img { image-rendering: pixelated; display: block; }
  .scene { background: linear-gradient(var(--sky1), var(--sky2) 62%, var(--ground) 62%);
    border-radius: 8px; padding: 18px; display: flex; gap: 28px; align-items: flex-end; }
  .scene figure { margin: 0; text-align: center; }
  .scene figcaption { color: var(--ink); font-size: 12px; margin-top: 6px; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-start; }
  .cell { background: var(--ground); border-radius: 6px; padding: 8px; width: ${VISITOR_W * 4}px; }
  .cell.loop { background: linear-gradient(var(--sky1), var(--sky2) 70%, var(--ground) 70%); }
  .cell span { display: block; color: var(--ink); font-size: 12px; margin-top: 4px; min-height: 2.9em; }
  .note { background: #2f3271; border-radius: 8px; padding: 12px 16px; margin-top: 14px; }
  .note li { margin: 3px 0; }
</style>
</head>
<body>
<main>
  <h1>The visitor: preview sheet</h1>
  <p>${total} frames in ${anims.length} animations, each frame ${VISITOR_W} by ${VISITOR_H} pixels in the city palette, enlarged here with nearest-neighbour scaling. Loops play at the speed given beside each title.</p>
  <div class="note"><ul>
    <li>Always seen from behind, at an angle from behind, or side on with her head turned away: a cheek edge and an ear, never eyes or a mouth.</li>
    <li>The run cycles are keyed by hand: one heel kicks higher, one arm swings wider, a shoulder rides up, the head tips once. The ponytail, bow, backpack and hem each move a frame behind the body.</li>
    <li>Back left is back right mirrored; side on to the left would be side on to the right mirrored.</li>
    <li>Not wired into the city yet: that follows approval.</li>
  </ul></div>

  <h2>The run, from behind, at game size and larger</h2>
  <div class="scene">
    ${[1, 2, 4, 8]
      .map(
        (k) =>
          `<figure><img data-anim="run" width="${VISITOR_W * k}" height="${VISITOR_H * k}" alt="run loop at ${k} times"><figcaption>${k} x</figcaption></figure>`,
      )
      .join("\n    ")}
  </div>

  ${anims
    .map(
      (
        a,
      ) => `<h2>${esc(a.label)} <small>(${a.frames.length} frames, ${a.fps} per second)</small></h2>
  <div class="row">
    <div class="cell loop"><img data-anim="${a.name}" width="${VISITOR_W * 4}" height="${VISITOR_H * 4}" alt="${esc(a.label)} loop"><span>loop</span></div>
    ${a.frames
      .map(
        (fr, i) =>
          `<div class="cell"><img src="${fr.src}" width="${VISITOR_W * 4}" height="${VISITOR_H * 4}" alt="${esc(fr.label)}"><span>${i + 1}. ${esc(fr.label)}</span></div>`,
      )
      .join("\n    ")}
  </div>`,
    )
    .join("\n  ")}
</main>
<script>
  const ANIMS = ${JSON.stringify(anims.map((a) => ({ name: a.name, fps: a.fps, frames: a.frames.map((fr) => fr.src) })))};
  const start = performance.now();
  function tick(now) {
    for (const img of document.querySelectorAll("img[data-anim]")) {
      const a = ANIMS.find((x) => x.name === img.dataset.anim);
      if (!a) continue;
      const i = Math.floor(((now - start) / 1000) * a.fps) % a.frames.length;
      if (img.dataset.i !== String(i)) { img.src = a.frames[i]; img.dataset.i = String(i); }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
</script>
</body>
</html>
`;
writeFileSync(join(OUT, "index.html"), html);
console.log(`wrote ${total} frames to ${OUT}`);
