import { describe, expect, it } from "vitest";
import {
  chartIn,
  imagesOf,
  liveIn,
  notebooksOf,
  pagesOf,
  pathFrom,
  shownIn,
} from "../src/gallery/find.ts";
import {
  absolute,
  addressesIn,
  filledShare,
  filled,
  latinOnly,
  needsScripts,
  stillCss,
  WAITING,
} from "../src/gallery/page.ts";
import { framed, inOrder, mayFrame, type Picture } from "../src/gallery/pictures.ts";
import {
  type Eyes,
  type Found,
  KEEP_BACK,
  lookFor,
  type Seen,
  socialCard,
} from "../src/gallery/search.ts";
import { applied, declared, tailwindFor, themeIn } from "../src/gallery/tailwind.ts";
import { GithubError } from "../src/visit/github.ts";

const files = (...paths: (string | [string, number])[]) =>
  paths.map((p) =>
    typeof p === "string" ? { path: p, size: 50_000 } : { path: p[0], size: p[1] },
  );
const best = (readme: string, list: ReturnType<typeof files> | null = null) =>
  imagesOf({
    owner: "ada",
    name: "tool",
    readme: readme ? { path: "README.md", text: readme } : null,
    files: list,
  }).map((c) => c.at);

describe("what a README shows", () => {
  it("reads Markdown, references and tags, with the heading each stands under", () => {
    const shown = shownIn(
      [
        "# Tool",
        "![The board](docs/a.png 'title') and [![CI](https://x.test/badge.svg)](https://x.test)",
        "## Screenshots",
        '<p><img width="600" src="docs/b.png" alt="Main view"></p>',
        "![Second][two]",
        "```",
        "![not this](no.png)",
        "```",
        "[two]: docs/c.png",
      ].join("\n"),
    );
    expect(shown.map((s) => s.src)).toEqual([
      "docs/a.png",
      "https://x.test/badge.svg",
      "docs/b.png",
      "docs/c.png",
    ]);
    expect(shown[2]).toEqual({ src: "docs/b.png", alt: "Main view", under: "Screenshots" });
  });

  it("leaves out icons that are small on purpose", () => {
    expect(shownIn('<img src="a.png" width="40"><img src="b.png" width="100%">')).toHaveLength(1);
  });
});

describe("which images are tried", () => {
  it("takes an image called like the repo", () => {
    const named = (name: string, file: string) =>
      imagesOf({ owner: "ada", name, readme: null, files: files(file) }).map((c) => c.at);
    expect(named("10-projects-10-hours", "10Hours10Projects.png")).toHaveLength(1);
    expect(named("app-ideas", "app-ideas.png")).toHaveLength(1);
    expect(named("app-ideas", "coffee.png")).toEqual([]);
  });

  it("takes the screenshot, never the logo, the badge or a photo from the data", () => {
    const readme = [
      "![logo](assets/logo.png)",
      "![build](https://img.shields.io/x.png)",
      "![](assets/IMG_2.png)",
      "## Demo",
      "![Dashboard](assets/dash.png)",
    ].join("\n");
    const repo = files("assets/logo.png", "assets/IMG_2.png", "assets/dash.png", "test/shot.png");
    expect(best(readme, repo)).toEqual(["assets/dash.png", "assets/IMG_2.png"]);
  });

  it("finds a poster nobody linked to, and not a folder of data", () => {
    const cats = Array.from({ length: 60 }, (_, i) => `images/cat${String(i)}.jpg`);
    expect(best("", files("final_poster.png", "images/logo.png", ...cats))).toEqual([
      "final_poster.png",
    ]);
    expect(best("", files("node_modules/x/screenshot.png", "app/res/mipmap-hdpi/ui.png"))).toEqual(
      [],
    );
  });

  it("knows a file of this repo by its GitHub address, and skips one that is gone", () => {
    const readme =
      "![Preview](https://github.com/Ada/Tool/blob/main/docs/view.png?raw=true) ![Demo](docs/gone.gif)";
    expect(best(readme, files("docs/view.png"))).toEqual(["docs/view.png"]);
  });

  it("leaves out sponsors, and the picture of the template it started from", () => {
    expect(best("## Sponsors\n![Acme](acme.jpg)", files("acme.jpg"))).toEqual([]);
    const template = "![basics](https://github.com/withastro/astro/assets/1/a.png)";
    expect(best(template)).toEqual([]);
    expect(best("![basics](https://github.com/ada/tool/assets/1/a.png)")).toHaveLength(1);
    expect(best("![basics](https://github.com/user-attachments/assets/a)")).toHaveLength(1);
  });

  it("only takes other hosts over https", () => {
    expect(best("![Demo screenshot](http://x.test/a.png)")).toEqual([]);
    expect(best("![Demo screenshot](https://i.imgur.com/a.png)")).toEqual([
      "https://i.imgur.com/a.png",
    ]);
  });
});

