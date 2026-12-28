/**
 * Walking and looking inside a building, the same in the concert halls and the gallery: the
 * visitor's steps from what the keys and drags ask for, a camera that glides between where
 * it is and where it should be, and names that stay over what they name.
 */
import { type RefObject, useRef } from "react";
import { type Camera, Vector3 } from "three";
import { visitor } from "../city/Crowd.tsx";
import type { Input } from "../city/frame.tsx";
import { keepInside, unstack } from "../city/layout.ts";
import { VisitorAnimator } from "../city/visitorMotion.ts";
import type { Walker } from "../city/walk.ts";

/** Metres a second: indoors one walks, and with Shift hurries. */
const WALK_SPEED = 3.2;
const HURRY_SPEED = 5.4;
const TURN_SPEED = 2;

type V3 = readonly [number, number, number];

/** One frame of walking: where the visitor is now, and whether anything still moves. */
export interface Pace {
  at: Walker;
  /** Metres walked forward this frame; negative when backing. */
  forward: number;
  moving: boolean;
}

/** Where the visitor is led by the hall instead of the keys: to a seat, or out of one. */
export interface Led {
  /** The places to walk through, the last one where they stay. */
  through: { x: number; z: number }[];
  /** The way they face when they are there. */
  heading: number;
  /** They sit down there, and look about by `looking` radians. */
  sit: { looking: number } | null;
}

/** The visitor's walk. `step` keeps them out of walls and furniture. */
export function useIndoorWalk(
  input: RefObject<Input>,
  entry: Walker,
  step: (from: Walker, forward: number, turn: number) => Walker,
  floorAt: (x: number, z: number) => number,
) {
  const walker = useRef<Walker>({ ...entry });
  const velocity = useRef(0);
  const spin = useRef(0);
  const turnedBack = useRef(0);
  const lastGround = useRef(0);
  const animator = useRef(new VisitorAnimator());

  /** One frame of being led. Returns true once they have arrived. */
  const lead = (dt: number, led: Led): Pace & { there: boolean } => {
    const i = input.current;
    i.dragWalk = 0;
    i.dragTurn = 0;
    velocity.current = 0;
    spin.current = 0;
    turnedBack.current = 0;
    let w = walker.current;
    const next = led.through[0];
    let speed = 0;
    if (next) {
      const [dx, dz] = [next.x - w.x, next.z - w.z];
      const d = Math.hypot(dx, dz);
      const go = Math.min(d, WALK_SPEED * dt);
      speed = d > 0.02 ? WALK_SPEED : 0;
      const t = d > 0 ? go / d : 1;
      w = {
        x: w.x + dx * t,
        z: w.z + dz * t,
        heading: d > 0.05 ? turnTo(w.heading, Math.atan2(dx, dz), dt * 9) : w.heading,
      };
      if (d - go < 0.01) led.through.shift();
    }
    const arrived = led.through.length === 0;
    if (arrived) w = { ...w, heading: turnTo(w.heading, led.heading, dt * (led.sit ? 9 : 4)) };
    const there = arrived && Math.cos(w.heading - led.heading) > 0.999;
    walker.current = w;
    visitor.x = w.x;
    visitor.z = w.z;
    visitor.ground = lastGround.current = floorAt(w.x, w.z);
    visitor.heading = w.heading;
    visitor.state = animator.current.update({
      dt,
      speed,
      turning: 0,
      seated: arrived && led.sit !== null,
      looking: led.sit?.looking ?? 0,
    });
    return { at: w, forward: 0, moving: true, there };
  };

  const pace = (dt: number): Pace => {
    const i = input.current;
    const wanted = i.walk * (i.run ? HURRY_SPEED : WALK_SPEED);
    const quick = Math.abs(wanted) > Math.abs(velocity.current) ? 6 : 9;
    velocity.current += (wanted - velocity.current) * (1 - Math.exp(-dt * quick));
    if (wanted === 0 && Math.abs(velocity.current) < 0.05) velocity.current = 0;
    spin.current += (i.turn * TURN_SPEED - spin.current) * (1 - Math.exp(-dt * 12));
    if (i.turn === 0 && Math.abs(spin.current) < 0.02) spin.current = 0;
    const forward = velocity.current * dt + i.dragWalk;
    const turn = spin.current * dt + i.dragTurn;
    i.dragWalk = 0;
    i.dragTurn = 0;
    const before = walker.current;
    walker.current = step(before, forward, turn);
    const w = walker.current;
    const moved = Math.hypot(w.x - before.x, w.z - before.z);

    const ground = floorAt(w.x, w.z);
    visitor.x = w.x;
    visitor.z = w.z;
    visitor.ground = ground;
    const wantBack = forward < 0 ? Math.PI : forward > 0 ? 0 : turnedBack.current;
    turnedBack.current += (wantBack - turnedBack.current) * (1 - Math.exp(-dt * 9));
    if (Math.abs(wantBack - turnedBack.current) < 0.002) turnedBack.current = wantBack;
    visitor.heading = w.heading + turnedBack.current;
    visitor.state = animator.current.update({
      dt,
      speed: dt > 0 ? moved / dt : 0,
      turning: Math.abs(turn) > 1e-4 ? Math.sign(turn) : 0,
      nearHall: true,
      stepDown: ground < lastGround.current - 0.04,
    });
    lastGround.current = ground;
    return {
      at: w,
      forward,
      moving: forward !== 0 || turn !== 0 || turnedBack.current !== wantBack,
    };
  };
  return { walker, pace, lead };
}

