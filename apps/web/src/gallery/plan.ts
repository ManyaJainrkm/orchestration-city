/**
 * The gallery's plan, in metres: x across, y up, z from the far wall (negative) to the doors
 * (positive). An eight-sided salon under a glass roof, so that from the doors most pictures
 * face the visitor instead of being seen edge on. Pure, so it is tested without a browser.
 */
import { facing, type Walker } from "../city/walk.ts";

type V3 = [number, number, number];

export const SALON = {
  /** Half its width, its far wall and the wall with the doors, and how far the corners cut. */
  half: 11,
  back: -7.5,
  front: 8,
  cut: 4,
  /** Where the walls end and the glass roof starts, and the roof's height over that. */
  wall: 6.6,
  roof: 3.6,
} as const;

export interface Wall {
  /** The middle of its foot, the way it faces, and its length. */
  at: V3;
  rotY: number;
  w: number;
}

const { half: X, back: B, front: F, cut: C } = SALON;
const DIAGONAL = C * Math.SQRT2;
const middle = (B + F) / 2;

/** The eight walls. In each one's own frame, x runs along it and +z points into the room. */
export const WALLS = {
  back: { at: [0, 0, B], rotY: 0, w: 2 * (X - C) },
  backLeft: { at: [-X + C / 2, 0, B + C / 2], rotY: Math.PI / 4, w: DIAGONAL },
  backRight: { at: [X - C / 2, 0, B + C / 2], rotY: -Math.PI / 4, w: DIAGONAL },
  left: { at: [-X, 0, middle], rotY: Math.PI / 2, w: F - B - 2 * C },
  right: { at: [X, 0, middle], rotY: -Math.PI / 2, w: F - B - 2 * C },
  frontLeft: { at: [-X + C / 2, 0, F - C / 2], rotY: (3 * Math.PI) / 4, w: DIAGONAL },
  frontRight: { at: [X - C / 2, 0, F - C / 2], rotY: (-3 * Math.PI) / 4, w: DIAGONAL },
  front: { at: [0, 0, F], rotY: Math.PI, w: 2 * (X - C) },
} as const satisfies Record<string, Wall>;

/** Half the width kept clear for the doors, in the middle of the front wall. */
export const DOORS = 2.1;

/** Where a picture hangs: its middle on the wall, the way it faces, and its size. */
export interface Spot {
  wall: keyof typeof WALLS;
  /** Along the wall from its middle. */
  x: number;
  at: V3;
  rotY: number;
  w: number;
  h: number;
  large: boolean;
}

/** A point given along a wall, up it, and out from it, in the room. */
export function onWall(wall: Wall, x: number, y: number, out: number): V3 {
  const [c, s] = [Math.cos(wall.rotY), Math.sin(wall.rotY)];
  return [wall.at[0] + x * c + out * s, y, wall.at[2] - x * s + out * c];
}

/** The pages are filmed 16 by 10; posters are the shape of a theatre poster. */
const PAGE = 1.6;
const POSTER = 0.75;
/** How tall a project's own poster hangs in a large place: as tall as the wall allows. */
const TALL = 3.4;

/** Films and the first few posters hang large, where the visitor looks on coming in. */
const LARGE: readonly (readonly [keyof typeof WALLS, x: number, w: number])[] = [
  ["back", 0, 4.9],
  ["back", -4.75, 3.4],
  ["back", 4.75, 3.4],
  ["backLeft", 0, 3.9],
  ["backRight", 0, 3.9],
  ["left", 0.95, 3.5],
  ["right", -0.95, 3.5],
];

/** Where smaller pictures go: the wall, the middle of its free stretch, and how many fit. */
const SMALL: readonly (readonly [keyof typeof WALLS, middle: number, most: number])[] = [
  ["left", -2.3, 1],
  ["right", 2.3, 1],
  ["frontLeft", 0, 3],
  ["frontRight", 0, 3],
  ["front", -4.6, 2],
  ["front", 4.6, 2],
];
const SMALL_W = 1.35;
const SMALL_GAP = 0.42;

/** The most pictures the walls hold; any more are only in the list. */
export const ROOM_FOR = LARGE.length + 2 * SMALL.reduce((n, [, , most]) => n + most, 0);

/**
 * A place for each of `count` pictures, in order: the large ones first, then small ones
 * shared evenly between the stretches of wall left over, and a second row above them.
 * `shapeOf` gives the width over the height of a picture that is neither a page nor a
 * painted poster, so that nothing of it is cut off.
 */
export function hang(count: number, shapeOf?: (k: number) => number | undefined): Spot[] {
  const spot = (
    wall: keyof typeof WALLS,
    x: number,
    y: number,
    w: number,
    h: number,
    large: boolean,
  ): Spot => ({
    wall,
    x,
    at: onWall(WALLS[wall], x, y, 0.1),
    rotY: WALLS[wall].rotY,
    w,
    h,
    large,
  });
  const out = LARGE.slice(0, count).map(([wall, x, w], k) => {
    const shape = shapeOf?.(k) ?? PAGE;
    const h = Math.min(w / shape, TALL);
    return spot(wall, x, 3.15 + Math.max(0, h - 2.6) * 0.25, h * shape, h, true);
  });
  // The small places are all as large as a painted poster: a narrower picture has a narrower
  // frame, and a wider one a lower frame.
  const small = (wall: keyof typeof WALLS, x: number, y: number) => {
    const shape = shapeOf?.(out.length) ?? POSTER;
    const h = SMALL_W / Math.max(shape, POSTER);
    return spot(wall, x, y, h * shape, h, false);
  };
  let left = Math.min(count, ROOM_FOR) - out.length;
  for (const y of [2.35, 4.75]) {
    const share = SMALL.map(() => 0);
    for (let k = 0; left > 0 && k < 3; k++)
      SMALL.forEach(([, , most], i) => {
        if (left === 0 || k >= most) return;
        share[i] = (share[i] ?? 0) + 1;
        left--;
      });
    SMALL.forEach(([wall, mid], i) => {
      const n = share[i] ?? 0;
      for (let k = 0; k < n; k++)
        out.push(small(wall, mid + (k - (n - 1) / 2) * (SMALL_W + SMALL_GAP), y));
    });
  }
  return out;
}

