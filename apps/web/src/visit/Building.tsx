/** The page shown while a visitor's city is built, and what it says when it cannot be. */
import { useEffect, useRef, useState } from "react";
import { plural } from "../lib.ts";
import { type Visit, waysTo } from "../ways.ts";
import { problemText, type Step } from "./build.ts";
import type { Listed } from "./github.ts";
import { NameForm } from "./NameForm.tsx";
import { built, drawSkyline, SKYLINE } from "./skyline.ts";
import { gh, retry, type VisitState } from "./store.ts";

const STATE_TEXT: Record<Step["state"], string> = {
  waiting: "waiting",
  asking: "asking GitHub",
  reading: "reading",
  hall: "ready",
  room: "no functions to play, so a room in the Conservatoire",
  missed: "could not be read",
};

const stepText = (s: Step) =>
  s.state === "reading" && s.of > 0
    ? `reading ${String(s.done)} of ${plural(s.of, "file")}`
    : STATE_TEXT[s.state];

/** The hour's requests, in words. */
function Budget() {
  const { budget } = gh;
  if (!budget) return null;
  return (
    <p className="where">
      GitHub answers {budget.limit} questions an hour without a sign-in. {budget.left} are left.
    </p>
  );
}

function Skyline({ steps }: { steps: readonly Step[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(steps);
  useEffect(() => {
    latest.current = steps;
  }, [steps]);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let shown: number[] = [];
    let last: string | null = null;
    let frame = 0;
    let before = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.1, (now - before) / 1000);
      before = now;
      // Halls rise toward where the reading has got to, never in jumps.
      shown = latest.current.map((s, i) => {
        const to = built(s);
        const from = shown[i] ?? 0;
        return still || Math.abs(to - from) < 0.01 ? to : from + (to - from) * (1 - 0.02 ** dt);
      });
      const key = shown.map((v) => v.toFixed(2)).join() + latest.current.map((s) => s.state).join();
      if (key !== last) {
        last = key;
        const image = ctx.createImageData(SKYLINE.width, SKYLINE.height);
        image.data.set(drawSkyline(latest.current, shown));
        ctx.putImageData(image, 0, 0);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <canvas
      ref={canvas}
      className="skyline"
      width={SKYLINE.width}
      height={SKYLINE.height}
      aria-hidden="true"
    />
  );
}

export function Building({
  visit,
  steps,
  repos,
}: {
  visit: Visit;
  steps: readonly Step[];
  repos: readonly Listed[];
}) {
  const finished = steps.filter((s) => ["hall", "room", "missed"].includes(s.state)).length;
  const { choose } = waysTo(visit);
  return (
    <section className="building" aria-labelledby="building-title">
      <h1 id="building-title" tabIndex={-1}>
        Building the city of {visit.login}
      </h1>
      <Skyline steps={steps} />
      <p role="status">
        {steps.length === 0
          ? repos.length === 0
            ? "Asking GitHub for the public repos..."
            : "No repo holds code the city can read. Opening the Conservatoire..."
          : `${String(finished)} of ${plural(steps.length, "concert hall")} finished.`}
      </p>
      {steps.length > 0 && (
        <ol className="steps">
          {steps.map((s) => (
            <li key={s.name} className={s.state}>
              <span className="name">{s.name}</span>
              <span className="state">{stepText(s)}</span>
            </li>
          ))}
        </ol>
      )}
      {repos.length > steps.length && steps.length > 0 && (
        <p className="where">
          {plural(repos.length, "public repo")} found. <a href={choose ?? "#/"}>Pick which ones</a>{" "}
          become concert halls.
        </p>
      )}
      <Budget />
      <p className="where">
        Everything happens in this browser: the code is fetched from GitHub, read as text and never
        run, and nothing is sent anywhere else.
      </p>
    </section>
  );
}

export function Trouble({
  visit,
  problem,
}: {
  visit: Visit;
  problem: Extract<VisitState, { kind: "failed" }>["problem"];
}) {
  const { title, text } =
    problem.kind === "nothing"
      ? {
          title: "Nothing to build with yet",
          text: `${visit.login} has no public repo with anything in it.`,
        }
      : problem.kind === "broken"
        ? {
            title: "The city could not be built",
            text: "Something went wrong on this side. Trying again may help.",
          }
        : problemText(problem, visit.login);
  const again = problem.kind !== "not-found" && problem.kind !== "nothing";
  return (
    <section className="building" aria-labelledby="trouble-title">
      <h1 id="trouble-title" tabIndex={-1}>
        {title}
      </h1>
      <p role="alert">{text}</p>
      {again && (
        <p>
          <button type="button" className="button" onClick={() => retry(visit)}>
            Try again
          </button>
        </p>
      )}
      <NameForm label="Try another GitHub username" />
      <p>
        <a href="#/city">Go to the city of this site&apos;s owner</a>
      </p>
    </section>
  );
}

/** Over a city that came out smaller than it should have, and why. */
export function Missed({
  visit,
  missed,
}: {
  visit: Visit;
  missed: readonly { name: string; why: "limit" | "unreachable" | "unreadable" }[];
}) {
  // The wait is read once, when the note appears: it says a time, not a countdown.
  const [ready] = useState(() => gh.budget?.resetsAt ?? null);
  if (missed.length === 0) return null;
  const limit = missed.some((m) => m.why === "limit");
  const names = missed.map((m) => m.name).join(", ");
  return (
    <p className="missed" role="status">
      {limit
        ? `GitHub's hourly limit was reached, so ${names} ${missed.length === 1 ? "is" : "are"} not here yet. `
        : `${names} could not be read. `}
      {limit && ready
        ? `More questions are free at ${ready.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. `
        : ""}
      <button type="button" onClick={() => retry(visit)}>
        Try again
      </button>
    </p>
  );
}