/** An angle moved part of the way to another, the short way round. */
function turnTo(from: number, to: number, k: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * (1 - Math.exp(-k));
}

/** Moves the camera smoothly toward each view it is given. */
export class Glide {
  private view: { eye: Vector3; look: Vector3 } | null = null;

  /** The next view starts where it is asked to be, with no glide. */
  jump() {
    this.view = null;
  }

  /** One frame toward `target` at `rate` a second. Returns whether it is still on its way. */
  toward(
    camera: Camera,
    target: { eye: V3; look: V3 },
    dt: number,
    rate: number,
    fixed: { eye: Vector3; look: Vector3 } | null,
  ): boolean {
    const eye = new Vector3(...target.eye);
    const look = new Vector3(...target.look);
    this.view ??= { eye: eye.clone(), look: look.clone() };
    const k = 1 - Math.exp(-dt * rate);
    this.view.eye.lerp(eye, k);
    this.view.look.lerp(look, k);
    camera.position.copy(fixed?.eye ?? this.view.eye);
    camera.lookAt(fixed?.look ?? this.view.look);
    camera.updateMatrixWorld();
    return this.view.eye.distanceTo(eye) > 0.01 || this.view.look.distanceTo(look) > 0.01;
  }

  /** Where the camera is and looks, to the centimetre: when it changes, names must move. */
  key(camera: Camera): string {
    const e = camera.position;
    const l = this.view?.look ?? e;
    return [e.x, e.y, e.z, l.x, l.y, l.z].map((v) => v.toFixed(2)).join();
  }
}

/**
 * Puts each name of a list over its point, inside the frame and clear of the others. Names
 * that are out of view, or that `hidden` leaves out, are marked "behind".
 */
export function placeNames(
  camera: Camera,
  points: readonly V3[],
  list: HTMLUListElement | null,
  size: { width: number; height: number },
  hidden: (i: number) => boolean = () => false,
) {
  if (!list) return;
  const items = [...list.children] as HTMLElement[];
  const spots = items.map((el, i) => {
    const p = new Vector3(...(points[i] ?? [0, 0, 0])).project(camera);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const x = ((p.x + 1) / 2) * size.width;
    const y = ((1 - p.y) / 2) * size.height;
    const away = p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 || hidden(i);
    const box = { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
    const dx = away ? 0 : keepInside(box, 0, size.width);
    return {
      x: x + dx,
      y,
      away,
      left: box.left + dx,
      right: box.right + dx,
      top: box.top,
      bottom: box.bottom,
    };
  });
  const gone = { left: -1e6, right: -1e6, top: -1e6, bottom: -1e6 };
  const shift = unstack(spots.map((s) => (s.away ? gone : s)));
  items.forEach((el, i) => {
    const s = spots[i];
    if (!s) return;
    el.classList.toggle("behind", s.away);
    el.style.left = `${String(s.x)}px`;
    el.style.top = `${String(s.y + (shift[i] ?? 0))}px`;
  });
}
