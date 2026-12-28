/**
 * The plaza page, loaded only when someone opens #/city, so the list view never pays for
 * WebGL (PLAN 3). The canvas's drawing buffer is the low internal resolution; CSS scales it
 * up by a whole number with nearest-neighbour sampling, so every pixel is the same size.
 * Signs are DOM links at native resolution, placed over the awnings: sharp, readable and
 * reachable by keyboard (PLAN 4.10).
 */
import type { City } from "@orchestration-city/schema";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { ScoreOf } from "../data.ts";
import { Volume } from "../hall/Concert.tsx";
import { plural } from "../lib.ts";
import { concertKey, type Door, Doors } from "../sound/concerts.ts";
import { Commotion } from "../sound/evening.ts";
import { Metal } from "../sound/metal.ts";
import { onFirstTouch, started, unlock } from "../sound/mixer.ts";
import { tunesAt } from "../sound/tape.ts";
import { Street } from "../sound/street.ts";
import { SITE_OWNER, waysOf } from "../ways.ts";
import {
  lazy,
  type RefObject,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Camera, PerspectiveCamera, Vector3 } from "three";
import {
  CAMERA,
  CANAL,
  cityBlocks,
  fromLocal,
  hidden,
  inDoorway,
  keepInside,
  type Lot,
  type Weather,
  MARQUEE,
  plazaLayout,
  type Solid,
  unstack,
  VENUE,
} from "./layout.ts";
import {
  type Fit,
  fit,
  fovFor,
  hasWebgl2,
  type Input,
  LookPicker,
  PerfProbe,
  useWalkControls,
} from "./frame.tsx";
import { PixelPass } from "./PixelPass.tsx";
import { season } from "./season.ts";
import { carsNow, musicians, obstacles, Plaza, THEATRE_COLUMNS } from "./Plaza.tsx";
import { Bicycle } from "./Bicycle.tsx";
import { visitor } from "./Crowd.tsx";
import { Cyclist } from "./cyclist.ts";
import { Company, turned } from "./friends/company.ts";
import { Friends } from "./friends/Friends.tsx";
import { load, save } from "./friends/memory.ts";
import { Streets } from "./friends/paths.ts";
import { scare } from "./friends/scare.ts";
import { TalkBox } from "./friends/TalkBox.tsx";
import { type Shot, shotOf } from "./friends/view.ts";
import { TOP_SPEED } from "./ride.ts";
import { scenery } from "./sight.ts";
import { CAMERA_BACK, canStand, follow, groundAt, move, START, tilt, type Walker } from "./walk.ts";
import type { VisitorState } from "./cast.ts";
import { getLook } from "./visitorLook.ts";
import { VisitorAnimator } from "./visitorMotion.ts";
import { cornerView, drawMap, MAP_SIZE, onMap, PLAN_SIZE, planView } from "./cornerMap.ts";
import { viewAt } from "./diva/camera.ts";
import { advance, drama } from "./diva/drama.ts";
import { memorialAt } from "./diva/storm.ts";
import { tremorAt } from "./diva/tremor.ts";
import { Playbill } from "./diva/Playbill.tsx";
import { folklore, folkSolids } from "./diva/folklore.ts";
import { BALCONY, MEMORIAL } from "./diva/stage.ts";
import { useEvening } from "./diva/useEvening.ts";
import { ARROWS, bearing, byDistance, distanceWords, fingerPosts, gatesOf } from "./wayfinding.ts";

/** Her memorial is always in the plaza; La Diva herself is fetched only when she comes. */
const Memorial = lazy(() => import("./diva/Memorial.tsx"));
const Folklore = lazy(() => import("./diva/Folklore.tsx").then((m) => ({ default: m.Folklore })));
const Diva = lazy(() => import("./diva/Diva.tsx"));
const Replay = lazy(() => import("./diva/Replay.tsx"));
const Havoc = lazy(() => import("./diva/Havoc.tsx"));

/** Moves the evening on, before anything that reads its clock (diva/drama.ts). */
function Evening({ still, onTick }: { still: boolean; onTick: (over: boolean) => void }) {
  useFrame((_, delta) => onTick(advance(still ? 0 : Math.min(delta, 0.1))), -1);
  return null;
}

/** Metres a second: a light jog, and with Shift a sprint. */
const RUN_SPEED = 5.2;
const SPRINT_SPEED = 8.4;
/** How quickly speed reaches what the keys ask for, and falls off when they are let go. */
const ACCELERATION = 6;
const DECELERATION = 9;
/** How far away a hall's name board is still read, in metres. */
const SIGN_RANGE = 70;
const TURN_SPEED = 2.3;
const TURN_EASE = 12;

/**
 * With ?perf, cityOrbit(angle, distance, height) swings the camera round the visitor, or
 * round a point, to check figures and trees from every side; cityOrbit() puts it back.
 */
let inspection: {
  angle: number;
  distance: number;
  height: number;
  at?: [number, number, number];
} | null = null;

/**
 * The walk (D38): moves the visitor from the input, keeps the camera over their shoulder,
 * and places each building's sign where it lands on screen. Signs are moved directly in the
 * DOM each frame, not through React, so walking stays smooth.
 */
