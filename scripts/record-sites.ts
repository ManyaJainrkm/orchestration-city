/**
 * Films the front page of every project with a `live` address in the config, for the
 * gallery (docs/gallery-design.md). For each one it writes a short silent loop and a still
 *   apps/web/src/gallery/loops/<owner>__<name>.mp4 and .jpg
 * and then loops.json, which says what was filmed, where and when.
 *
 * It drives the Chrome installed on this computer, in a new empty profile, so nothing is
 * signed in and nothing needs installing. It only looks: it scrolls, moves the pointer and
 * presses the few buttons named in TOURS. It never fills in or sends a form.
 *
 * Usage: pnpm record:sites                 every project
 *        pnpm record:sites venn setu       only those whose name contains a word
 *        CHROME_PATH=... pnpm record:sites when Chrome is somewhere else
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readConfig } from "./resolved.ts";

const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = fileURLToPath(new URL("../apps/web/src/gallery/loops/", import.meta.url));
/** The page is laid out at this size, and the loop is saved smaller. */
const PAGE = { width: 1280, height: 800 };
const FILM = { width: 960, height: 600, fps: 24, bitsPerSecond: 1_100_000 };
/** The end of a loop fades into its start over this long, so it repeats without a jump. */
const FADE_MS = 600;
/** Pages filmed at once: more would starve each other and stutter. */
const AT_ONCE = 3;
/** Long enough for a sleeping host to wake, a tour and its loop; then the project is skipped. */
const LIMIT_MS = 130_000;

/** One thing the camera does. Times are in milliseconds. */
type Step =
  | { do: "hold"; ms: number }
  | { do: "scroll"; to: number; ms: number }
  | { do: "press"; text: string }
  | { do: "open"; hash: string }
  | { do: "circle"; ms: number };

interface Tour {
  /** Before filming: wait for this element, then this long for the page to settle. */
  ready?: string;
  settle?: number;
  before?: Step[];
  film: Step[];
  /** Left out of the picture. */
  hide?: string;
}

/** What to show of each project, by repo name. Anything not named here gets USUAL. */
const TOURS: Record<string, Tour> = {
  "venn-connections": {
    settle: 3500,
    film: [
      { do: "hold", ms: 1500 },
      { do: "scroll", to: 2750, ms: 7500 },
      { do: "hold", ms: 1000 },
    ],
  },
  "Sage-Project": {
    ready: "h1",
    settle: 2500,
    film: [
      { do: "hold", ms: 2200 },
      { do: "scroll", to: 5000, ms: 2600 },
      { do: "hold", ms: 1400 },
      { do: "scroll", to: 0, ms: 1800 },
      { do: "hold", ms: 700 },
    ],
  },
  "ManyaJainrkm.github.io": {
    settle: 3500,
    film: [
      { do: "hold", ms: 3600 },
      { do: "open", hash: "#projects" },
      { do: "hold", ms: 2000 },
      { do: "scroll", to: 5000, ms: 2600 },
      { do: "hold", ms: 1000 },
    ],
  },
  Harmoneyes: {
    settle: 1500,
    before: [
      { do: "press", text: "Hi" },
      { do: "hold", ms: 1500 },
    ],
    film: [{ do: "circle", ms: 8000 }],
  },
  "farmos-autopilot": {
    settle: 3000,
    before: [
      { do: "press", text: "5×" },
      { do: "press", text: "Run simulation" },
    ],
    film: [{ do: "hold", ms: 9000 }],
  },
  setu: {
    settle: 1500,
    // One line of small print names a vendor, which this repo never does, not even in a picture.
    hide: ".hero-note",
    film: [
      { do: "hold", ms: 1500 },
      { do: "scroll", to: 1600, ms: 6500 },
      { do: "hold", ms: 1000 },
    ],
  },
};
const USUAL: Tour = {
  settle: 3000,
  film: [
    { do: "hold", ms: 1500 },
    { do: "scroll", to: 1600, ms: 6500 },
    { do: "hold", ms: 1000 },
  ],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One page of the browser, spoken to over its debugging socket. */
interface Tab {
  send: (method: string, params?: object) => Promise<Record<string, unknown>>;
  /** Runs an expression in the page and gives back its value. */
  run: (expression: string) => Promise<unknown>;
  on: (method: string, fn: (params: Record<string, unknown>) => void) => void;
}

/** A page in a window of its own: Chrome stops drawing a tab that another one covers. */
async function openTab(port: string): Promise<Tab> {
  const at = `127.0.0.1:${port}`;
  const version = (await (await fetch(`http://${at}/json/version`)).json()) as {
    webSocketDebuggerUrl: string;
  };
  const browser = await connect(version.webSocketDebuggerUrl);
  const { targetId } = await browser.send("Target.createTarget", {
    url: "about:blank",
    newWindow: true,
    ...PAGE,
  });
  return connect(`ws://${at}/devtools/page/${String(targetId)}`);
}

async function connect(address: string): Promise<Tab> {
  const ws = new WebSocket(address);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const waiting = new Map<number, (m: Message) => void>();
  const listeners = new Map<string, (params: Record<string, unknown>) => void>();
  interface Message {
    id?: number;
    method?: string;
    params?: Record<string, unknown>;
    result?: Record<string, unknown>;
    error?: { message: string };
  }
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(String(e.data)) as Message;
    if (m.id !== undefined) {
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    } else if (m.method) listeners.get(m.method)?.(m.params ?? {});
  });
  let last = 0;
  const send: Tab["send"] = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++last;
      waiting.set(id, (m) =>
        m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {}),
      );
      ws.send(JSON.stringify({ id, method, params }));
    });
  const run: Tab["run"] = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(`in the page: ${JSON.stringify(r.exceptionDetails)}`);
    return (r.result as { value?: unknown }).value;
  };
  return { send, run, on: (method, fn) => listeners.set(method, fn) };
}

