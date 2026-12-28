/**
 * The corner map: a small pixel map that turns with the visitor, as in most third-person
 * games. They stand in the middle facing up; the canal, the bridges, the square, the other
 * buildings and the halls lie round them as they really do.
 */
import {
  BOULEVARD_DIR,
  BRIDGES,
  CANAL,
  CANAL_HALF_WIDTH,
  canalFrame,
  canalPoint,
  fromLocal,
  type Lot,
  RING_RADIUS,
  type Solid,
  VENUE,
} from "./layout.ts";
import { facing, type Walker } from "./walk.ts";
import { gatesOf } from "./wayfinding.ts";

/** The corner map's size in its own pixels, and how many metres one pixel covers. */
export const MAP_SIZE = 80;
export const METRES_PER_PIXEL = 1.5;

/** The city plan's size in its own pixels. */
export const PLAN_SIZE = 150;
/** The plan is drawn with the boulevard pointing up, toward the great hall. */
const PLAN_HEADING = Math.atan2(BOULEVARD_DIR[0], BOULEVARD_DIR[1]);

/** What a map shows: the ground round `at`, with `at.heading` pointing up. */
export interface MapView {
  at: Walker;
  /** Width and height in map pixels. */
  size: number;
  /** Metres per map pixel. */
  metres: number;
}

/** The corner map: round the visitor, turning with them. */
export const cornerView = (w: Walker): MapView => ({
  at: w,
  size: MAP_SIZE,
  metres: METRES_PER_PIXEL,
});

/** The city plan: every hall on one page, the boulevard pointing up, never turning. */
export function planView(lots: readonly Lot[]): MapView {
  const xs = lots.map((l) => l.x).concat(0);
  const zs = lots.map((l) => l.z).concat(0);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const reach = Math.max(...lots.map((l) => Math.hypot(l.x - x, l.z - z)), 40) + 18;
  return { at: { x, z, heading: PLAN_HEADING }, size: PLAN_SIZE, metres: (reach * 2) / PLAN_SIZE };
}

/**
 * The 2D transform from the ground (x, z) to the map: `at` in the middle, the way it faces
 * pointing up, its right to the right. As canvas setTransform's a to f.
 */
export function mapTransform(view: MapView): [number, number, number, number, number, number] {
  const { at, size, metres } = view;
  const [fx, fz] = facing(at.heading);
  // Right on the map is the visitor's right (-fz, fx); up on the map (-v) is ahead (fx, fz).
  const a = -fz / metres;
  const c = fx / metres;
  const b = -fx / metres;
  const d = -fz / metres;
  const mid = size / 2;
  return [a, b, c, d, mid - (a * at.x + c * at.z), mid - (b * at.x + d * at.z)];
}

/** Where a point on the ground lands on the map, in map pixels. */
export function onMap(view: MapView, x: number, z: number): [number, number] {
  const [a, b, c, d, e, f] = mapTransform(view);
  return [a * x + c * z + e, b * x + d * z + f];
}

/**
 * For a point beyond the map's edge, where on the border to mark the way to it: on the line
 * from the middle toward it, just inside the frame. Null when it is on the map.
 */
export function edgePip(view: MapView, x: number, z: number): [number, number] | null {
  const [u, v] = onMap(view, x, z);
  const inset = 4;
  const lo = inset;
  const hi = view.size - inset;
  if (u >= lo && u <= hi && v >= lo && v <= hi) return null;
  const m = view.size / 2;
  const du = u - m;
  const dv = v - m;
  const k = (m - inset) / Math.max(Math.abs(du), Math.abs(dv));
  return [m + du * k, m + dv * k];
}

const INK = {
  ground: "#4a3d70",
  square: "#7a6a9e",
  water: "#4a8fd0",
  bridge: "#d8c7a8",
  block: "#1f1a2e",
  picked: "#fff1b8",
  cone: "rgb(255 241 184 / 22%)",
  hall: "#ffc45a",
  classified: "#b8c4d6",
  conservatoire: "#d0704e",
  bandstand: "#6fbf73",
  gates: "#a8324a",
  friend: "#f2a6c4",
  visitor: "#fff1b8",
  edge: "#1f1a2e",
} as const;

/** A box on the ground, as a closed path in world units. */
function box(
  ctx: CanvasRenderingContext2D,
  s: { x: number; z: number; rotY: number },
  w: number,
  d: number,
) {
  const corners = [
    fromLocal(s, -w / 2, -d / 2),
    fromLocal(s, w / 2, -d / 2),
    fromLocal(s, w / 2, d / 2),
    fromLocal(s, -w / 2, d / 2),
  ];
  ctx.beginPath();
  corners.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
  ctx.closePath();
}

