/**
 * The visitor's city being built, or built: one at a time, kept while the page is open, and
 * in the tab's own storage so that a reload shows it at once.
 */
import { City, RepoFiles, Score } from "@orchestration-city/schema";
import { useCallback, useSyncExternalStore } from "react";
import type { Visit } from "../ways.ts";
import { type Built, buildCity, NothingToShow, type Step } from "./build.ts";
import { download } from "./download.ts";
import { Github, GithubError, type GithubProblem, type Listed } from "./github.ts";
import { Readers } from "./readers.ts";

export type VisitState =
  | { kind: "building"; steps: readonly Step[]; repos: readonly Listed[] }
  | { kind: "ready"; built: Built }
  | { kind: "failed"; problem: GithubProblem | { kind: "nothing" } | { kind: "broken" } };

const shelf = (() => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return null; // storage is switched off in this browser
  }
})();

export const gh = new Github({ shelf });

/** With a number that goes up whenever `Built` changes its shape. */
const SAVED = "city 2";
/** A saved city goes stale after this long, as GitHub's answers do. */
const FRESH_MS = 60 * 60 * 1000;

const keyOf = (v: Visit) =>
  [v.login, ...[...v.picked].sort()].map((s) => s.toLowerCase()).join("/");

const states = new Map<string, VisitState>();
const listeners = new Set<() => void>();
let running: { key: string; stop: AbortController } | null = null;

function set(key: string, state: VisitState) {
  states.set(key, state);
  for (const l of listeners) l();
}

function saved(key: string): Built | null {
  try {
    const text = shelf?.getItem(SAVED);
    if (!text) return null;
    const value = JSON.parse(text) as { key: string; built: Built };
    if (value.key !== key || Date.now() - Date.parse(value.built.builtAt) > FRESH_MS) return null;
    return {
      ...value.built,
      city: City.parse(value.built.city),
      scores: Object.fromEntries(
        Object.entries(value.built.scores).map(([name, s]) => [name, Score.parse(s)]),
      ),
      files: Object.fromEntries(
        Object.entries(value.built.files).map(([name, f]) => [name, RepoFiles.parse(f)]),
      ),
    };
  } catch {
    return null;
  }
}

function save(key: string, built: Built) {
  try {
    shelf?.setItem(SAVED, JSON.stringify({ key, built }));
  } catch {
    // Too large for the tab's storage: a reload builds it again, from GitHub's kept answers.
  }
}

async function start(visit: Visit, key: string) {
  running?.stop.abort();
  const stop = new AbortController();
  running = { key, stop };
  set(key, { kind: "building", steps: [], repos: [] });
  const readers = new Readers();
  try {
    const built = await buildCity(visit.login, visit.picked, {
      gh,
      read: (ask, onProgress) => readers.read(ask, onProgress),
      download: (urls) => download(urls),
      answers: async (url) => (await fetch(url, { method: "HEAD", credentials: "omit" })).ok,
      onSteps: (steps, repos) => {
        if (!stop.signal.aborted) set(key, { kind: "building", steps, repos });
      },
      signal: stop.signal,
    });
    if (built.missed.length === 0) save(key, built);
    set(key, { kind: "ready", built });
  } catch (err) {
    if (stop.signal.aborted) {
      states.delete(key);
      return;
    }
    if (!(err instanceof GithubError) && !(err instanceof NothingToShow)) console.error(err);
    set(key, {
      kind: "failed",
      problem:
        err instanceof GithubError
          ? err.problem
          : { kind: err instanceof NothingToShow ? "nothing" : "broken" },
    });
  } finally {
    readers.close();
    if (running.stop === stop) running = null;
  }
}

/** Builds again: what GitHub already answered is not asked for twice. */
export function retry(visit: Visit) {
  void start(visit, keyOf(visit));
}

/** The city of a GitHub username, building it the first time it is asked for. */
export function useVisit(visit: Visit | undefined): VisitState | null {
  const key = visit ? keyOf(visit) : null;
  const subscribe = useCallback(
    (heard: () => void) => {
      listeners.add(heard);
      if (visit && key && !states.has(key)) {
        const kept = saved(key);
        if (kept) set(key, { kind: "ready", built: kept });
        else void start(visit, key);
      }
      return () => listeners.delete(heard);
    },
    // `key` stands for `visit`, which is a new object at every step to another page.
    [key],
  );
  return useSyncExternalStore(subscribe, () => (key ? (states.get(key) ?? null) : null));
}