async function perform(tab: Tab, step: Step): Promise<void> {
  switch (step.do) {
    case "hold":
      return void (await sleep(step.ms));
    case "scroll":
      // Eased, one step a frame; past the end of the page it stops at the end.
      return void (await tab.run(`new Promise((done) => {
        const from = scrollY, t0 = performance.now();
        const to = Math.min(${String(step.to)}, document.documentElement.scrollHeight - innerHeight);
        const tick = (t) => {
          const u = Math.min(1, Math.max(0, (t - t0) / ${String(step.ms)}));
          scrollTo({ top: from + (to - from) * (u * u * (3 - 2 * u)), behavior: "instant" });
          if (u < 1) requestAnimationFrame(tick); else done(true);
        };
        requestAnimationFrame(tick);
      })`));
    case "press": {
      const found = await tab.run(`(() => {
        const b = [...document.querySelectorAll("button")]
          .find((e) => e.textContent.trim() === ${JSON.stringify(step.text)});
        b?.click();
        return Boolean(b);
      })()`);
      if (!found) throw new Error(`no button "${step.text}"`);
      return;
    }
    case "open":
      return void (await tab.run(`location.hash = ${JSON.stringify(step.hash)}; true`));
    case "circle": {
      const t0 = performance.now();
      for (let t = 0; t < step.ms; t = performance.now() - t0) {
        const a = (t / step.ms) * Math.PI * 4;
        await tab.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: PAGE.width / 2 + 460 * Math.cos(a),
          y: PAGE.height / 2 + 260 * Math.sin(a),
        });
        await sleep(30);
      }
    }
  }
}

interface Shot {
  /** Milliseconds since filming began. */
  at: number;
  jpeg: string;
}

/** Opens the page, waits for it, and films its tour. */
async function film(port: string, url: string, tour: Tour): Promise<Shot[]> {
  const tab = await openTab(port);
  await tab.send("Page.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", {
    ...PAGE,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const loaded = new Promise<void>((r) => tab.on("Page.loadEventFired", () => r()));
  await tab.send("Page.navigate", { url });
  // A free host that has gone to sleep can take most of a minute to answer.
  await Promise.race([loaded, sleep(75_000)]);
  for (let k = 0; tour.ready && k < 150; k++) {
    if (await tab.run(`document.querySelector(${JSON.stringify(tour.ready)}) !== null`)) break;
    await sleep(200);
  }
  await sleep(tour.settle ?? 0);
  if (tour.hide)
    await tab.run(
      `document.head.append(Object.assign(document.createElement("style"),
        { textContent: ${JSON.stringify(`${tour.hide} { visibility: hidden !important; }`)} })); true`,
    );
  for (const step of tour.before ?? []) await perform(tab, step);

  const shots: Shot[] = [];
  const t0 = performance.now();
  tab.on("Page.screencastFrame", (p) => {
    shots.push({ at: performance.now() - t0, jpeg: String(p.data) });
    void tab.send("Page.screencastFrameAck", { sessionId: p.sessionId });
  });
  await tab.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 });
  for (const step of tour.film) await perform(tab, step);
  await tab.send("Page.stopScreencast");
  const end = performance.now() - t0;
  await tab.send("Page.close");
  const first = shots[0];
  if (!first) throw new Error("nothing was filmed");
  return [...shots, { at: end, jpeg: shots.at(-1)?.jpeg ?? first.jpeg }];
}

/**
 * Turns the shots into a loop, in a blank tab of the same browser: it plays them onto a
 * canvas at an even rate, fading the end into the start, and records the canvas.
 */