it("resolves links inside the repo and never above it", () => {
  expect(pathFrom("docs/readme.md", "../img/a%20b.png?raw=true")).toBe("img/a b.png");
  expect(pathFrom("docs/readme.md", "/img/a.png")).toBe("img/a.png");
  expect(pathFrom("README.md", "../../secret.png")).toBeNull();
  expect(pathFrom("README.md", "javascript:alert(1)")).toBeNull();
});

it("puts the front page before other pages, and leaves out manuals", () => {
  expect(
    pagesOf(
      files(
        "docs/index.html",
        "index.html",
        "report/poster.html",
        "coverage/index.html",
        "a/b/c/x.html",
      ),
    ),
  ).toEqual(["index.html", "docs/index.html", "report/poster.html"]);
});

it("finds the largest chart in a notebook", () => {
  const png = (n: number) => ({ data: { "image/png": ["A".repeat(n), "\n"] } });
  const notebook = JSON.stringify({
    cells: [{ outputs: [png(5000), png(9000)] }, { outputs: [{ text: "x" }] }, {}],
  });
  expect(chartIn(notebook)).toHaveLength(9000);
  expect(chartIn(JSON.stringify({ cells: [{ outputs: [png(100)] }] }))).toBeNull();
  expect(chartIn("not json")).toBeNull();
  expect(notebooksOf(files("a/b/deep.ipynb", "top.ipynb", ".ipynb_checkpoints/top.ipynb"))).toEqual(
    ["top.ipynb", "a/b/deep.ipynb"],
  );
});

it("finds a live site only where people host projects", () => {
  expect(liveIn("[Live demo](https://ada-tool.vercel.app)")).toBe("https://ada-tool.vercel.app");
  expect(liveIn("Website: https://ada.github.io/tool.")).toBe("https://ada.github.io/tool");
  expect(liveIn("[Demo](https://evil.example/)")).toBeNull();
  expect(liveIn("[Docs](https://react.vercel.app)")).toBeNull();
});

describe("drawing a page as a picture", () => {
  it("sizes a style sheet for a still picture", () => {
    expect(stillCss(".a{height:100vh;width:50vw;position:fixed}")).toBe(
      ".a{height:800px;width:640px;position:absolute}",
    );
    expect(stillCss("html, body{color:red}\nhtml{font-size:62.5%} .html{a:b}")).toBe(
      ":is(html,:root), body{color:red}\n:is(html,:root){font-size:62.5%} .html{a:b}",
    );
    expect(stillCss('@import url("x.css"); .a{b:c}').trim()).toBe(".a{b:c}");
  });

  it("puts files inside, and nothing it did not fetch", () => {
    const css = `.a{background:url("i.png")} .b{background:url(https://x.test/spy.gif)} .c{mask:url(#m)}`;
    expect(addressesIn(css)).toEqual(["i.png", "https://x.test/spy.gif"]);
    expect(filled(css, (l) => (l === "i.png" ? "data:image/png;base64,AA" : null))).toBe(
      `.a{background:url("data:image/png;base64,AA")} .b{background:url("data:,")} .c{mask:url(#m)}`,
    );
  });

  it("keeps only the fonts the page most likely uses", () => {
    const face = (range: string) => `@font-face{font-family:A;unicode-range:${range}}`;
    expect(latinOnly(face("U+0000-00FF, U+0131") + face("U+0400-045F"))).toBe(
      face("U+0000-00FF, U+0131"),
    );
  });

  it("knows a page that is nothing without its scripts or its server", () => {
    expect(needsScripts("<h1>{{ title }}</h1>")).not.toBeNull();
    expect(needsScripts("<script>const a = `{{x}}`</script><h1>Hi</h1>")).toBeNull();
  });

  it("tells a full page from one its scripts would have filled", () => {
    const page = (share: number) =>
      Uint8ClampedArray.from({ length: 4000 }, (_, i) =>
        Math.floor(i / 4) < share * 1000 ? i % 200 : 250,
      );
    expect(filledShare(page(0))).toBe(0);
    expect(filledShare(page(0.3))).toBeCloseTo(0.3, 1);
  });

  it("knows the marks a page takes off when it has loaded", () => {
    for (const mark of ["is-preload", "is-loading", "loading", "preload", "no-js", "not-loaded"])
      expect(WAITING.test(mark)).toBe(true);
    for (const mark of ["loaded", "is-loaded", "download", "dark", "js"])
      expect(WAITING.test(mark)).toBe(false);
  });

  it("fetches over https and nothing else", () => {
    expect(absolute("a.css", "https://x.test/b/")).toBe("https://x.test/b/a.css");
    expect(absolute("http://x.test/a.css", "https://x.test/")).toBeNull();
    expect(absolute("file:///etc/passwd", "https://x.test/")).toBeNull();
    expect(absolute("https://me:pw@x.test/", "https://x.test/")).toBeNull();
  });
});