function Explorer({
  lots,
  input,
  signs,
  ways,
  map,
  here,
  go,
  sounds,
  riding,
  onOpen,
  onEnter,
  onSteer,
  extra,
  onNear,
  still,
  company,
  busy,
}: {
  lots: Lot[];
  input: RefObject<Input>;
  signs: RefObject<HTMLUListElement | null>;
  /** The halls panel; its rows are kept pointing the way each hall lies. */
  ways: RefObject<Ways>;
  /** The corner map, redrawn as the visitor moves or turns. */
  map: RefObject<HTMLCanvasElement | null>;
  /** Where the visitor is, for the city plan. */
  here: RefObject<Walker>;
  /** A hall to go straight to, in front of its gates (quick travel); cleared once there. */
  go: RefObject<Lot | Walker | null>;
  /** What is heard in the street, once sound has started. */
  sounds: RefObject<Sounds | null>;
  /** Whether the visitor wants to be on the bicycle. */
  riding: RefObject<boolean>;
  /** Called once the city is drawn. */
  onOpen: () => void;
  /** Called once when the visitor walks in through a hall's open gates. */
  onEnter: (lot: Lot) => void;
  /** Called when the visitor takes the camera back from La Diva's film. */
  onSteer: () => void;
  /** What else stands in the way: her memorial, and the notices about her. */
  extra: readonly Solid[];
  /** Called when the visitor comes up to her memorial, and when they leave it. */
  onNear: (near: boolean) => void;
  /** Less motion was asked for. */
  still: boolean;
  /** The visitor's friends (friends/), and whether the city is busy with something else. */
  company: Company;
  busy: RefObject<boolean>;
}) {
  const { camera, size, invalidate, gl } = useThree();
  const blocks = useMemo(() => cityBlocks(lots), [lots]);
  // The buildings, plus the trunks and posts once the plaza has been built.
  const all = useRef<(Solid & { key?: string })[]>([]);
  const walker = useRef<Walker>(returnTo ?? { ...START });
  const entered = useRef(false);
  const animator = useRef(new VisitorAnimator());
  const lastGround = useRef(0);
  const drawn = useRef(0);
  const cyclist = useRef<Cyclist | null>(null);
  useEffect(
    () => () => {
      cyclist.current?.leave();
      cyclist.current = null;
    },
    [],
  );
  /** How far the figure is turned from the walker's heading: 0 forward, PI facing the camera. */
  const turnedBack = useRef(0);
  // Speed and turn rate now, eased toward what the input asks for.
  const velocity = useRef(0);
  const spin = useRef(0);
  const view = useRef<{ eye: Vector3; look: Vector3 } | null>(null);
  const filmed = useRef(false);
  const streets = useRef<Streets | null>(null);
  /** The view of whoever talks: to come, being turned to, held, or given up by moving. */
  const talkView = useRef<"none" | "wait" | "turn" | "held" | "free">("none");
  /** Where the camera stands for it, and what for. */
  const talkShot = useRef<(Shot & { of: string }) | null>(null);
  const atMemorial = useRef(false);
  const sizes = useRef<{ w: number; h: number }[] | null>(null);
  const last = useRef("");
  const mapDrawn = useRef("");
  // Everything on the map that is not a hall.
  const others = useMemo(() => blocks.filter((b) => !b.key), [blocks]);

  useLayoutEffect(() => {
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = size.width / size.height;
      camera.fov = fovFor(camera.aspect);
      camera.updateProjectionMatrix();
    }
    sizes.current = null;
    last.current = "";
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  useFrame((_, delta) => {
    // The first frame is the slow one: once a second one comes, the city is there to see.
    if (drawn.current < 2 && ++drawn.current === 2) onOpen();
    else if (drawn.current < 2) invalidate();
    if (all.current.length !== blocks.length + obstacles.length + extra.length)
      all.current = [...blocks, ...obstacles, ...extra];
    const solids = all.current;
    const dt = Math.min(delta, 0.1);
    if (go.current) {
      walker.current = "key" in go.current ? atGates(go.current) : go.current;
      go.current = null;
      view.current = null;
      cyclist.current?.arrive();
    }
    const bike = (cyclist.current ??= new Cyclist(solids));
    if (riding.current !== bike.on) {
      walker.current = bike.on ? bike.dismount(walker.current, solids) : bike.mount(walker.current);
      velocity.current = 0;
      turnedBack.current = 0;
    }
    const i = input.current;
    // Any key or drag gives the visitor their own eyes back.
    if (i.walk || i.turn || i.dragWalk || i.dragTurn) {
      drama.steered = performance.now();
      if (drama.watching) onSteer();
    }
    // Speed eases up and down, so starts and stops are never instant.
    const wanted = i.walk * (i.run ? SPRINT_SPEED : RUN_SPEED);
    const rate = Math.abs(wanted) > Math.abs(velocity.current) ? ACCELERATION : DECELERATION;
    velocity.current += (wanted - velocity.current) * (1 - Math.exp(-dt * rate));
    if (wanted === 0 && Math.abs(velocity.current) < 0.05) velocity.current = 0;
    spin.current += (i.turn * TURN_SPEED - spin.current) * (1 - Math.exp(-dt * TURN_EASE));
    if (i.turn === 0 && Math.abs(spin.current) < 0.02) spin.current = 0;
    let forward = velocity.current * dt + i.dragWalk;
    let turn = spin.current * dt + i.dragTurn;
    const before = walker.current;
    // Cars are solid too, but never hold anyone who is already touching one.
    const cars = carsNow.filter((c) => Math.hypot(c.x - before.x, c.z - before.z) < 8);
    const inTheWay = canStand(before.x, before.z, cars) ? [...solids, ...cars] : solids;
    if (bike.on) {
      const pull = { walk: i.walk, turn: i.turn, turned: i.dragTurn, swiped: i.dragWalk };
      walker.current = bike.pedal(before, pull, dt, inTheWay);
      velocity.current = 0;
      forward = bike.speed * dt;
      turn = before.heading - walker.current.heading;
    } else walker.current = move(before, forward, turn, inTheWay);
    i.dragWalk = 0;
    i.dragTurn = 0;
    // Whoever talks is looked at, or the place they show, until the visitor moves again.
    const said = busy.current || drama.watching ? null : company.focus();
    const steers = Boolean(i.walk || i.turn) || forward !== 0 || turn !== 0;
    if (!said || bike.on) talkView.current = "none";
    else if (talkView.current === "none") talkView.current = "wait";
    else if (talkView.current === "wait") talkView.current = steers ? "wait" : "turn";
    else if (steers) talkView.current = "free";
    if (said && talkView.current === "turn") {
      const { x, z, heading } = walker.current;
      const to = Math.atan2(said.x - x, said.z - z);
      walker.current = { x, z, heading: turned(heading, to, still ? 1 : 1 - Math.exp(-dt * 5)) };
      if (Math.abs(Math.sin(to - walker.current.heading)) < 0.02) talkView.current = "held";
      i.pitch = 0;
    }
    const w = walker.current;
    here.current = w;
    const moved = Math.hypot(w.x - before.x, w.z - before.z);
    // A little further to leave than to arrive, so the card never flickers.
    const close = Math.hypot(w.x - MEMORIAL.x, w.z - MEMORIAL.z) < (atMemorial.current ? 8 : 6.8);
    if (close !== atMemorial.current) onNear((atMemorial.current = close));

    // Walking in through open gates enters the hall; the way back leads out onto its steps.
    if (forward > 0 && !entered.current) {
      const hall = lots.find((l) => l.href && inDoorway(l, w.x, w.z));
      // The bandstand has no inside: Margot speaks to whoever walks in there.
      if (hall && !(hall.kind === "bandstand" && company.receive())) {
        entered.current = true;
        // The bicycle waits beside the steps.
        const [bx, bz] = fromLocal(hall, 1.5, VENUE.d / 2 + 8.6);
        bike.goIn({ x: bx, z: bz, heading: hall.rotY + 0.9 });
        onEnter(hall);
      }
    }
    // The visitor's 3D figure: where she stands, which way she faces, what she is doing.
    const ground = groundAt(w.x, w.z);
    visitor.x = w.x;
    visitor.z = w.z;
    visitor.ground = ground;
    // Walking back, she turns round to face the camera and walks toward it, so her face
    // shows; walking on, she turns away again. Standing, she stays as she was.
    const faces = talkView.current === "turn" || forward > 0;
    const wantBack = forward < 0 ? Math.PI : faces ? 0 : turnedBack.current;
    turnedBack.current += (wantBack - turnedBack.current) * (1 - Math.exp(-dt * 9));
    if (Math.abs(wantBack - turnedBack.current) < 0.002) turnedBack.current = wantBack;
    visitor.heading = w.heading + turnedBack.current;
    visitor.state = animator.current.update({
      dt,
      speed: dt > 0 && !bike.on ? moved / dt : 0,
      turning: Math.abs(turn) > 1e-4 ? Math.sign(turn) : 0,
      nearHall: lots.some((l) => Math.hypot(l.x - w.x, l.z - w.z) < 32),
      stepDown: !bike.on && ground < lastGround.current - 0.04,
    });
    lastGround.current = ground;
    bike.show(w, dt);
    sounds.current?.follow(w, dt, visitor.state, bike.moving);

    if (streets.current?.solids !== solids) streets.current = new Streets(solids);
    company.step(dt, {
      t: drama.t,
      x: w.x,
      z: w.z,
      heading: w.heading,
      speed: dt > 0 ? moved / dt : 0,
      riding: bike.on,
      look: getLook(),
      still,
      busy: busy.current || drama.watching,
      streets: streets.current,
      cars: carsNow,
      fallen: drama.p !== null && memorialAt(drama.p, drama.t).broken !== undefined,
      scare,
    });

    // The camera eases toward its place behind them, so turns feel soft.
    // On the bicycle it stays further back and sees a little wider, the faster the more.
    const pace = bike.on ? bike.speed / TOP_SPEED : 0;
    const closeUp = talkView.current === "turn" || talkView.current === "held";
    if (!closeUp || !said) talkShot.current = null;
    else if (talkShot.current?.of !== `${said.x.toFixed(0)},${said.z.toFixed(0)}`) {
      // The words cover the foot of the picture: what is looked at goes to the middle of the rest.
      const frame = gl.domElement.closest<HTMLElement>(".frame");
      const words = frame?.querySelector<HTMLElement>(".talk")?.offsetHeight ?? 0;
      const covered = Math.min(0.5, words / Math.max(1, frame?.clientHeight ?? 1));
      const half = Math.tan((fovFor(size.width / size.height) * Math.PI) / 360);
      talkShot.current = {
        of: `${said.x.toFixed(0)},${said.z.toFixed(0)}`,
        ...shotOf(w, said.by, said, scenery.sight(), {
          down: Math.atan(covered * half),
          wide: (half * size.width) / size.height,
        }),
      };
    }
    const target =
      talkShot.current ?? tilt(follow(w, solids, bike.on ? 0.8 + 1.4 * pace : 0), i.pitch);
    if (camera instanceof PerspectiveCamera) {
      const fov = fovFor(camera.aspect) + 9 * pace * pace;
      if (Math.abs(fov - camera.fov) > 0.02) {
        camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 4));
        camera.updateProjectionMatrix();
      }
    }
    const eye = new Vector3(...target.eye);
    const look = new Vector3(...target.look);
    if (!view.current) view.current = { eye, look };
    const k = 1 - Math.exp(-dt * 8);
    view.current.eye.lerp(eye, k);
    view.current.look.lerp(look, k);
    camera.position.copy(view.current.eye);
    camera.lookAt(view.current.look);
    if (inspection) {
      const [ox, oy, oz] = inspection.at ?? [w.x, ground + 0.9, w.z];
      camera.position.set(
        ox + Math.sin(inspection.angle) * inspection.distance,
        oy + inspection.height,
        oz + Math.cos(inspection.angle) * inspection.distance,
      );
      camera.lookAt(ox, oy, oz);
    }
    if (drama.p && drama.watching) {
      // The film of the evening, cut from shot to shot; the visitor stays where they were.
      const shot = viewAt(drama.shots, drama.t);
      camera.position.set(...shot.eye);
      camera.lookAt(...shot.look);
      if (camera instanceof PerspectiveCamera && camera.fov !== shot.fov) {
        camera.fov = shot.fov;
        camera.updateProjectionMatrix();
      }
      filmed.current = true;
    } else if (filmed.current && camera instanceof PerspectiveCamera) {
      filmed.current = false;
      camera.fov = fovFor(camera.aspect);
      camera.updateProjectionMatrix();
    }
    if (drama.p && !still) {
      // The ground shakes under her heels.
      const { x, z } = camera.position;
      const { nod, roll } = tremorAt(drama.p.happenings, drama.t, x, z);
      camera.rotateX(nod);
      camera.rotateZ(roll);
    }
    camera.updateMatrixWorld();
    const settling =
      view.current.eye.distanceTo(eye) > 0.01 || view.current.look.distanceTo(look) > 0.01;

    // Signs: only when the view has changed enough to show.
    const e = camera.position;
    const key = `${e.x.toFixed(2)},${e.y.toFixed(2)},${e.z.toFixed(2)},${view.current.look.x.toFixed(2)},${view.current.look.y.toFixed(2)},${view.current.look.z.toFixed(2)}`;
    if (key !== last.current) {
      last.current = key;
      placeSigns(camera, lots, solids, signs.current, size, sizes);
    }
    pointTheWays(w, lots, ways.current);
    const picked = ways.current.picked;
    const friends = company.friends.filter((f) => f.x !== f.home.x || f.z !== f.home.z);
    const spot = `${w.x.toFixed(1)},${w.z.toFixed(1)},${w.heading.toFixed(3)},${picked ?? ""},${friends.map((f) => `${f.x.toFixed(0)},${f.z.toFixed(0)}`).join()}`;
    const ctx = map.current?.getContext("2d");
    if (ctx && spot !== mapDrawn.current) {
      mapDrawn.current = spot;
      drawMap(ctx, cornerView(w), w, lots, others, picked, friends);
    }
    const turning = turnedBack.current !== wantBack || (visitor.mounted > 0 && visitor.mounted < 1);
    if (forward !== 0 || turn !== 0 || settling || moved > 0 || turning) invalidate();
  });
  return null;
}

