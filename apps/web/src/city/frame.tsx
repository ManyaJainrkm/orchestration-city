/**
 * What the city page and the hall page share: the low-resolution frame scaled up by a whole
 * number, the walking controls, the choice of visitor, and the ?perf frame-rate readout.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";
import { CAMERA } from "./layout.ts";
import { VISITOR_LOOKS } from "./visitorFigure.ts";
import { setLook, useLook } from "./visitorLook.ts";
import { PITCH } from "./walk.ts";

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

export interface Fit {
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
export interface Input {
  /** -1 back, 0, 1 forward. */
  walk: number;
  /** -1 left, 0, 1 right. */
  turn: number;
  run: boolean;
  /** Metres and radians dragged since the last frame. */
  dragWalk: number;
  dragTurn: number;
  /** Radians the view is tilted: up toward the sky, down toward the street. */
  pitch: number;
}

/**
 * Frames per second and the slowest frame, for the frame-rate check (?perf). Also offers
 * cityBench(n) on the window: n frames rendered back to back, each waited on until the GPU
 * has finished, so the timing holds even where the browser throttles a hidden page.
 */
export function PerfProbe({ out }: { out: RefObject<HTMLOutputElement | null> }) {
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

export function hasWebgl2(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

/**
 * The walking controls, the same in the city and in the halls. Arrow keys or WASD walk and
 * turn; Shift runs. Keys are taken only while the page itself or the frame has focus, so
 * typing elsewhere and moving between links still work. Dragging with the mouse sideways
 * turns to look around, up and down tilts the view; with a finger, down the screen walks
 * forward and up walks back. `onKey` sees each key first and returns true to keep it.
 */
export function useWalkControls(
  frame: RefObject<HTMLDivElement | null>,
  onKey: (e: KeyboardEvent, ours: boolean) => boolean,
) {
  const input = useRef<Input>({
    walk: 0,
    turn: 0,
    run: false,
    dragWalk: 0,
    dragTurn: 0,
    pitch: 0,
  });
  const [walked, setWalked] = useState(false);
  const onKeyRef = useRef(onKey);
  useEffect(() => {
    onKeyRef.current = onKey;
  });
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
      if (onKeyRef.current(e, ours(e))) {
        e.preventDefault();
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
  }, [frame]);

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
    const i = input.current;
    i.dragTurn += (e.clientX - d.x) * 0.006;
    if (e.pointerType === "touch") i.dragWalk += (e.clientY - d.y) * 0.05;
    else i.pitch = Math.min(PITCH.up, Math.max(PITCH.down, i.pitch - (e.clientY - d.y) * 0.005));
    drag.current = { x: e.clientX, y: e.clientY };
    setWalked(true);
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  };
  return { input, walked, setWalked, handlers };
}

/** Play as the girl from the guide, or as the boy in the same style. */
export function LookPicker() {
  const look = useLook();
  return (
    <p className="look-pick" role="group" aria-label="Play as">
      <span aria-hidden="true">Play as</span>
      {VISITOR_LOOKS.map((l) => (
        <button key={l} type="button" aria-pressed={look === l} onClick={() => setLook(l)}>
          {l === "girl" ? "Girl" : "Boy"}
        </button>
      ))}
    </p>
  );
}
