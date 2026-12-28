/**
 * Which evening is on, for the city (record.ts decides, drama.ts keeps the time). On opening
 * the city: nothing, or her arrival, or the city as she left it, or her farewell. On request:
 * a flashback to anything on record, or a developer's replay; those are never remembered and
 * never added to the record.
 */
import type { City, Incident, Score } from "@orchestration-city/schema";
import { invalidate } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScoreOf } from "../../data.ts";
import { cityBlocks, type Lot, type Solid } from "../layout.ts";
import { things } from "../kit.tsx";
import { scenery } from "../sight.ts";
import { begin, drama, endsAt, type Evening, settle, stays } from "./drama.ts";
import { bridgeSolids } from "./stage.ts";
import { type Phase, pictureOf, type Programme, programme, stillsOf, waiting } from "./show.ts"; // prettier-ignore
import { songOf } from "./song.ts";
import { nextAct, readSeen, type Seen, writeSeen } from "./record.ts";
import { shotsOf } from "./camera.ts";

/** Seconds of ordinary sunset before anything happens uninvited. */
const PEACE = 7;
const AWAY = "la-diva-away";

const store = () => {
  try {
    return localStorage;
  } catch {
    return null; // storage is switched off
  }
};

export interface Stage {
  evening: Evening | null;
  /** Its programme, for what it does to the city. */
  order: Programme | null;
  phase: Phase | null;
  /** The words she is singing. */
  words: string | null;
  /** The last appearance, as the memorial's case shows it. */
  last: Incident | null;
  /** Every appearance that has been, the latest first: what the city remembers. */
  past: Incident[];
  /** She has been asked to leave the visitor in peace, though something still fails. */
  away: Incident | null;
  start: (on: Evening) => void;
  /** Stopped where she is, heel in the air and mouth open, until told to go on. */
  paused: boolean;
  pause: () => void;
  /** To the end of what is on: straight to the city as it will be, and quiet. */
  skip: () => void;
  /** With reduced motion the evening is a few still pictures: on to the next one. */
  next: (() => void) | null;
  /** Ends whatever is on and puts the city back as it was. Nothing is remembered of it. */
  reset: () => void;
  sendAway: (away: boolean) => void;
  /** Called every frame by the player. */
  tick: (over: boolean) => void;
}