/** Everything heard in the street: its own sounds, and the nearest hall's music. */
class Sounds {
  readonly #street: Street;
  readonly #doors = new Doors();
  readonly #tape = unlock().tape;
  readonly #commotion = new Commotion(unlock());
  readonly #metal = new Metal(unlock());
  readonly #halls: { at: readonly [number, number]; key: string; score: Door["score"] }[];

  constructor(lots: readonly Lot[], city: City, scoreOf: ScoreOf) {
    this.#street = new Street(unlock(), {
      canal: CANAL,
      rain: lots.filter((l) => l.weather === "rain"),
      musicians,
    });
    const { login } = waysOf(city);
    const repos = city.halls.flatMap((h) => h.repos);
    this.#halls = lots.flatMap((lot) => {
      const repo =
        lot.kind === "hall" ? repos.find((r) => `${r.owner}/${r.name}` === lot.key) : undefined;
      if (!repo) return [];
      return [{ at: gatesOf(lot), key: concertKey(login, repo), score: () => scoreOf(repo) }];
    });
  }

  follow(w: Walker, dt: number, { phase, gait }: VisitorState, ride: Cyclist["moving"]) {
    const { p, t, settled, paused, storm, watching, shots, soles } = drama;
    // Watching the film, the visitor hears it from where it is filmed.
    const film = p && watching ? viewAt(shots, t) : null;
    const [ex, ez] = film ? [film.eye[0], film.eye[2]] : [w.x, w.z];
    const ears = film
      ? { x: ex, z: ez, heading: Math.atan2(film.look[0] - ex, film.look[2] - ez) }
      : w;
    // Her band and the city's own music are never heard together (sound/tape.ts).
    this.#tape.follow(tunesAt(p, { t, settled, warp: storm.warp }));
    this.#commotion.follow(ears, p, t, storm.flash);
    // The band is wherever she is.
    const [left, right] = soles;
    const at = left && right ? ([(left[0] + right[0]) / 2, (left[2] + right[2]) / 2] as const) : p?.hall.at; // prettier-ignore
    this.#metal.follow(ears, p, { t, runs: !paused && settled < 3, at: at ?? [0, 0] });
    this.#street.storm = storm.storm;
    this.#street.shower = season.shower.value;
    let door: Door | null = null;
    for (const { at, key, score } of this.#halls) {
      const metres = Math.hypot(at[0] - w.x, at[1] - w.z);
      if (!door || metres < door.metres) door = { key, metres, score };
    }
    // Once the music has died the halls stop playing, and begin again when it is over.
    const music = this.#doors.follow(this.#tape.silent ? null : door, dt);
    this.#street.follow(ears, dt, phase, gait, music, ride);
  }

  bell() {
    this.#street.bell();
  }

  close() {
    this.#street.close();
    this.#commotion.close();
    this.#metal.close();
    this.#doors.close();
    this.#tape.reset();
  }
}

