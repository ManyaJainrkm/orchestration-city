/**
 * Where a repo's own picture may be (D57): what its README shows, its web pages, its images
 * and the charts in its notebooks, each with how likely it is to show the project itself and
 * not a logo, an icon or a photo from its data. Pure: search.ts fetches and looks at them.
 */

export interface Entry {
  path: string;
  size: number;
}

/** An image to try. */
export interface Candidate {
  /** The file's path in the repo, or an address on another host. */
  at: string;
  from: "readme" | "repo";
  score: number;
}

/** Below this an image is not worth a frame: a painted poster says more. */
export const WORTH = 20;
/** From here on it says that it shows the project, and there is no need to look further. */
export const SURE = 42;
const MOST_BYTES = 8_000_000;

const IMAGE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

/** Words in a file's name, its description or the heading above it. */
const words = (text: string) =>
  new Set(
    text
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .map((w) => w.replace(/\d+$/, ""))
      .filter(Boolean),
  );
const list = (text: string) => new Set(text.split(" "));

/** The project itself on a screen. */
const SHOWS = list(
  "screenshot screenshots screen screens screencast capture dashboard poster demo preview " +
    "landing homepage home hero cover banner mockup mockups ui gui interface overview showcase " +
    "website webpage frontend page app og ogimage opengraph social gameplay walkthrough",
);
/** Something it made, or a drawing of how it works. */
const MADE = list(
  "result results output outputs chart charts plot plots figure figures fig figs diagram diagrams architecture graph " +
    "heatmap map workflow pipeline flowchart example visualization render report main " +
    "matrix matrices confusion importance comparison curve curves roc loss accuracy distribution " +
    "correlation summary shap",
);
/** Never the project: marks, small parts of a page, people and pictures from its data. */
const NOT = list(
  "logo logos icon icons favicon avatar avatars badge badges sprite sprites emoji button arrow " +
    "placeholder profile headshot selfie portrait me author authors team contributor sponsor " +
    "sponsors spinner loading loader marker flag flags thumbnail thumb watermark signature qr " +
    "qrcode coffee buymeacoffee paypal license react vite next vercel redux angular vue svelte " +
    "github linkedin twitter instagram facebook youtube discord whatsapp email wave hi " +
    "bullet star texture normal tile tileset spritesheet sample samples default dummy",
);
/** Folders of code that is not theirs, test data, and app parts. */
const ELSEWHERE =
  /(^|\/)(node_modules|vendor|vendors|third[-_]party|bower_components|tests?|__tests__|spec|fixtures|datasets?|train|val|mipmap[^/]*|drawable[^/]*|[^/]*\.xcassets|\.github|icons?|fonts?|sprites?|textures?|emojis?)\//i;
const PLACES = /(^|\/)(docs?|assets?|images?|img|imgs|static|public|media|pictures?|figures?)\//i;
/** Hosts of badges, counters and cards about the account, not the project. */
const BADGES =
  /(shields\.io|badge|badgen|travis-ci|circleci|codecov|coveralls|snyk\.io|visitor|hits\.|komarev|readme-stats|streak-stats|star-history|contrib\.rocks|skillicons|devicon|simpleicons|buymeacoffee|ko-fi|opencollective|api\.netlify|deploy-?button|button\.svg|opensource\.org|colab|binder|typing-svg|capsule-render|giphy|tenor)/i;

/** Parts of a README that are about others. */
const OTHERS =
  /\b(sponsors?|backers|contribut\w*|credits?|authors?|maintainers?|license|acknowledge?ments?|thanks|support (me|us|this)|(built|made) with|tech(nologies| stack)?|contact)\b/i;

/** An image as a README shows it. */
export interface Shown {
  src: string;
  alt: string;
  /** The heading it stands under. */
  under: string;
}

const attribute = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m?.[1] ?? m?.[2] ?? m?.[3] ?? "";
};

