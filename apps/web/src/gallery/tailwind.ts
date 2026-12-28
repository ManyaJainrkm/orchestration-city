/**
 * Many small sites are styled by Tailwind's script, which writes their style sheet in the
 * browser from the names of their classes. Nothing from a repo is run here, so this writes
 * the common part of that sheet instead (D57): enough for a still picture on a wide screen.
 * What it does not know, it leaves out. Names, sizes and colours are Tailwind 3's (MIT).
 */

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const COLOURS = `
slate f8fafc f1f5f9 e2e8f0 cbd5e1 94a3b8 64748b 475569 334155 1e293b 0f172a 020617
gray f9fafb f3f4f6 e5e7eb d1d5db 9ca3af 6b7280 4b5563 374151 1f2937 111827 030712
zinc fafafa f4f4f5 e4e4e7 d4d4d8 a1a1aa 71717a 52525b 3f3f46 27272a 18181b 09090b
neutral fafafa f5f5f5 e5e5e5 d4d4d4 a3a3a3 737373 525252 404040 262626 171717 0a0a0a
stone fafaf9 f5f5f4 e7e5e4 d6d3d1 a8a29e 78716c 57534e 44403c 292524 1c1917 0c0a09
red fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a
orange fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407
amber fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03
yellow fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006
lime f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05
green f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16
emerald ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22
teal f0fdfa ccfbf1 99f6e4 5eead4 2dd4bf 14b8a6 0d9488 0f766e 115e59 134e4a 042f2e
cyan ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344
sky f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49
blue eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554
indigo eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b
violet f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065
purple faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764
fuchsia fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e
pink fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724
rose fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519`;

const PALETTE: ReadonlyMap<string, string> = new Map([
  ["white", "#ffffff"],
  ["black", "#000000"],
  ["transparent", "transparent"],
  ["current", "currentColor"],
  ...COLOURS.trim()
    .split("\n")
    .flatMap((line) => {
      const [name = "", ...hex] = line.split(" ");
      return hex.map((h, i): [string, string] => [`${name}-${String(SHADES[i])}`, `#${h}`]);
    }),
]);

/** The page's own colours and typefaces, from the settings it gives Tailwind. */
export interface Theme {
  colours: ReadonlyMap<string, string>;
  fonts: ReadonlyMap<string, string>;
}
const PLAIN: Theme = { colours: new Map(), fonts: new Map() };

/** Reads the settings as text: names with a colour, or with a list of typefaces. */
export function themeIn(script: string): Theme {
  if (!script.includes("tailwind")) return PLAIN;
  const colours = new Map<string, string>();
  const fonts = new Map<string, string>();
  const path: string[] = [];
  const token =
    /(["']?)([\w-]+)\1\s*:\s*(?:(\{)|\[([^\]]{0,300})\]|"([^"\n]{0,80})"|'([^'\n]{0,80})')|([{}])/g;
  for (const m of script.slice(0, 40_000).matchAll(token)) {
    const [, , name = "", opens, listed, a, b, brace] = m;
    if (brace === "{") path.push("");
    else if (brace === "}") path.pop();
    else if (opens) path.push(name);
    else if (listed !== undefined && path.at(-1) === "fontFamily") {
      if (!/[;{}<]/.test(listed)) fonts.set(name, listed);
    } else {
      const at = path.lastIndexOf("colors");
      const value = a ?? b ?? "";
      if (at < 0 || !/^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/]+\)|[a-z]+)$/i.test(value)) continue;
      const parts = [...path.slice(at + 1), name].filter((p) => p !== "" && p !== "DEFAULT");
      colours.set(parts.join("-"), value);
    }
  }
  return { colours, fonts };
}