/** A hall's CI, in words, for the city plan. */
const CI_WORDS: Record<Weather, string> = {
  sun: "CI passing",
  rain: "CI failing",
  cloud: "CI running",
  fog: "CI not known",
  none: "no CI",
};

/** How many of the nearest halls the panel lists until it is opened out; fewer on a phone. */
const NEAREST = 4;
const NEAREST_NARROW = 2;

/** The halls panel's list, whether it is opened out, and whether to keep its order still. */
interface Ways {
  list: HTMLOListElement | null;
  all: boolean;
  /** How many rows to show while closed. */
  near: number;
  /** While the pointer or focus is on the panel, rows keep their places, so a click lands. */
  hold: boolean;
  order: string;
  /** The hall whose row is pointed at or focused, lit up on the map. */
  picked: string | null;
}

/**
 * Keeps each row of the halls panel pointing the way its hall lies, nearest first. Rows are
 * in the same order as the lots; only their arrows, words and places change, and only when
 * they differ, so screen readers are not flooded.
 */
function pointTheWays(w: Walker, lots: Lot[], ways: Ways) {
  const list = ways.list;
  if (!list) return;
  if (!ways.hold) {
    const order = byDistance(w, lots)
      .map((l) => l.key)
      .join(" ");
    if (order !== ways.order) ways.order = order;
  }
  const rank = ways.order.split(" ");
  lots.forEach((lot, i) => {
    const li = list.children[i] as HTMLLIElement | undefined;
    if (!li) return;
    const [x, z] = gatesOf(lot);
    const b = bearing(w, x, z);
    const place = rank.indexOf(lot.key);
    const show = ways.all || place < ways.near;
    if (li.style.order !== String(place)) li.style.order = String(place);
    if (li.hidden === show) li.hidden = !show;
    const arrow = li.querySelector(".arrow");
    const way = li.querySelector(".way");
    const a = ARROWS[b.arrow] ?? "↑";
    const words = b.metres < 8 ? "you are here" : `${distanceWords(b.metres)}, ${b.words}`;
    if (arrow && arrow.textContent !== a) arrow.textContent = a;
    if (way && way.textContent !== words) way.textContent = words;
  });
}