/** The images a README shows, in order, whether written in Markdown or as tags. */
export function shownIn(readme: string): Shown[] {
  // Code blocks show how to write an image, they do not show one.
  const text = readme.slice(0, 200_000).replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
  const refs = new Map<string, string>();
  for (const m of text.matchAll(/^ {0,3}\[([^\]\n]+)\]:\s*<?(\S+?)>?(?:\s|$)/gm))
    refs.set((m[1] ?? "").toLowerCase(), m[2] ?? "");
  const out: Shown[] = [];
  let under = "";
  for (const line of text.split("\n")) {
    const heading = /^ {0,3}#{1,6}\s+(.+)/.exec(line) ?? /<h[1-6][^>]*>([^<]+)/i.exec(line);
    if (heading) under = heading[1] ?? "";
    const found = [
      ...line.matchAll(/!\[([^\]\n]{0,300})\](?:\(\s*<?([^)\s>]+)[^)\n]{0,200}\)|\[([^\]\n]*)\])/g),
      ...line.matchAll(/<img\s[^>]{1,2000}>/gi),
    ].sort((a, b) => a.index - b.index);
    for (const m of found) {
      if (m[0].startsWith("<")) {
        const src = attribute(m[0], "src");
        // An icon given a small size on purpose.
        const width = Number.parseInt(attribute(m[0], "width") || attribute(m[0], "height"), 10);
        const percent = /%/.test(attribute(m[0], "width"));
        if (src && !(width < 120 && !percent))
          out.push({ src, alt: attribute(m[0], "alt"), under });
      } else {
        const alt = m[1] ?? "";
        const src = m[2] ?? refs.get((m[3] || alt).toLowerCase());
        if (src) out.push({ src, alt, under });
      }
    }
  }
  return out;
}

/** A link in a file at `from`, as a path in the repo; null when it leads out of the repo. */
export function pathFrom(from: string, link: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(link)) return null;
  const clean = link.split(/[?#]/)[0] ?? "";
  let decoded: string;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    decoded = clean;
  }
  const parts = decoded.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of decoded.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.length > 0 ? parts.join("/") : null;
}

