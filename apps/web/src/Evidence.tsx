import type { EvidenceSymbol, RepoCard } from "@orchestration-city/schema";
import { useMemo, useState } from "react";
import { Ci } from "./Ci.tsx";
import type { Ways } from "./ways.ts";
import { percent, permalink, place, plural, REACH_TEXT, repoUrl } from "./lib.ts";

const REACHES: EvidenceSymbol["reach"][] = ["entry", "resolved", "inferred", "unreferenced"];

export function Evidence({ repo, ways }: { repo: RepoCard; ways: Ways }) {
  const [reach, setReach] = useState<EvidenceSymbol["reach"] | "all">("all");
  const counts = useMemo(() => {
    const c = { entry: 0, resolved: 0, inferred: 0, unreferenced: 0 };
    for (const e of repo.evidence) c[e.reach] += 1;
    return c;
  }, [repo]);
  const shown = reach === "all" ? repo.evidence : repo.evidence.filter((e) => e.reach === reach);
  const { code } = repo;

  return (
    <section className="evidence">
      <p>
        <a href={ways.list}>All projects</a>
      </p>
      <h1 tabIndex={-1}>
        {ways.login ? "The code of" : "Evidence:"}{" "}
        <a href={repoUrl(repo)}>
          {repo.owner}/{repo.name}
        </a>
      </h1>
      {repo.summary && <p className="summary">{repo.summary}</p>}

      <dl className="facts wide">
        <div>
          <dt>CI</dt>
          <dd>
            <Ci repo={repo} detail />
          </dd>
        </div>
        <div>
          <dt>Code read</dt>
          <dd>
            {plural(code.lines, "line")} in {plural(code.analyzedFiles, "file")}.{" "}
            {code.failedFiles > 0 && <>{plural(code.failedFiles, "file")} could not be parsed. </>}
            {plural(code.skippedFiles, "file")} skipped (generated, vendored, too large or other
            languages).
            {code.unreadFiles > 0 && (
              <> {plural(code.unreadFiles, "more file")} not read, to keep the download small.</>
            )}
          </dd>
        </div>
        {repo.ownership === "team" && repo.owned && (
          <div>
            <dt>What I owned</dt>
            <dd>{repo.owned}</dd>
          </div>
        )}
        {repo.ownership === "own" && !ways.login && (
          <div>
            <dt>In my commits</dt>
            <dd>
              {percent(code.ownerLines, code.lines)} of the lines, by git blame
              {code.templateLines > 0 && (
                <>, not counting {plural(code.templateLines, "line")} of starter template</>
              )}
              .
            </dd>
          </div>
        )}
        <div>
          <dt>Commit</dt>
          <dd>
            <a href={`${repoUrl(repo)}/tree/${repo.commit}`}>
              <code>{repo.commit.slice(0, 7)}</code>
            </a>
            , the version this page describes
          </dd>
        </div>
      </dl>

      {repo.capabilities.length > 0 && (
        <>
          <h2>What it shows</h2>
          <ul className="caps-detail">
            {repo.capabilities.map((c) => (
              <li key={c.title}>
                <strong>{c.title}</strong>:{" "}
                {c.symbols.map((id, i) => {
                  const e = repo.evidence.find((x) => x.symbol === id);
                  return e ? (
                    <span key={id}>
                      {i > 0 && ", "}
                      <a href={permalink(repo, e)}>
                        <code>{place(e).name}</code>
                      </a>
                    </span>
                  ) : null;
                })}
              </li>
            ))}
          </ul>
        </>
      )}

      {ways.login ? (
        <>
          <h2>Functions</h2>
          <p className="note">
            Every function and method the city could read in this repo, whoever wrote it. Who wrote
            which line needs a GitHub sign-in, so this page does not say.
          </p>
        </>
      ) : (
        <>
          <h2>Functions in my commits</h2>
          <p className="note">
            Functions and methods where git blame credits my commits with most of the lines. Blame
            goes by the last commit to change a line, not by who designed it. Teammates' code is not
            listed.
          </p>
        </>
      )}
      <fieldset className="filter">
        <legend>Show</legend>
        <label>
          <input
            type="radio"
            name="reach"
            checked={reach === "all"}
            onChange={() => setReach("all")}
          />{" "}
          All ({repo.evidence.length})
        </label>
        {REACHES.map((r) => (
          <label key={r}>
            <input type="radio" name="reach" checked={reach === r} onChange={() => setReach(r)} />{" "}
            {REACH_TEXT[r]} ({counts[r]})
          </label>
        ))}
      </fieldset>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">
            {shown.length} of {repo.evidence.length} functions
          </caption>
          <thead>
            <tr>
              <th scope="col">Function</th>
              <th scope="col">File</th>
              <th scope="col">Reached</th>
              <th scope="col">Callers</th>
              <th scope="col">Calls</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => {
              const p = place(e);
              return (
                <tr key={e.symbol}>
                  <th scope="row">
                    <a href={permalink(repo, e)}>
                      <code>{p.name}</code>
                    </a>
                  </th>
                  <td className="path">{p.path}</td>
                  <td>
                    {REACH_TEXT[e.reach]}
                    {e.entryKinds.length > 0 && (
                      <span className="muted"> ({e.entryKinds.join(", ")})</span>
                    )}
                  </td>
                  <td className="num">{e.callers}</td>
                  <td className="num">{e.callees}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>How to read this</h2>
      <ul className="note">
        <li>
          <strong>Entry point</strong>: something the runtime starts from, such as a route, a
          command, an exported component or a test.
        </li>
        <li>
          <strong>Called</strong>: reached by following calls from an entry point.{" "}
          <strong>Matched by name</strong> means the call target was guessed from its name, for
          example <code>obj.save()</code>.
        </li>
        <li>
          <strong>Callers</strong> and <strong>Calls</strong> count only calls whose target is
          certain, one per other function. Calls matched by name are not counted, so a function
          reached that way can show 0 callers.
        </li>
        <li>
          <strong>Unreferenced</strong>: no caller was found by reading the code. A static reading
          cannot see every caller (frameworks, dynamic calls), so this does not mean the code is
          unused.
        </li>
        <li>
          <strong>CI</strong> says whether the repo's test workflow passes on its main branch. It is
          not a measure of code quality.
        </li>
      </ul>
    </section>
  );
}
