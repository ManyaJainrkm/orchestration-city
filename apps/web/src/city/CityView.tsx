/**
 * The plaza page, loaded only when someone opens #/city, so the list view never pays for
 * WebGL (PLAN 3). The canvas's drawing buffer is the low internal resolution; CSS scales it
 * up by a whole number with nearest-neighbour sampling, so every pixel is the same size.
 * Signs are DOM links at native resolution, placed over the awnings: sharp, readable and
 * reachable by keyboard (PLAN 4.10).
 */
import type { City } from "@orchestration-city/schema";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PerspectiveCamera, Vector3 } from "three";
import { CAMERA, keepInside, type Lot, plazaLayout, unstack } from "./layout.ts";
import { PixelPass } from "./PixelPass.tsx";
import { Plaza } from "./Plaza.tsx";

/** Internal frame height in pixels. Tuned on a phone; see the frame-rate check. */
const INTERNAL_HEIGHT = 270;

/**
 * The narrowest the view may get across, in degrees. The repo buildings reach about 20
 * degrees left of the view's centre, and their signs run on to the right of that, so a
 * phone held upright still shows every sign whole.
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

interface Pin {
  lot: Lot;
  left: number;
  top: number;
}

/** Points the camera, then reports where each building's sign lands on screen, in CSS pixels. */
function Rig({ lots, onPins }: { lots: Lot[]; onPins: (pins: Pin[]) => void }) {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = size.width / size.height;
      camera.fov = fovFor(camera.aspect);
      camera.updateProjectionMatrix();
    }
    camera.position.set(...CAMERA.position);
    camera.lookAt(...CAMERA.target);
    camera.updateMatrixWorld();
    onPins(
      lots.map((lot) => {
        // The top of the building's front, just under the roof, turned with it. Heights
        // differ from building to building, which spreads the signs apart on screen.
        const local = new Vector3(0, 4.2 + lot.storeys * 3.2 - 1.2, 9 / 2 + 0.5).applyAxisAngle(
          new Vector3(0, 1, 0),
          lot.rotY,
        );
        const p = local.add(new Vector3(lot.x, 0, lot.z)).project(camera);
        return { lot, left: ((p.x + 1) / 2) * size.width, top: ((1 - p.y) / 2) * size.height };
      }),
    );
    invalidate();
  }, [camera, size.width, size.height, lots, onPins, invalidate]);
  return null;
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
  const stage = useRef<HTMLDivElement>(null);
  const perfOut = useRef<HTMLOutputElement>(null);
  const [size, setSize] = useState<Fit | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
  const signs = useRef<HTMLUListElement>(null);

  // Signs are placed by projection, so one can run past the frame's edge and two can land
  // on each other: measure, slide each inside the frame, then nudge overlaps down.
  useLayoutEffect(() => {
    const list = signs.current;
    if (!list) return;
    const items = [...list.children] as HTMLElement[];
    items.forEach((el) => (el.style.margin = "0px"));
    const frame = list.getBoundingClientRect();
    const boxes = items.map((el) => {
      const r = (el.firstElementChild ?? el).getBoundingClientRect();
      const dx = keepInside(r, frame.left, frame.right);
      return { left: r.left + dx, right: r.right + dx, top: r.top, bottom: r.bottom, dx };
    });
    const shift = unstack(boxes);
    items.forEach((el, i) => {
      el.style.marginLeft = `${String(boxes[i]?.dx ?? 0)}px`;
      el.style.marginTop = `${String(shift[i] ?? 0)}px`;
    });
  }, [pins]);
  const [webgl] = useState(hasWebgl2);
  const perf = new URLSearchParams(location.search).has("perf");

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
            className="frame"
            style={{ width: size.w * size.scale, height: size.h * size.scale }}
          >
            <Canvas
              dpr={1 / size.scale}
              flat
              frameloop={perf ? "always" : "demand"}
              gl={{ antialias: false, powerPreference: "high-performance" }}
              camera={{ fov: CAMERA.fov, near: 1, far: 400 }}
              aria-hidden="true"
            >
              <Plaza lots={lots} />
              <PixelPass />
              <Rig lots={lots} onPins={setPins} />
              {perf && <PerfProbe out={perfOut} />}
            </Canvas>
            <ul className="signs" ref={signs}>
              {pins.map(({ lot, left, top }) => (
                <li key={lot.key} style={{ left, top }}>
                  {lot.href ? (
                    <a href={lot.href}>{lot.label}</a>
                  ) : (
                    <span className="frosted">{lot.label}</span>
                  )}
                </li>
              ))}
            </ul>
            {perf && <output ref={perfOut} className="perf" />}
          </div>
        )}
      </div>
      <p className="city-note">
        Each building is one of my repos; the weather over its roof is its CI. The concert hall at
        the end of the boulevard opens soon. <a href="#/">See every project as a list.</a>
      </p>
    </section>
  );
}
