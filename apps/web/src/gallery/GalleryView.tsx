/**
 * The gallery in the Conservatoire (#/conservatoire), loaded only when opened: a picture of
 * every project, in gold frames round one room. A project with a public site shows its front
 * page, filmed, as moving pixel art from across the room; step up to it and the same film
 * plays sharp inside its frame, with the way to the real site beside it. A project with a
 * poster of its own shows that instead, and it opens at a size that can be read.
 *
 * Names and panels are DOM over the canvas, as in the city, so they are sharp, readable and
 * reachable by keyboard.
 */
import type { City } from "@orchestration-city/schema";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Group, PerspectiveCamera, Raycaster, type Texture, Vector2, Vector3 } from "three";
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
import { PixelPass } from "../city/PixelPass.tsx";
import { tilt, type Walker } from "../city/walk.ts";
import { Glide, placeNames, useIndoorWalk } from "../hall/indoors.ts";
import { date, longDate, plural, pullUrl, repoUrl } from "../lib.ts";
import { type Ways, waysOf } from "../ways.ts";
import { framed, mayFrame, type Picture, picturesOf } from "./pictures.ts";
import {
  atDoors,
  before,
  corners,
  ENTRY,
  type Free,
  hang,
  type Spot,
  step,
  watch,
} from "./plan.ts";
import { Origin } from "./Origin.tsx";
import { poster } from "./poster.ts";
import { publicPlaces, Salon } from "./Salon.tsx";
import {
  filmUrl,
  Hung,
  LOOPS,
  type Moving,
  posterTexture,
  PRINTS,
  printTexture,
  printUrl,
  Screen,
  stillUrl,
} from "./screens.ts";
import { useFinds } from "./useFinds.ts";

const FOV = 54;
/** The evening sun over the far wall, low, so the glass roof is full of colour. */
const SUNSET = new Vector3(-0.35, 0.3, -1).normalize();
const CLEAR_TO = 40;
/** How many names show at once, and how far away a picture can be to have one. */
const NAMES = 7;
const NAMES_WITHIN = 18;
/** How wide a live site is laid out inside its frame, in pixels. */
const LIVE_WIDTH = 1280;
/** Films playing at once: every one in view on a computer, the nearest few on a phone. */
const PLAYING = matchMedia("(pointer: coarse)").matches ? 2 : 7;

/** With ?perf, galleryAt(x, z, heading) stands anywhere, galleryEye(eye, look) looks from there. */
let inspection: { eye: Vector3; look: Vector3 } | null = null;

const flat = () => 0;
const AT = new Vector3();

/** The part of the frame the panel leaves free: beside it, or above it on a phone. */
function freeOf({ width, height }: { width: number; height: number }): Free {
  if (width <= height || width <= 640) return { x0: 0.02, x1: 0.98, y0: 0.02, y1: 0.43 };
  const panel = Math.min(320, width * 0.46) + 20;
  return { x0: 0.02, x1: 1 - panel / width, y0: 0.08, y1: 0.93 };
}