/**
 * Draws a map: the ground in `view`, the visitor `you` on it. `blocks` are every building
 * that is not a hall; `picked` is the key of a hall to light up, the one pointed at in a
 * list; `friends` are people the visitor may want to find. The corner map marks halls beyond
 * its edge on the border.
 */
export function drawMap(
  ctx: CanvasRenderingContext2D,
  view: MapView,
  you: Walker,
  lots: readonly Lot[],
  blocks: readonly Solid[],
  picked: string | null = null,
  friends: readonly { x: number; z: number }[] = [],
) {
  const corner = view.size === MAP_SIZE;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = INK.ground;
  ctx.fillRect(0, 0, view.size, view.size);

  ctx.setTransform(...mapTransform(view));
  // The square round the fountain.
  ctx.fillStyle = INK.square;
  ctx.beginPath();
  ctx.arc(0, 0, RING_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // The canal, then the bridges over it.
  ctx.strokeStyle = INK.water;
  ctx.lineWidth = CANAL_HALF_WIDTH * 2;
  ctx.lineJoin = "round";
  ctx.beginPath();
  CANAL.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
  ctx.stroke();
  ctx.fillStyle = INK.bridge;
  for (const br of BRIDGES) {
    const [x, z] = canalPoint(br.segment, br.t);
    const { near } = canalFrame(br.segment);
    box(ctx, { x, z, rotY: Math.atan2(near[0], near[1]) }, 6, (CANAL_HALF_WIDTH + 5.8) * 2);
    ctx.fill();
  }

  // The other buildings, dark; the halls gold, their gates red.
  ctx.fillStyle = INK.block;
  for (const s of blocks) {
    box(ctx, s, s.w, s.d);
    ctx.fill();
  }
  for (const lot of lots) {
    ctx.fillStyle = lot.key === picked ? INK.picked : inkOf(lot);
    box(ctx, lot, VENUE.w, VENUE.d);
    ctx.fill();
    if (lot.key === picked) {
      ctx.strokeStyle = INK.gates;
      ctx.lineWidth = 2 * view.metres;
      box(ctx, lot, VENUE.w + 6, VENUE.d + 6);
      ctx.stroke();
    }
    ctx.fillStyle = INK.gates;
    const [gx, gz] = gatesOf(lot);
    ctx.fillRect(gx - 2, gz - 2, 4, 4);
  }

  // Halls beyond the edge: a pip on the border, pointing the way to each.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const lot of corner ? lots : []) {
    const [gx, gz] = gatesOf(lot);
    const pip = edgePip(view, gx, gz);
    if (!pip) continue;
    const big = lot.key === picked;
    const r = big ? 3 : 2;
    ctx.fillStyle = INK.edge;
    ctx.fillRect(Math.round(pip[0]) - r - 1, Math.round(pip[1]) - r - 1, r * 2 + 2, r * 2 + 2);
    ctx.fillStyle = big ? INK.gates : inkOf(lot);
    ctx.fillRect(Math.round(pip[0]) - r, Math.round(pip[1]) - r, r * 2, r * 2);
  }

  for (const f of friends) {
    const at = onMap(view, f.x, f.z);
    const [u, v] = (corner ? edgePip(view, f.x, f.z) : null) ?? at;
    ctx.fillStyle = INK.edge;
    ctx.fillRect(Math.round(u) - 3, Math.round(v) - 3, 6, 6);
    ctx.fillStyle = INK.friend;
    ctx.fillRect(Math.round(u) - 2, Math.round(v) - 2, 4, 4);
  }

  // The visitor: a soft cone for what they see, and an arrow pointing the way they face.
  const [ux, uy] = onMap(view, you.x, you.z);
  const [fx, fz] = facing(you.heading);
  const [ax, ay] = onMap(view, you.x + fx, you.z + fz);
  const turn = Math.atan2(ax - ux, uy - ay);
  ctx.setTransform(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), ux, uy);
  ctx.fillStyle = INK.cone;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, corner ? 24 : 12, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = INK.visitor;
  ctx.strokeStyle = INK.edge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(4, 4);
  ctx.lineTo(0, 2);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** A lot's colour on the maps: halls gold, the Conservatoire brick, the bandstand green. */
function inkOf(lot: Lot): string {
  if (lot.classified) return INK.classified;
  return lot.kind === "hall" ? INK.hall : INK[lot.kind];
}