const TEXT: Record<string, string> = {
  xs: "0.75rem/1rem",
  sm: "0.875rem/1.25rem",
  base: "1rem/1.5rem",
  lg: "1.125rem/1.75rem",
  xl: "1.25rem/1.75rem",
  "2xl": "1.5rem/2rem",
  "3xl": "1.875rem/2.25rem",
  "4xl": "2.25rem/2.5rem",
  "5xl": "3rem/1",
  "6xl": "3.75rem/1",
  "7xl": "4.5rem/1",
  "8xl": "6rem/1",
  "9xl": "8rem/1",
};
const WIDTHS: Record<string, string> = {
  xs: "20rem",
  sm: "24rem",
  md: "28rem",
  lg: "32rem",
  xl: "36rem",
  "2xl": "42rem",
  "3xl": "48rem",
  "4xl": "56rem",
  "5xl": "64rem",
  "6xl": "72rem",
  "7xl": "80rem",
  prose: "65ch",
  none: "none",
  "screen-sm": "640px",
  "screen-md": "768px",
  "screen-lg": "1024px",
  "screen-xl": "1280px",
  "screen-2xl": "1536px",
};
const ROUND: Record<string, string> = {
  none: "0",
  sm: "0.125rem",
  "": "0.25rem",
  md: "0.375rem",
  lg: "0.5rem",
  xl: "0.75rem",
  "2xl": "1rem",
  "3xl": "1.5rem",
  full: "9999px",
};
const SHADOW: Record<string, string> = {
  sm: "0 1px 2px #0000000d",
  "": "0 1px 3px #0000001a, 0 1px 2px -1px #0000001a",
  md: "0 4px 6px -1px #0000001a, 0 2px 4px -2px #0000001a",
  lg: "0 10px 15px -3px #0000001a, 0 4px 6px -4px #0000001a",
  xl: "0 20px 25px -5px #0000001a, 0 8px 10px -6px #0000001a",
  "2xl": "0 25px 50px -12px #00000040",
  inner: "inset 0 2px 4px #0000000d",
  none: "none",
};
const WEIGHT: Record<string, number> = {
  thin: 100,
  extralight: 200,
  light: 300,
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
};
const LEADING: Record<string, string> = {
  none: "1",
  tight: "1.25",
  snug: "1.375",
  normal: "1.5",
  relaxed: "1.625",
  loose: "2",
};
const TRACKING: Record<string, string> = {
  tighter: "-0.05em",
  tight: "-0.025em",
  normal: "0",
  wide: "0.025em",
  wider: "0.05em",
  widest: "0.1em",
};
const SIDES: Record<string, string> = {
  t: "to top",
  tr: "to top right",
  r: "to right",
  br: "to bottom right",
  b: "to bottom",
  bl: "to bottom left",
  l: "to left",
  tl: "to top left",
};
const ALIGN: Record<string, string> = {
  start: "flex-start",
  end: "flex-end",
  center: "center",
  between: "space-between",
  around: "space-around",
  evenly: "space-evenly",
  stretch: "stretch",
  baseline: "baseline",
};
/** Classes that always mean the same. */
const FIXED: Record<string, string> = {
  block: "display:block",
  "inline-block": "display:inline-block",
  inline: "display:inline",
  flex: "display:flex",
  "inline-flex": "display:inline-flex",
  grid: "display:grid",
  "inline-grid": "display:inline-grid",
  table: "display:table",
  hidden: "display:none",
  contents: "display:contents",
  static: "position:static",
  fixed: "position:fixed",
  absolute: "position:absolute",
  relative: "position:relative",
  sticky: "position:relative",
  invisible: "visibility:hidden",
  isolate: "isolation:isolate",
  "flex-row": "flex-direction:row",
  "flex-row-reverse": "flex-direction:row-reverse",
  "flex-col": "flex-direction:column",
  "flex-col-reverse": "flex-direction:column-reverse",
  "flex-wrap": "flex-wrap:wrap",
  "flex-nowrap": "flex-wrap:nowrap",
  "flex-1": "flex:1 1 0%",
  "flex-auto": "flex:1 1 auto",
  "flex-initial": "flex:0 1 auto",
  "flex-none": "flex:none",
  grow: "flex-grow:1",
  "flex-grow": "flex-grow:1",
  shrink: "flex-shrink:1",
  "shrink-0": "flex-shrink:0",
  "flex-shrink-0": "flex-shrink:0",
  "grid-flow-col": "grid-auto-flow:column",
  "text-left": "text-align:left",
  "text-center": "text-align:center",
  "text-right": "text-align:right",
  "text-justify": "text-align:justify",
  uppercase: "text-transform:uppercase",
  lowercase: "text-transform:lowercase",
  capitalize: "text-transform:capitalize",
  italic: "font-style:italic",
  underline: "text-decoration:underline",
  "line-through": "text-decoration:line-through",
  "no-underline": "text-decoration:none",
  truncate: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap",
  "whitespace-nowrap": "white-space:nowrap",
  "whitespace-pre-wrap": "white-space:pre-wrap",
  "break-words": "overflow-wrap:break-word",
  "list-disc": "list-style:disc",
  "list-decimal": "list-style:decimal",
  "list-inside": "list-style-position:inside",
  "object-cover": "object-fit:cover",
  "object-contain": "object-fit:contain",
  "object-center": "object-position:center",
  "object-top": "object-position:top",
  "bg-cover": "background-size:cover",
  "bg-contain": "background-size:contain",
  "bg-center": "background-position:center",
  "bg-no-repeat": "background-repeat:no-repeat",
  "bg-clip-text": "background-clip:text;-webkit-background-clip:text",
  "aspect-video": "aspect-ratio:16/9",
  "aspect-square": "aspect-ratio:1",
  "border-solid": "border-style:solid",
  "border-dashed": "border-style:dashed",
  "border-dotted": "border-style:dotted",
  "border-none": "border-style:none",
  "border-collapse": "border-collapse:collapse",
  "mx-auto": "margin-left:auto;margin-right:auto",
  container: "width:100%;max-width:1280px",
  "sr-only": "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)",
  antialiased: "-webkit-font-smoothing:antialiased",
};