/** Moves the visitor and the camera, runs the films in view, and places names and the glass. */
function Guide({
  spots,
  screens,
  selected,
  playing,
  input,
  names,
  company,
  glass,
  aim,
  go,
  onWalk,
  onLeave,
}: {
  spots: readonly Spot[];
  /** The pictures that move, in the places they hang. */
  screens: readonly (Moving | null)[];
  selected: number | null;
  playing: boolean;
  input: RefObject<Input>;
  names: RefObject<HTMLUListElement | null>;
  /** The people and the sofas. */
  company: RefObject<Group | null>;
  glass: RefObject<HTMLDivElement | null>;
  /** Set here: which picture is at a point of the frame, if any. */
  aim: RefObject<((x: number, y: number) => number | null) | null>;
  go: RefObject<Walker | null>;
  onWalk: () => void;
  onLeave: () => void;
}) {
  const { camera, size, invalidate } = useThree();
  const left = useRef(false);
  const glide = useRef(new Glide());
  const last = useRef("");
  const taken = useMemo(() => publicPlaces(spots), [spots]);
  const under = useMemo(
    () => spots.map((s) => [s.at[0], s.at[1] - s.h / 2 - 0.42, s.at[2]] as const),
    [spots],
  );
  const { walker, pace } = useIndoorWalk(
    input,
    ENTRY,
    (from, forward, turn) => step(from, forward, turn, taken),
    flat,
  );

  useLayoutEffect(() => {
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = size.width / size.height;
      camera.fov = Math.max(FOV, fovFor(camera.aspect));
      camera.updateProjectionMatrix();
    }
    last.current = "";
    invalidate();
  }, [camera, size.width, size.height, selected, playing, screens, invalidate]);

  useEffect(() => {
    const ray = new Raycaster();
    aim.current = (x, y) => {
      ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), camera);
      const { origin: o, direction: d } = ray.ray;
      const hit = spots.findIndex((s) => {
        const [nx, nz] = [Math.sin(s.rotY), Math.cos(s.rotY)];
        const toward = d.x * nx + d.z * nz;
        if (toward >= 0) return false;
        const t = ((s.at[0] - o.x) * nx + (s.at[2] - o.z) * nz) / toward;
        const along = (o.x + d.x * t - s.at[0]) * nz - (o.z + d.z * t - s.at[2]) * nx;
        const up = o.y + d.y * t - s.at[1];
        return Math.abs(along) < s.w / 2 + 0.2 && Math.abs(up) < s.h / 2 + 0.3;
      });
      return hit < 0 ? null : hit;
    };
    return () => {
      aim.current = null;
    };
  }, [aim, camera, spots]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const i = input.current;
    if (go.current) {
      walker.current = go.current;
      go.current = null;
      glide.current.jump();
    }
    if (selected !== null && (i.walk !== 0 || i.turn !== 0)) onWalk();
    const { at: w, forward, moving } = pace(dt);
    if (forward > 0 && !left.current && atDoors(w)) {
      left.current = true;
      onLeave();
    }
    const spot = selected === null ? undefined : spots[selected];
    const fov = camera instanceof PerspectiveCamera ? camera.fov : FOV;
    const target = spot
      ? before(spot, fov, size.width / size.height, freeOf(size))
      : tilt(watch(w), i.pitch);
    const settling = glide.current.toward(camera, target, dt, spot ? 4 : 7, inspection);
    if (moving || settling) invalidate();
    // Nobody and nothing stands between the visitor and a picture they look at up close.
    if (company.current)
      company.current.visible = !spot || camera.position.distanceTo(AT.set(...target.eye)) > 1.5;

    const key = glide.current.key(camera);
    if (key === last.current) return;
    last.current = key;
    // How far each picture is, or Infinity when it is outside the view.
    const p = new Vector3();
    const reach = spots.map((s) => {
      const [a, b] = corners(s).map((c) => {
        p.set(...c).project(camera);
        return { x: p.x, y: p.y, ahead: p.z < 1 };
      });
      if (!a?.ahead || !b?.ahead) return Infinity;
      const out = a.x > 1 || b.x < -1 || b.y > 1 || a.y < -1;
      return out ? Infinity : camera.position.distanceTo(p.set(...s.at));
    });
    const nearest = reach
      .map((d, k) => [d, k] as const)
      .filter(([d]) => d < Infinity)
      .sort((a, b) => a[0] - b[0]);
    const named = new Set(
      nearest
        .filter(([d]) => d < NAMES_WITHIN)
        .slice(0, NAMES)
        .map(([, k]) => k),
    );
    placeNames(camera, under, names.current, size, (k) => spot !== undefined || !named.has(k));
    const on = new Set(
      nearest
        .filter(([, k]) => screens[k])
        .slice(0, PLAYING)
        .map(([, k]) => k),
    );
    screens.forEach((s, k) => (playing && on.has(k) ? s?.play() : s?.pause()));

    // The sharp picture, laid exactly over the one in the frame once the camera is there.
    const box = glass.current;
    if (box && spot) {
      const [a, b] = corners(spot).map((c) => {
        p.set(...c).project(camera);
        return [((p.x + 1) / 2) * size.width, ((1 - p.y) / 2) * size.height] as const;
      });
      if (a && b) {
        box.style.left = `${String(a[0])}px`;
        box.style.top = `${String(a[1])}px`;
        box.style.width = `${String(b[0] - a[0])}px`;
        box.style.height = `${String(b[1] - a[1])}px`;
        // A live site is laid out for a computer's screen and shown at the frame's size.
        box.style.setProperty("--fit", String((b[0] - a[0]) / LIVE_WIDTH));
      }
      box.classList.toggle("there", camera.position.distanceTo(p.set(...target.eye)) < 0.12);
    }
  });
  return null;
}

