/**
 * A web page drawn as a picture, without running any of it (D57). The page's HTML is read as
 * text, everything that could act is taken out, its styles and images are put inside it, and
 * the browser paints the result as a still image. Such an image can run no script and load
 * nothing, so a stranger's page can only ever be looked at. Pages that are empty until their
 * scripts run cannot be drawn like this; the caller then looks for something else.
 */
import { applied, tailwindFor, themeIn } from "./tailwind.ts";

export const WIDE = 1280;
/** A screen's height, and the most of a long page that is drawn. */
const SCREEN = 800;
const TALLEST = 2600;
const MOST_CSS = 700_000;
const MOST_INSIDE = 7_000_000;
const MOST_IMAGES = 30;

export type Get = (url: string) => Promise<Blob | null>;

/** Style sheets on these hosts may be read as well as the page's own. */
const CSS_HOSTS =
  /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|stackpath\.bootstrapcdn\.com|maxcdn\.bootstrapcdn\.com|use\.fontawesome\.com)\//;

/** An address as the page means it, or null when it is none that may be fetched. */
export function absolute(link: string, base: string): string | null {
  try {
    const url = new URL(link.trim(), base);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** The addresses in a style sheet, in order. */
export const addressesIn = (css: string): string[] =>
  [...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/g)]
    .map((m) => m[1] ?? m[2] ?? m[3] ?? "")
    .filter((u) => u !== "" && !u.startsWith("data:") && !u.startsWith("#"));

/** Puts what was fetched where the addresses were; anything else becomes nothing. */
export const filled = (css: string, inside: (address: string) => string | null): string =>
  css.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/g,
    (all, a?: string, b?: string, c?: string) => {
      const address = a ?? b ?? c ?? "";
      if (address.startsWith("data:") || address.startsWith("#")) return all;
      const data = inside(address);
      return data ? `url("${data}")` : `url("data:,")`;
    },
  );

/**
 * A style sheet made to fit a still picture: sizes that follow the window follow a usual
 * screen, nothing is pinned to the window, and rules for the page's root also reach the
 * picture's own. Imports are dropped here; the caller has already followed them.
 */
export function stillCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import[^;]+;?/g, "")
    .replace(/@charset[^;]+;?/g, "")
    .replace(/(-?\d*\.?\d+)(?:[sdl]?vh|vb)\b/g, (_, n: string) => px((Number(n) * SCREEN) / 100))
    .replace(/(-?\d*\.?\d+)(?:[sdl]?vw|vi)\b/g, (_, n: string) => px((Number(n) * WIDE) / 100))
    .replace(/(-?\d*\.?\d+)vmin\b/g, (_, n: string) => px((Number(n) * SCREEN) / 100))
    .replace(/(-?\d*\.?\d+)vmax\b/g, (_, n: string) => px((Number(n) * WIDE) / 100))
    .replace(/position\s*:\s*(fixed|sticky)/g, (_, how: string) =>
      how === "fixed" ? "position:absolute" : "position:relative",
    )
    .replace(/(^|[{},]\s*)html(?=\s*[,{])/g, "$1:is(html,:root)");
}
const px = (n: number) => `${String(Math.round(n * 100) / 100)}px`;

/** The sheets a style sheet asks for first. */
export const importsIn = (css: string): string[] =>
  [...css.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/g)].map((m) => m[1] ?? "");

/** Font files for alphabets the page most likely does not use are not worth fetching. */
export const latinOnly = (css: string): string =>
  css.replace(/@font-face\s*\{[^}]*\}/g, (face) => {
    const range = /unicode-range\s*:\s*([^;}]+)/.exec(face)?.[1];
    return !range || /U\+0{0,4}(0-|\?\?)/i.test(range) ? face : "";
  });

