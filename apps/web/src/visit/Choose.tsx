/** Picking which repos of an account become concert halls. */
import { useEffect, useState } from "react";
import { date, plural } from "../lib.ts";
import { slugOf, type Visit, waysTo } from "../ways.ts";
import { GithubError, type GithubProblem, type Listed, listRepos, listTeams } from "./github.ts";
import { chance, chooseHalls, MOST_HALLS } from "./rules.ts";
import { gh } from "./store.ts";
import { Trouble } from "./Building.tsx";

export function Choose({ visit }: { visit: Visit }) {
  const [repos, setRepos] = useState<Listed[] | null>(null);
  const [problem, setProblem] = useState<GithubProblem | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const { login } = visit;
  const before = visit.picked.join();
  useEffect(() => {
    const stop = new AbortController();
    Promise.all([
      listRepos(gh, login, stop.signal),
      listTeams(gh, login, stop.signal).catch((): Listed[] => []),
    ]).then(
      ([own, teams]) => {
        if (stop.signal.aborted) return;
        setRepos([...teams, ...own].filter((r) => r.size > 0));
        const chosen = chooseHalls(own, before ? before.split(",") : [], teams);
        setPicked(new Set(chosen.map((r) => slugOf(login, r))));
      },
      (err: unknown) => {
        if (!stop.signal.aborted)
          setProblem(err instanceof GithubError ? err.problem : { kind: "unreachable" });
      },
    );
    return () => stop.abort();
  }, [login, before]);

  if (problem) return <Trouble visit={visit} problem={problem} />;
  const full = picked.size >= MOST_HALLS;
  return (
    <section className="building" aria-labelledby="choose-title">
      <h1 id="choose-title" tabIndex={-1}>
        Pick the concert halls of {login}
      </h1>
      {!repos && <p aria-busy="true">Asking GitHub for the public repos...</p>}
      {repos && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            location.hash = waysTo({ login, picked: [...picked] }).plaza;
          }}
        >
          <p>
            Up to {MOST_HALLS}. The other repos keep a picture in the Conservatoire. Projects of
            other accounts come first.{" "}
            {repos.length >= 100 && "After them, the 100 most recently updated. "}
          </p>
          <ul className="picker">
            {repos.map((r) => {
              const name = slugOf(login, r);
              const on = picked.has(name);
              const none = chance(r) === 0;
              return (
                <li key={name}>
                  <label className={none ? "unlikely" : undefined}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && full}
                      onChange={() => {
                        const next = new Set(picked);
                        if (on) next.delete(name);
                        else next.add(name);
                        setPicked(next);
                      }}
                    />
                    <span className="name">{name}</span>
                    <span className="where">
                      {[
                        r.language ?? (r.fork ? "language not listed" : "no code language"),
                        r.fork && "fork",
                        r.archived && "archived",
                        r.stars > 0 && plural(r.stars, "star"),
                        date(r.pushedAt),
                        none && "nothing here the city can play",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="picker-foot">
            <button type="submit" className="button" disabled={picked.size === 0}>
              Build the city with {plural(picked.size, "hall")}
            </button>
            {full && <span className="where"> That is the most one city holds.</span>}
          </p>
        </form>
      )}
    </section>
  );
}
