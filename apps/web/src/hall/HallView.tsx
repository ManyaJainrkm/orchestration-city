/**
 * Inside one repo's concert hall (#/hall/<owner>/<name>), loaded only when opened. The
 * orchestra is the repo: each section is a folder, and picking one brings the camera to its
 * players and lists the real functions in it, linked to the exact lines on GitHub. The
 * programme says what the project is and opens the running project when there is one.
 *
 * Names and panels are DOM over the canvas, as in the city, so they are sharp, readable and
 * reachable by keyboard.
 */
import type { City, RepoCard } from "@orchestration-city/schema";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PerspectiveCamera, Vector3 } from "three";
import { Ci } from "../Ci.tsx";
import {
  type Fit,
  fit,
  fovFor,
  hasWebgl2,
  type Input,
  LookPicker,
  PerfProbe,
  useWalkControls,
} from "../city/frame.tsx";
import { weatherFor } from "../city/layout.ts";
import { PixelPass } from "../city/PixelPass.tsx";
import { tilt, type Walker } from "../city/walk.ts";
import { fileUrl, permalink, place, plural, REACH_TEXT, repoUrl } from "../lib.ts";
import type { FilesOf, ScoreOf } from "../data.ts";
import { Origin } from "../gallery/Origin.tsx";
import { type Picture, picturesOf } from "../gallery/pictures.ts";
import { LOOPS, PRINTS } from "../gallery/screens.ts";
import { useFind } from "../gallery/useFinds.ts";
import { concertKey } from "../sound/concerts.ts";
import { reasons } from "../sound/explain.ts";
import { started } from "../sound/mixer.ts";
import type { Ways } from "../ways.ts";
import { Auditorium } from "./Auditorium.tsx";
import { Backdrop, shapeOf } from "./Backdrop.tsx";
import { Book } from "./Book.tsx";
import { type Concert, ConcertBar, useConcert } from "./Concert.tsx";
import { Staff } from "./Staff.tsx";
import { Glide, type Led, placeNames, useIndoorWalk } from "./indoors.ts";
import { moves } from "./playing.ts";
import {
  atDoors,
  centreOf,
  clearWay,
  closeUp,
  CONTINUO,
  ENTRY,
  floorAt,
  fromSeat,
  nearestSeat,
  PODIUM,
  type FreeSeat,
  type Seat,
  seating,
  step,
  watch,
} from "./room.ts";
import { type Section, sectionsOf, whyPart } from "./sections.ts";

/** Wider than in the city: the arch over the stage and the visitor's feet, both in view. */
const HALL_FOV = 56;

/** The evening sun, low outside the stage window. */
const SUNSET = new Vector3(-0.62, 0.04, -1).normalize();
/** The room's air is clear; the haze starts outside it. */
const CLEAR_TO = 30;

/** Where styles.css puts the page below the stage instead of beside it. */
const PHONE = "(max-width: 640px)";

/** The piano and the front of the harp, which nobody walks through. */
const FURNITURE = [
  { x: -4.6, z: -7.4 },
  { x: -4.6, z: -6.7 },
  { x: -3.5, z: -0.1 },
];

/** With ?perf, hallAt(x, z, heading) stands anywhere and hallEye(eye, look) looks from there. */
let inspection: { eye: Vector3; look: Vector3 } | null = null;

