/**
 * The programme's page about the project itself: what it is written in, a drawing of which
 * folders call which, where it starts, and how it has been going lately.
 */
import type { RepoCard } from "@orchestration-city/schema";
import { useMemo } from "react";
import { ciText, fileUrl, percent, plural, repoUrl, runUrl } from "../lib.ts";
import { type Call, LANGUAGES, planOf, startsOf } from "./project.ts";
import type { Section } from "./sections.ts";

const COLOURS = ["#84233b", "#c88843", "#5e5379", "#5a7a3a", "#c4729a", "#4b3a4f"];

function Languages({ repo }: { repo: RepoCard }) {
  const all = repo.languages.reduce((n, l) => n + l.lines, 0);
  if (all === 0) return null;
  return (
    <>
      <div className="languages" aria-hidden="true">
        {repo.languages.map((l, i) => (
          <span
            key={l.language}
            style={{ flexGrow: l.lines, background: COLOURS[i % COLOURS.length] }}
          />
        ))}
      </div>
      <ul className="keys">
        {repo.languages.map((l, i) => (
          <li key={l.language}>
            <span
              className="key"
              style={{ background: COLOURS[i % COLOURS.length] }}
              aria-hidden="true"
            />
            {LANGUAGES[l.language]} {percent(l.lines, all)}
          </li>
        ))}
      </ul>
    </>
  );
}

const ROW = 58;
const BOX = { x: 118, w: 204, h: 38 };
const WIDE = 440;

/** The folders from callers to called; calls down run on the right, calls back up on the left. */
function Drawing({
  order,
  calls,
  sections,
}: ReturnType<typeof planOf> & { sections: readonly Section[] }) {
  const row = new Map(order.map((s, i) => [s, i] as const));
  const most = Math.max(...calls.map((c) => c.calls));
  const middle = (s: number) => (row.get(s) ?? 0) * ROW + 10 + BOX.h / 2;
  const line = (c: Call) => {
    const down = (row.get(c.to) ?? 0) > (row.get(c.from) ?? 0);
    const side = down ? 1 : -1;
    const x = down ? BOX.x + BOX.w : BOX.x;
    const rows = Math.abs((row.get(c.to) ?? 0) - (row.get(c.from) ?? 0));
    const out = x + side * (18 + 17 * rows);
    const [y0, y1] = [middle(c.from) + side * 5, middle(c.to) - side * 5];
    const tip = x + side * 9;
    return {
      d: `M ${String(x)} ${String(y0)} C ${String(out)} ${String(y0)} ${String(out)} ${String(y1)} ${String(tip)} ${String(y1)}`,
      head: `${String(x + side)},${String(y1)} ${String(tip + side * 2)},${String(y1 - 5)} ${String(tip + side * 2)},${String(y1 + 5)}`,
      at: [x + side * (0.75 * (18 + 17 * rows) + 5), (y0 + y1) / 2 + 4] as const,
      anchor: down ? ("start" as const) : ("end" as const),
    };
  };
  return (
    <svg
      className="fits"
      viewBox={`0 0 ${String(WIDE)} ${String(order.length * ROW)}`}
      aria-hidden="true"
    >
      {calls.map((c) => {
        const l = line(c);
        return (
          <g key={`${String(c.from)} ${String(c.to)}`}>
            <path d={l.d} strokeWidth={1.5 + 3 * Math.sqrt(c.calls / most)} />
            <polygon points={l.head} />
            <text x={l.at[0]} y={l.at[1]} textAnchor={l.anchor}>
              {c.calls}
            </text>
          </g>
        );
      })}
      {order.map((s, i) => {
        const it = sections[s];
        if (!it) return null;
        const label = it.label.length > 22 ? `${it.label.slice(0, 21)}\u2026` : it.label;
        return (
          <g key={it.key} className={it.mine > 0 ? "box mine" : "box"}>
            <rect x={BOX.x} y={i * ROW + 10} width={BOX.w} height={BOX.h} />
            <text x={BOX.x + BOX.w / 2} y={i * ROW + 26} textAnchor="middle" className="name">
              {label}
            </text>
            <text x={BOX.x + BOX.w / 2} y={i * ROW + 41} textAnchor="middle" className="size">
              {plural(it.functions, "function")}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Files named for each way in, before "and 4 more". */
const NAMED = 4;

export function Project({ repo, sections }: { repo: RepoCard; sections: readonly Section[] }) {
  const plan = useMemo(() => planOf(repo, sections), [repo, sections]);
  const starts = useMemo(() => startsOf(repo), [repo]);
  const { ci, activity, code } = repo;
  const state = ciText(ci);
  const run = ci.state === "passing" || ci.state === "failing" ? ci.lastRunId : null;
  const label = (i: number) => sections[i]?.label ?? "";
  return (
    <>
      <h3>What it is written in</h3>
      <p>
        {plural(code.lines, "line")} in {plural(code.analyzedFiles, "file")} read
        {code.unreadFiles > 0 && `, ${plural(code.unreadFiles, "more file")} left unread`}.
      </p>
      <Languages repo={repo} />
      {sections.length > 1 && (
        <>
          <h3>How it fits together</h3>
          {plan.calls.length === 0 ? (
            <p>Reading the code finds no calls from one of these folders into another.</p>
          ) : (
            <>
              <p>
                Which folder calls which, and from how many places. Only calls that reading the code
                can be sure of are counted.
              </p>
              <Drawing {...plan} sections={sections} />
              <ul className="sr-only">
                {plan.calls.map((c) => (
                  <li key={`${String(c.from)} ${String(c.to)}`}>
                    {label(c.from)} calls {label(c.to)} from {plural(c.calls, "place")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {starts.length > 0 && (
        <>
          <h3>Where it starts</h3>
          <dl className="starts">
            {starts.map((s) => (
              <div key={s.what}>
                <dt>{s.what}</dt>
                {s.paths.slice(0, NAMED).map((path) => (
                  <dd key={path}>
                    <a href={fileUrl(repo, path)} target="_blank" rel="noreferrer">
                      {path}
                      <span className="sr-only"> on GitHub (new tab)</span>
                    </a>
                  </dd>
                ))}
                {s.paths.length > NAMED && <dd>and {s.paths.length - NAMED} more</dd>}
              </div>
            ))}
          </dl>
        </>
      )}
      <h3>Lately</h3>
      <p>
        {activity.orMore && "At least "}
        {plural(activity.commitsInWindow, "commit")} in the last {activity.windowDays} days.{" "}
        {state.label}. {state.detail}{" "}
        {run !== null && (
          <a href={runUrl(repo, run)} target="_blank" rel="noreferrer">
            See the run<span className="sr-only"> on GitHub (new tab)</span>
          </a>
        )}
      </p>
      <p className="source">
        <a href={repoUrl(repo)} target="_blank" rel="noreferrer">
          The repo on GitHub<span className="sr-only"> (new tab)</span>
        </a>
        {repo.live && (
          <>
            {" "}
            <a href={repo.live} target="_blank" rel="noreferrer">
              The running project<span className="sr-only"> (new tab)</span>
            </a>
          </>
        )}
      </p>
    </>
  );
}