/** A GitHub address of a file in this same repo, as its path. */
function pathInRepo(url: string, owner: string, name: string): string | null {
  const m =
    /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/([^/]+)\/([^/]+)\/(?:(?:blob|raw)\/)?(?:refs\/heads\/)?[^/]+\/([^?#]+)/i.exec(
      url,
    );
  if (!m || `${m[1] ?? ""}/${m[2] ?? ""}`.toLowerCase() !== `${owner}/${name}`.toLowerCase())
    return null;
  return pathFrom("", m[3] ?? "");
}

/** How much a name says it shows the project: above 0 it does, -Infinity it never does. */
function says(text: string): number {
  const all = words(text);
  const has = (set: ReadonlySet<string>) => [...all].some((w) => set.has(w));
  if (has(SHOWS)) return has(NOT) ? 5 : 30;
  if (has(NOT)) return -Infinity;
  return has(MADE) ? 14 : 0;
}

/** The same words in any order: "10Hours10Projects" is a picture of "10-projects-10-hours". */
const likeRepo = (file: string, repo: string) => {
  const parts = (text: string) =>
    text
      .replace(/([a-z])([A-Z0-9])|([0-9])([A-Za-z])/g, "$1$3 $2$4")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .sort()
      .join(" ");
  return parts(file) !== "" && parts(file) === parts(repo);
};

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/**
 * The images worth trying, best first. What the README shows counts most: its author chose
 * it. Then images whose names say what they are. A folder full of images is somebody's data.
 */
export function imagesOf(repo: {
  owner: string;
  name: string;
  readme: { path: string; text: string } | null;
  files: readonly Entry[] | null;
}): Candidate[] {
  const { owner, name, readme, files } = repo;
  const sizes = files && new Map(files.map((f) => [f.path, f.size]));
  const best = new Map<string, Candidate>();
  const add = (c: Candidate) => {
    const have = best.get(c.at);
    if (c.score >= WORTH && c.score > (have?.score ?? -Infinity)) best.set(c.at, c);
  };

  shownIn(readme?.text ?? "").forEach(({ src, alt, under }, order) => {
    if (!readme || src.startsWith("data:") || BADGES.test(src)) return;
    const path = pathInRepo(src, owner, name) ?? pathFrom(readme.path, src);
    // An address on another host is only ever fetched as an image, and only over https.
    const at = path ?? (/^https:\/\//i.test(src) ? src : null);
    if (!at || (path && sizes && !sizes.has(path))) return;
    if (path && (ELSEWHERE.test(path) || !IMAGE.test(path))) return;
    const file = path ? nameOf(path) : "";
    const byName = likeRepo(file, name) ? 30 : says(file);
    const [byAlt, byHeading] = [says(alt), says(under)];
    if (byName === -Infinity || (byAlt === -Infinity && byName <= 0)) return;
    if (OTHERS.test(under) && byName <= 0 && byAlt <= 0) return;
    const size = path ? sizes?.get(path) : undefined;
    if (size !== undefined && size > MOST_BYTES) return;
    const drawn = /\.svg(\?|$)/i.test(at) ? -12 : 0;
    const moves = /\.gif(\?|$)/i.test(at) ? 6 : 0;
    const small = size !== undefined && size < 6000 ? -20 : 0;
    const told = Math.max(byName, 0) + Math.max(byAlt, 0) / 2 + Math.max(byHeading, 0) / 2;
    // Kept with another repo: most often the picture of the template this one started from.
    const theirs = !path && /^https:\/\/github\.com\/(?!user-attachments\/)/i.test(src);
    const away =
      theirs && !src.toLowerCase().includes(`/${owner}/${name}/`.toLowerCase()) ? -40 : 0;
    const score = 34 + Math.min(told, 45) - Math.min(order, 12) + drawn + moves + small + away;
    add({ at, from: "readme", score });
  });

  const crowd = new Map<string, number>();
  for (const f of files ?? [])
    if (IMAGE.test(f.path)) crowd.set(folderOf(f.path), (crowd.get(folderOf(f.path)) ?? 0) + 1);
  for (const { path, size } of files ?? []) {
    if (!IMAGE.test(path) || ELSEWHERE.test(path) || size > MOST_BYTES || size < 6000) continue;
    const own = likeRepo(nameOf(path), name) ? 30 : says(nameOf(path));
    if (own === -Infinity) continue;
    const folder = Math.max(0, says(folderOf(path)));
    const depth = path.split("/").length - 1;
    const chosen = depth === 0 || PLACES.test(path) ? 6 : 0;
    // Forty pictures side by side are data, unless they are called screenshots.
    const many = (crowd.get(folderOf(path)) ?? 0) > 40 && folder < 30 ? -30 : 0;
    const drawn = /\.svg$/i.test(path) ? -14 : 0;
    const large = size > 40_000 ? 6 : 0;
    const score = own + folder * 0.8 + chosen + large + drawn + many - depth * 1.5;
    add({ at: path, from: "repo", score });
  }
  return [...best.values()].sort((a, b) => b.score - a.score || (a.at < b.at ? -1 : 1));
}

/** Folders a web page may be the front of. */
const FRONTS = [
  "",
  "docs",
  "public",
  "site",
  "website",
  "web",
  "www",
  "frontend",
  "client",
  "src",
  "app",
  "static",
  "templates",
  "dist",
  "build",
];

/**
 * The repo's web pages, most likely front page first: index.html near the top, then a page
 * named like a poster, a dashboard or a report.
 */
export function pagesOf(files: readonly Entry[]): string[] {
  const pages = files.filter(
    (f) =>
      /\.html?$/i.test(f.path) &&
      f.size > 300 &&
      f.size < 1_500_000 &&
      !ELSEWHERE.test(f.path) &&
      !/(^|\/)(coverage|javadoc|apidocs|_build|htmlcov|playwright-report|reports?\/tests?)\//i.test(
        f.path,
      ),
  );
  const rank = ({ path }: Entry): number => {
    const folder = folderOf(path);
    const depth = path.split("/").length - 1;
    const front = FRONTS.indexOf(folder.toLowerCase());
    if (/^(index|home|main|landing)$/i.test(nameOf(path)))
      return front >= 0 ? 100 - front : 70 - depth * 5;
    const told = Math.max(says(nameOf(path)), says(folder) * 0.8);
    if (told >= 30) return 60 - depth * 5;
    if (told > 0) return 50 - depth * 5;
    return depth === 0 ? 40 : 0;
  };
  return pages
    .map((f) => ({ f, rank: rank(f) }))
    .filter(({ rank }) => rank > 20)
    .sort((a, b) => b.rank - a.rank || (a.f.path < b.f.path ? -1 : 1))
    .slice(0, 3)
    .map(({ f }) => f.path);
}

/** Notebooks small enough to read, the likeliest first: near the top, and not a checkpoint. */
export function notebooksOf(files: readonly Entry[]): string[] {
  return files
    .filter(
      (f) =>
        /\.ipynb$/i.test(f.path) &&
        f.size > 8000 &&
        f.size < 6_000_000 &&
        !f.path.includes(".ipynb_checkpoints"),
    )
    .sort(
      (a, b) =>
        a.path.split("/").length - b.path.split("/").length ||
        b.size - a.size ||
        (a.path < b.path ? -1 : 1),
    )
    .slice(0, 2)
    .map((f) => f.path);
}

/** The largest chart a notebook shows, as the PNG kept inside it (base64), if it has one. */
export function chartIn(notebook: string): string | null {
  let cells: unknown;
  try {
    cells = (JSON.parse(notebook) as { cells?: unknown }).cells;
  } catch {
    return null;
  }
  let best = "";
  for (const cell of Array.isArray(cells) ? (cells as { outputs?: unknown }[]) : []) {
    const outputs = Array.isArray(cell.outputs) ? (cell.outputs as { data?: unknown }[]) : [];
    for (const { data } of outputs) {
      const png = (data as Record<string, unknown> | undefined)?.["image/png"];
      const text = Array.isArray(png) ? png.join("") : typeof png === "string" ? png : "";
      const clean = text.replace(/\s+/g, "");
      if (clean.length > best.length && /^[A-Za-z0-9+/]+=*$/.test(clean)) best = clean;
    }
  }
  return best.length > 4000 ? best : null;
}

/** Hosts where people put a project online, so a link there in a README is its live site. */
const HOSTED =
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(github\.io|vercel\.app|netlify\.app|pages\.dev|workers\.dev|onrender\.com|herokuapp\.com|web\.app|firebaseapp\.com|streamlit\.app|surge\.sh|fly\.dev|railway\.app|hf\.space|glitch\.me|replit\.app)(\/|$)/i;

/** The live site a README links to, when the words of the link say that is what it is. */
export function liveIn(readme: string): string | null {
  for (const m of readme
    .slice(0, 60_000)
    .matchAll(/\[([^\]\n]{1,120})\]\(\s*<?(https:\/\/[^)\s>]+)/g)) {
    const [, label = "", url = ""] = m;
    if (
      HOSTED.test(url) &&
      /\b(live|demo|site|website|app|try|visit|deployed|here|play)\b/i.test(label)
    )
      return url;
  }
  const said = /\b(?:live|demo|website|deployed)\b[^\n]{0,60}?(https:\/\/[^\s)>\]"'`*]+)/i.exec(
    readme.slice(0, 60_000),
  );
  const url = said?.[1]?.replace(/[.,;:]+$/, "");
  return url && HOSTED.test(url) ? url : null;
}
