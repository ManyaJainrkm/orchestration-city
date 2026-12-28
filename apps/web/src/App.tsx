import { lazy, Suspense, useEffect, useState } from "react";
import { type FilesOf, loadFiles, loadScore, loadSite, type ScoreOf, type Site } from "./data.ts";
import { Evidence } from "./Evidence.tsx";
import { daysBetween, parseRoute, type Route } from "./lib.ts";
import { List } from "./List.tsx";
import { NameForm } from "./visit/NameForm.tsx";
import { OWN, SITE_OWNER, type Ways, waysTo } from "./ways.ts";

const STALE_AFTER_DAYS = 7;

// WebGL and the scene load only on the plaza route, never with the list (PLAN 3).
const CityView = lazy(() => import("./city/CityView.tsx"));
const GalleryView = lazy(() => import("./gallery/GalleryView.tsx"));
const HallView = lazy(() => import("./hall/HallView.tsx"));
// And what builds a visitor's city, only when a username is given.
const Visited = lazy(() => import("./visit/Visited.tsx"));

const isOwner = (login: string) => login.toLowerCase() === SITE_OWNER.toLowerCase();

export function App() {
  const [site, setSite] = useState<Site | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  const { visit } = route;
  const own = !visit;

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  // The site's own city is loaded only when it is looked at.
  useEffect(() => {
    if (own) loadSite().then(setSite, (err: unknown) => setError(String(err)));
  }, [own]);
  // The owner's username as a visitor's city leads to the real one, which knows more.
  useEffect(() => {
    if (visit && isOwner(visit.login) && visit.picked.length === 0) location.replace(OWN.plaza);
  }, [visit]);

  const ways = visit ? waysTo(visit) : OWN;
  useEffect(() => {
    document.title = visit ? `${visit.login} in Orchestration City` : "Orchestration City";
  }, [visit]);
  useLanding(route, own ? site : null);

  const age = own && site ? daysBetween(site.manifest.generatedAt, new Date()) : 0;
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header route={route} ways={ways} />
      {age >= STALE_AFTER_DAYS && (
        <div className="top">
          <p className="badge stale" role="status">
            Data last updated {age} days ago.
          </p>
        </div>
      )}
      <main id="main">
        {visit ? (
          <Suspense fallback={<p aria-busy="true">Opening the city...</p>}>
            <Visited route={route} visit={visit} />
          </Suspense>
        ) : (
          <>
            {error && (
              <p role="alert" className="error">
                The project data could not be loaded. {error}
              </p>
            )}
            {!site && !error && <p aria-busy="true">Loading projects...</p>}
            {site && (
              <Views
                route={route}
                city={site.city}
                ways={OWN}
                asOf={site.manifest.generatedAt}
                scoreOf={loadScore(site)}
                filesOf={loadFiles(site)}
              />
            )}
          </>
        )}
      </main>
      <footer className="foot">
        {own && site && (
          <p>
            Updated {new Date(site.manifest.generatedAt).toUTCString().slice(5, 16)} from public
            GitHub data.
          </p>
        )}
        <p>
          Source:{" "}
          <a href="https://github.com/ManyaJainrkm/orchestration-city">
            github.com/ManyaJainrkm/orchestration-city
          </a>
        </p>
      </footer>
    </>
  );
}

function Header({ route, ways }: { route: Route; ways: Ways }) {
  const { login } = ways;
  const at = (view: Route["view"]) => (route.view === view ? ("page" as const) : undefined);
  return (
    <header className="top">
      <div className="top-row">
        <a className="brand" href="#/">
          Orchestration City
        </a>
        <NameForm />
      </div>
      <nav aria-label={login ? `The city of ${login}` : "Views"} className="views">
        {login && <span className="whose">{login}</span>}
        <a href={ways.list} aria-current={at("list")}>
          Projects
        </a>
        <a href={ways.plaza} aria-current={at("city")}>
          The plaza
        </a>
        <a href={ways.gallery} aria-current={at("gallery")}>
          The gallery
        </a>
        {ways.choose && (
          <a href={ways.choose} aria-current={at("choose")}>
            Pick the halls
          </a>
        )}
        {login && <a href={OWN.plaza}>{SITE_OWNER}&apos;s city</a>}
      </nav>
      <p className="tagline">
        Walk through a 3D city built from{" "}
        {login ? `the public GitHub projects of ${login}` : "my GitHub projects"}. Each hall is one
        repo, mapped by static code analysis: files, functions, calls and entry points. The code is
        never run. It also plays as music.
      </p>
    </header>
  );
}

/**
 * Moves focus to the new view's heading, so keyboard and screen reader users land there:
 * walking onto the bandstand lands on its section of the list.
 */
export function useLanding(route: Route, ready: unknown) {
  useEffect(() => {
    const section = route.view === "list" ? route.section : undefined;
    const heading = section ? document.getElementById(section) : null;
    if (heading) {
      heading.focus();
      heading.scrollIntoView();
      return;
    }
    document.querySelector<HTMLElement>("main h1, main h2")?.focus();
    scrollTo(0, 0);
  }, [route, ready]);
}

/** A city's pages: the plaza, the list, a hall, its code, and the gallery. */
export function Views({
  route,
  city,
  ways,
  asOf,
  scoreOf,
  filesOf,
}: {
  route: Route;
  city: Site["city"];
  ways: Ways;
  /** When the city was measured, as an ISO instant. */
  asOf: string;
  scoreOf: ScoreOf;
  filesOf: FilesOf;
}) {
  const wanted = route.view === "evidence" || route.view === "hall" ? route : null;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const repo = wanted
    ? city.halls
        .flatMap((h) => h.repos)
        .find((r) => same(r.owner, wanted.owner) && same(r.name, wanted.name))
    : undefined;
  if (wanted && !repo) return <NotFound ways={ways} />;
  return (
    <>
      {route.view === "list" && <List city={city} />}
      {route.view === "evidence" && repo && <Evidence repo={repo} ways={ways} />}
      {route.view === "hall" && repo && (
        <Suspense fallback={<p aria-busy="true">Opening the hall...</p>}>
          <HallView
            key={`${repo.owner}/${repo.name}`}
            city={city}
            repo={repo}
            ways={ways}
            scoreOf={scoreOf}
            filesOf={filesOf}
          />
        </Suspense>
      )}
      {route.view === "gallery" && (
        <Suspense fallback={<p aria-busy="true">Opening the gallery...</p>}>
          <GalleryView city={city} />
        </Suspense>
      )}
      {route.view === "city" && (
        <Suspense fallback={<p aria-busy="true">Loading the plaza...</p>}>
          <CityView city={city} scoreOf={scoreOf} asOf={asOf} />
        </Suspense>
      )}
    </>
  );
}

function NotFound({ ways }: { ways: Ways }) {
  return (
    <section>
      <h1 tabIndex={-1}>No such project</h1>
      <p>
        <a href={ways.list}>Back to all projects</a>
      </p>
    </section>
  );
}
