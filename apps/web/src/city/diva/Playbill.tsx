/**
 * The words that go with La Diva (docs/la-diva.md): what she is here for, from the record and
 * linked to GitHub; one dry remark; what she is singing. And while the city is calm, the
 * Flashback button: any past failure on record, played again and dated as what it was.
 */
import type { Incident } from "@orchestration-city/schema";
import { commitUrl, date, runUrl } from "../../lib.ts";
import { lasted, when, workflowName } from "./boards.ts";
import type { Evening } from "./drama.ts";
import type { Phase } from "./show.ts";
import type { Stage } from "./useEvening.ts";

/** What she says, or would if she could be bothered. */
const REMARKS: Record<Phase, string> = {
  coming: "Something is wrong with the light.",
  rising: "Good evening.",
  looking: "Is this everyone?",
  passing: "Do not get up.",
  noticing: "What is that?",
  turning: "One moment.",
  regarding: "Is that meant to be me?",
  lifting: "No.",
  stomped: "You will thank me.",
  singing: "I was told there would be an orchestra.",
  marching: "I know the way. I always know the way.",
  serenade: "This one is for whoever pushed on a Friday.",
  solo: "Yes, yes. Let them have their moment.",
  holding: "Hold, please.",
  staying: "I can wait. I have all night. Do you?",
  mending: "Oh. It works.",
  bowing: "You are too kind.",
  homeward: "Do not walk me out.",
  sinking: "Until it fails again.",
  gone: "You put it back. How sweet.",
};

/** What she says to being paused. */
const PAUSED = "Excuse me?";

/** How many past appearances the list offers. */
const LISTED = 5;

/** What failed: the workflow, and the branch when it was not the default one. */
export const what = (i: Incident) =>
  `${workflowName(i)} on ${i.kind === "branch" ? `the branch ${i.branch}` : i.branch} of ${i.name}`;

/** What GitHub says happened, in one line. */
export function fact(i: Incident, asOf: string): string {
  const how = i.failedRuns === 1 ? "" : `, ${String(i.failedRuns)} runs in a row`;
  if (i.resolvedAt) return `failed for ${lasted(i.startedAt, i.resolvedAt)}${how}, then passed`;
  return i.kind === "branch"
    ? `failed${how}, and never passed there`
    : `has failed for ${lasted(i.startedAt, asOf)}${how}, not fixed as of ${date(asOf)}`;
}

/** Whose runs they were, when not all of them were the city owner's. Nobody else is named. */
export function whose(i: Incident, login: string): string {
  if (i.ownRuns === i.failedRuns) return "";
  if (i.ownRuns === 0) return `Someone other than ${login} started ${i.failedRuns === 1 ? "it" : "them"}.`; // prettier-ignore
  return `${login} started ${String(i.ownRuns)} of the ${String(i.failedRuns)} runs.`;
}

/** What the evening is, in capitals over it: never mistaken for something happening now. */
function heading({ mode, incident, synthetic }: Evening): string | null {
  if (synthetic) return "Test event, not real";
  if (mode === "replay") return `Test replay of ${date(incident.startedAt)}`;
  if (mode === "flashback") return `Flashback to ${date(incident.startedAt)}`;
  return mode === "recovery" ? "The build is fixed" : null;
}