/** Moves the visitor and the camera, and keeps each section's name over its players. */
function Usher({
  seats,
  count,
  selected,
  input,
  names,
  go,
  still,
  seated,
  reading,
  onOpen,
  onWalk,
  onStand,
  onDip,
  onLeave,
}: {
  seats: readonly Seat[];
  count: number;
  selected: number | null;
  input: RefObject<Input>;
  names: RefObject<HTMLUListElement | null>;
  go: RefObject<Walker | null>;
  /** The visitor asked for less motion. */
  still: boolean;
  /** The visitor takes the nearest free seat, or stands up from it. */
  seated: boolean;
  /** The programme is open beside the stage, or below it on a phone. */
  reading: boolean;
  /** The first picture of the hall is on the page. */
  onOpen: () => void;
  /** The visitor walks on, so the camera leaves the section it was looking at. */
  onWalk: () => void;
  onStand: () => void;
  /** They are taken to their seat from afar: the hall goes dark for a moment. */
  onDip: () => void;
  onLeave: () => void;
}) {
  const { camera, size, invalidate } = useThree();
  const left = useRef(false);
  const glide = useRef(new Glide());
  const last = useRef("");
  const taken = useMemo(
    () => [
      ...[...seats, ...CONTINUO].map((s) => ({ x: s.at[0], z: s.at[2] })),
      { x: PODIUM.x, z: PODIUM.z },
      ...FURNITURE,
    ],
    [seats],
  );
  const centres = useMemo(
    () => Array.from({ length: count }, (_, i) => centreOf(seats, i)),
    [seats, count],
  );
  const over = useMemo(() => centres.map(([x, y, z]) => [x, y + 2.3, z] as const), [centres]);
  const { walker, pace, lead } = useIndoorWalk(
    input,
    ENTRY,
    (from, forward, turn) => step(from, forward, turn, taken),
    floorAt,
  );

  const led = useRef<Led | null>(null);
  const seat = useRef<FreeSeat | null>(null);
  /** How far the picture has slid out of the way of the page, 0 to 1. */
  const slid = useRef(0);
  useEffect(() => {
    if (!seated) {
      // Up, and out to the aisle; the keys walk from there.
      if (seat.current) led.current = { through: [seat.current.out], heading: Math.PI, sit: null };
      seat.current = null;
      invalidate();
      return;
    }
    const near = nearestSeat(walker.current);
    if (!near) return;
    const { x, z, out } = near;
    const sit = () => {
      seat.current = near;
      led.current = { through: [out, { x, z }], heading: Math.PI, sit: { looking: 0 } };
      invalidate();
    };
    if (clearWay(walker.current, out, taken)) {
      sit();
      return;
    }
    onDip();
    const timer = window.setTimeout(() => {
      walker.current = { ...out, heading: Math.PI };
      glide.current.jump();
      sit();
    }, 260);
    return () => window.clearTimeout(timer);
  }, [seated]);

  useLayoutEffect(() => {
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = size.width / size.height;
      camera.fov = Math.max(HALL_FOV, fovFor(camera.aspect));
      camera.updateProjectionMatrix();
    }
    last.current = "";
    invalidate();
  }, [camera, size.width, size.height, selected, invalidate]);

  const frames = useRef(0);
  useFrame((_, delta) => {
    // The second frame comes once the first has been drawn.
    if (frames.current < 2 && ++frames.current === 2) onOpen();
    else if (frames.current < 2) invalidate();
    const dt = Math.min(delta, 0.1);
    const i = input.current;
    if (go.current) {
      walker.current = go.current;
      go.current = null;
      glide.current.jump();
    }
    if (selected !== null && (i.walk !== 0 || i.turn !== 0)) onWalk();
    const sitting = led.current?.sit;
    if (sitting) {
      // In the seat, the keys that turn look round instead, and walking on stands up.
      const by = i.turn * dt * 1.2 + i.dragTurn;
      sitting.looking = Math.min(0.7, Math.max(-0.7, sitting.looking - by));
      if (i.walk !== 0) onStand();
    }
    const guided = led.current ? lead(dt, led.current) : null;
    if (guided?.there && !sitting) led.current = null;
    const { at: w, forward, moving } = guided ?? pace(dt);
    if (forward > 0 && !left.current && atDoors(w)) {
      left.current = true;
      onLeave();
    }

    const centre = selected === null ? undefined : centres[selected];
    const target = centre
      ? size.width > size.height
        ? closeUp(centre, 1.1)
        : closeUp(centre, 0, 0.95)
      : seat.current
        ? tilt(fromSeat(seat.current, sitting?.looking ?? 0), i.pitch)
        : tilt(watch(w), i.pitch);
    const settling = glide.current.toward(
      camera,
      target,
      dt,
      centre || seat.current ? 3.5 : 7,
      inspection,
    );
    // A page being read covers part of the frame: the whole picture slides into the rest.
    const page = seated && reading && selected === null ? 1 : 0;
    const gap = page - slid.current;
    if ((gap !== 0 || page !== 0) && camera instanceof PerspectiveCamera) {
      const { width, height } = size;
      slid.current = still || Math.abs(gap) < 0.002 ? page : slid.current + gap * (1 - 0.02 ** dt);
      const wide = !matchMedia(PHONE).matches;
      camera.zoom = 1 - 0.2 * slid.current;
      camera.setViewOffset(
        width,
        height,
        wide ? width * 0.25 * slid.current : 0,
        wide ? 0 : height * 0.23 * slid.current,
        width,
        height,
      );
    }
    const key = `${glide.current.key(camera)} ${slid.current.toFixed(3)}`;
    if (key !== last.current) {
      last.current = key;
      placeNames(camera, over, names.current, size);
    }
    if (moving || settling || slid.current !== page) invalidate();
  });
  return null;
}

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** A section's size, and in the site's own city the owner's share of it, in words. */
function shareText({ functions, mine }: Section, team: boolean, ways: Ways): string {
  if (ways.login) return plural(functions, "function");
  if (mine === functions) return `${plural(functions, "function")} in my commits`;
  const all = plural(functions, "function");
  if (mine > 0) return `${all}, ${mine.toLocaleString("en-US")} of them in my commits`;
  return `${all}, ${team ? "mostly by my teammates" : "none in my commits"}`;
}