/** What a poster's small line says it is. */
function posterLine({ about }: Picture): string {
  if (about.kind === "hall") return "Concert hall";
  if (about.kind === "fork") return "Guest work";
  const [first] = about.repo.languages;
  return first && first.length <= 12 ? first : "Project";
}

const paint = (p: Picture, k: number, s: Spot) =>
  poster(k, p.name, posterLine(p), s.large ? 176 : 90, s.large ? 110 : 120);

/** The sharp picture inside its frame: the film or the poster itself, or the painted one. */
function Glass({
  picture,
  art,
  screen,
  playing,
  visiting,
  box,
}: {
  picture: Picture;
  art: ReturnType<typeof poster> | null;
  screen: Moving | null | undefined;
  playing: boolean;
  /** The live site itself, in the frame, because the visitor asked for it. */
  visiting: boolean;
  box: RefObject<HTMLDivElement | null>;
}) {
  const film = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = film.current;
    if (!v) return;
    if (playing) v.play().catch(() => undefined);
    else v.pause();
  }, [playing]);
  useEffect(() => {
    if (!art) return;
    const image = new ImageData(new Uint8ClampedArray(art.data), art.width, art.height);
    canvas.current?.getContext("2d")?.putImageData(image, 0, 0);
  }, [art]);
  const { loop, print, found, live, name, key } = picture;
  if (visiting && live) {
    // Its own scripts run, shut in: it can reach neither this page nor anything of ours.
    const ours = new URL(live).origin === location.origin;
    return (
      <div ref={box} className="glass">
        <iframe
          title={`The live site of ${name}`}
          src={live}
          sandbox={`allow-scripts allow-forms allow-popups${ours ? "" : " allow-same-origin"}`}
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }
  if (found) {
    const long = framed(found).part < 0.95;
    const what =
      found.kind === "page"
        ? `The page ${found.what} of ${name}, as it looks without its scripts.`
        : `A picture of ${name}: ${found.what}`;
    return (
      <div ref={box} className={long ? "glass long" : "glass"} {...(long && { tabIndex: 0 })}>
        <img src={found.src} alt={what} referrerPolicy="no-referrer" />
      </div>
    );
  }
  return (
    <div ref={box} className="glass">
      {loop ? (
        <video
          ref={film}
          src={filmUrl(key)}
          poster={stillUrl(key)}
          muted
          loop
          playsInline
          aria-label={`The front page of ${name}, filmed on ${longDate(loop.filmedOn)}. It has no sound.`}
          onLoadedMetadata={(e) => {
            // Carries on from where the film on the wall is.
            e.currentTarget.currentTime = screen?.time ?? 0;
          }}
        />
      ) : print ? (
        <img src={printUrl(key)} alt={`The poster of ${name}. The panel has a link to read it.`} />
      ) : (
        art && (
          <canvas
            ref={canvas}
            width={art.width}
            height={art.height}
            role="img"
            aria-label={`A painted poster with the name ${name}.`}
          />
        )
      )}
    </div>
  );
}

