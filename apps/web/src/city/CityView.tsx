/**
 * The plaza page, loaded only when someone opens #/city, so the list view never pays for
 * WebGL (PLAN 3). The canvas's drawing buffer is the low internal resolution; CSS scales it
 * up by a whole number with nearest-neighbour sampling, so every pixel is the same size.
 * Signs are DOM links at native resolution, placed over the awnings: sharp, readable and
 * reachable by keyboard (PLAN 4.10).
 */
import type { City } from "@orchestration-city/schema";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { plural } from "../lib.ts";
import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Camera, PerspectiveCamera, Vector3 } from "three";
import {
  CAMERA,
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
import { PixelPass } from "./PixelPass.tsx";
import { obstacles, Plaza } from "./Plaza.tsx";
import { visitor } from "./Crowd.tsx";
import { CAMERA_BACK, follow, groundAt, move, START, type Walker } from "./walk.ts";
import { VisitorAnimator } from "./visitorMotion.ts";
import { cornerView, drawMap, MAP_SIZE, onMap, PLAN_SIZE, planView } from "./cornerMap.ts";
import { ARROWS, bearing, byDistance, distanceWords, fingerPosts, gatesOf } from "./wayfinding.ts";

/** Internal frame height in pixels. Tuned on a phone; see the frame-rate check. */
const INTERNAL_HEIGHT = 270;

/**
 * The narrowest the view may get across, in degrees, so a phone held upright still sees
 * the water, the square across it and the cafes beside it.
 */
const MIN_HORIZONTAL_FOV = 48;

/** Vertical field of view: the design's on wide screens, wider on narrow ones. */
export function fovFor(aspect: number): number {
  const rad = Math.PI / 180;
  const needed = (2 * Math.atan(Math.tan((MIN_HORIZONTAL_FOV / 2) * rad) / aspect)) / rad;
  return Math.max(CAMERA.fov, needed);
}

interface Fit {
  w: number;
  h: number;
  scale: number;
}

/** The internal size and the whole-number scale that fill a box best. */
export function fit(width: number, height: number): Fit {
  const scale = Math.max(1, Math.round(height / INTERNAL_HEIGHT));
  return { w: Math.floor(width / scale), h: Math.floor(height / scale), scale };
}

/** What the visitor is asking for: held keys, and drags since the last frame. */
interface Input {
  /** -1 back, 0, 1 forward. */
  walk: number;
  /** -1 left, 0, 1 right. */
  turn: number;
  run: boolean;
  /** Metres and radians dragged since the last frame. */
  dragWalk: number;
  dragTurn: number;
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
  onEnter,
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
  /** Called once when the visitor walks in through a hall's open gates. */
  onEnter: (lot: Lot) => void;
}) {
  const { camera, size, invalidate } = useThree();
  const blocks = useMemo(() => cityBlocks(lots), [lots]);
  // The buildings, plus the trunks and posts once the plaza has been built.
  const all = useRef<(Solid & { key?: string })[]>([]);
  const walker = useRef<Walker>(returnTo ?? { ...START });
  const entered = useRef(false);
  const animator = useRef(new VisitorAnimator());
  const lastGround = useRef(0);
  // Speed and turn rate now, eased toward what the input asks for.
  const velocity = useRef(0);
  const spin = useRef(0);
  const view = useRef<{ eye: Vector3; look: Vector3 } | null>(null);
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
    if (all.current.length !== blocks.length + obstacles.length)
      all.current = [...blocks, ...obstacles];
    const solids = all.current;
    const dt = Math.min(delta, 0.1);
    if (go.current) {
      walker.current = "key" in go.current ? atGates(go.current) : go.current;
      go.current = null;
      view.current = null;
    }
    const i = input.current;
    // Speed eases up and down, so starts and stops are never instant.
    const wanted = i.walk * (i.run ? SPRINT_SPEED : RUN_SPEED);
    const rate = Math.abs(wanted) > Math.abs(velocity.current) ? ACCELERATION : DECELERATION;
    velocity.current += (wanted - velocity.current) * (1 - Math.exp(-dt * rate));
    if (wanted === 0 && Math.abs(velocity.current) < 0.05) velocity.current = 0;
    spin.current += (i.turn * TURN_SPEED - spin.current) * (1 - Math.exp(-dt * TURN_EASE));
    if (i.turn === 0 && Math.abs(spin.current) < 0.02) spin.current = 0;
    const forward = velocity.current * dt + i.dragWalk;
    const turn = spin.current * dt + i.dragTurn;
    i.dragWalk = 0;
    i.dragTurn = 0;
    const before = walker.current;
    walker.current = move(before, forward, turn, solids);
    const w = walker.current;
    here.current = w;
    const moved = Math.hypot(w.x - before.x, w.z - before.z);

    // Walking in through open gates enters the hall; the way back leads out onto its steps.
    if (forward > 0 && !entered.current) {
      const hall = lots.find((l) => l.href && inDoorway(l, w.x, w.z));
      if (hall) {
        entered.current = true;
        const [x, z] = fromLocal(hall, 0, VENUE.d / 2 + 8);
        returnTo = { x, z, heading: hall.rotY };
        onEnter(hall);
      }
    }
    // The visitor's 3D figure: where she stands, which way she faces, what she is doing.
    const ground = groundAt(w.x, w.z);
    visitor.x = w.x;
    visitor.z = w.z;
    visitor.ground = ground;
    visitor.heading = w.heading;
    const dir = Math.sign(forward) || 1;
    visitor.state = animator.current.update({
      dt,
      speed: dt > 0 ? (dir * moved) / dt : 0,
      turning: Math.abs(turn) > 1e-4 ? Math.sign(turn) : 0,
      nearHall: lots.some((l) => Math.hypot(l.x - w.x, l.z - w.z) < 32),
      stepDown: ground < lastGround.current - 0.04,
    });
    lastGround.current = ground;

    // The camera eases toward its place behind them, so turns feel soft.
    const target = follow(w, solids);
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
    camera.updateMatrixWorld();
    const settling = view.current.eye.distanceTo(eye) > 0.01;

    // Signs: only when the view has changed enough to show.
    const e = camera.position;
    const key = `${e.x.toFixed(2)},${e.y.toFixed(2)},${e.z.toFixed(2)},${view.current.look.x.toFixed(2)},${view.current.look.z.toFixed(2)}`;
    if (key !== last.current) {
      last.current = key;
      placeSigns(camera, lots, solids, signs.current, size, sizes);
    }
    pointTheWays(w, lots, ways.current);
    const picked = ways.current.picked;
    const spot = `${w.x.toFixed(1)},${w.z.toFixed(1)},${w.heading.toFixed(3)},${picked ?? ""}`;
    const ctx = map.current?.getContext("2d");
    if (ctx && spot !== mapDrawn.current) {
      mapDrawn.current = spot;
      drawMap(ctx, cornerView(w), w, lots, others, picked);
    }
    if (forward !== 0 || turn !== 0 || settling || moved > 0) invalidate();
  });
  return null;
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

