import type { City, RepoCard } from "@orchestration-city/schema";
import { Ci } from "./Ci.tsx";
import { evidenceHref, percent, plural, repoUrl } from "./lib.ts";

export function List({ city }: { city: City }) {
  return (
    <>
      <h1 tabIndex={-1} className="sr-only">
        Projects
      </h1>
      {city.halls.map((hall) => (
        <section key={hall.id} aria-labelledby={`hall-${hall.id}`} className="hall">
          <h2 id={`hall-${hall.id}`}>{hall.title}</h2>
          <ul className="cards">
            {hall.repos.map((repo) => (
              <li key={`${repo.owner}/${repo.name}`}>
                <Card repo={repo} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {city.classified.length > 0 && (
        <section aria-labelledby="classified" className="hall">
          <h2 id="classified">Classified</h2>
          <ul className="cards">
            {city.classified.map((c) => (
              <li key={c.id}>
                <article className="card frosted">
                  <h3>Work that cannot be shown</h3>
                  <p>{c.plaqueText ?? "Plaque text to come."}</p>
                </article>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Card({ repo }: { repo: RepoCard }) {
  const { code } = repo;
  return (
    <article className="card" aria-labelledby={`repo-${repo.owner}-${repo.name}`}>
      <header className="card-head">
        <h3 id={`repo-${repo.owner}-${repo.name}`}>
          <a href={repoUrl(repo)}>{repo.name}</a>
        </h3>
        <span className="tag">
          {repo.ownership === "team" ? `Team repo, ${repo.owner}` : "My repo"}
        </span>
        {repo.stale && <span className="tag stale">Not updated today</span>}
      </header>
      <p className={repo.summary ? "summary" : "summary muted"}>
        {repo.summary ?? "Summary to come."}
      </p>
      {repo.capabilities.length > 0 && (
        <ul className="caps">
          {repo.capabilities.map((c) => (
            <li key={c.title}>{c.title}</li>
          ))}
        </ul>
      )}
      <dl className="facts">
        <div>
          <dt>CI</dt>
          <dd>
            <Ci repo={repo} />
          </dd>
        </div>
        <div>
          <dt>Activity</dt>
          <dd>
            {plural(repo.activity.commitsInWindow, "commit")} in {repo.activity.windowDays} days
          </dd>
        </div>
        <div>
          <dt>Code</dt>
          <dd>
            {plural(code.lines, "line")} in {plural(code.analyzedFiles, "file")}
            {repo.ownership === "team" && (
              <>, {percent(code.ownerLines, code.lines)} written by me</>
            )}
          </dd>
        </div>
      </dl>
      <p>
        <a className="button" href={evidenceHref(repo)}>
          Evidence: {plural(repo.evidence.length, "function")} I wrote
          <span className="sr-only"> in {repo.name}</span>
        </a>
      </p>
    </article>
  );
}