/** Each city's friends, as long as the page is open. */
const companies = new WeakMap<City, Company>();
function companyOf(city: City, forgetful: boolean): Company {
  const known = companies.get(city);
  if (known) return known;
  const made = forgetful ? new Company(city) : new Company(city, load());
  companies.set(city, made);
  return made;
}

/** Where the visitor stands on coming back to the city: outside the hall they entered. */
let returnTo: Walker | null = null;

/**
 * Standing in the hall's little square facing its gates, as far back as the view allows: the
 * camera behind must not sit in a tree or against a lamp post.
 */
function atGates(lot: Lot): Walker {
  for (const back of [13, 11.5, 10, 8.5, 7]) {
    const [x, z] = fromLocal(lot, 0, VENUE.d / 2 + back);
    const [cx, cz] = fromLocal(lot, 0, VENUE.d / 2 + back + CAMERA_BACK);
    if (
      !obstacles.some(
        (p) => Math.hypot(p.x - cx, p.z - cz) < 4.5 || Math.hypot(p.x - x, p.z - z) < 1,
      )
    )
      return { x, z, heading: lot.rotY + Math.PI };
  }
  const [x, z] = fromLocal(lot, 0, VENUE.d / 2 + 7);
  return { x, z, heading: lot.rotY + Math.PI };
}

/** How many floating hall labels show at once. */
const MAX_LABELS = 2;

/**
 * Puts each sign over its building, or hides it when another building covers it or it is
 * out of the frame; then slides signs inside the frame and nudges overlaps apart.
 */
