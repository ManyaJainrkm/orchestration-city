/** A visitor's city, from the first question to GitHub to its pages (D11, D48). */
import { useLanding, Views } from "../App.tsx";
import type { Route } from "../lib.ts";
import { type Visit, waysOf } from "../ways.ts";
import { Building, Missed, Trouble } from "./Building.tsx";
import { keyOf } from "./build.ts";
import { Choose } from "./Choose.tsx";
import { useVisit } from "./store.ts";

export default function Visited({ route, visit }: { route: Route; visit: Visit }) {
  if (route.view === "choose") return <Choose key={visit.login} visit={visit} />;
  return <City route={route} visit={visit} />;
}

function City({ route, visit }: { route: Route; visit: Visit }) {
  const state = useVisit(visit);
  useLanding(route, state?.kind);
  if (!state) return <p aria-busy="true">Opening the city...</p>;
  if (state.kind === "building")
    return <Building visit={visit} steps={state.steps} repos={state.repos} />;
  if (state.kind === "failed") return <Trouble visit={visit} problem={state.problem} />;
  const { city, missed, scores, files, builtAt } = state.built;
  return (
    <>
      <Missed visit={visit} missed={missed} />
      <Views
        route={route}
        city={city}
        ways={waysOf(city)}
        asOf={builtAt}
        scoreOf={(r) => Promise.resolve(scores[keyOf(r)] ?? null)}
        filesOf={(r) => Promise.resolve(files[keyOf(r)] ?? null)}
      />
    </>
  );
}