const own = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

/** A value written out in square brackets, if it cannot end the rule it goes into. */
const written = (v: string): string | null => {
  const inside = /^\[([^\]]+)\]$/.exec(v)?.[1];
  return inside && !/[;{}<>]/.test(inside) ? inside.replaceAll("_", " ") : null;
};

/** A distance: a step of a quarter rem, a share, or one written out. */
function length(v: string, whole = "100%"): string | null {
  if (v === "px") return "1px";
  if (v === "auto") return "auto";
  if (v === "full") return "100%";
  if (v === "screen") return whole;
  if (v === "min" || v === "max" || v === "fit") return `${v}-content`;
  if (/^\d+(\.5)?$/.test(v)) return `${String(Number(v) / 4)}rem`;
  const share = /^(\d+)\/(\d+)$/.exec(v);
  if (share) return `${((100 * Number(share[1])) / Number(share[2])).toFixed(4)}%`;
  return written(v);
}

function colour(v: string, theme: Theme): string | null {
  const [name = "", clear] = v.split(/\/(?=[^/]*$)/);
  const bare = written(name);
  const isColour = bare && /^(#|rgb|hsl|var\(--|color:)/i.test(bare);
  const at = theme.colours.get(name) ?? PALETTE.get(name) ?? (isColour ? bare : null);
  if (!at || clear === undefined) return at;
  const share = /^\d+$/.test(clear) ? Number(clear) : 100 * Number(written(clear) ?? NaN);
  return Number.isFinite(share) ? `color-mix(in srgb, ${at} ${String(share)}%, transparent)` : at;
}

const each = (names: string, value: string | null) =>
  value === null
    ? null
    : names
        .split(" ")
        .map((n) => `${n}:${value}`)
        .join(";");

const BOX: Record<string, string> = {
  "": "",
  x: "left right",
  y: "top bottom",
  t: "top",
  r: "right",
  b: "bottom",
  l: "left",
  s: "left",
  e: "right",
};
const boxed = (what: string, side: string) =>
  (BOX[side] ?? "") === ""
    ? what
    : (BOX[side] ?? "")
        .split(" ")
        .map((s) => `${what}-${s}`)
        .join(" ");

/** What one class says, without its conditions; null when it is not one of Tailwind's. */
export function declared(name: string, theme: Theme = PLAIN): string | null {
  const fixed = own(FIXED, name);
  if (fixed) return fixed;
  const minus = name.startsWith("-");
  const plain = minus ? name.slice(1) : name;
  const m = /^([a-z]+(?:-[xytrblse](?=-))?)-(.+)$/.exec(plain);
  const [, key = plain, v = ""] = m ?? [];
  const [root = "", side = ""] = key.split("-");
  const signed = (d: string | null) => (d && minus ? `calc(-1 * ${d})` : d);

  switch (root) {
    case "p":
    case "px":
    case "py":
    case "pt":
    case "pr":
    case "pb":
    case "pl":
      return each(boxed("padding", root.slice(1)), length(v));
    case "m":
    case "mx":
    case "my":
    case "mt":
    case "mr":
    case "mb":
    case "ml":
      return each(boxed("margin", root.slice(1)), signed(length(v)));
    case "gap":
      return each(side === "x" ? "column-gap" : side === "y" ? "row-gap" : "gap", length(v));
    case "w":
      return each("width", length(v, "100vw"));
    case "h":
      return each("height", length(v, "100vh"));
    case "size":
      return each("width height", length(v));
    case "min":
    case "max": {
      const [, axis = "", rest = ""] = /^([wh])-(.+)$/.exec(v) ?? [];
      const wide = axis === "w";
      const value = (wide ? own(WIDTHS, rest) : null) ?? length(rest, wide ? "100vw" : "100vh");
      return axis ? each(`${root}-${wide ? "width" : "height"}`, value) : null;
    }
    case "inset":
      return each(
        side === "x" ? "left right" : side === "y" ? "top bottom" : "inset",
        signed(length(v)),
      );
    case "top":
    case "right":
    case "bottom":
    case "left":
      return each(root, signed(length(v)));
    case "z":
      return /^\d+$/.test(v) ? `z-index:${v}` : null;
    case "order":
      return /^\d+$/.test(v) ? `order:${v}` : null;
    case "opacity":
      return /^\d+$/.test(v) ? `opacity:${String(Number(v) / 100)}` : null;
    case "overflow":
      return /^([xy]-)?(hidden|auto|visible|scroll|clip)$/.test(v)
        ? `overflow:${/hidden|clip/.test(v) ? "hidden" : "visible"}`
        : null;
    case "items":
      return each("align-items", own(ALIGN, v) ?? null);
    case "self":
      return each("align-self", own(ALIGN, v) ?? null);
    case "content":
      return each("align-content", own(ALIGN, v) ?? null);
    case "justify":
      return each("justify-content", own(ALIGN, v) ?? null);
    case "place":
      return /^(items|content)-center$/.test(v) ? `place-${v.replace("-", ":")}` : null;
    case "grid": {
      const [, axis, n = ""] = /^(cols|rows)-(.+)$/.exec(v) ?? [];
      if (!axis) return null;
      const value = /^\d+$/.test(n) ? `repeat(${n}, minmax(0, 1fr))` : written(n);
      return each(`grid-template-${axis === "cols" ? "columns" : "rows"}`, value);
    }
    case "col":
    case "row": {
      const n = /^span-(\d+|full)$/.exec(v)?.[1];
      const line = root === "col" ? "grid-column" : "grid-row";
      return n ? `${line}:${n === "full" ? "1 / -1" : `span ${n} / span ${n}`}` : null;
    }
    case "text": {
      const [size, line] = own(TEXT, v)?.split("/") ?? [];
      if (size) return `font-size:${size};line-height:${line ?? "1.5"}`;
      const tint = colour(v, theme);
      return tint ? `color:${tint}` : each("font-size", written(v));
    }
    case "font": {
      const weight = own(WEIGHT, v);
      if (weight) return `font-weight:${String(weight)}`;
      const face = theme.fonts.get(v);
      if (face) return `font-family:${face.replaceAll("`", "")}`;
      if (v === "mono") return "font-family:ui-monospace,Menlo,monospace";
      return v === "serif" ? "font-family:ui-serif,Georgia,serif" : null;
    }
    case "leading":
      return each("line-height", own(LEADING, v) ?? length(v));
    case "tracking":
      return each("letter-spacing", own(TRACKING, v) ?? written(v));
    case "bg": {
      const to = own(SIDES, /^(?:gradient|linear)-to-(\w+)$/.exec(v)?.[1] ?? "-");
      if (to)
        return `background-image:linear-gradient(${to}, var(--tw-stops, transparent, transparent))`;
      const image = written(v);
      if (image?.startsWith("url(")) return `background-image:${image}`;
      return each("background-color", colour(v, theme));
    }
    case "from": {
      const tint = colour(v, theme);
      return tint && `--tw-from:${tint};--tw-stops:${tint}, var(--tw-to, transparent)`;
    }
    case "via": {
      const tint = colour(v, theme);
      return tint && `--tw-stops:var(--tw-from, transparent), ${tint}, var(--tw-to, transparent)`;
    }
    case "to":
      return each("--tw-to", colour(v, theme));
    case "border": {
      const [, edge = "", rest = ""] =
        /^(?:([xytrbl])(?:-|$))?(.*)$/.exec([side, v].filter(Boolean).join("-")) ?? [];
      const at = boxed("border", edge)
        .split(" ")
        .map((b) => `${b}-`);
      if (rest === "" || /^\d$/.test(rest))
        return at.map((b) => `${b}width:${rest || "1"}px`).join(";");
      const tint = colour([side, v].filter(Boolean).join("-"), theme) ?? colour(rest, theme);
      return tint && at.map((b) => `${b}color:${tint}`).join(";");
    }
    case "rounded": {
      const [, edge, size = ""] =
        /^(?:([trbl])(?:-|$))?(.*)$/.exec([side, v].filter(Boolean).join("-")) ?? [];
      const by = own(ROUND, size) ?? written(size);
      if (by === null) return null;
      const corners: Record<string, string> = {
        t: "top-left top-right",
        b: "bottom-left bottom-right",
        l: "top-left bottom-left",
        r: "top-right bottom-right",
      };
      const at = edge ? (corners[edge] ?? "").split(" ") : [];
      return edge ? at.map((c) => `border-${c}-radius:${by}`).join(";") : `border-radius:${by}`;
    }
    case "shadow":
      return each("box-shadow", own(SHADOW, v) ?? null);
    case "blur":
      return `filter:blur(${{ sm: "4px", "": "8px", md: "12px", lg: "16px", xl: "24px", "2xl": "40px", "3xl": "64px" }[v] ?? "8px"})`;
    case "translate":
    case "rotate":
    case "scale": {
      const by =
        root === "translate"
          ? length(v)
          : /^\d+$/.test(v)
            ? root === "rotate"
              ? `${v}deg`
              : String(Number(v) / 100)
            : written(v);
      if (!by) return null;
      if (root === "rotate") return `rotate:${minus ? "-" : ""}${by}`;
      if (root === "scale") return `scale:${by}`;
      return `--tw-${side}:${signed(by) ?? "0"};translate:var(--tw-x, 0) var(--tw-y, 0)`;
    }
    case "columns":
      return /^\d$/.test(v) ? `columns:${v}` : null;
    default:
      return null;
  }
}

const WIDER = ["sm", "md", "lg", "xl"];
/** The narrower say comes after the wider one it corrects: p-4, then px-6, then pt-2. */
const rank = (name: string) =>
  /(^|:)via-/.test(name)
    ? 3
    : /(^|:)!?-?([pm][trbl]|(border|rounded)-[trbl]|top|right|bottom|left)-/.test(name)
      ? 2
      : /(^|:)!?-?([pm][xy]|(border|gap|inset)-[xy]|leading|w|h)-/.test(name)
        ? 1
        : 0;
const escaped = (name: string) =>
  name.replace(/[^\w-]/g, (c) => `\\${c}`).replace(/^\d/, (d) => `\\3${d} `);

/** The style sheet for these classes, as they look on a screen 1280 pixels wide. */
export function tailwindFor(classes: Iterable<string>, theme: Theme, dark = false): string {
  const layers: string[][] = [[], [], [], [], [], []];
  for (const name of [...new Set(classes)].sort((a, b) => rank(a) - rank(b))) {
    const parts = name.split(/:(?![^[]*\])/);
    const last = parts.pop() ?? "";
    const conditions = dark ? parts.filter((p) => p !== "dark") : parts;
    // Only what holds for a page at rest: not hovered, not focused, not printed.
    if (conditions.some((p) => !WIDER.includes(p))) continue;
    const strong = last.startsWith("!");
    const bare = strong ? last.slice(1) : last;
    const at = Math.max(0, ...conditions.map((p) => WIDER.indexOf(p) + 1));
    const layer = layers[conditions.length < parts.length ? 5 : at];
    const between = /^(space|divide)-([xy])(?:-(.+))?$/.exec(bare);
    if (between) {
      const [, kind, axis, v = ""] = between;
      const edge = axis === "x" ? "left" : "top";
      const says =
        kind === "space"
          ? each(`margin-${edge}`, length(v))
          : `border-${edge}-width:${/^\d$/.test(v) ? v : "1"}px`;
      if (says) layer?.push(`.${escaped(name)} > :not([hidden]) ~ :not([hidden]){${says}}`);
      continue;
    }
    const says = declared(bare, theme);
    if (says)
      layer?.push(`.${escaped(name)}{${strong ? says.replace(/(;|$)/g, " !important$1") : says}}`);
  }
  return [BASE, ...layers.flat()].join("\n");
}

/** Lines of a style sheet that name Tailwind's classes, written out. */
export const applied = (css: string, theme: Theme): string =>
  css.replace(/@tailwind\s+\w+\s*;/g, "").replace(/@apply\s+([^;}]+);?/g, (_, names: string) =>
    names
      .trim()
      .split(/\s+/)
      .map((n) => declared(n, theme))
      .filter(Boolean)
      .join(";")
      .concat(";"),
  );

/** What Tailwind first takes away from every browser's own styles. */
const BASE = `
*, ::before, ::after { box-sizing: border-box; border: 0 solid #e5e7eb; }
html { line-height: 1.5; font-family: ui-sans-serif, system-ui, sans-serif; }
body, h1, h2, h3, h4, h5, h6, p, figure, blockquote, dl, dd, hr, pre, ul, ol { margin: 0; }
body { line-height: inherit; }
h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; }
ul, ol, menu { list-style: none; padding: 0; }
a { color: inherit; text-decoration: inherit; }
button, input, select, textarea { font: inherit; color: inherit; margin: 0; padding: 0; }
button { background: transparent; }
img, svg, video, canvas { display: block; vertical-align: middle; }
img, video { max-width: 100%; height: auto; }
table { border-collapse: collapse; }`;