export function useEvening({
  city,
  lots,
  scoreOf,
  posts,
  still,
  open,
  quiet = false,
}: {
  city: City;
  lots: readonly Lot[];
  scoreOf: ScoreOf;
  /** Trees and lamps; filled once the plaza is built. */
  posts: readonly Solid[];
  still: boolean;
  /** Whether the city is there to be seen yet. */
  open: boolean;
  /** Nothing comes uninvited: the developer's replay is open. */
  quiet?: boolean;
}): Stage {
  const { incidents } = city;
  const [evening, setEvening] = useState<Evening | null>(null);
  const [order, setOrder] = useState<Programme | null>(null);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const [seen, setSeen] = useState<Seen>(() => readSeen(store()));
  const [away, setAway] = useState(() => store()?.getItem(AWAY) === "yes");
  const [paused, setPaused] = useState(false);
  const now = useRef<{ phase: Phase | null; words: string | null }>({ phase: null, words: null });
  /** Each start has a number, so a slow score never starts an evening that was called off. */
  const asked = useRef(0);

  const remember = useCallback((id: string, what: "came" | "left") => {
    setSeen((before) => {
      if (before[id] === what) return before;
      const after = { ...before, [id]: what };
      writeSeen(store(), after);
      return after;
    });
  }, []);

  const solids = useMemo(() => cityBlocks([...lots]), [lots]);
  const start = useCallback(
    async (on: Evening) => {
      const mine = ++asked.current;
      const { owner, name, severity } = on.incident;
      const lot = lots.find((l) => l.key === `${owner}/${name}`);
      if (!lot) return;
      let score: Score | null = null;
      try {
        score = await scoreOf({ owner, name });
      } catch {
        // Its music cannot be had: she sings the plain arpeggio.
      }
      if (mine !== asked.current) return;
      const place = { lot, solids: [...solids, ...bridgeSolids()], posts, things };
      const p: Programme = programme(songOf(score, severity), place, severity);
      const idle = performance.now() - drama.steered;
      begin(on, p, shotsOf(p, lot, scenery.sight(), things), idle);
      if (still) {
        const [first = 0] = stillsOf(p, p.lasts);
        // By herself she comes in the one picture that says it all.
        drama.t = on.mode === "stay" ? waiting(p).again : on.mode === "arrival" ? pictureOf(p) : first; // prettier-ignore
      }
      now.current = { phase: null, words: null };
      setOrder(p);
      setEvening(on);
      invalidate();
    },
    [lots, scoreOf, solids, posts, still],
  );

  const stop = useCallback(() => {
    asked.current++;
    begin(null, null);
    now.current = { phase: null, words: null };
    setEvening(null);
    setOrder(null);
    setPhase(null);
    setWords(null);
    setPaused(false);
    invalidate();
  }, []);
  // Leaving the city ends the evening; it is taken up again on coming back.
  useEffect(() => stop, [stop]);

  const act = useMemo(() => nextAct(incidents, seen), [incidents, seen]);
  // What the record asks for, when nothing else is on.
  useEffect(() => {
    if (!open || quiet || evening || act.kind === "calm") return;
    if (away && act.kind !== "recovery") return;
    const { kind: mode, incident } = act;
    const wait = mode === "stay" ? 0 : still ? 1 : PEACE;
    const id = window.setTimeout(() => {
      if (still && mode === "recovery") remember(incident.id, "left");
      else void start({ incident, mode, synthetic: false });
    }, wait * 1000);
    return () => window.clearTimeout(id);
  }, [open, quiet, evening, act, away, still, start, remember]);

  const tick = useCallback(
    (over: boolean) => {
      const { on, p, t } = drama;
      if (!on || !p) return;
      const phase = phaseNow(p, t);
      const words = p.captions.find((c) => t >= c.at && t < c.until)?.words ?? null;
      if (phase !== now.current.phase) setPhase(phase);
      if (words !== now.current.words) setWords(words);
      now.current = { phase, words };
      // The developer's replay can pause it too.
      setPaused(drama.paused);
      // From the moment the memorial breaks, she has been.
      if (on.mode === "arrival" && t >= p.breaks) remember(on.incident.id, "came");
      const stayed = settle();
      if (stayed) setEvening(stayed);
      if (!over) return;
      if (on.mode === "recovery") remember(on.incident.id, "left");
      stop();
    },
    [remember, stop],
  );

  const skip = useCallback(() => {
    const { on, p } = drama;
    if (!on || !p) return;
    if (on.mode === "arrival") {
      remember(on.incident.id, "came");
      drama.t = waiting(p).again;
      drama.settled = 60;
      drama.paused = false;
      invalidate();
    } else {
      if (on.mode === "recovery") remember(on.incident.id, "left");
      stop();
    }
  }, [remember, stop, still]);

  const pause = useCallback(() => {
    if (!drama.on) return;
    drama.paused = !drama.paused;
    setPaused(drama.paused);
    invalidate();
  }, []);

  const next = useCallback(() => {
    const { on, p, t } = drama;
    if (!on || !p) return;
    const then = stillsOf(p, endsAt(on, p)).find((at) => at > t + 0.01);
    if (then === undefined) skip();
    else {
      drama.t = then;
      invalidate();
    }
  }, [skip]);

  const sendAway = useCallback(
    (on: boolean) => {
      setAway(on);
      try {
        if (on) store()?.setItem(AWAY, "yes");
        else store()?.removeItem(AWAY);
      } catch {
        // Not remembered, then.
      }
      if (on && drama.on && stays(drama.on.mode)) stop();
    },
    [stop],
  );

  // The case shows her last appearance: not the one that has yet to happen, or is happening.
  const { record } = incidents;
  const pending = act.kind === "arrival" ? act.incident.id : null;
  const past = useMemo(() => record.filter((i) => i.id !== pending), [record, pending]);
  return {
    evening,
    order,
    phase,
    words,
    last: past[0] ?? null,
    past,
    away: away && (act.kind === "arrival" || act.kind === "stay") ? act.incident : null,
    start: (on) => void start(on),
    paused,
    pause,
    skip,
    next: still ? next : null,
    reset: stop,
    sendAway,
    tick,
  };
}

const phaseNow = (p: Programme, t: number): Phase => {
  let best: Phase = "coming";
  let since = -1;
  for (const [k, at] of Object.entries(p.from) as [Phase, number][])
    if (t >= at && at >= since) [best, since] = [k, at];
  return best;
};