/** What the picture is of, in the owner's or GitHub's words, and the ways in. */
function Label({
  ways,
  picture,
  place,
  count,
  playing,
  visiting,
  onVisit,
  onPlay,
  onMove,
  onClose,
}: {
  ways: Ways;
  picture: Picture;
  place: number;
  count: number;
  playing: boolean;
  visiting: boolean;
  onVisit: () => void;
  onPlay: () => void;
  onMove: (by: number) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), [picture]);
  const { about, live, loop, print, found, name } = picture;
  const moves = loop ?? (found && (found.moving ?? framed(found).part < 0.95));
  const kind =
    about.kind === "fork"
      ? "Fork"
      : about.kind === "hall" && about.repo.ownership === "team"
        ? "Team repo"
        : ways.login
          ? "Repo"
          : "My repo";
  const words = about.kind === "hall" ? about.repo.summary : about.repo.description;
  return (
    <div ref={box} className="dossier" role="region" aria-labelledby="picture-title" tabIndex={-1}>
      <div className="panel-head">
        <p className="part">{kind}</p>
        <button type="button" onClick={onClose}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
      <h2 id="picture-title">{name}</h2>
      <p className="turn">
        <button type="button" onClick={() => onMove(-1)}>
          Previous
        </button>
        <span>
          {place + 1} of {count}
        </span>
        <button type="button" onClick={() => onMove(1)}>
          Next
        </button>
        {moves && !visiting && (
          <button type="button" onClick={onPlay}>
            {playing ? "Pause" : "Play"}
          </button>
        )}
      </p>
      {live && mayFrame(live) && (
        <button type="button" className="visit" aria-pressed={visiting} onClick={onVisit}>
          {visiting ? "Back to the picture" : "Use the live site here"}
        </button>
      )}
      {live && (
        <a className="visit" href={live} target="_blank" rel="noreferrer">
          Visit the live site<span className="sr-only"> (new tab)</span>
        </a>
      )}
      {print && (
        <a className="visit" href={printUrl(picture.key)} target="_blank" rel="noreferrer">
          Read the full poster<span className="sr-only"> (new tab)</span>
        </a>
      )}
      {about.kind === "fork" && about.repo.upstream && (
        <p>
          {about.repo.ownerCommits.length > 0 ? "Contributed to" : "My copy of"}{" "}
          <a href={repoUrl(about.repo.upstream)} target="_blank" rel="noreferrer">
            {about.repo.upstream.owner}/{about.repo.upstream.name}
            <span className="sr-only"> on GitHub (new tab)</span>
          </a>
        </p>
      )}
      {words && <p>{words}</p>}
      {about.kind === "hall" && about.repo.ownership === "team" && about.repo.owned && (
        <p>What I owned: {about.repo.owned}</p>
      )}
      {about.kind === "hall" ? (
        <p className="where">
          {plural(about.repo.code.lines, "line")} in {plural(about.repo.code.analyzedFiles, "file")}
        </p>
      ) : (
        <p className="where">
          {about.repo.languages.length > 0 && `${about.repo.languages.slice(0, 5).join(", ")}. `}
          {about.repo.pushedAt && `Last push ${date(about.repo.pushedAt)}.`}
          {about.repo.allCommits !== null &&
            about.repo.ownerCommits.length > 0 &&
            `${String(about.repo.ownerCommits.length)} of ${plural(about.repo.allCommits, "commit")} mine`}
          {about.kind === "fork" &&
            about.repo.branchCommits.length > 0 &&
            ` ${plural(about.repo.branchCommits.length, "commit")} of mine on ${about.repo.ownerCommits.length > 0 ? "other" : "its"} branches`}
        </p>
      )}
      {about.kind === "fork" && about.repo.pulls.length > 0 && (
        <>
          <p>Pull requests I merged in this copy:</p>
          <ul>
            {about.repo.pulls.slice(0, 5).map((p) => (
              <li key={p.number}>
                <a href={pullUrl(about.repo, p.number)} target="_blank" rel="noreferrer">
                  {p.title}
                  <span className="sr-only"> on GitHub (new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="ways-in">
        {about.kind === "hall" && (
          <>
            <a href={ways.hall(about.repo)}>Enter its concert hall</a>
            <a href={ways.evidence(about.repo)}>
              {ways.login ? "Code" : "Evidence"}: {plural(about.repo.evidence.length, "function")}
            </a>
          </>
        )}
        <a href={repoUrl(about.repo)} target="_blank" rel="noreferrer">
          View on GitHub<span className="sr-only"> (new tab)</span>
        </a>
      </p>
      <p className="where">
        {loop || print || found ? (
          <Origin picture={picture} />
        ) : picture.limited ? (
          "A painted poster: GitHub's hourly limit was reached before this repo's files could be searched for a picture. Open the gallery again later."
        ) : ways.login ? (
          "A painted poster: this repo shows no picture of itself."
        ) : (
          "A painted poster: there is no film of this one."
        )}
      </p>
    </div>
  );
}

export default function GalleryView({ city }: { city: City }) {
  const ways = useMemo(() => waysOf(city), [city]);
  const all = useMemo(() => picturesOf(city, LOOPS, PRINTS), [city]);
  const { pictures, hanging } = useFinds(city, all);
  const spots = useMemo(
    () =>
      hang(pictures.length, (k) => {
        const { print, found } = pictures[k] ?? {};
        if (print) return print.width / print.height;
        return found ? framed(found).shape : undefined;
      }),
    [pictures],
  );
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [playing, setPlaying] = useState(!still);
  const [selected, setSelected] = useState<number | null>(null);
  const [visiting, setVisiting] = useState(false);
  useEffect(() => setVisiting(false), [selected]);
  const [size, setSize] = useState<Fit | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [webgl] = useState(hasWebgl2);
  const perf = new URLSearchParams(location.search).has("perf");
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLUListElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const company = useRef<Group>(null);
  const perfOut = useRef<HTMLOutputElement>(null);
  const go = useRef<Walker | null>(null);
  const aim = useRef<((x: number, y: number) => number | null) | null>(null);
  const redraw = useRef<(() => void) | null>(null);

  const posters = useMemo(
    () =>
      pictures.map((p, i) =>
        p.loop || p.print || p.found?.copy || !spots[i] ? null : paint(p, i, spots[i]),
      ),
    [pictures, spots],
  );
  // Made in an effect, not while rendering, so each is thrown away exactly once.
  const [hung, setHung] = useState<{
    screens: (Moving | null)[];
    art: (Texture | undefined)[];
  } | null>(null);
  const opened = hanging === null;
  useEffect(() => {
    if (!webgl || !opened) return;
    const screens = pictures.map((p): Moving | null => {
      if (p.loop) return new Screen(p.key, () => redraw.current?.());
      return p.found?.copy ? new Hung(p.found, p.found.copy) : null;
    });
    const art = pictures.map((p, i) => {
      const [moving, poster] = [screens[i], posters[i]];
      if (moving) return moving.texture;
      if (p.print) return printTexture(p.key, p.print, () => redraw.current?.());
      return poster ? posterTexture(poster) : undefined;
    });
    setHung({ screens, art });
    redraw.current?.();
    return () => {
      for (const s of screens) s?.dispose();
      for (const [i, t] of art.entries()) if (!screens[i]) t?.dispose();
    };
  }, [webgl, opened, pictures, posters]);

  const close = () => {
    setSelected(null);
    frame.current?.focus({ preventScroll: true });
  };
  const leave = () => {
    setLeaving(true);
    window.setTimeout(() => (location.hash = ways.plaza), still ? 0 : 450);
  };
  const { input, walked, handlers } = useWalkControls(frame, (e) => {
    if (e.code !== "Escape" || selected === null) return false;
    close();
    return true;
  });
  // A press on a picture that is not a drag steps up to it.
  const pressed = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const onPanel = (e.target as HTMLElement).closest("a, button, .dossier, .glass");
    pressed.current = onPanel ? null : { x: e.clientX, y: e.clientY };
    if (!onPanel) handlers.onPointerDown(e);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    handlers.onPointerUp();
    const from = pressed.current;
    pressed.current = null;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5) return;
    const r = e.currentTarget.getBoundingClientRect();
    const hit = aim.current?.((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (hit !== null && hit !== undefined) setSelected(hit);
  };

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
  const ready = size !== null && opened;
  useEffect(() => {
    if (ready) frame.current?.focus({ preventScroll: true });
  }, [ready]);
  useEffect(() => {
    if (!perf) return;
    Object.assign(window, {
      galleryAt: (x: number, z: number, heading: number) => (go.current = { x, z, heading }),
      galleryEye: (eye?: [number, number, number], look?: [number, number, number]) => {
        inspection = eye && look ? { eye: new Vector3(...eye), look: new Vector3(...look) } : null;
      },
    });
    return () => {
      inspection = null;
      Reflect.deleteProperty(window, "galleryAt");
      Reflect.deleteProperty(window, "galleryEye");
    };
  }, [perf]);

  const films = hung?.screens.some((s) => s) ?? false;
  const sites = pictures.slice(0, spots.length).filter((p) => p.live).length;
  const picture = selected === null ? undefined : pictures[selected];
  const shape: CSSProperties | undefined = size
    ? { width: size.w * size.scale, height: size.h * size.scale }
    : undefined;
  return (
    <section className="city hall-page gallery-page" aria-labelledby="gallery-title">
      <h1 id="gallery-title" tabIndex={-1} className="sr-only">
        The Conservatoire: a gallery of every project
      </h1>
      <div ref={box} className="stage">
        {!webgl && (
          <p className="city-fallback">
            This browser cannot draw the gallery (WebGL 2 is off or missing).{" "}
            <a href={ways.list}>See every project as a list.</a>
          </p>
        )}
        {webgl && hanging && (
          <p className="city-fallback" role="status">
            The pictures are being hung: {hanging.done} of {hanging.of}. Each repo is searched for
            its website, a screenshot or a poster.
          </p>
        )}
        {webgl && size && opened && (
          <div
            ref={frame}
            className="frame"
            tabIndex={0}
            aria-label="Inside the gallery. Walk with the arrow keys or W A S D. The pictures follow as buttons."
            style={shape}
            {...handlers}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
          >
            <Canvas
              dpr={1 / size.scale}
              flat
              frameloop={perf || !still ? "always" : "demand"}
              gl={{ antialias: false, powerPreference: "high-performance" }}
              camera={{ fov: FOV, near: 0.3, far: 400 }}
              aria-hidden="true"
              onCreated={({ invalidate }) => (redraw.current = invalidate)}
            >
              <Salon
                spots={spots}
                art={hung?.art ?? NOTHING}
                screens={hung?.screens ?? NOTHING}
                still={still}
                company={company}
              />
              <PixelPass sun={SUNSET} hazeFrom={CLEAR_TO} dusk={0.3} />
              <Guide
                spots={spots}
                screens={hung?.screens ?? NOTHING}
                selected={selected}
                playing={playing}
                input={input}
                names={names}
                company={company}
                glass={glass}
                aim={aim}
                go={go}
                onWalk={() => setSelected(null)}
                onLeave={leave}
              />
              {perf && <PerfProbe out={perfOut} />}
            </Canvas>
            {picture && selected !== null && (
              <Glass
                key={picture.key}
                picture={picture}
                art={posters[selected] ?? null}
                screen={hung?.screens[selected]}
                playing={playing}
                visiting={visiting}
                box={glass}
              />
            )}
            <ul className="names" ref={names} aria-label="Pictures">
              {spots.map((_, i) => {
                const p = pictures[i];
                return (
                  p && (
                    <li key={p.key}>
                      <button
                        type="button"
                        className={p.live ? "mine" : undefined}
                        aria-pressed={i === selected}
                        onClick={() => setSelected(i === selected ? null : i)}
                      >
                        <span className="folder">
                          {p.name}
                          {p.live && <span className="sr-only">, with a live site</span>}
                        </span>
                      </button>
                    </li>
                  )
                );
              })}
            </ul>
            {!picture && (
              <section className="programme sign" aria-label="About the gallery">
                <h2>The Conservatoire</h2>
                <p>
                  {spots.length < pictures.length
                    ? `${String(spots.length)} of ${plural(pictures.length, "project")} hang here`
                    : plural(pictures.length, "project")}
                  , {sites} with a live site
                </p>
                {films && (
                  <button type="button" className="plain" onClick={() => setPlaying(!playing)}>
                    {playing ? "Hold the pictures still" : "Let the pictures move"}
                  </button>
                )}
              </section>
            )}
            {picture && selected !== null && (
              <Label
                ways={ways}
                picture={picture}
                place={selected}
                count={spots.length}
                playing={playing}
                visiting={visiting}
                onVisit={() => setVisiting(!visiting)}
                onPlay={() => setPlaying(!playing)}
                onMove={(by) => setSelected((selected + by + spots.length) % spots.length)}
                onClose={close}
              />
            )}
            <a className="exit" href={ways.plaza}>
              Back to the city
            </a>
            {perf && <output ref={perfOut} className="perf" />}
            {leaving && (
              <p className="entering" role="status">
                Back to the city
              </p>
            )}
            <LookPicker />
            {!walked && !picture && (
              <p className="walk-hint" aria-hidden="true">
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd> or arrows to walk
                </span>
                <span>pick a picture to step up to it</span>
                <span className="mine-key">gold names have a live site</span>
              </p>
            )}
          </div>
        )}
      </div>
      <p className="city-note">
        {ways.login
          ? "Every repo has a picture here: its website where one can be drawn, or else a screenshot, a poster or a chart from the repo itself. None of its code is run. The rest are painted posters, whose scenes are only decoration."
          : "Every project has a picture here. The moving ones are short films of real front pages; a project with a poster of its own shows it; the rest are painted posters, whose scenes are only decoration."}{" "}
        <a href={ways.list}>See every project as a list.</a>
      </p>
    </section>
  );
}

const NOTHING: never[] = [];