function placeSigns(
  camera: Camera,
  lots: readonly Lot[],
  solids: readonly (Solid & { key?: string })[],
  list: HTMLUListElement | null,
  size: { width: number; height: number },
  sizes: { current: { w: number; h: number }[] | null },
) {
  if (!list) return;
  const items = [...list.children] as HTMLElement[];
  if (!sizes.current || sizes.current.length !== items.length)
    sizes.current = items.map((el) => {
      const r = (el.firstElementChild ?? el).getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
  const eye: [number, number, number] = [camera.position.x, camera.position.y, camera.position.z];
  const placed = lots.map((lot, i) => {
    // The name board on the hall's marquee, over its doors.
    const anchor = new Vector3(0, MARQUEE.y, VENUE.d / 2 + MARQUEE.out)
      .applyAxisAngle(new Vector3(0, 1, 0), lot.rotY)
      .add(new Vector3(lot.x, 0, lot.z));
    // Too far to read, a board stays dark; the way to it is in the directions instead.
    const distance = anchor.distanceTo(camera.position);
    const far = distance > SIGN_RANGE;
    // Close by, the painted board itself is the sign; the label marks only halls further off.
    const near = distance < 24;
    const covered = hidden(
      eye,
      [anchor.x, anchor.y, anchor.z],
      solids.filter((b) => b.key !== lot.key),
    );
    const p = anchor.project(camera);
    const off = p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
    const left = ((p.x + 1) / 2) * size.width;
    const top = ((1 - p.y) / 2) * size.height;
    const { w, h } = sizes.current?.[i] ?? { w: 0, h: 0 };
    return { behind: covered || off || far || near, left, top, w, h, distance };
  });
  // Only the nearest few labels show at once, so the view stays the city, not a map.
  const shown = placed
    .filter((s) => !s.behind)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_LABELS);
  for (const s of placed) if (!shown.includes(s)) s.behind = true;
  const boxes = placed.map((s) => {
    if (s.behind) return { left: -1e6, right: -1e6, top: -1e6, bottom: -1e6, dx: 0 };
    const box = {
      left: s.left - s.w / 2,
      right: s.left + s.w / 2,
      top: s.top - s.h / 2,
      bottom: s.top + s.h / 2,
    };
    const dx = keepInside(box, 0, size.width);
    return { ...box, left: box.left + dx, right: box.right + dx, dx };
  });
  const shift = unstack(boxes);
  items.forEach((el, i) => {
    const s = placed[i];
    if (!s) return;
    el.classList.toggle("behind", s.behind);
    el.style.left = `${String(s.left + (boxes[i]?.dx ?? 0))}px`;
    el.style.top = `${String(s.top + (shift[i] ?? 0))}px`;
  });
}

export default function CityView({
  city,
  scoreOf,
  asOf,
}: {
  city: City;
  scoreOf: ScoreOf;
  /** When the city's data was measured. */
  asOf: string;
}) {
  const lots = useMemo(() => plazaLayout(city), [city]);
  const { login, list } = waysOf(city);
  // With ?perf, cityGo(i) goes straight to the i-th hall's gates, for checking each one.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("perf")) return;
    // And cityAt(x, z, heading) stands anywhere, for checking a view.
    Object.assign(window, {
      cityGo: (i: number) => (go.current = lots[i] ?? null),
      cityAt: (x: number, z: number, heading: number) => (go.current = { x, z, heading }),
      // And cityPitch(p) looks up (positive) or down, as dragging the mouse does.
      cityPitch: (p: number) => (input.current.pitch = p),
      cityPosts: () => fingerPosts(lots).map((p) => [p.x, p.z]),
      // And cityMixer() gives the audio nodes, once sound has started, to measure them.
      cityMixer: started,
      // And cityDrama is La Diva's evening: set its `t` and `paused` to look at one moment.
      cityDrama: drama,
      cityWhere: () => ({
        x: visitor.x,
        z: visitor.z,
        heading: visitor.heading,
        gait: visitor.state?.gait ?? 0,
      }),
      cityOrbit: (angle?: number, distance = 3, height = 0.4, at?: [number, number, number]) => {
        inspection =
          angle === undefined
            ? null
            : at
              ? { angle, distance, height, at }
              : { angle, distance, height };
      },
    });
    return () => {
      Reflect.deleteProperty(window, "cityGo");
      Reflect.deleteProperty(window, "cityAt");
      Reflect.deleteProperty(window, "cityPitch");
      Reflect.deleteProperty(window, "cityPosts");
      Reflect.deleteProperty(window, "cityOrbit");
      Reflect.deleteProperty(window, "cityWhere");
      Reflect.deleteProperty(window, "cityMixer");
      Reflect.deleteProperty(window, "cityDrama");
    };
  }, [lots]);
  // Browsers let sound start at a key or a click: the street is silent until the first one.
  const sounds = useRef<Sounds | null>(null);
  const scores = useRef(scoreOf);
  useEffect(() => {
    const start = () => (sounds.current ??= new Sounds(lots, city, scores.current));
    const off = started() ? undefined : onFirstTouch(start);
    if (!off) start();
    return () => {
      off?.();
      sounds.current?.close();
      sounds.current = null;
    };
  }, [lots, city]);
  const stage = useRef<HTMLDivElement>(null);
  const perfOut = useRef<HTMLOutputElement>(null);
  const [size, setSize] = useState<Fit | null>(null);
  const signs = useRef<HTMLUListElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const go = useRef<Lot | Walker | null>(null);
  // Entering a hall: the screen fades, then the hall's page opens.
  const [entering, setEntering] = useState<Lot | null>(null);
  const enter = (lot: Lot) => {
    if (!lot.href) return;
    const href = lot.href;
    company.entered(lot);
    const [x, z] = fromLocal(lot, 0, VENUE.d / 2 + 8);
    returnTo = { x, z, heading: lot.rotY };
    setEntering(lot);
    window.setTimeout(() => (location.hash = href), still ? 0 : 450);
  };

  // The halls panel: the nearest halls and the way to each; a click goes to its gates.
  const map = useRef<HTMLCanvasElement>(null);
  const here = useRef<Walker>({ ...START });

  // The city plan (M): every hall on one page, numbered; a click goes to its gates.
  const [plan, setPlan] = useState(false);
  const [planPick, setPlanPick] = useState<string | null>(null);
  const planBox = useRef<HTMLDivElement>(null);
  const planMap = useRef<HTMLCanvasElement>(null);
  const view = useMemo(() => planView(lots), [lots]);
  const others = useMemo(() => cityBlocks(lots).filter((b) => !b.key), [lots]);
  const [planFrom, setPlanFrom] = useState<Walker>(here.current);
  const openPlan = (open: boolean) => {
    if (open) setPlanFrom({ ...here.current });
    setPlan(open);
    setPlanPick(null);
    if (!open) frame.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (plan) planBox.current?.focus({ preventScroll: true });
  }, [plan]);
  useEffect(() => {
    const ctx = planMap.current?.getContext("2d");
    if (plan && ctx) drawMap(ctx, view, planFrom, lots, others, planPick);
  }, [plan, planPick, planFrom, view, lots, others]);
  const ways = useRef<Ways>({
    list: null,
    all: false,
    near: NEAREST,
    hold: false,
    order: "",
    picked: null,
  });
  const near = size && size.w * size.scale < 520 ? NEAREST_NARROW : NEAREST;
  useEffect(() => {
    ways.current.near = near;
  }, [near]);
  const [allHalls, setAllHalls] = useState(false);
  const [travel, setTravel] = useState(false);
  const goTo = (lot: Lot | Walker) => {
    if (travel) return;
    setTravel(true);
    setWalked(true);
    window.setTimeout(
      () => {
        go.current = lot;
        // Arrived: the list re-sorts round the new spot, and the keys walk again.
        ways.current.hold = false;
        frame.current?.focus({ preventScroll: true });
      },
      still ? 0 : 220,
    );
    window.setTimeout(() => setTravel(false), still ? 0 : 600);
  };
  const toggleAll = () => {
    ways.current.all = !ways.current.all;
    setAllHalls(ways.current.all);
  };
  const hold = (on: boolean) => () => (ways.current.hold = on);

  // The bicycle: on it or not. The explorer hops on or off when this changes.
  const [open, setOpen] = useState(false);
  const bicycle = useRef(false);
  const [riding, setRiding] = useState(false);
  const rideIt = (on: boolean) => {
    bicycle.current = on;
    setRiding(on);
    setWalked(true);
    frame.current?.focus({ preventScroll: true });
  };
  const ring = () => sounds.current?.bell();
  /** A pedal on the screen, for fingers: held down it pushes, let go it rolls. */
  const held = (walk: 1 | -1) => ({
    onPointerDown: () => (input.current.walk = walk),
    onPointerUp: () => (input.current.walk = 0),
    onPointerLeave: () => (input.current.walk = 0),
    onPointerCancel: () => (input.current.walk = 0),
  });

  // M opens and closes the plan, Escape closes it; B gets on and off the bicycle, Space rings.
  const { input, walked, setWalked, handlers } = useWalkControls(frame, (e, ours) => {
    const inPlan = planBox.current?.contains(document.activeElement) ?? false;
    if (e.code === "KeyB" && ours) {
      if (!e.repeat) rideIt(!bicycle.current);
      return true;
    }
    if (e.code === "Space" && ours && bicycle.current) {
      if (!e.repeat) ring();
      return true;
    }
    if (e.code === "KeyL" && ours) {
      if (e.repeat) return true;
      if (!diva.evening) setListed(!listed);
      else if (diva.evening.mode !== "stay") diva.skip();
      return true;
    }
    if (e.code === "KeyP" && ours && diva.evening && !still) {
      if (!e.repeat) diva.pause();
      return true;
    }
    if (e.code === "KeyE" && ours) {
      if (!e.repeat) company.act();
      return true;
    }
    if (/^Digit[1-3]$/.test(e.code) && ours && company.shown().talk) {
      if (!e.repeat) company.answer(Number(e.code.slice(5)) - 1);
      return true;
    }
    if (e.code === "Escape" && ours && company.leave()) return true;
    if (e.code === "KeyV" && ours && diva.evening) {
      if (!e.repeat) watch(!watching);
      return true;
    }
    if (e.code === "KeyM" && (ours || inPlan)) {
      openPlan(!inPlan);
      return true;
    }
    if (e.code === "Escape" && inPlan) {
      openPlan(false);
      return true;
    }
    return false;
  });
  const [webgl] = useState(hasWebgl2);
  const perf = new URLSearchParams(location.search).has("perf");
  // Reduced motion: a still city, drawn only when something changes (D38).
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

  // La Diva (docs/la-diva.md): what the record of failures asks for, and flashbacks to it.
  const { record } = city.incidents;
  const tested = useMemo(() => {
    const repos = city.halls.flatMap((h) => h.repos);
    return { all: repos.length, tested: repos.filter((r) => r.ci.state !== "no-ci").length };
  }, [city]);
  const [replay] = useState(() => new URLSearchParams(location.search).has("replay"));
  const diva = useEvening({ city, lots, scoreOf, posts: obstacles, still, open, quiet: replay });
  const [listed, setListed] = useState(false);
  // What the city remembers of her, and what of it nobody can walk through.
  const stands = useMemo(
    () => folklore(diva.past, lots, { columns: THEATRE_COLUMNS, asOf }),
    [diva.past, lots, asOf],
  );
  const inTheWay = useMemo(() => folkSolids(stands), [stands]);

  // The people who show the visitor round (docs/friends.md). They keep their place and what
  // was said while the visitor is inside a hall.
  const company = useMemo(() => companyOf(city, replay), [city, replay]);
  const hooks = useRef({ goTo, enter });
  useEffect(() => {
    hooks.current = { goTo, enter };
  });
  useEffect(
    () =>
      company.attach({
        goTo: (to) => hooks.current.goTo(to),
        enter: (lot) => hooks.current.enter(lot),
        remember: (m) => {
          if (!replay) save(m);
        },
      }),
    [company, replay],
  );
  // With ?perf, cityFriends is all of them, to see where they are and what they say.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("perf")) return;
    Object.assign(window, { cityFriends: company });
    return () => void Reflect.deleteProperty(window, "cityFriends");
  }, [company]);
  const busy = useRef(false);
  useEffect(() => {
    busy.current = plan || entering !== null;
  }, [plan, entering]);
  const [nearHer, setNearHer] = useState(false);
  const [watching, setWatching] = useState(false);
  const watch = (on: boolean) => {
    drama.watching = on;
    setWatching(on);
    frame.current?.focus({ preventScroll: true });
  };
  useEffect(() => setWatching(drama.watching), [diva.evening]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setSize(fit(el.clientWidth, el.clientHeight));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <section className="city" aria-labelledby="city-title">
      <h1 id="city-title" tabIndex={-1} className="sr-only">
        {login ? `The city of ${login}` : "The plaza"}
      </h1>
      <div ref={stage} className="stage">
        {!webgl && (
          <p className="city-fallback">
            This browser cannot draw the plaza (WebGL 2 is off or missing).{" "}
            <a href={list}>See every project as a list.</a>
          </p>
        )}
        {webgl && size && (
          <div
            ref={frame}
            className={open ? "frame" : "frame waking"}
            tabIndex={0}
            aria-label="The city. Walk with the arrow keys or W A S D. Drag to look around: sideways to turn, up to the sky, down to the street."
            style={{ width: size.w * size.scale, height: size.h * size.scale }}
            {...handlers}
          >
            <Canvas
              dpr={1 / size.scale}
              flat
              frameloop={perf || !still ? "always" : "demand"}
              gl={{ antialias: false, powerPreference: "high-performance" }}
              camera={{ fov: CAMERA.fov, near: 1, far: 400 }}
              aria-hidden="true"
            >
              <Plaza lots={lots} still={still} />
              <PixelPass />
              <Explorer
                lots={lots}
                input={input}
                signs={signs}
                ways={ways}
                map={map}
                here={here}
                go={go}
                sounds={sounds}
                riding={bicycle}
                onOpen={() => setOpen(true)}
                onEnter={enter}
                onSteer={() => watch(false)}
                extra={inTheWay}
                onNear={setNearHer}
                still={still}
                company={company}
                busy={busy}
              />
              <Friends company={company} />
              <Bicycle />
              <Evening still={still} onTick={diva.tick} />
              <Suspense fallback={null}>
                <Memorial last={diva.last} />
                <Folklore stands={stands} />
              </Suspense>
              {diva.order && (
                <Suspense fallback={null}>
                  <Diva />
                  <Havoc p={diva.order} />
                </Suspense>
              )}
              {perf && <PerfProbe out={perfOut} />}
            </Canvas>
            <ul className="signs" ref={signs}>
              {lots.map((lot) => (
                <li key={lot.key} className="behind">
                  {lot.kind === "bandstand" ? (
                    <button type="button" onClick={() => goTo(lot)}>
                      {lot.label}
                    </button>
                  ) : lot.href ? (
                    <a href={lot.href}>{lot.label}</a>
                  ) : (
                    <span className="frosted">{lot.label}</span>
                  )}
                </li>
              ))}
            </ul>
            <nav
              className="ways"
              aria-label="Halls nearby"
              onPointerEnter={hold(true)}
              onPointerLeave={hold(false)}
              onFocus={hold(true)}
              onBlur={hold(false)}
            >
              <div className="ways-head">
                <h2>Halls</h2>
                <button type="button" className="plan-open" onClick={() => openPlan(true)}>
                  City plan <kbd>M</kbd>
                </button>
              </div>
              <ol
                ref={(el) => {
                  ways.current.list = el;
                }}
              >
                {lots.map((lot) => (
                  <li
                    key={lot.key}
                    onPointerEnter={() => (ways.current.picked = lot.key)}
                    onPointerLeave={() => (ways.current.picked = null)}
                    onFocus={() => (ways.current.picked = lot.key)}
                    onBlur={() => (ways.current.picked = null)}
                  >
                    <button
                      type="button"
                      onClick={() => goTo(lot)}
                      title={`Go to the gates of ${lot.label}`}
                      className={lot.classified ? "frosted" : undefined}
                    >
                      <span className="arrow" aria-hidden="true">
                        ↑
                      </span>
                      <span className="name">{lot.label}</span>
                      <span className="way" />
                      <span className="go" aria-hidden="true">
                        Go
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {lots.length > near && (
                <button type="button" className="more" onClick={toggleAll} aria-expanded={allHalls}>
                  {allHalls ? "Nearest only" : `All ${String(lots.length)} halls`}
                </button>
              )}
            </nav>
            <canvas
              ref={map}
              className="map"
              width={MAP_SIZE}
              height={MAP_SIZE}
              aria-hidden="true"
            />
            {plan && (
              <div
                ref={planBox}
                className="plan"
                role="dialog"
                aria-modal="true"
                aria-labelledby="plan-title"
                tabIndex={-1}
              >
                <div className="plan-head">
                  <h2 id="plan-title">City plan</h2>
                  <button type="button" onClick={() => openPlan(false)}>
                    Close <kbd>Esc</kbd>
                  </button>
                </div>
                <div className="plan-body">
                  <div className="plan-map">
                    <canvas ref={planMap} width={PLAN_SIZE} height={PLAN_SIZE} aria-hidden="true" />
                    {lots.map((lot, i) => {
                      const [gx, gz] = gatesOf(lot);
                      const [u, v] = onMap(view, gx, gz);
                      return (
                        <button
                          key={lot.key}
                          type="button"
                          tabIndex={-1}
                          aria-hidden="true"
                          className={`pin${lot.key === planPick ? " picked" : ""}${lot.classified ? " frosted" : ""}`}
                          style={{
                            left: `${String((u / PLAN_SIZE) * 100)}%`,
                            top: `${String((v / PLAN_SIZE) * 100)}%`,
                          }}
                          onPointerEnter={() => setPlanPick(lot.key)}
                          onPointerLeave={() => setPlanPick(null)}
                          onClick={() => {
                            openPlan(false);
                            goTo(lot);
                          }}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                  <ol className="plan-list">
                    {lots.map((lot, i) => {
                      const [gx, gz] = gatesOf(lot);
                      const b = bearing(planFrom, gx, gz);
                      return (
                        <li key={lot.key}>
                          <button
                            type="button"
                            className={lot.key === planPick ? "picked" : undefined}
                            onPointerEnter={() => setPlanPick(lot.key)}
                            onPointerLeave={() => setPlanPick(null)}
                            onFocus={() => setPlanPick(lot.key)}
                            onBlur={() => setPlanPick(null)}
                            onClick={() => {
                              openPlan(false);
                              goTo(lot);
                            }}
                          >
                            <span className={`num${lot.classified ? " frosted" : ""}`}>
                              {i + 1}
                            </span>
                            <span className="name">{lot.label}</span>
                            <span className="way">
                              {b.metres < 8
                                ? "you are here"
                                : `${distanceWords(b.metres)}, ${b.words}`}
                              {lot.classified
                                ? ""
                                : lot.kind === "hall"
                                  ? `. ${CI_WORDS[lot.weather]}`
                                  : `. ${plural(lot.rooms.length, lot.kind === "bandstand" ? "fork" : "room")}`}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
                <ul className="legend" aria-label="Legend">
                  <li>
                    <i className="hall" /> Concert hall: a repo. Walk in through its gates
                  </li>
                  <li>
                    <i className="conservatoire" /> Conservatoire: a gallery of every project
                  </li>
                  <li>
                    <i className="bandstand" /> Bandstand:{" "}
                    {login ? "forks of other people's projects" : "forks I contributed to"}
                  </li>
                  <li>
                    <i className="classified" /> Classified: a private repo, gates shut
                  </li>
                  <li>
                    <i className="gates" /> Gates
                  </li>
                  <li>
                    <i className="you" /> You
                  </li>
                  <li>
                    <i className="water" /> Canal, with two bridges
                  </li>
                  <li>Weather over a hall is its CI</li>
                </ul>
              </div>
            )}
            {!open && (
              <p className="opening" role="status">
                The lamps are being lit...
              </p>
            )}
            {travel && <p className="travel" aria-hidden="true" />}
            {perf && <output ref={perfOut} className="perf" />}
            {entering && (
              <p className="entering" role="status">
                Entering {entering.label}
              </p>
            )}
            <LookPicker />
            <p className="sound">
              <Volume />
            </p>
            {!plan && open && (
              <Playbill
                stage={diva}
                record={record}
                login={city.visitor?.login ?? SITE_OWNER}
                halls={tested}
                asOf={asOf}
                watching={watching}
                listed={listed}
                near={nearHer}
                last={diva.last}
                onList={setListed}
                onWatch={watch}
                onGo={() => {
                  watch(false);
                  goTo(BALCONY);
                }}
              />
            )}
            {!plan && open && !entering && (
              <TalkBox
                company={company}
                onDone={() => frame.current?.focus({ preventScroll: true })}
              />
            )}
            {!plan && (
              <div className={riding ? "bicycle riding" : "bicycle"}>
                <button type="button" className="mount" onClick={() => rideIt(!riding)}>
                  {riding ? "Get off" : "Ride a bike"} <kbd>B</kbd>
                </button>
                {riding && (
                  <>
                    <button type="button" className="bell" onClick={ring}>
                      Bell <kbd>Space</kbd>
                    </button>
                    <span className="keys" aria-hidden="true">
                      <kbd>↑</kbd> pedal <kbd>↓</kbd> brake <kbd>←</kbd>
                      <kbd>→</kbd> steer
                    </span>
                    <span className="held">
                      <button type="button" {...held(-1)}>
                        Brake
                      </button>
                      <button type="button" {...held(1)}>
                        Pedal
                      </button>
                    </span>
                  </>
                )}
              </div>
            )}
            {!walked && !plan && (
              <p className="walk-hint" aria-hidden="true">
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd> or arrows to walk
                </span>
                <span>drag to look around and up</span>
              </p>
            )}
          </div>
        )}
      </div>
      {replay && open && (
        <Suspense fallback={null}>
          <Replay stage={diva} record={record} lots={lots} onGo={goTo} />
        </Suspense>
      )}
      <p className="city-note">
        Each concert hall is one of {login ? `${login}'s` : "my"} repos, its name over the doors;
        the weather over its roof is its CI. The snow of winter and the showers of spring come with
        the real calendar. Walk in through the gates to open the project.{" "}
        <a href={list}>See every project as a list.</a>
      </p>
    </section>
  );
}