export function Playbill({
  stage,
  record,
  login,
  halls,
  asOf,
  watching,
  listed,
  near,
  last,
  onList,
  onWatch,
  onGo,
}: {
  stage: Stage;
  record: readonly Incident[];
  /** Whose city it is. */
  login: string;
  /** How many halls it has, and how many of them have tests that GitHub runs. */
  halls: { all: number; tested: number };
  asOf: string;
  /** Whether the visitor is watching the film of it rather than walking about. */
  watching: boolean;
  listed: boolean;
  /** Whether the visitor stands at her memorial, and what it has recorded last. */
  near: boolean;
  last: Incident | null;
  onList: (open: boolean) => void;
  onWatch: (on: boolean) => void;
  onGo: () => void;
}) {
  const { evening, phase, words, away } = stage;
  const flashback = (incident: Incident) => {
    onList(false);
    stage.start({ incident, mode: "flashback", synthetic: false });
  };
  if (!evening) {
    if (near && !listed) return <Inscription last={last} asOf={asOf} flashback={flashback} />;
    if (!listed)
      return (
        <p className="diva">
          <button type="button" onClick={() => onList(true)} aria-expanded={false}>
            Flashback <kbd>L</kbd>
          </button>
        </p>
      );
    return (
      <section className="diva here" aria-label="Flashbacks">
        <p className="remark">
          {record.length > 0
            ? "What La Diva did to this city, each time a build failed."
            : nothing(halls)}
        </p>
        <ol className="nights">
          {record.slice(0, LISTED).map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => flashback(i)}>
                <span>{date(i.startedAt)}</span> {i.name}
                <small>
                  {i.kind === "branch" ? `on the branch ${i.branch}, ` : ""}
                  {fact(i, asOf)}
                </small>
              </button>
            </li>
          ))}
        </ol>
        <p className="does">
          {away && (
            <button type="button" className="quiet" onClick={() => stage.sendAway(false)}>
              Let her back in
            </button>
          )}
          <button type="button" className="quiet" onClick={() => onList(false)}>
            Close <kbd>L</kbd>
          </button>
        </p>
      </section>
    );
  }
  const { incident, mode, synthetic } = evening;
  const title = heading(evening);
  // Nothing left to pause or to skip: she has sung it, and stands there.
  const settled = mode === "stay" || (mode === "arrival" && phase === "staying");
  return (
    <>
      <section className="diva here" aria-label="La Diva">
        {title && <h2>{title}</h2>}
        <p className="remark" aria-live="polite">
          {`“${mode === "flashback" && phase === "gone" ? epilogue(incident) : stage.paused ? PAUSED : REMARKS[phase ?? "coming"]}”`}
        </p>
        <p className="why">
          {what(incident)} {fact(incident, asOf)}. {whose(incident, login)}{" "}
          {!synthetic && (
            <>
              <a href={runUrl(incident, incident.runId)} target="_blank" rel="noreferrer">
                See the failed run
              </a>{" "}
              of{" "}
              <a href={commitUrl(incident, incident.commit)} target="_blank" rel="noreferrer">
                {incident.commit.slice(0, 7)}
              </a>
            </>
          )}
        </p>
        <p className="does">
          {stage.next && !settled && (
            <button type="button" onClick={stage.next}>
              Next picture
            </button>
          )}
          {!stage.next && !settled && (
            <button type="button" onClick={stage.pause} aria-pressed={stage.paused}>
              {stage.paused ? "Go on" : "Pause her"} <kbd>P</kbd>
            </button>
          )}
          <button type="button" onClick={() => onWatch(!watching)}>
            {watching ? "Walk about" : settled ? "Watch her" : "Watch"} <kbd>V</kbd>
          </button>
          {settled ? (
            <>
              <button type="button" className="quiet" onClick={onGo}>
                Go to the plaza
              </button>
              <button type="button" className="quiet" onClick={() => flashback(incident)}>
                See her arrive again
              </button>
              <button type="button" className="quiet" onClick={() => stage.sendAway(true)}>
                Not tonight
              </button>
            </>
          ) : (
            <button type="button" className="quiet" onClick={stage.skip}>
              {mode === "arrival" ? "Skip her song" : "Skip"} <kbd>L</kbd>
            </button>
          )}
        </p>
      </section>
      {words && <p className="aria-line">{words}</p>}
    </>
  );
}

/** Her memorial's inscription, for whoever walks up to it: the record in full, with its links. */
function Inscription({
  last,
  asOf,
  flashback,
}: {
  last: Incident | null;
  asOf: string;
  flashback: (i: Incident) => void;
}) {
  return (
    <section className="diva here" aria-label="The La Diva Memorial">
      <h2>The La Diva Memorial</h2>
      <p className="remark">She came. She sang. The city suffered.</p>
      {last ? (
        <>
          <p className="why">Last recorded appearance:</p>
          <dl className="inscription">
            <dt>When</dt>
            <dd>
              {when(last.startedAt).day}, {when(last.startedAt).time}
            </dd>
            <dt>Where</dt>
            <dd>
              {last.owner}/{last.name}
            </dd>
            <dt>Failed</dt>
            <dd>
              {workflowName(last)}
              {last.kind === "branch" ? `, branch ${last.branch}` : ""}
            </dd>
            <dt>Commit</dt>
            <dd>
              <a href={commitUrl(last, last.commit)} target="_blank" rel="noreferrer">
                {last.commit.slice(0, 7)}
              </a>
            </dd>
            <dt>Since</dt>
            <dd>{fact(last, asOf)}</dd>
          </dl>
          <p className="does">
            <button type="button" onClick={() => flashback(last)}>
              Flashback
            </button>
            <a className="more" href={runUrl(last, last.runId)} target="_blank" rel="noreferrer">
              See it on GitHub
            </a>
          </p>
        </>
      ) : (
        <p className="why">No recorded appearances yet.</p>
      )}
    </section>
  );
}

/** Why there is nothing to play again: said plainly, as a missing button explains nothing. */
export function nothing({ all, tested }: { all: number; tested: number }): string {
  const why =
    tested === 0
      ? "None of its halls have tests that GitHub runs, and no other run on record failed."
      : `${String(tested)} of its ${String(all)} halls have tests that GitHub runs, and none of the runs it still lists failed.`;
  return `La Diva has never been here. ${why}`;
}

/** After a flashback: one dry word about how long the real thing took. */
function epilogue(i: Incident): string {
  if (!i.resolvedAt) return REMARKS.staying;
  const long = lasted(i.startedAt, i.resolvedAt);
  if (i.severity === "brief") return `It lasted ${long}. She was barely out of the river.`;
  return `It lasted ${long}. The plaza still hums.`;
}