// ------------------------------------------------------------------ walking about

/** Just inside the doors, on the carpet, facing the far wall. */
export const ENTRY: Walker = { x: 0, z: 2.1, heading: Math.PI };

/** The two round sofas, and how far round their middles nobody can walk. */
export const SOFAS = [
  { x: -5, z: -0.6 },
  { x: 5, z: -0.6 },
] as const;
export const SOFA_R = 1.15;

/** Whether a point is inside the walls, at least `margin` from every one of them. */
export function inside(x: number, z: number, margin: number): boolean {
  return Object.values(WALLS).every(
    (w) => (x - w.at[0]) * Math.sin(w.rotY) + (z - w.at[2]) * Math.cos(w.rotY) >= margin,
  );
}

/** Ropes keep everyone this far from the pictures. */
export const ROPE = 0.95;

/** Whether the visitor may stand here: behind the ropes, clear of the sofas and the people. */
export function mayStand(x: number, z: number, taken: readonly { x: number; z: number }[] = []) {
  if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < 0.62)) return false;
  if (SOFAS.some((s) => Math.hypot(s.x - x, s.z - z) < SOFA_R + 0.35)) return false;
  // Up to the doors, where there is no rope.
  if (z > F - 2 && Math.abs(x) < DOORS - 0.5) return z < F - 0.35;
  return inside(x, z, ROPE + 0.3);
}

/** One step, as in the city: turn, then move, sliding along whatever is in the way. */
export function step(
  w: Walker,
  forward: number,
  turn: number,
  taken: readonly { x: number; z: number }[] = [],
): Walker {
  const heading = w.heading - turn;
  const [fx, fz] = facing(heading);
  for (const [x, z] of [
    [w.x + fx * forward, w.z + fz * forward],
    [w.x + fx * forward, w.z],
    [w.x, w.z + fz * forward],
  ] as const)
    if (mayStand(x, z, taken)) return { x, z, heading };
  return { ...w, heading };
}

/** At the doors: walking on leaves the gallery. */
export const atDoors = (w: Walker) =>
  w.z > F - 1 && Math.abs(w.x) < DOORS - 0.5 && Math.cos(w.heading) > 0.5;

/** The camera behind and above the visitor, as close as the walls make it. */
export function watch(w: Walker): { eye: V3; look: V3 } {
  const [fx, fz] = facing(w.heading);
  const [rx, rz] = [-fz, fx];
  let eye: V3 = [w.x, 3, w.z];
  for (let back = 5.6; back > 0.3; back -= 0.3) {
    const side = Math.min(1, back / 4);
    eye = [w.x - fx * back + rx * side, 2.2 + back * 0.2, w.z - fz * back + rz * side];
    if (inside(eye[0], eye[2], 0.5)) break;
  }
  return { eye, look: [w.x + fx * 8 + rx * 0.7, 2.75, w.z + fz * 8 + rz * 0.7] };
}

/** A part of the frame, from 0 to 1 across and down. */
export interface Free {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * The camera straight in front of a picture, so it is a true rectangle on the screen, as
 * large as fits in the `free` part of the frame with its gold frame round it.
 */
export function before(
  s: Pick<Spot, "at" | "rotY" | "w" | "h">,
  fovDegrees: number,
  aspect: number,
  free: Free,
): { eye: V3; look: V3 } {
  // The height the camera sees at one metre's distance, and the width.
  const tall = 2 * Math.tan((fovDegrees * Math.PI) / 360);
  const wide = tall * aspect;
  const margin = 0.62;
  const d = Math.max(
    (s.w + margin) / (wide * (free.x1 - free.x0)),
    (s.h + margin) / (tall * (free.y1 - free.y0)),
    1.2,
  );
  // Move the camera so the picture's middle lands in the middle of the free part.
  const right = -(free.x0 + free.x1 - 1) * 0.5 * wide * d;
  const up = (free.y0 + free.y1 - 1) * 0.5 * tall * d;
  const [n, t] = [
    [Math.sin(s.rotY), Math.cos(s.rotY)],
    [Math.cos(s.rotY), -Math.sin(s.rotY)],
  ] as const;
  const foot: V3 = [s.at[0] + t[0] * right, s.at[1] + up, s.at[2] + t[1] * right];
  return { eye: [foot[0] + n[0] * d, foot[1], foot[2] + n[1] * d], look: foot };
}

/** A picture's corners in the room: top left and bottom right as the visitor sees it. */
export function corners(s: Pick<Spot, "at" | "rotY" | "w" | "h">): [V3, V3] {
  const [c, n] = [Math.cos(s.rotY), Math.sin(s.rotY)];
  const at = (x: number, y: number): V3 => [s.at[0] + x * c, s.at[1] + y, s.at[2] - x * n];
  return [at(-s.w / 2, s.h / 2), at(s.w / 2, -s.h / 2)];
}
