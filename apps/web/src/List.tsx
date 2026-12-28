import type { City, ForkNote, RepoCard, RepoNote } from "@orchestration-city/schema";
import { Ci } from "./Ci.tsx";
import { commitUrl, date, plural, pullUrl, repoUrl } from "./lib.ts";
import { type Ways, waysOf } from "./ways.ts";

/** How many of the owner's latest commits a Conservatoire or bandstand card links to. */
const LATEST = 3;

export function List({ city }: { city: City }) {
  const ways = waysOf(city);
  const { login } = ways;
  return (
    <>
      <h1 tabIndex={-1} className="sr-only">
        {login ? `The projects of ${login}` : "Projects"}
      </h1>
      {login && city.halls.length === 0 && (
        <p className="section-note">
          None of {login}'s own repos holds code the city can read, so there are no concert halls.
          The Conservatoire still shows every project.
        </p>
      )}
      {city.halls.map((hall) => (
        <section key={hall.id} aria-labelledby={`hall-${hall.id}`} className="hall">
          <h2 id={`hall-${hall.id}`}>{hall.title}</h2>
          <ul className="cards">
            {hall.repos.map((repo) => (
              <li key={`${repo.owner}/${repo.name}`}>
                <Card repo={repo} ways={ways} />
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
            {login
              ? `${login}'s other public repos. `
              : "My other public repos: ones the city cannot analyze yet, or whose code git blame does not credit to me. "}
            Each shows only what GitHub states. In the city, the Conservatoire is{" "}
            <a href={ways.gallery}>a gallery with a picture of every project</a>.
          </p>
          <ul className="cards">
            {city.conservatoire.map((note) => (
              <li key={`${note.owner}/${note.name}`}>
                <Note note={note} ways={ways} />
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
            {login
              ? `Forks: ${login}'s copies of other people's projects.`
              : "Forks I contributed to: my commits on someone else's project, or on my copy of it."}
          </p>
          {/* Whoever steps out of the city here should not think that this is all there is. */}
          <p className="onward">
            This is only the bandstand. <a href={ways.gallery}>Walk into the Conservatoire</a>,
            where every project has a picture on the wall, or go{" "}
            <a href={ways.plaza}>back to the city</a>.
          </p>
          <ul className="cards">
            {city.bandstand.map((note) => (
              <li key={`${note.owner}/${note.name}`}>
                <Note note={note} ways={ways} />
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

function Card({ repo, ways }: { repo: RepoCard; ways: Ways }) {
  const { code } = repo;
  return (
    <article className="card" aria-labelledby={`repo-${repo.owner}-${repo.name}`}>
      <header className="card-head">
        <h3 id={`repo-${repo.owner}-${repo.name}`}>
          <a href={repoUrl(repo)}>{repo.name}</a>
        </h3>
        <span className="tag">
          {ways.login
            ? repo.ownership === "team"
              ? "Several people"
              : "One person"
            : repo.ownership === "team"
              ? `Team repo, ${repo.owner}`
              : "My repo"}
        </span>
        {repo.stale && <span className="tag stale">Not updated today</span>}
      </header>
      <p className={repo.summary ? "summary" : "summary muted"}>
        {repo.summary ?? (ways.login ? "No description on GitHub." : "Summary to come.")}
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
            {repo.activity.orMore && "at least "}
            {plural(repo.activity.commitsInWindow, "commit")} in {repo.activity.windowDays} days
          </dd>
        </div>
        <div>
          <dt>Code</dt>
          <dd>
            {plural(code.lines, "line")} in {plural(code.analyzedFiles, "file")}
          </dd>
        </div>
        {repo.ownership === "team" && repo.owned && (
          <div>
            <dt>What I owned</dt>
            <dd>{repo.owned}</dd>
          </div>
        )}
      </dl>
      <p className="ways-in">
        <a className="button" href={ways.evidence(repo)}>
          {ways.login ? "Code" : "Evidence"}: {plural(repo.evidence.length, "function")}
          {!ways.login && " in my commits"}
          <span className="sr-only"> in {repo.name}</span>
        </a>{" "}
        <a className="button" href={ways.hall(repo)}>
          Enter the hall<span className="sr-only"> of {repo.name}</span>
        </a>
        {repo.live && (
          <>
            {" "}
            <a className="button live" href={repo.live} target="_blank" rel="noreferrer">
              Visit the live site<span className="sr-only"> of {repo.name} (new tab)</span>
            </a>
          </>
        )}
      </p>
    </article>
  );
}

/** The owner's latest commits, each linked by its hash. */
function Commits({ note, list }: { note: RepoNote; list: RepoNote["ownerCommits"] }) {
  return list.slice(0, LATEST).map((c, i) => (
    <span key={c.commit}>
      {i > 0 && ", "}
      <a href={commitUrl(note, c.commit)}>
        <code>{c.commit.slice(0, 7)}</code>
      </a>{" "}
      on {c.at.slice(0, 10)}
    </span>
  ));
}

/** A Conservatoire room or a fork on the bandstand: GitHub's facts, never inferred ones. */
function Note({ note, ways }: { note: RepoNote | ForkNote; ways: Ways }) {
  const id = `note-${note.owner}-${note.name}`;
  const fork = "upstream" in note ? note : null;
  const { ownerCommits, allCommits } = note;
  const onBranches = fork?.branchCommits ?? [];
  const latest = ownerCommits.length > 0 ? ownerCommits : onBranches;
  return (
    <article className="card" aria-labelledby={id}>
      <header className="card-head">
        <h3 id={id}>
          <a href={repoUrl(note)}>{note.name}</a>
        </h3>
        <span className="tag">{fork ? "Fork" : ways.login ? "Repo" : "My repo"}</span>
      </header>
      {fork?.upstream && (
        <p className="upstream">
          {ownerCommits.length > 0 ? "Contributed to" : "My copy of"}{" "}
          <a href={repoUrl(fork.upstream)}>{`${fork.upstream.owner}/${fork.upstream.name}`}</a>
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
        {!ways.login && (
          <div>
            <dt>CI</dt>
            <dd>
              <Ci repo={note} />
            </dd>
          </div>
        )}
        {note.pushedAt && (
          <div>
            <dt>Last push</dt>
            <dd>{date(note.pushedAt)}</dd>
          </div>
        )}
        {ownerCommits.length > 0 && allCommits !== null && (
          <div>
            <dt>Commits</dt>
            <dd>
              {ownerCommits.length === allCommits
                ? `all ${plural(allCommits, "commit")} mine`
                : `${String(ownerCommits.length)} of ${plural(allCommits, "commit")} mine`}
            </dd>
          </div>
        )}
        {onBranches.length > 0 && (
          <div>
            <dt>{ownerCommits.length > 0 ? "On other branches" : "Commits"}</dt>
            <dd>{plural(onBranches.length, "commit")} of mine, not on its main branch</dd>
          </div>
        )}
      </dl>
      {fork && fork.pulls.length > 0 && (
        <>
          <p>Pull requests I merged in this copy:</p>
          <ul className="caps">
            {fork.pulls.map((p) => (
              <li key={p.number}>
                <a href={pullUrl(note, p.number)}>{p.title}</a>
              </li>
            ))}
          </ul>
        </>
      )}
      {latest.length > 0 && (
        <p className="commits">
          {latest.length > LATEST ? "My latest commits: " : "My commits: "}
          <Commits note={note} list={latest} />
        </p>
      )}
      {note.live && (
        <p>
          <a className="button live" href={note.live} target="_blank" rel="noreferrer">
            Visit the live site<span className="sr-only"> of {note.name} (new tab)</span>
          </a>
        </p>
      )}
    </article>
  );
}
