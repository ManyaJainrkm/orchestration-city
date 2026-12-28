/**
 * Walking the city (D38): where the visitor may stand, how a step moves them, and where
 * the camera follows from. Pure, so the rules are tested without WebGL.
 *
 * The visitor walks on the ground and over the bridges, never into the water or through a
 * building. A step that would end somewhere forbidden slides along the obstacle instead,
 * as in most 3D games, so walking into a wall at an angle keeps you moving.
 */
import {
  BRIDGES,
  CAMERA,
  CANAL_HALF_WIDTH,
  canalFrame,
  canalPoint,
  distanceToCanal,
  hidden,
  type Solid,
} from "./layout.ts";

export interface Walker {
  x: number;
  z: number;
  /** The way they face, as a turn about the vertical: 0 faces +z. */
  heading: number;
}

/** The unit direction a heading faces, on the ground. */
export const facing = (heading: number): [number, number] => [Math.sin(heading), Math.cos(heading)];

/** Where the walk begins: the opening view's spot on the promenade, facing its way. */
export const START: Walker = {
  x: CAMERA.position[0],
  z: CAMERA.position[2],
  heading: Math.atan2(CAMERA.target[0] - CAMERA.position[0], CAMERA.target[2] - CAMERA.position[2]),
};

/** Half the length of a bridge's deck over the water, and the length of each ramp. */
const DECK = CANAL_HALF_WIDTH + 1.5;
const RAMP = 4.3;
const DECK_TOP = 2.35;

/** A point in a bridge's own frame: across the water (u) and along it (v). */
function onBridge(x: number, z: number): { u: number; v: number } | null {
  for (const br of BRIDGES) {
    const [cx, cz] = canalPoint(br.segment, br.t);
    const { along, near } = canalFrame(br.segment);
    const u = (x - cx) * near[0] + (z - cz) * near[1];
    const v = (x - cx) * along[0] + (z - cz) * along[1];
    if (Math.abs(u) < DECK + RAMP && Math.abs(v) < 3.6) return { u, v };
  }
  return null;
}

/** Whether a point is on a quay or between a bridge's parapets, and not over the water. */
export function dry(x: number, z: number): boolean {
  const b = onBridge(x, z);
  return b ? Math.abs(b.v) <= 3 : distanceToCanal(x, z) > CANAL_HALF_WIDTH + 0.1;
}

/** The height of the walking surface: the deck over the water, sloping down the ramps. */
export function groundAt(x: number, z: number): number {
  const b = onBridge(x, z);
  if (!b || Math.abs(b.v) > 3) return 0;
  const u = Math.abs(b.u);
  return u <= DECK ? DECK_TOP : DECK_TOP * Math.max(0, (DECK + RAMP - u) / RAMP);
}

/** Whether the visitor may stand here: on land or a bridge deck, clear of every building. */
export function canStand(x: number, z: number, solids: readonly Solid[], margin = 0.35): boolean {
  if (Math.hypot(x, z) > 150) return false;
  const b = onBridge(x, z);
  // Between a bridge's parapets, or nowhere near one.
  if (b && Math.abs(b.v) > 3) return false;
  if (!b && distanceToCanal(x, z) < CANAL_HALF_WIDTH + 0.7) return false;
  return !solids.some((s) => {
    const c = Math.cos(s.rotY);
    const n = Math.sin(s.rotY);
    const dx = x - s.x;
    const dz = z - s.z;
    return (
      Math.abs(dx * c - dz * n) < s.w / 2 + margin && Math.abs(dx * n + dz * c) < s.d / 2 + margin
    );
  });
}

/**
 * One step: turn by `turn` radians (positive to the right), then move `forward` metres
 * (negative backs up). Blocked, the step slides along whichever axis is still free.
 */
export function move(
  w: Walker,
  forward: number,
  turn: number,
  solids: readonly Solid[],
  margin = 0.35,
): Walker {
  const heading = w.heading - turn;
  const [fx, fz] = facing(heading);
  const dx = fx * forward;
  const dz = fz * forward;
  for (const [x, z] of [
    [w.x + dx, w.z + dz],
    [w.x + dx, w.z],
    [w.x, w.z + dz],
  ] as const)
    if (canStand(x, z, solids, margin)) return { x, z, heading };
  return { ...w, heading };
}

type V3 = [number, number, number];

/** How far the view tilts from its usual line, in radians: up to the sky, down to the street. */
export const PITCH = { up: 0.95, down: -0.4 };

/**
 * The view tilted up or down by pitch radians, turning about the eye, so the visitor can
 * look up at the sunset or down at the street. The look point keeps its distance.
 */
export function tilt(view: { eye: V3; look: V3 }, pitch: number): { eye: V3; look: V3 } {
  const [ex, ey, ez] = view.eye;
  const dx = view.look[0] - ex;
  const dy = view.look[1] - ey;
  const dz = view.look[2] - ez;
  const flat = Math.hypot(dx, dz);
  if (pitch === 0 || flat === 0) return view;
  const reach = Math.hypot(flat, dy);
  const angle = Math.atan2(dy, flat) + pitch;
  const along = (Math.cos(angle) * reach) / flat;
  return {
    eye: view.eye,
    look: [ex + dx * along, ey + Math.sin(angle) * reach, ez + dz * along],
  };
}

/** How far behind the visitor the camera trails, when nothing is in the way. */
export const CAMERA_BACK = 6.5;

/**
 * The camera over the visitor's shoulder: a few metres behind and above, looking past
 * them up the street. If a building stands between, it comes in closer; a thin trunk or
 * post does not count, since the camera sees round it.
 */
export function follow(w: Walker, solids: readonly Solid[], farther = 0): { eye: V3; look: V3 } {
  const walls = solids.filter((s) => s.w > 2);
  const [fx, fz] = facing(w.heading);
  const g = groundAt(w.x, w.z);
  const head: V3 = [w.x, g + 1.6, w.z];
  let eye: V3 = head;
  for (const back of [CAMERA_BACK + farther, 5, 3.6, 2.2]) {
    eye = [w.x - fx * back, g + 2.9 + farther * 0.25, w.z - fz * back];
    if (!hidden(head, eye, walls)) break;
  }
  // Looking almost level up the street: the visitor whole in the lower middle of the view,
  // and a hall's whole front still in it from its square.
  return { eye, look: [w.x + fx * 8, g + 2.4, w.z + fz * 8] };
}