/**
 * What a section is: its folder, the functions the owner wrote in it, each linked to its
 * lines, and the rest of its files, which are linked but whose functions are not named.
 */
function Dossier({
  ways,
  repo,
  section,
  onClose,
}: {
  ways: Ways;
  repo: RepoCard;
  section: Section;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), [section]);
  const mine = section.files.filter((f) => f.functions.length > 0);
  const others = section.files.filter((f) => f.functions.length === 0);
  return (
    <div ref={box} className="dossier" role="region" aria-labelledby="dossier-title" tabIndex={-1}>
      <div className="panel-head">
        <p className="part">{section.part}</p>
        <button type="button" onClick={onClose}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
      <h2 id="dossier-title">{section.label}</h2>
      {section.path !== section.label && (
        <p className="where">
          {section.path === null ? "The smaller folders, together" : section.path || "Top level"}
        </p>
      )}
      <p>
        {shareText(section, repo.ownership === "team", ways)}, in{" "}
        {plural(section.files.length, "file")}
      </p>
      <p>{whyPart(section)}</p>
      <div className="files">
        {mine.map((f, i) => (
          <details key={f.path} open={i === 0}>
            <summary>
              {fileName(f.path)}{" "}
              <span>
                {f.functions.length === f.total
                  ? f.total
                  : `${String(f.functions.length)} of ${String(f.total)}`}
              </span>
            </summary>
            <ul>
              {f.functions.map((fn) => (
                <li key={fn.symbol}>
                  <a href={permalink(repo, fn)} target="_blank" rel="noreferrer">
                    {place(fn).name}
                    <span className="sr-only"> on GitHub (new tab)</span>
                  </a>
                  <span className="reach">{REACH_TEXT[fn.reach]}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
        {others.length > 0 && (
          <details key={`${section.key} others`} open={mine.length === 0}>
            <summary>
              {mine.length === 0 ? "Files" : "Other files"} <span>{others.length}</span>
            </summary>
            <ul>
              {others.map((f) => (
                <li key={f.path}>
                  <a href={fileUrl(repo, f.path)} target="_blank" rel="noreferrer">
                    {section.path === null ? f.path : fileName(f.path)}
                    <span className="sr-only"> on GitHub (new tab)</span>
                  </a>
                  <span className="reach">{plural(f.total, "function")}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

/** The evening's programme: what the project is, and the ways into it. */
function Programme({
  ways,
  repo,
  score,
  picture,
  open,
  onToggle,
}: {
  ways: Ways;
  repo: RepoCard;
  score: Concert["score"];
  /** What hangs behind the orchestra, when anything does. */
  picture: Picture | null;
  open: boolean;
  onToggle: () => void;
}) {
  const { code } = repo;
  return (
    <section className="programme" aria-labelledby="programme-title">
      <div className="panel-head">
        <h2 id="programme-title">{repo.name}</h2>
        <button type="button" onClick={onToggle} aria-expanded={open}>
          {open ? "Less" : "Programme"}
        </button>
      </div>
      {repo.live && (
        <a className="visit" href={repo.live} target="_blank" rel="noreferrer">
          Visit the live site<span className="sr-only"> (new tab)</span>
        </a>
      )}
      {open && (
        <div className="programme-body">
          {repo.summary && <p>{repo.summary}</p>}
          <dl>
            <div>
              <dt>CI</dt>
              <dd>
                <Ci repo={repo} />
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
            {picture && (
              <div>
                <dt>On stage</dt>
                <dd>
                  <Origin picture={picture} />
                </dd>
              </div>
            )}
          </dl>
          <p className="ways-in">
            <a href={ways.evidence(repo)}>
              {ways.login ? "Code" : "Evidence"}: {plural(repo.evidence.length, "function")}
            </a>
            <a href={repoUrl(repo)} target="_blank" rel="noreferrer">
              View on GitHub<span className="sr-only"> (new tab)</span>
            </a>
          </p>
          {score && (
            <>
              <h3>Why it sounds like this</h3>
              <dl className="reasons">
                {reasons(score).map((r) => (
                  <div key={r.heard}>
                    <dt>{r.heard}</dt>
                    <dd>{r.because}</dd>
                  </div>
                ))}
              </dl>
              <p>
                The rules are the same for every repo. The chords of the harp and the bass, and the
                light beat, do not come from code.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function HallView({
  city,
  repo,
  ways,
  scoreOf,
  filesOf,
}: {
  city: City;
  repo: RepoCard;
  ways: Ways;
  scoreOf: ScoreOf;
  filesOf: FilesOf;
}) {
  const sections = useMemo(() => sectionsOf(repo), [repo]);
  const seats = useMemo(() => seating(sections), [sections]);
  const [selected, setSelected] = useState<number | null>(null);
  const [size, setSize] = useState<Fit | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [webgl] = useState(hasWebgl2);
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [programme, setProgramme] = useState(false);
  /** The hall has been drawn. Building it takes a moment, and the music waits for it. */
  const [open, setOpen] = useState(false);
  const [seated, setSeated] = useState(false);
  /** Whether the visitor reads in their seat, or only watches. */
  const [reading, setReading] = useState(true);
  const [dip, setDip] = useState(0);
  const perf = new URLSearchParams(location.search).has("perf");
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLUListElement>(null);
  const perfOut = useRef<HTMLOutputElement>(null);
  const go = useRef<Walker | null>(null);

  const concert = useConcert(concertKey(ways.login, repo), () => scoreOf(repo), still, open);
  const { score, lead, performance } = concert;
  const all = useMemo(() => picturesOf(city, LOOPS, PRINTS), [city]);
  const found = useFind(city, all, `${repo.owner}/${repo.name}`);
  const picture = found && shapeOf(found) !== null ? found : null;
  /** A player of the score is the section of the same folder. */
  const sectionOf = (player: number | undefined) => {
    const p = player === undefined ? undefined : score?.players[player];
    return p?.kind === "section" ? sections.findIndex((s) => s.path === p.path) : -1;
  };
  const leading = sectionOf(lead?.player);
  // The section being looked at is heard in front of the others.
  useEffect(() => {
    const player = score?.players.findIndex((_, i) => sectionOf(i) === selected) ?? -1;
    performance?.feature(selected === null || player < 0 ? null : player);
  }, [selected, performance, score]);

  const close = () => {
    setSelected(null);
    frame.current?.focus({ preventScroll: true });
  };
  const shut = () => {
    setReading(false);
    frame.current?.focus({ preventScroll: true });
  };
  const leave = () => {
    setLeaving(true);
    window.setTimeout(() => (location.hash = ways.plaza), still ? 0 : 450);
  };
  const { input, walked, handlers } = useWalkControls(frame, (e, ours) => {
    const free =
      document.activeElement === frame.current || document.activeElement === document.body;
    if (free && e.code === "Space") concert.toggle();
    else if (free && ours && e.code === "KeyE") setSeated(!seated);
    else if (free && ours && e.code === "KeyR" && seated) setReading(!reading);
    else if (e.code === "Escape" && selected !== null) close();
    else if (e.code === "Escape" && seated && reading) shut();
    else return false;
    return true;
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize(fit(el.clientWidth, el.clientHeight));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The keys walk from the first moment, as they did up to the doors.
  const ready = size !== null;
  useEffect(() => {
    if (ready) frame.current?.focus({ preventScroll: true });
  }, [ready]);
  // With ?perf, what is played can be measured too: the performance and its audio nodes.
  useEffect(() => {
    if (perf) Object.assign(window, { hallMusic: { performance, mixer: started(), moves } });
  }, [perf, performance]);
  useEffect(() => {
    if (!perf) return;
    Object.assign(window, {
      hallAt: (x: number, z: number, heading: number) => (go.current = { x, z, heading }),
      hallEye: (eye?: [number, number, number], look?: [number, number, number]) => {
        inspection = eye && look ? { eye: new Vector3(...eye), look: new Vector3(...look) } : null;
      },
    });
    return () => {
      inspection = null;
      Reflect.deleteProperty(window, "hallAt");
      Reflect.deleteProperty(window, "hallEye");
    };
  }, [perf]);

  const section = selected === null ? undefined : sections[selected];
  // Only worth marking when the orchestra has both the owner's sections and others'.
  const shared = !ways.login && sections.some((s) => s.mine < s.functions);
  const mine = useMemo(
    () => (shared ? new Set(repo.evidence.map((e) => e.symbol)) : null),
    [shared, repo],
  );
  return (
    <section className="city hall-page" aria-labelledby="hall-title">
      <h1 id="hall-title" tabIndex={-1} className="sr-only">
        {repo.name}, the concert hall
      </h1>
      <div ref={box} className="stage">
        {!webgl && (
          <p className="city-fallback">
            This browser cannot draw the hall (WebGL 2 is off or missing).{" "}
            <a href={ways.evidence(repo)}>See this project's code as a list.</a>
          </p>
        )}
        {webgl && size && (
          <div
            ref={frame}
            className="frame"
            tabIndex={0}
            aria-label={`Inside the hall of ${repo.name}. Walk with the arrow keys or W A S D. The sections of the orchestra follow as buttons.`}
            style={{ width: size.w * size.scale, height: size.h * size.scale }}
            {...handlers}
          >
            <Canvas
              dpr={1 / size.scale}
              flat
              frameloop={perf || !still ? "always" : "demand"}
              gl={{ antialias: false, powerPreference: "high-performance" }}
              camera={{ fov: 50, near: 0.3, far: 400 }}
              aria-hidden="true"
            >
              <Auditorium
                name={repo.name}
                seats={seats}
                beat={repo.activity.commitsInWindow > 0}
                weather={weatherFor(repo.ci)}
                selected={selected ?? (leading < 0 ? null : leading)}
                still={still}
              />
              {picture && (
                <Backdrop
                  picture={picture}
                  moves={!still && (score === null || concert.progress?.kind === "playing")}
                />
              )}
              <PixelPass sun={SUNSET} hazeFrom={CLEAR_TO} dusk={0.24} />
              <Usher
                seats={seats}
                count={sections.length}
                selected={selected}
                input={input}
                names={names}
                go={go}
                still={still}
                seated={seated}
                reading={reading}
                onOpen={() => setOpen(true)}
                onWalk={() => setSelected(null)}
                onStand={() => setSeated(false)}
                onDip={() => setDip((n) => n + 1)}
                onLeave={leave}
              />
              {perf && <PerfProbe out={perfOut} />}
            </Canvas>
            <ul className={`names${section ? " quiet" : ""}`} ref={names} aria-label="Sections">
              {sections.map((s, i) => (
                <li key={s.key}>
                  <button
                    type="button"
                    className={
                      [shared && s.mine > 0 && "mine", i === leading && "leads"]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    aria-pressed={i === selected}
                    onClick={() => setSelected(i === selected ? null : i)}
                  >
                    <span className="folder">
                      {s.label}
                      {shared && s.mine > 0 && (
                        <span className="sr-only">, with code from my commits</span>
                      )}
                    </span>
                    <span className="part">{s.part}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Programme
              ways={ways}
              repo={repo}
              score={score}
              picture={picture}
              open={programme}
              onToggle={() => setProgramme(!programme)}
            />
            {seated && reading && !section && (
              <Book repo={repo} sections={sections} lead={lead} filesOf={filesOf} onClose={shut} />
            )}
            {!open && (
              <p className="opening" role="status">
                The doors of {repo.name} are opening...
              </p>
            )}
            {dip > 0 && <p key={dip} className="travel" aria-hidden="true" />}
            {section && <Dossier ways={ways} repo={repo} section={section} onClose={close} />}
            <p className="seat">
              {seated && !reading && (
                <button type="button" onClick={() => setReading(true)}>
                  Read <kbd>R</kbd>
                </button>
              )}
              <button type="button" onClick={() => setSeated(!seated)}>
                {seated ? "Stand up" : "Take a seat"} <kbd>E</kbd>
              </button>
              <a className="exit" href={ways.plaza}>
                Back to the city
              </a>
            </p>
            {perf && <output ref={perfOut} className="perf" />}
            {leaving && (
              <p className="entering" role="status">
                Back to the city
              </p>
            )}
            {!seated && <LookPicker />}
            <ConcertBar concert={concert} section={sections[leading]?.part ?? null} mine={mine} />
            {concert.score && concert.performance && concert.lead && (
              <Staff
                score={concert.score}
                phrase={concert.lead.phrase}
                performance={concert.performance}
              />
            )}
            {!walked && !section && !seated && !programme && (
              <p className="walk-hint" aria-hidden="true">
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd> or arrows to walk
                </span>
                <span>pick a section to see its code, or take a seat to read</span>
                {shared && <span className="mine-key">gold names have code from my commits</span>}
              </p>
            )}
          </div>
        )}
      </div>
      <p className="city-note">
        Each section of the orchestra is a folder of this repo, and the more functions it holds, the
        more musicians it has.{" "}
        {shared &&
          "The whole project is on stage and plays, whoever wrote it; gold marks the folders and " +
            "functions in my commits. "}
        The music is compiled from the code, not recorded from a running program: open the programme
        to see why it sounds the way it does.{" "}
        <a href={ways.evidence(repo)}>
          See every function {ways.login ? "" : "in my commits "}as a list.
        </a>
      </p>
    </section>
  );
}
