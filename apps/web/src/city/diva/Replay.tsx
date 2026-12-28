/**
 * Incident Replay, for whoever works on the city: opened with ?replay in the address, never
 * linked from anywhere a visitor goes. Plays La Diva's whole evening for a failure on record,
 * for a real commit whose failed run it checks with GitHub first (one request, read only), or
 * for a made-up test event that says so. Nothing it does is added to the record or remembered.
 */
import type { Incident } from "@orchestration-city/schema";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { date } from "../../lib.ts";
import { Github, GithubError, readRuns } from "../../visit/github.ts";
import type { Lot } from "../layout.ts";
import { when, workflowName } from "./boards.ts";
import { drama } from "./drama.ts";
import { type Checked, checkedRuns, fixtures, incidentOf, parseTarget } from "./replay.ts";
import type { Stage } from "./useEvening.ts";

interface Choice {
  incident: Incident;
  synthetic: boolean;
}

export default function Replay({
  stage,
  record,
  lots,
  onGo,
}: {
  stage: Stage;
  record: readonly Incident[];
  lots: readonly Lot[];
  /** Takes the visitor to a hall's gates. */
  onGo: (lot: Lot) => void;
}) {
  const halls = useMemo(() => lots.filter((l) => l.kind === "hall" && !l.classified), [lots]);
  const [hall, setHall] = useState(halls[0]?.key ?? "");
  const [picked, setPicked] = useState<string | null>(null);
  const [target, setTarget] = useState({ repo: "", sha: "" });
  const [checked, setChecked] = useState<{ said: string; choice: Choice | null } | null>(null);
  // Its clock, read a few times a second: the evening itself runs outside React.
  const [, setBeat] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setBeat((n) => n + 1), 200);
    return () => window.clearInterval(id);
  }, []);

  const [owner = "", name = ""] = hall.split("/");
  const choices: Choice[] = [
    ...record.map((incident) => ({ incident, synthetic: false })),
    ...(checked?.choice ? [checked.choice] : []),
    ...(hall ? fixtures({ owner, name }).map((incident) => ({ incident, synthetic: true })) : []),
  ];
  const choice = choices.find((c) => c.incident.id === picked) ?? choices[0];
  const lot = choice && lots.find((l) => l.key === `${choice.incident.owner}/${choice.incident.name}`); // prettier-ignore
  const play = () => choice && stage.start({ ...choice, mode: "replay" });
  const { p, t, paused } = drama;
  const on = stage.evening?.mode === "replay" && p !== null;

  const check = async (e: FormEvent) => {
    e.preventDefault();
    const typed = parseTarget(target.repo, target.sha);
    if (!typed) return setChecked({ said: "Give owner/name and the full 40 letters of a commit.", choice: null }); // prettier-ignore
    setChecked({ said: "Asking GitHub...", choice: null });
    // Written the way its hall is, whatever the letter case it was typed in.
    const there = lots.find((l) => l.key.toLowerCase() === `${typed.owner}/${typed.name}`.toLowerCase()); // prettier-ignore
    const [owner = typed.owner, name = typed.name] = there?.key.split("/") ?? [];
    const of = { owner, name, sha: typed.sha };
    try {
      const runs = checkedRuns(await readRuns(new Github(), of, { commit: of.sha }), of.sha);
      setChecked({ said: verdictOf(runs), choice: chosen(of, runs, record) });
    } catch (error) {
      const why = error instanceof GithubError ? error.problem.kind : "no answer";
      setChecked({ said: `GitHub did not say: ${why}.`, choice: null });
    }
  };

  return (
    <section className="replay" aria-label="Incident replay">
      <h2>Incident Replay</h2>
      <p>
        For developers. It reads GitHub and never writes to it, and nothing played here is added to
        the record or remembered.
      </p>
      <div className="row">
        <label>
          Incident{" "}
          <select value={choice?.incident.id ?? ""} onChange={(e) => setPicked(e.target.value)}>
            {choices.map(({ incident: i, synthetic }) => (
              <option key={i.id} value={i.id}>
                {synthetic
                  ? `TEST EVENT, ${i.severity}, on ${i.name}`
                  : `${date(i.startedAt)}, ${i.name}, ${workflowName(i)}, ${i.severity}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Test events happen to{" "}
          <select value={hall} onChange={(e) => setHall(e.target.value)}>
            {halls.map((l) => (
              <option key={l.key} value={l.key}>
                {l.key}
              </option>
            ))}
          </select>
        </label>
      </div>
      <form className="row" onSubmit={(e) => void check(e)}>
        <label>
          Repo{" "}
          <input
            value={target.repo}
            placeholder="owner/name"
            onChange={(e) => setTarget({ ...target, repo: e.target.value })}
          />
        </label>
        <label>
          Commit{" "}
          <input
            value={target.sha}
            placeholder="full SHA"
            size={42}
            onChange={(e) => setTarget({ ...target, sha: e.target.value })}
          />
        </label>
        <button type="submit">Check its runs</button>
      </form>
      {checked && (
        <p role="status">
          {checked.said}
          {checked.choice && !lots.some((l) => l.key === `${checked.choice?.incident.owner ?? ""}/${checked.choice?.incident.name ?? ""}`) // prettier-ignore
            ? " It has no hall in this city, so it cannot be played here: open its owner's city."
            : ""}
        </p>
      )}
      <div className="row">
        <button type="button" disabled={!lot} onClick={() => lot && onGo(lot)}>
          Go to the hall
        </button>
        <button type="button" disabled={!lot} onClick={play}>
          {on ? "Restart" : "Play"}
        </button>
        <button type="button" disabled={!on} onClick={() => (drama.paused = !drama.paused)}>
          {paused ? "Go on" : "Pause"}
        </button>
        <button type="button" disabled={!on} onClick={() => p && (drama.t = p.from.mending - 0.4)}>
          Restoration
        </button>
        <button type="button" onClick={stage.reset}>
          Reset the city
        </button>
        <label>
          Moment{" "}
          <input
            type="range"
            min={0}
            max={p?.lasts ?? 1}
            step={0.05}
            value={on ? t : 0}
            disabled={!on}
            onChange={(e) => (drama.t = Number(e.target.value))}
          />
        </label>
        <output>
          {on ? `${t.toFixed(1)} of ${p.lasts.toFixed(1)} s, ${stage.phase ?? ""}` : "City at rest"}
        </output>
      </div>
      <p>
        The memorial reads: {inscribed(stage.last)}. The newest incident on record:{" "}
        {inscribed(record[0] ?? null)}.{" "}
        {stage.last?.id === record[0]?.id
          ? "They agree."
          : "They differ: she has yet to come for it."}
      </p>
    </section>
  );
}

const inscribed = (i: Incident | null) =>
  i
    ? `${when(i.startedAt).day}, ${when(i.startedAt).time}, ${i.name}, ${workflowName(i)}, ${i.commit.slice(0, 7)}`
    : "no recorded appearances yet";

/** What GitHub says of a commit's runs, all of them, so nothing is called failed by mistake. */
function verdictOf(runs: readonly Checked[]): string {
  if (runs.length === 0) return "GitHub has no runs for that commit, so nothing failed.";
  const said = runs.map(({ run }) => `${workflowName({ workflow: run.workflowPath })}: ${run.conclusion ?? run.status}`); // prettier-ignore
  const failed = runs.some((r) => r.failed);
  return `${said.join(", ")}. ${failed ? "Its failed run can be played." : "None of them failed, so there is nothing to play."}`;
}

/** The failure to play: the one on record when it is, for that knows how long it lasted. */
function chosen(
  of: { owner: string; name: string },
  runs: readonly Checked[],
  record: readonly Incident[],
): Choice | null {
  const failed = runs.find((r) => r.failed);
  if (!failed) return null;
  const known = record.find((i) => i.runId === failed.run.id);
  return { incident: known ?? incidentOf(of, failed, new Date().toISOString()), synthetic: false };
}
