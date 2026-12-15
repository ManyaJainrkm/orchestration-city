/**
 * Minimal score player for listening during development (PLAN 5, Days 4 to 5).
 * Web Audio directly, from the shared trigger plan. The hall stage adds the shared
 * transport that visuals read from (PLAN 4.8).
 */
import { parseSfz, plan, type Orchestra, type Trigger } from "@orchestration-city/player";
import { Score } from "@orchestration-city/schema";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const repoSelect = $<HTMLSelectElement>("repo");
const status = $<HTMLParagraphElement>("status");
const rows = $<HTMLTableSectionElement>("phrases");

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sources: AudioBufferSourceNode[] = [];
let timer = 0;
const buffers = new Map<string, AudioBuffer>();

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`);
  return res.json();
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`);
  return res.text();
}

async function orchestra(): Promise<Orchestra> {
  const sfz = async (name: string) => parseSfz(await getText(`/samples/sfz/${name}`));
  return {
    violin: await sfz("ViolinEnsSusVib.sfz"),
    viola: await sfz("ViolaEnsSusVib.sfz"),
    violaShort: await sfz("ViolaEnsSpic.sfz"),
    cello: await sfz("CelloEnsSusVib.sfz"),
    bass: await sfz("ContrabassSusVB.sfz"),
  };
}

async function buffer(audio: AudioContext, path: string): Promise<AudioBuffer> {
  const known = buffers.get(path);
  if (known) return known;
  const res = await fetch(`/samples/${path.split("/").map(encodeURIComponent).join("/")}`);
  const decoded = await audio.decodeAudioData(await res.arrayBuffer());
  buffers.set(path, decoded);
  return decoded;
}

function schedule(audio: AudioContext, out: AudioNode, t: Trigger, at: number, buf: AudioBuffer) {
  const src = audio.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = t.rate;
  const env = audio.createGain();
  const start = at + t.time;
  env.gain.setValueAtTime(t.gain, start);
  env.gain.setValueAtTime(t.gain, start + t.hold);
  env.gain.linearRampToValueAtTime(0, start + t.hold + t.release);
  src.connect(env).connect(out);
  src.start(start);
  src.stop(start + t.hold + t.release + 0.05);
  sources.push(src);
}

function stop() {
  for (const s of sources) s.stop();
  sources = [];
  window.clearInterval(timer);
  for (const r of rows.querySelectorAll("tr")) r.classList.remove("now");
  status.textContent = "Stopped.";
}

async function play() {
  stop();
  const file = repoSelect.value;
  const score = Score.parse(await getJson(`/score/${file}`));
  showPhrases(score);
  ctx ??= new AudioContext();
  await ctx.resume();
  if (!master) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 12;
    master = ctx.createGain();
    master.gain.value = 0.3;
    master.connect(limiter).connect(ctx.destination);
  }
  const triggers = plan(score, await orchestra());
  const needed = [...new Set(triggers.map((t) => t.sample))];
  status.textContent = `Loading ${String(needed.length)} samples...`;
  const audio = ctx;
  const loaded = await Promise.all(needed.map(async (p) => [p, await buffer(audio, p)] as const));
  const byPath = new Map(loaded);
  const at = audio.currentTime + 0.2;
  for (const t of triggers) {
    const buf = byPath.get(t.sample);
    if (buf && master) schedule(audio, master, t, at, buf);
  }
  const secondsPerBar = (60 / score.bpm) * 4;
  status.textContent = `Playing ${file.replace(/\.json$/, "")}: ${String(score.lengthTicks / 16)} bars, fullness ${String(score.layers.fullness)}, CI ${score.layers.ci}.`;
  timer = window.setInterval(() => {
    const tick = ((audio.currentTime - at) / secondsPerBar) * 16;
    score.phrases.forEach((p, i) => {
      rows.children[i]?.classList.toggle("now", p.start <= tick && tick < p.start + p.length);
    });
  }, 100);
}

function showPhrases(score: Score) {
  rows.replaceChildren(
    ...score.phrases.map((p) => {
      const tr = document.createElement("tr");
      for (const text of [
        String(p.start / 16 + 1),
        p.role,
        p.reach,
        p.symbol.split("/").slice(2).join("/"),
        p.devices.join(", "),
      ]) {
        const td = document.createElement("td");
        td.textContent = text; // repo-derived strings render as text only
        tr.append(td);
      }
      return tr;
    }),
  );
}

async function init() {
  const files = (await getJson("/score/")) as string[];
  for (const f of files) repoSelect.append(new Option(f.replace(/\.json$/, ""), f));
  $<HTMLButtonElement>("play").addEventListener("click", () => {
    play().catch((err: unknown) => {
      status.textContent = `Could not play: ${String(err)}`;
    });
  });
  $<HTMLButtonElement>("stop").addEventListener("click", stop);
}

init().catch((err: unknown) => {
  status.textContent = `Could not load scores: ${String(err)}`;
});