/**
 * Frames per second and the slowest frame, for the frame-rate check (?perf). Also offers
 * cityBench(n) on the window: n frames rendered back to back, each waited on until the GPU
 * has finished, so the timing holds even where the browser throttles a hidden page.
 */
function PerfProbe({ out }: { out: RefObject<HTMLOutputElement | null> }) {
  const { gl, advance } = useThree();
  useEffect(() => {
    const ctx = gl.getContext();
    const pixel = new Uint8Array(4);
    const bench = (n = 120) => {
      const times: number[] = [];
      // Count draw calls over a whole frame: the scene pass and the pixel pass together.
      gl.info.autoReset = false;
      for (let i = 0; i < n; i++) {
        gl.info.reset();
        const t = performance.now();
        advance(t);
        ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel);
        times.push(performance.now() - t);
      }
      gl.info.autoReset = true;
      times.sort((a, b) => a - b);
      const at = (q: number) => Number((times[Math.floor(q * (n - 1))] ?? 0).toFixed(2));
      const info = gl.info.render;
      return {
        frames: n,
        medianMs: at(0.5),
        p95Ms: at(0.95),
        drawCalls: info.calls,
        triangles: info.triangles,
      };
    };
    Object.assign(window, { cityBench: bench });
    return () => {
      Reflect.deleteProperty(window, "cityBench");
    };
  }, [gl, advance]);
  const stats = useRef({ frames: 0, since: performance.now(), worst: 0, last: performance.now() });
  useFrame(() => {
    const now = performance.now();
    const s = stats.current;
    s.frames++;
    s.worst = Math.max(s.worst, now - s.last);
    s.last = now;
    if (now - s.since >= 1000 && out.current) {
      out.current.textContent = `${String(Math.round((s.frames * 1000) / (now - s.since)))} fps, slowest frame ${s.worst.toFixed(1)} ms`;
      Object.assign(s, { frames: 0, since: now, worst: 0 });
    }
  });
  return null;
}

