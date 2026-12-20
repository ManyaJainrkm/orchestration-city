import type { City, ForkNote, RepoCard, RepoNote } from "@orchestration-city/schema";
import { Ci } from "./Ci.tsx";
import { commitUrl, evidenceHref, percent, plural, repoUrl } from "./lib.ts";

/** How many of the owner's latest commits a Conservatoire or bandstand card links to. */
const LATEST = 3;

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
      {city.conservatoire.length > 0 && (
        <section aria-labelledby="conservatoire" className="hall">
          <h2 id="conservatoire" tabIndex={-1}>
            The Conservatoire
          </h2>
          <p className="section-note">
            My other public repos: ones the city cannot analyze yet, or whose code git blame does
            not credit to me. Each shows only what GitHub states.
          </p>
          <ul className="cards">
            {city.conservatoire.map((note) => (
              <li key={`${note.owner}/${note.name}`}>
                <Note note={note} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {city.bandstand.length > 0 && (
        <section aria-labelledby="bandstand" className="hall">
          <h2 id="bandstand" tabIndex={-1}>
            The bandstand
          </h2>
          <p className="section-note">
            Forks I contributed to: my commits on someone else&apos;s project.
          </p>
          <ul className="cards">
            {city.bandstand.map((note) => (
              <li key={`${note.owner}/${note.name}`}>
                <Note note={note} />
              </li>
            ))}
          </ul>
        </section>
      )}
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

/** A Conservatoire room or a fork on the bandstand: GitHub's facts, never inferred ones. */
function Note({ note }: { note: RepoNote | ForkNote }) {
  const id = `note-${note.owner}-${note.name}`;
  const upstream = "upstream" in note ? note.upstream : null;
  return (
    <article className="card" aria-labelledby={id}>
      <header className="card-head">
        <h3 id={id}>
          <a href={repoUrl(note)}>{note.name}</a>
        </h3>
        <span className="tag">{upstream ? "Fork" : "My repo"}</span>
      </header>
      {upstream && (
        <p className="upstream">
          Contributed to <a href={repoUrl(upstream)}>{`${upstream.owner}/${upstream.name}`}</a>
        </p>
      )}
      <p className={note.description ? "summary" : "summary muted"}>
        {note.description ?? "No description on GitHub."}
      </p>
      <dl className="facts">
        <div>
          <dt>Languages</dt>
          <dd>{note.languages.length > 0 ? note.languages.join(", ") : "None listed"}</dd>
        </div>
        <div>
          <dt>CI</dt>
          <dd>
            <Ci repo={note} />
          </dd>
        </div>
        <div>
          <dt>Commits</dt>
          <dd>
            {note.ownerCommits.length === note.allCommits
              ? `all ${plural(note.allCommits, "commit")} mine`
              : `${String(note.ownerCommits.length)} of ${plural(note.allCommits, "commit")} mine`}
          </dd>
        </div>
      </dl>
      <p className="commits">
        {note.ownerCommits.length > LATEST ? "My latest commits: " : "My commits: "}
        {note.ownerCommits.slice(0, LATEST).map((c, i) => (
          <span key={c.commit}>
            {i > 0 && ", "}
            <a href={commitUrl(note, c.commit)}>
              <code>{c.commit.slice(0, 7)}</code>
            </a>{" "}
            on {c.at.slice(0, 10)}
          </span>
        ))}
      </p>
    </article>
  );
}
