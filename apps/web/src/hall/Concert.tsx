/**
 * The music of the hall on the page: starting it, what is being played now and why, and the
 * controls. The performance itself is in sound/performance.ts, and the players on the stage
 * follow it through hall/playing.ts.
 */
import { secondsPerTick } from "@orchestration-city/player";
import type { Score } from "@orchestration-city/schema";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { leadAt, type Playing, titleOf } from "../sound/explain.ts";
import { enter, goOut } from "../sound/concerts.ts";
import { loudness, onLoudness, setLoudness } from "../sound/mixer.ts";
import type { Performance, Progress } from "../sound/performance.ts";
import { leaveStage, takeStage } from "./playing.ts";

export interface Concert {
  /** undefined while it is fetched; null when there is none to play. */
  score: Score | null | undefined;
  performance: Performance | null;
  progress: Progress | null;
  /** The function being played, or null between phrases and in silence. */
  lead: Playing | null;
  toggle: () => void;
}

const NEVER = () => () => undefined;
/** How often the page looks at the clock. The stage looks every frame. */
const LOOK_MS = 120;

/**
 * The concert of one hall. It begins by itself once the hall is there to see (`open`), when the
 * visitor walked in from the city, and waits for the button when the page was opened directly,
 * as browsers ask.
 */
export function useConcert(
  key: string,
  load: () => Promise<Score | null>,
  still: boolean,
  open: boolean,
): Concert {
  const [score, setScore] = useState<Score | null>();
  const [performance, setPerformance] = useState<Performance | null>(null);
  const [lead, setLead] = useState<Playing | null>(null);
  const current = useRef<Performance | null>(null);

  const begin = useCallback(
    (piece: Score) => {
      const next = enter(key, piece);
      current.current = next;
      setPerformance(next);
      if (!still) takeStage(next);
      // The music opens up round the visitor as they step in from the street.
      next.door(1, 2.4);
    },
    [key, still],
  );
  useEffect(() => {
    let gone = false;
    load().then(
      (found) => {
        if (gone) return;
        setScore(found && found.notes.length > 0 ? found : null);
      },
      () => {
        if (!gone) setScore(null);
      },
    );
    return () => {
      gone = true;
      leaveStage();
      if (current.current) goOut();
      current.current = null;
    };
    // The hall is made anew for each repo, so this runs once.
  }, []);

  useEffect(() => {
    if (score && open && !current.current && navigator.userActivation?.hasBeenActive) begin(score);
  }, [score, open, begin]);

  const progress = useSyncExternalStore(
    performance?.subscribe ?? NEVER,
    () => performance?.state ?? null,
  );
  const playing = progress?.kind === "playing";
  useEffect(() => {
    if (!performance || !playing) return;
    const tick = secondsPerTick(performance.score);
    const look = () => {
      const now = leadAt(performance.score, performance.time() / tick);
      setLead((was) => (was?.phrase === now?.phrase ? was : now));
    };
    look();
    const timer = window.setInterval(look, LOOK_MS);
    return () => window.clearInterval(timer);
  }, [performance, playing]);

  const toggle = useCallback(() => {
    if (!score) return;
    const now = current.current;
    if (!now || now.state.kind === "failed") begin(score);
    else if (now.playing || now.state.kind === "loading") now.pause();
    else now.play();
  }, [score, begin]);
  return { score, performance, progress, lead: progress?.kind === "ended" ? null : lead, toggle };
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** How far the music is, to see and to move. */
function Place({ performance }: { performance: Performance }) {
  const [time, setTime] = useState(() => performance.time());
  useEffect(() => {
    const timer = window.setInterval(() => setTime(performance.time()), 250);
    return () => window.clearInterval(timer);
  }, [performance]);
  return (
    <span className="place">
      <input
        type="range"
        min={0}
        max={Math.floor(performance.length)}
        step={1}
        value={Math.floor(time)}
        aria-label="Place in the music"
        aria-valuetext={`${clock(time)} of ${clock(performance.length)}`}
        onChange={(e) => {
          performance.seek(Number(e.target.value));
          setTime(Number(e.target.value));
        }}
      />
      <span aria-hidden="true">
        {clock(time)} / {clock(performance.length)}
      </span>
    </span>
  );
}

/** Mute and volume, the same everywhere in the city. */
export function Volume() {
  const { muted, volume } = useSyncExternalStore(onLoudness, loudness);
  return (
    <span className="volume">
      <button
        type="button"
        aria-pressed={muted}
        aria-label="Mute"
        title={muted ? "Sound on" : "Mute"}
        onClick={() => setLoudness({ muted: !muted })}
      >
        <Speaker muted={muted} />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={muted ? 0 : Math.round(volume * 100)}
        aria-label="Volume"
        onChange={(e) => setLoudness({ volume: Number(e.target.value) / 100, muted: false })}
      />
    </span>
  );
}

function Speaker({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 12 10" aria-hidden="true" shapeRendering="crispEdges">
      <path d="M0 3h2v4H0zM2 2h1v6H2zM3 1h1v8H3zM4 0h1v10H4z" />
      {muted ? (
        <path d="M7 3h1v1H7zM8 4h1v2H8zM7 6h1v1H7zM9 3h1v1H9zM9 6h1v1H9z" />
      ) : (
        <path d="M6 3h1v4H6zM8 2h1v6H8zM10 1h1v8h-1z" />
      )}
    </svg>
  );
}

/** What the button does now, in a word. */
const doing = (progress: Progress | null): string => {
  if (progress === null || progress.kind === "failed") return "Begin the music";
  if (progress.kind === "playing" || progress.kind === "loading") return "Pause";
  return progress.kind === "ended" ? "Play again" : "Play";
};

/** The strip above the stage: the piece, the function being played, and the controls. */
export function ConcertBar({
  concert,
  section,
  mine,
}: {
  concert: Concert;
  section: string | null;
  /** The functions the owner wrote, where others wrote some too: they are marked. */
  mine: ReadonlySet<string> | null;
}) {
  const { score, performance, progress, lead, toggle } = concert;
  const title = useMemo(() => (score ? titleOf(score) : ""), [score]);
  if (score === undefined) return null;
  if (score === null)
    return (
      <p className="concert quiet">
        No music for this hall yet: its score could not be found, or it has no functions to play.
      </p>
    );
  return (
    <div className="concert" role="group" aria-label="The music">
      <button type="button" className="begin" onClick={toggle}>
        {doing(progress)}
      </button>
      <p className="now">
        <strong>{title}</strong>
        {progress?.kind === "loading" && progress.all > 0 ? (
          <span role="status">
            Tuning up, {progress.ready} of {progress.all}
          </span>
        ) : progress?.kind === "failed" ? (
          <span role="status">The sounds could not be loaded. Try again.</span>
        ) : lead ? (
          <span>
            <span className="fn">{lead.path === null ? `${lead.name}, the theme` : lead.name}</span>{" "}
            {lead.symbol && mine?.has(lead.symbol) && <span className="mine">in my commits</span>}{" "}
            <span className="who">{[section, lead.turn].filter(Boolean).join(". ")}</span>
          </span>
        ) : (
          <span className="who">Every tune spells the name of a function in this repo.</span>
        )}
      </p>
      {performance && progress?.kind !== "loading" && progress?.kind !== "failed" && (
        <Place performance={performance} />
      )}
      <Volume />
    </div>
  );
}