// ------------------------------------------------------------------ the search as a whole

/** A web made up for the tests: what each address holds. Anything else is not there. */
function world(web: Record<string, string>, tree: string[] | null, left = 50) {
  const asked: string[] = [];
  let lists = 0;
  const seen = (src: string): Seen => ({
    src,
    width: 1280,
    height: 800,
    copy: {} as CanvasImageSource,
  });
  const eyes: Eyes = {
    see: async (file) => ((await file.text()).startsWith("image") ? seen("image") : null),
    glimpse: (address) =>
      Promise.resolve(address.includes("only-link") ? { ...seen(address), copy: null } : null),
    draw: async (html, _, get) =>
      html.includes("needs scripts")
        ? null
        : {
            canvas: {} as HTMLCanvasElement,
            styled: html.includes("/style.css")
              ? (await get("https://raw.githubusercontent.com/style.css")) !== null
              : !html.includes("bare"),
          },
    keep: () => Promise.resolve(seen("page")),
  };
  const gh = {
    budget: { left, limit: 60, resetsAt: new Date(0) },
    get: <T>() => {
      lists++;
      if (!tree) return Promise.reject(new GithubError({ kind: "limit", resetsAt: null }));
      return Promise.resolve({ cut: false, files: files(...tree) } as T);
    },
  };
  const raw = "https://raw.githubusercontent.com/ada/tool/HEAD/";
  const get = (url: string) => {
    asked.push(url);
    const at = url.startsWith(raw) ? url.slice(raw.length) : url;
    const body = web[at];
    return Promise.resolve(body === undefined ? null : new Blob([body]));
  };
  const look = (live: string | null = null) =>
    lookFor({ owner: "ada", name: "tool", commit: null, live }, { gh, get, eyes });
  return { look, asked, lists: () => lists };
}
const SHOT = "## Screenshots\n![Dashboard](docs/shot.png)";

describe("looking for a repo's picture", () => {
  it("shows the live site first, then a page in the repo, then a screenshot", async () => {
    const web = {
      "https://ada.github.io/tool/": "<h1>Live</h1>",
      "index.html": "<h1>Page</h1>",
      "README.md": SHOT,
      "docs/shot.png": "image",
    };
    const live = await world(web, []).look("https://ada.github.io/tool/");
    expect(live.found).toMatchObject({ kind: "page", from: "live" });
    const page = await world(web, []).look();
    expect(page.found).toMatchObject({ kind: "page", from: "repo", what: "index.html" });
    const app = { ...web, "index.html": "needs scripts" };
    const shot = world(app, []);
    expect((await shot.look()).found).toMatchObject({ kind: "image", from: "readme" });
    // None of it needed GitHub's list of files.
    expect(shot.lists()).toBe(0);
  });

  it("asks for the list of files only when nothing else was found", async () => {
    const w = world({ "README.md": "Words.", "poster.png": "image" }, ["poster.png"]);
    expect((await w.look()).found).toMatchObject({ kind: "image", what: "poster.png" });
    expect(w.lists()).toBe(1);
  });

  it("looks through the files before settling for an image that says nothing", async () => {
    const web = { "README.md": "![](a.jpg)", "a.jpg": "image", "dashboard.png": "image" };
    const w = world(web, ["a.jpg", "dashboard.png"]);
    expect((await w.look()).found?.what).toBe("dashboard.png");
    // Without the list, it is better than nothing.
    expect((await world(web, null).look()).found?.what).toBe("a.jpg");
  });

  it("stops asking when few requests are left, and says so", async () => {
    const w = world({ "README.md": "Words." }, ["poster.png"], KEEP_BACK);
    expect(await w.look()).toEqual({ found: null, limited: true });
    expect(w.lists()).toBe(0);
    expect((await world({}, null).look()).limited).toBe(true);
  });

  it("finds a page's styles from the site's root, and prefers a screenshot to a bare page", async () => {
    const styled = world({ "index.html": "/style.css", "style.css": "a{}" }, []);
    expect((await styled.look()).found?.kind).toBe("page");
    expect(styled.asked).toContain("https://raw.githubusercontent.com/ada/tool/HEAD/style.css");
    const bare = { "index.html": "bare", "README.md": SHOT, "docs/shot.png": "image" };
    expect((await world(bare, []).look()).found?.kind).toBe("image");
    expect((await world({ "index.html": "bare" }, []).look()).found?.kind).toBe("page");
  });

  it("keeps a picture that may only be linked to for last", async () => {
    const w = world({ "README.md": "![Demo](https://x.test/only-link)" }, []);
    expect((await w.look()).found).toMatchObject({ src: "https://x.test/only-link", copy: null });
  });
});