/** Why a page cannot be drawn without running it, or null when it can be tried. */
export function needsScripts(html: string): string | null {
  if (/\{\{|\{%|<%|<\?php/.test(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")))
    return "a template";
  return null;
}

/** "is-preload", "loading", "no-js": the page is hidden or held back while these stand. */
export const WAITING = /^((is|page|js)-?)?(pre-?)?load(ing|er)?$|^no-js$|^(not|un)-?loaded$/i;

/** Tailwind's script, which writes a page's styles from the names of its classes. */
export const byTailwind = (html: string) =>
  /cdn\.tailwindcss\.com|@tailwindcss\/browser/.test(html);

/** Text a visitor would read, and pictures they would see. */
const contentOf = (doc: Document) => ({
  words: (doc.body.textContent.match(/[\p{L}\p{N}]{2,}/gu) ?? []).length,
  pictures: doc.querySelectorAll("img, svg").length,
});

/**
 * An image once it is there, or null. Not decode(): that waits for the tab to be drawn, so
 * in a tab at the back nothing would ever be found.
 */
export const loaded = (src: string, wait = 9000): Promise<HTMLImageElement | null> =>
  new Promise((done) => {
    const image = new Image();
    const late = setTimeout(() => done(null), wait);
    const end = (answer: HTMLImageElement | null) => () => {
      clearTimeout(late);
      done(answer);
    };
    image.onload = end(image);
    image.onerror = end(null);
    image.referrerPolicy = "no-referrer";
    image.src = src;
  });

const asData = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(new Error("unreadable"));
    reader.readAsDataURL(blob);
  });

/** An image as data, no larger than the page could show it. */
async function imageData(blob: Blob): Promise<string | null> {
  if (blob.size > 6_000_000) return null;
  if (blob.type.includes("svg") || blob.size < 60_000) return asData(blob);
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, WIDE / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/webp", 0.82);
  } catch {
    return null;
  }
}

/** Taken out whole: whatever could act, load or play. */
const OUT =
  "script, noscript, iframe, frame, object, embed, applet, template, base, meta, link, video, audio, source, track, portal, dialog:not([open])";

/** Whatever was still to come into view has come, and every animation is at its end. */
const SETTLED = `
*, *::before, *::after { animation-delay: -1000s !important; animation-play-state: paused !important;
  transition: none !important; }
[data-aos], [data-animate], .reveal, .fade-in, .fade-up, .fade, .wow, .animate-on-scroll, .hidden-until
  { opacity: 1 !important; transform: none !important; visibility: visible !important; }
.preloader, #preloader, #loader, .loader, .loading-screen, .cookie-banner { display: none !important; }
html { display: block; position: relative; min-height: 100%; }`;

export interface Drawn {
  canvas: HTMLCanvasElement;
  /** Whether it looks as it was meant to: all its styles arrived, and its first screen is full. */
  styled: boolean;
}

/**
 * Draws the page at `address`, whose HTML is `html`; `get` fetches what it is made of.
 * Null when there is nothing to see without its scripts.
 */
export async function drawPage(html: string, address: string, get: Get): Promise<Drawn | null> {
  if (needsScripts(html)) return null;
  // A parsed document is inert: it runs nothing and loads nothing.
  const doc = new DOMParser().parseFromString(html, "text/html");
  const base = absolute(doc.querySelector("base")?.getAttribute("href") ?? "", address) ?? address;
  const written = byTailwind(html);
  const theme = themeIn(
    written
      ? [...doc.querySelectorAll("script:not([src])")].map((s) => s.textContent).join("\n")
      : "",
  );
  // Marks that a page's own script takes off once it has loaded.
  for (const el of [doc.documentElement, doc.body])
    for (const mark of [...el.classList]) if (WAITING.test(mark)) el.classList.remove(mark);
  // What a script holds is not text to read.
  for (const el of doc.querySelectorAll("script, noscript, template")) el.remove();
  const { words, pictures } = contentOf(doc);

  let budget = MOST_INSIDE;
  const kept = new Map<string, Promise<string | null>>();
  /** A file as data to put inside, each fetched once, until the budget is spent. */
  const data = (link: string, from: string): Promise<string | null> => {
    const url = absolute(link, from);
    if (!url) return Promise.resolve(link.startsWith("data:image/") ? link : null);
    const have = kept.get(url);
    if (have) return have;
    const made = (async () => {
      if (kept.size > MOST_IMAGES * 2 || budget <= 0) return null;
      const blob = await get(url);
      if (!blob) return null;
      const font = /\.(woff2?|ttf|otf)([?#]|$)/i.test(url);
      const text = font ? (blob.size < 400_000 ? await asData(blob) : null) : await imageData(blob);
      if (!text || text.length > budget) return null;
      budget -= text.length;
      return text;
    })();
    kept.set(url, made);
    return made;
  };

  let cssLeft = MOST_CSS;
  /** A style sheet with the sheets it imports before it and its files inside it. */
  const whole = async (css: string, from: string, depth = 0): Promise<string> => {
    const first = depth < 2 ? importsIn(css) : [];
    const before = await Promise.all(first.map((link) => sheet(link, from, depth + 1)));
    const still = stillCss(latinOnly(css));
    const inside = new Map<string, string | null>();
    await Promise.all(
      [...new Set(addressesIn(still))].map(async (link) =>
        inside.set(link, await data(link, from)),
      ),
    );
    return [...before.map((b) => b ?? ""), filled(still, (link) => inside.get(link) ?? null)].join(
      "\n",
    );
  };
  const sheet = async (link: string, from: string, depth = 0): Promise<string | null> => {
    const url = absolute(link, from);
    if (!url || !(CSS_HOSTS.test(url) || new URL(url).origin === new URL(base).origin)) return null;
    const css = await (await get(url))?.text();
    if (css === undefined || css.length > cssLeft || /^\s*</.test(css)) return null;
    cssLeft -= css.length;
    return whole(css, url, depth);
  };

  let missing = 0;
  let sheets = 0;
  await Promise.all(
    [...doc.querySelectorAll("link[rel~='stylesheet' i][href], style")].map(async (el) => {
      const link = el.getAttribute("href");
      const media = el.getAttribute("media");
      const inPage = written ? applied(el.textContent, theme) : el.textContent;
      const css = link ? await sheet(link, base) : await whole(inPage, base);
      if (link && css === null && !/fonts?|icons?|awesome/i.test(link)) missing++;
      if (css !== null && css.trim() !== "") sheets++;
      const style = doc.createElement("style");
      style.textContent = media && media !== "all" ? `@media ${media} { ${css ?? ""} }` : css;
      el.replaceWith(style);
    }),
  );
  if (written) {
    const classes = [...doc.querySelectorAll("[class]")].flatMap((el) =>
      (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean),
    );
    const dark = doc.documentElement.classList.contains("dark");
    const style = doc.createElement("style");
    style.textContent = await whole(tailwindFor(classes, theme, dark), base);
    doc.head.prepend(style);
    sheets++;
  }
  await Promise.all([
    ...[...doc.querySelectorAll("img")].slice(0, MOST_IMAGES).map(async (img) => {
      const link =
        img.getAttribute("src") || img.getAttribute("data-src") || img.getAttribute("srcset");
      const inside = link ? await data(link.trim().split(/\s/)[0] ?? "", base) : null;
      if (inside) img.setAttribute("src", inside);
      else img.removeAttribute("src");
    }),
    ...[...doc.querySelectorAll("[style]")].slice(0, 400).map(async (el) => {
      el.setAttribute("style", await whole(el.getAttribute("style") ?? "", base, 2));
    }),
  ]);
  for (const el of doc.querySelectorAll(OUT)) el.remove();
  for (const el of doc.querySelectorAll("*"))
    for (const a of [...el.attributes]) {
      const loads = /^(srcset|data-src|poster|action|formaction|background|ping)$/i.test(a.name);
      const elsewhere =
        /^(src|href|xlink:href)$/i.test(a.name) && !/^(data:image\/|#)/.test(a.value);
      // Names XML does not allow would stop the whole page from being drawn.
      const odd = !/^[A-Za-z_][\w.-]*(:[A-Za-z_][\w.-]*)?$/.test(a.name);
      if (loads || elsewhere || odd || a.name.toLowerCase().startsWith("on"))
        el.removeAttribute(a.name);
    }
  if (words < 12 && pictures < 2) return null;
  const settled = doc.createElement("style");
  settled.textContent = SETTLED;
  doc.head.append(settled);

  // Only what XML may hold; anything else would leave an empty picture.
  // eslint-disable-next-line no-control-regex
  const odd = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
  const xml = new XMLSerializer().serializeToString(doc.documentElement).replace(odd, "");
  const size = `width="${String(WIDE)}" height="${String(TALLEST)}"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${size}><rect width="100%" height="100%" fill="white"/><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
  const image = await loaded(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = TALLEST;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return null;
  pen.drawImage(image, 0, 0);
  // Safari paints the images inside a moment later than the rest.
  await new Promise((r) => setTimeout(r, 60));
  pen.drawImage(image, 0, 0);
  const end = endOf(pen);
  const tall = Math.max(SCREEN, end.y);
  const cut = document.createElement("canvas");
  cut.width = WIDE;
  cut.height = tall;
  const cutter = cut.getContext("2d");
  if (cutter) {
    cutter.drawImage(canvas, 0, 0, WIDE, end.y, 0, 0, WIDE, end.y);
    // A browser carries the page's own colour on below its end.
    cutter.fillStyle = end.colour;
    cutter.fillRect(0, end.y, WIDE, tall - end.y);
  }
  const small = document.createElement("canvas");
  small.width = 160;
  small.height = 100;
  const sample = small.getContext("2d", { willReadFrequently: true });
  sample?.drawImage(cut, 0, 0, WIDE, SCREEN, 0, 0, 160, 100);
  const full = sample ? filledShare(sample.getImageData(0, 0, 160, 100).data) : 1;
  // A button on an empty page: its scripts would have drawn the rest.
  if (full < EMPTY) return null;
  return { canvas: cut, styled: sheets > 0 && missing === 0 && full > SPARSE };
}

/** The share of the first screen that is not background: below these there is little to see. */
const EMPTY = 0.02;
const SPARSE = 0.06;

/** How much of a picture is not its most common colour, 0 to 1. */
export function filledShare(pixels: Uint8ClampedArray): number {
  const counts = new Map<number, number>();
  const shade = (i: number) =>
    ((pixels[i] ?? 0) >> 3) * 1024 + ((pixels[i + 1] ?? 0) >> 3) * 32 + ((pixels[i + 2] ?? 0) >> 3);
  for (let i = 0; i < pixels.length; i += 4) counts.set(shade(i), (counts.get(shade(i)) ?? 0) + 1);
  return 1 - Math.max(...counts.values()) / (pixels.length / 4);
}

/** Where the page ends, below which every row is one colour, and the colour to go on with. */
function endOf(pen: CanvasRenderingContext2D): { y: number; colour: string } {
  const { width, height } = pen.canvas;
  const row = (y: number) => pen.getImageData(0, y, width, 1).data;
  const differs = (a: Uint8ClampedArray, x: number, b: Uint8ClampedArray, z: number) =>
    Math.abs((a[x] ?? 0) - (b[z] ?? 0)) +
      Math.abs((a[x + 1] ?? 0) - (b[z + 1] ?? 0)) +
      Math.abs((a[x + 2] ?? 0) - (b[z + 2] ?? 0)) >
    12;
  const last = row(height - 1);
  const css = (d: Uint8ClampedArray) => `rgb(${[...d.slice(0, 3)].join(" ")})`;
  for (let y = height - 1; y > 0; y -= 4) {
    const here = row(y);
    let [other, plain] = [false, true];
    for (let x = 0; x < width * 4; x += 16) {
      other ||= differs(here, x, last, x);
      plain &&= !differs(here, x, here, 0);
    }
    if (!other) continue;
    // A row of the page's own colour is its very end; anything else gets some room below.
    return plain
      ? { y: y + 1, colour: css(here) }
      : { y: Math.min(height, y + 40), colour: css(last) };
  }
  return { y: height, colour: css(last) };
}