async function develop(port: string, shots: readonly Shot[]) {
  const tab = await openTab(port);
  await tab.run("window.shots = []; true");
  for (let i = 0; i < shots.length; i += 12)
    await tab.run(`shots.push(...${JSON.stringify(shots.slice(i, i + 12))}); true`);
  const out = (await tab.run(`(async () => {
    const pics = await Promise.all(shots.map(async (s) => ({
      at: s.at,
      pic: await createImageBitmap(await (await fetch("data:image/jpeg;base64," + s.jpeg)).blob(),
        { resizeWidth: ${String(FILM.width)}, resizeHeight: ${String(FILM.height)}, resizeQuality: "high" }),
    })));
    const canvas = Object.assign(document.createElement("canvas"),
      { width: ${String(FILM.width)}, height: ${String(FILM.height)} });
    const g = canvas.getContext("2d");
    const end = pics.at(-1).at;
    const length = end - ${String(FADE_MS)};
    const at = (t) => { let k = 0; while (k + 1 < pics.length && pics[k + 1].at <= t) k++; return pics[k].pic; };
    // The loop starts after the fade's worth of film, and ends fading into those first shots.
    const draw = (t) => {
      g.globalAlpha = 1;
      g.drawImage(at(t + ${String(FADE_MS)}), 0, 0);
      const into = (t - (length - ${String(FADE_MS)})) / ${String(FADE_MS)};
      if (into > 0) { g.globalAlpha = Math.min(1, into); g.drawImage(at(t - length + ${String(FADE_MS)}), 0, 0); }
    };
    draw(0);
    const still = canvas.toDataURL("image/jpeg", 0.82);
    const stream = canvas.captureStream(0);
    const type = "video/mp4;codecs=avc1.4d401f";
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: ${String(FILM.bitsPerSecond)} });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.start();
    const step = 1000 / ${String(FILM.fps)}, t0 = performance.now();
    for (let k = 0; k * step < length; k++) {
      while (performance.now() - t0 < k * step) await new Promise((r) => setTimeout(r, 2));
      draw(k * step);
      stream.getVideoTracks()[0].requestFrame();
    }
    rec.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { mp4: btoa(s), jpg: still.slice(still.indexOf(",") + 1), seconds: Math.round(length / 100) / 10 };
  })()`)) as { mp4: string; jpg: string; seconds: number };
  await tab.send("Page.close");
  return out;
}

async function within<T>(ms: number, work: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`gave up after ${String(ms / 1000)} s`)), ms);
  });
  try {
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
  }
}

const words = process.argv.slice(2).map((w) => w.toLowerCase());
const live = Object.entries(readConfig().live ?? {}).filter(
  ([repo]) => words.length === 0 || words.some((w) => repo.toLowerCase().includes(w)),
);
if (live.length === 0) throw new Error("no project with a live address matches");
if (!existsSync(CHROME)) throw new Error(`no Chrome at ${CHROME}; set CHROME_PATH`);

mkdirSync(OUT, { recursive: true });
const list = join(OUT, "loops.json");
const loops = (existsSync(list) ? JSON.parse(readFileSync(list, "utf8")) : {}) as Record<
  string,
  { url: string; filmedOn: string; seconds: number }
>;

const profile = mkdtempSync(join(tmpdir(), "record-sites-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--mute-audio",
    "--hide-scrollbars",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "about:blank",
  ],
  { stdio: "ignore" },
);
const failed: string[] = [];
try {
  const portFile = join(profile, "DevToolsActivePort");
  for (let k = 0; k < 100 && !existsSync(portFile); k++) await sleep(100);
  await sleep(300);
  const port = readFileSync(portFile, "utf8").split("\n")[0] ?? "";
  const queue = [...live];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [repo, url] = next;
        const name = repo.slice(repo.indexOf("/") + 1);
        try {
          const [shots, { mp4, jpg, seconds }] = await within(LIMIT_MS, async () => {
            const taken = await film(port, url, TOURS[name] ?? USUAL);
            return [taken, await develop(port, taken)] as const;
          });
          const file = join(OUT, repo.replace("/", "__"));
          const bytes = Buffer.from(mp4, "base64");
          writeFileSync(`${file}.mp4`, bytes);
          writeFileSync(`${file}.jpg`, Buffer.from(jpg, "base64"));
          loops[repo] = { url, filmedOn: new Date().toLocaleDateString("en-CA"), seconds };
          console.log(
            `${repo}: ${String(shots.length)} shots, ${String(seconds)} s, ${String(Math.round(bytes.length / 1024))} KB`,
          );
        } catch (err) {
          failed.push(repo);
          console.error(`${repo}: not filmed, the old loop is kept. ${String(err)}`);
        }
      }
    }),
  );
} finally {
  const gone = new Promise((r) => chrome.once("exit", r));
  chrome.kill();
  await gone;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
// In the config's order, which is the order the gallery hangs them in; gone ones drop out.
const order = Object.keys(readConfig().live ?? {});
const sorted = Object.fromEntries(order.flatMap((r) => (loops[r] ? [[r, loops[r]]] : [])));
writeFileSync(list, `${JSON.stringify(sorted, null, 2)}\n`);
process.exit(failed.length > 0 ? 1 : 0);