function hasWebgl2(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

export default function CityView({ city }: { city: City }) {
  const lots = useMemo(() => plazaLayout(city), [city]);
  // With ?perf, cityGo(i) goes straight to the i-th hall's gates, for checking each one.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("perf")) return;
    // And cityAt(x, z, heading) stands anywhere, for checking a view.
    Object.assign(window, {
      cityGo: (i: number) => (go.current = lots[i] ?? null),
      cityAt: (x: number, z: number, heading: number) => (go.current = { x, z, heading }),
      cityPosts: () => fingerPosts(lots).map((p) => [p.x, p.z]),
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
      Reflect.deleteProperty(window, "cityPosts");
      Reflect.deleteProperty(window, "cityOrbit");
      Reflect.deleteProperty(window, "cityWhere");
    };
  }, [lots]);
  const stage = useRef<HTMLDivElement>(null);
  const perfOut = useRef<HTMLOutputElement>(null);
  const [size, setSize] = useState<Fit | null>(null);
  const signs = useRef<HTMLUListElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const input = useRef<Input>({ walk: 0, turn: 0, run: false, dragWalk: 0, dragTurn: 0 });
  const go = useRef<Lot | Walker | null>(null);
  // Entering a hall: the screen fades, then the hall's page opens.
  const [entering, setEntering] = useState<Lot | null>(null);
  const enter = (lot: Lot) => {
    if (!lot.href) return;
    const href = lot.href;
    setEntering(lot);
    window.setTimeout(() => (location.hash = href), still ? 0 : 450);
  };
  const [walked, setWalked] = useState(false);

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
  const [travel, setTravel] = useState<Lot | null>(null);
  const goTo = (lot: Lot) => {
    if (travel) return;
    setTravel(lot);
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
    window.setTimeout(() => setTravel(null), still ? 0 : 600);
  };
  const toggleAll = () => {
    ways.current.all = !ways.current.all;
    setAllHalls(ways.current.all);
  };
  const hold = (on: boolean) => () => (ways.current.hold = on);

  const openPlanRef = useRef(openPlan);
  useEffect(() => {
    openPlanRef.current = openPlan;
  });
  // Arrow keys or WASD walk and turn; Shift runs. Keys are taken only while the page itself
  // or the city has focus, so typing elsewhere and moving between links still work.
  useEffect(() => {
    const keys: Record<string, [axis: "walk" | "turn", value: number]> = {
      ArrowUp: ["walk", 1],
      KeyW: ["walk", 1],
      ArrowDown: ["walk", -1],
      KeyS: ["walk", -1],
      ArrowLeft: ["turn", -1],
      KeyA: ["turn", -1],
      ArrowRight: ["turn", 1],
      KeyD: ["turn", 1],
    };
    const ours = (e: KeyboardEvent) =>
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      (document.activeElement === document.body || document.activeElement === frame.current);
    const down = (e: KeyboardEvent) => {
      input.current.run = e.shiftKey;
      const inPlan = planBox.current?.contains(document.activeElement) ?? false;
      if (e.code === "KeyM" && (ours(e) || inPlan)) {
        e.preventDefault();
        openPlanRef.current(!inPlan);
        return;
      }
      if (e.code === "Escape" && inPlan) {
        e.preventDefault();
        openPlanRef.current(false);
        return;
      }
      const k = keys[e.code];
      if (!k || !ours(e)) return;
      e.preventDefault();
      input.current[k[0]] = k[1];
      setWalked(true);
    };
    const up = (e: KeyboardEvent) => {
      input.current.run = e.shiftKey;
      const k = keys[e.code];
      if (k && input.current[k[0]] === k[1]) input.current[k[0]] = 0;
    };
    const stop = () => Object.assign(input.current, { walk: 0, turn: 0 });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
    };
  }, []);

  // Dragging with the mouse or a finger: down the screen walks forward, up walks back,
  // sideways turns to look around.
  const drag = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a, button, nav")) return;
    frame.current?.focus({ preventScroll: true });
    frame.current?.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    input.current.dragTurn += (e.clientX - d.x) * 0.006;
    input.current.dragWalk += (e.clientY - d.y) * 0.05;
    drag.current = { x: e.clientX, y: e.clientY };
    setWalked(true);
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const [webgl] = useState(hasWebgl2);
  const perf = new URLSearchParams(location.search).has("perf");
  // Reduced motion: a still city, drawn only when something changes (D38).
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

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
        The plaza
      </h1>
      <div ref={stage} className="stage">
        {!webgl && (
          <p className="city-fallback">
            This browser cannot draw the plaza (WebGL 2 is off or missing).{" "}
            <a href="#/">See every project as a list.</a>
          </p>
        )}
        {webgl && size && (
          <div
            ref={frame}
            className="frame"
            tabIndex={0}
            aria-label="The city. Walk with the arrow keys or W A S D, or drag: down to walk forward, sideways to look around."
            style={{ width: size.w * size.scale, height: size.h * size.scale }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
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
                onEnter={enter}
              />
              {perf && <PerfProbe out={perfOut} />}
            </Canvas>
            <ul className="signs" ref={signs}>
              {lots.map((lot) => (
                <li key={lot.key} className="behind">
                  {lot.href ? (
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
                    <i className="conservatoire" /> Conservatoire: my other repos, a room each
                  </li>
                  <li>
                    <i className="bandstand" /> Bandstand: forks I contributed to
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
            {travel && <p className="travel" aria-hidden="true" />}
            {perf && <output ref={perfOut} className="perf" />}
            {entering && (
              <p className="entering" role="status">
                Entering {entering.label}
              </p>
            )}
            {!walked && !plan && (
              <p className="walk-hint" aria-hidden="true">
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd> or arrows to walk
                </span>
                <span>drag to look and move</span>
              </p>
            )}
          </div>
        )}
      </div>
      <p className="city-note">
        Each concert hall is one of my repos, its name over the doors; the weather over its roof is
        its CI. Walk in through the gates to open the project.{" "}
        <a href="#/">See every project as a list.</a>
      </p>
    </section>
  );
}
