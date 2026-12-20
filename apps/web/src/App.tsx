import { lazy, Suspense, useEffect, useState } from "react";
import { loadSite, type Site } from "./data.ts";
import { Evidence } from "./Evidence.tsx";
import { daysBetween, parseRoute, type Route } from "./lib.ts";
import { List } from "./List.tsx";

const STALE_AFTER_DAYS = 7;

// WebGL and the scene load only on the plaza route, never with the list (PLAN 3).
const CityView = lazy(() => import("./city/CityView.tsx"));

export function App() {
  const [site, setSite] = useState<Site | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));

  useEffect(() => {
    loadSite().then(setSite, (err: unknown) => setError(String(err)));
    const onHash = () => setRoute(parseRoute(location.hash));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  // Move focus to the new view's heading, so keyboard and screen reader users land there:
  // walking into the Conservatoire or the bandstand lands on its section of the list.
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
  }, [route, site]);

  const age = site ? daysBetween(site.manifest.generatedAt, new Date()) : 0;
  const repo =
    route.view === "evidence"
      ? site?.city.halls
          .flatMap((h) => h.repos)
          .find((r) => r.owner === route.owner && r.name === route.name)
      : undefined;

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top">
        <a className="brand" href="#/">
          Orchestration City
        </a>
        <nav aria-label="Views" className="views">
          <a href="#/" aria-current={route.view === "list" ? "page" : undefined}>
            Projects
          </a>
          <a href="#/city" aria-current={route.view === "city" ? "page" : undefined}>
            The plaza
          </a>
        </nav>
        <p className="tagline">
          My GitHub projects as concert halls. Each repo's code becomes music, compiled from its
          static structure: files, functions, calls and entry points. The code is never run.
        </p>
        {site && age >= STALE_AFTER_DAYS && (
          <p className="badge stale" role="status">
            Data last updated {age} days ago.
          </p>
        )}
      </header>
      <main id="main">
        {error && (
          <p role="alert" className="error">
            The project data could not be loaded. {error}
          </p>
        )}
        {!site && !error && <p aria-busy="true">Loading projects...</p>}
        {site && route.view === "list" && <List city={site.city} />}
        {site && route.view === "evidence" && (repo ? <Evidence repo={repo} /> : <NotFound />)}
        {site && route.view === "city" && (
          <Suspense fallback={<p aria-busy="true">Loading the plaza...</p>}>
            <CityView city={site.city} />
          </Suspense>
        )}
      </main>
      <footer className="foot">
        {site && (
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

function NotFound() {
  return (
    <section>
      <h1 tabIndex={-1}>No such project</h1>
      <p>
        <a href="#/">Back to all projects</a>
      </p>
    </section>
  );
}