it("reads the card a page gives to other sites", () => {
  const card = (html: string) => socialCard(html, "https://ada.github.io/tool/");
  expect(card('<meta property="og:image" content="/card.png">')).toBe(
    "https://ada.github.io/card.png",
  );
  expect(card('<meta property="og:title" content="x">')).toBeNull();
  expect(card('<meta property="og:image" content="http://x.test/a.png">')).toBeNull();
});

it("frames pages like the films, and lets tall pictures glide", () => {
  const found = (kind: Found["kind"], width: number, height: number) =>
    framed({ kind, width, height } as Found);
  expect(found("page", 1280, 2560)).toEqual({ shape: 1.6, part: 0.3125 });
  expect(found("image", 1600, 900)).toEqual({ shape: 1600 / 900, part: 1 });
  expect(found("image", 400, 2000)).toEqual({ shape: 0.75, part: 0.2 / 0.75 });
});

it("hangs front pages first and painted posters last", () => {
  const p = (key: string, kind: Found["kind"] | null, copy = true) =>
    ({
      key,
      loop: null,
      print: null,
      found: kind && { kind, copy: copy ? {} : null },
    }) as unknown as Picture;
  const order = inOrder([
    p("a", null),
    p("b", "chart"),
    p("c", "image", false),
    p("d", "page"),
    p("e", "image"),
  ]);
  expect(order.map((o) => o.key).join("")).toBe("debac");
});

it("offers the live site in its frame only where that is allowed", () => {
  expect(mayFrame("https://ada.github.io/tool/")).toBe(true);
  expect(mayFrame("https://github.io.evil.example/")).toBe(false);
  expect(mayFrame("https://example.com/")).toBe(false);
});

describe("Tailwind's classes, written out without its script", () => {
  const theme = themeIn(`tailwind.config = { theme: { extend: {
    colors: { brand: { 500: '#123456', DEFAULT: '#abcdef' }, ink: "rgb(1, 2, 3)" },
    fontFamily: { sans: ['Inter', 'sans-serif'] } } } }`);
  it("knows sizes, colours and shares", () => {
    expect(declared("p-4")).toBe("padding:1rem");
    expect(declared("px-2.5")).toBe("padding-left:0.625rem;padding-right:0.625rem");
    expect(declared("-mt-8")).toBe("margin-top:calc(-1 * 2rem)");
    expect(declared("w-1/2")).toBe("width:50.0000%");
    expect(declared("max-w-[1200px]")).toBe("max-width:1200px");
    expect(declared("bg-slate-900")).toBe("background-color:#0f172a");
    expect(declared("border-red-500")).toBe("border-color:#ef4444");
    expect(declared("border-b-2")).toBe("border-bottom-width:2px");
    expect(declared("rounded-t-lg")).toBe(
      "border-top-left-radius:0.5rem;border-top-right-radius:0.5rem",
    );
    expect(declared("text-3xl")).toBe("font-size:1.875rem;line-height:2.25rem");
    expect(declared("bg-white/10")).toContain("#ffffff 10%");
  });
  it("reads the page's own colours and typefaces", () => {
    expect(declared("bg-brand-500", theme)).toBe("background-color:#123456");
    expect(declared("text-brand", theme)).toBe("color:#abcdef");
    expect(declared("text-ink", theme)).toBe("color:rgb(1, 2, 3)");
    expect(declared("font-sans", theme)).toBe("font-family:'Inter', 'sans-serif'");
  });
  it("leaves out what it does not know, and what could end a rule early", () => {
    expect(declared("card")).toBeNull();
    expect(declared("constructor")).toBeNull();
    expect(declared("w-[1px;}body{display:none]")).toBeNull();
  });
  it("lays the page out for a wide screen at rest", () => {
    const css = tailwindFor(
      ["md:flex", "hidden", "hover:p-8", "px-6", "p-4", "dark:bg-black"],
      theme,
    );
    expect(css.indexOf(".hidden{")).toBeLessThan(css.indexOf(".md\\:flex{"));
    expect(css.indexOf(".p-4{")).toBeLessThan(css.indexOf(".px-6{"));
    expect(css).not.toContain("hover");
    expect(css).not.toContain("dark");
    expect(applied(".btn{@apply p-4 font-bold;}", theme)).toBe(
      ".btn{padding:1rem;font-weight:700;}",
    );
  });
});
