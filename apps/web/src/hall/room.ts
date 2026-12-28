/**
 * The concert hall's plan, in metres: x across, y up, z from the stage (negative) to the
 * doors (positive). Its sizes, who sits where, where the visitor may walk and where the
 * camera goes. Pure, so it is tested without a browser.
 *
 * The room is close and tall rather than vast, as in the owner's hall reference: from the
 * aisle, the stage fills most of the view and a musician is a real figure, not a speck.
 */
import type { Walker } from "../city/walk.ts";
import { facing } from "../city/walk.ts";
import type { Instrument } from "@orchestration-city/schema";
import type { Section } from "./sections.ts";

type V3 = [number, number, number];

export const ROOM = {
  /** Half the auditorium's width, and where its back wall stands. */
  half: 9.2,
  back: 17,
  /** Where the side balconies' floor is, and how far out they reach. */
  balcony: 4.9,
  balconyDepth: 1.5,
  /** Where the vault starts, and its height over that. */
  spring: 9,
  vault: 4.4,
} as const;

export const STAGE = {
  /** The boards' height, their front edge, and the back wall with the windows. */
  h: 1.1,
  front: 1.3,
  back: -8.6,
  /** The opening: half its width, where the arch starts, and its rise. */
  half: 6.4,
  spring: 5,
  rise: 2.7,
} as const;

/** Where the conductor stands: on a box, his back to the audience. */
export const PODIUM = { x: 0, z: -0.9, h: 0.32 } as const;

/** Steps up to the stage at both sides, from the floor to the apron. */
export const STEPS = { from: 6.6, to: 8, bottom: 3.1, top: 1.2 } as const;

/** The rows of seats, in two blocks with an aisle between them and one along each wall. */
export const SEATS = {
  first: 4.2,
  gap: 1.14,
  rows: 8,
  aisle: 1.55,
  pitch: 0.82,
  perRow: 6,
} as const;

export interface HouseSeat {
  x: number;
  z: number;
  row: number;
  /** Counted from the aisle: 0, 1, ... on the right, -1, -2, ... on the left. */
  k: number;
}

/** Every seat's place; the first row is nearest the stage. */
export function seatPlan(): HouseSeat[] {
  const out = [];
  for (let row = 0; row < SEATS.rows; row++)
    for (let k = 0; k < SEATS.perRow; k++)
      for (const s of [-1, 1])
        out.push({
          x: s * (SEATS.aisle + SEATS.pitch * (k + 0.5)),
          z: SEATS.first + row * SEATS.gap,
          row,
          k: s < 0 ? -k - 1 : k,
        });
  return out;
}

/** A number of its own for each seat, 0 to 1: who sits there, and how they turn. */
export const chanceOf = ({ row, k }: Pick<HouseSeat, "row" | "k">): number =>
  Math.abs(Math.sin((row * 31 + k * 17 + 101) * 12.9898) * 43758.5453) % 1;

/**
 * Whether someone already sits there. About three seats in five are taken, the front rows
 * fullest; every other row keeps its two seats on the aisle free for the visitor.
 */
export const isTaken = (seat: Pick<HouseSeat, "row" | "k">): boolean =>
  !(seat.row % 2 === 1 && (seat.k === 0 || seat.k === -1)) &&
  chanceOf(seat) < 0.72 - seat.row * 0.035;

/** A free seat that can be reached without climbing over anyone, and where one steps out. */
export interface FreeSeat extends HouseSeat {
  out: { x: number; z: number };
}

export function freeSeats(): FreeSeat[] {
  const edge = SEATS.perRow - 1;
  const free: FreeSeat[] = [];
  for (const seat of seatPlan()) {
    if (isTaken(seat)) continue;
    const { x, z, k, row } = seat;
    const side = Math.sign(x);
    if (k === 0 || k === -1) free.push({ ...seat, out: { x: side * 1, z } });
    else if (k === edge || k === -edge - 1)
      free.push({
        ...seat,
        out: { x: side * (SEATS.aisle + SEATS.pitch * SEATS.perRow + 0.5), z },
      });
    else if (row === 0) free.push({ ...seat, out: { x, z: SEATS.first - 0.85 } });
  }
  return free;
}

/** The free seat that is the fewest steps away. */
export function nearestSeat(w: { x: number; z: number }): FreeSeat | undefined {
  const far = (s: FreeSeat) => Math.hypot(s.out.x - w.x, s.out.z - w.z);
  return freeSeats().sort((a, b) => far(a) - far(b))[0];
}

/** Whether one can walk straight from one place to another. */
export function clearWay(
  from: { x: number; z: number },
  to: { x: number; z: number },
  taken: readonly { x: number; z: number }[] = [],
): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.2);
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 1 : i / steps;
    if (!mayStand(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, taken)) return false;
  }
  return true;
}

/**
 * The camera behind a seated visitor, out over the aisle they came from, so that no head is in
 * the way of them or the stage. `turn` is how far they look round, in radians to the left.
 */
export function fromSeat(seat: FreeSeat, turn = 0): { eye: V3; look: V3 } {
  const ahead = Math.atan2(-seat.x * 0.55, STAGE.back / 2 - seat.z) + turn;
  const [fx, fz] = facing(ahead);
  const aside = Math.sign(seat.out.x - seat.x) * 0.95;
  const x = seat.x - fx * 3.1 + aside;
  const eye: V3 = [
    Math.max(0.6 - ROOM.half, Math.min(ROOM.half - 0.6, x)),
    2.5,
    Math.min(ROOM.back - 0.7, seat.z - fz * 3.1),
  ];
  return { eye, look: [seat.x + fx * 9 + aside * 0.6, 2.05, seat.z + fz * 9] };
}

// ------------------------------------------------------------------ the orchestra

/**
 * The rows the players sit in: half ovals round the podium, wider than deep, as in the
 * reference, so every player is seen from the seats. `rx` is how far a row reaches to the
 * sides, `rz` how far back, `h` its riser's height.
 */
export const ROWS = [
  { rx: 3.5, rz: 2.1, h: 0 },
  { rx: 4.5, rz: 3.6, h: 0.3 },
  { rx: 5.3, rz: 5.1, h: 0.6 },
] as const;

/** A harp needs more room than a chair does. */
const roomFor = (i: Instrument) => (i === "harp" ? 1.8 : 1);

/** Kept clear straight behind the conductor, in radians, so nobody is hidden. */
const GAP = 0.2;

/** How far round the podium the players reach, in radians either side of straight back. */
const SPREAD = 1.32;

export interface Seat {
  section: number;
  instrument: Instrument;
  at: V3;
  /** Half toward the conductor, half toward the audience, so faces show. */
  heading: number;
  row: number;
}

/**
 * Seats every section in its own wedge of the half circle, left to right, wide enough for
 * its musicians. Each wedge fills from the front row back, evenly across the wedge, the
 * way an orchestra sits; harps fill from the back row, where they hide nobody.
 */
export function seating(sections: readonly Pick<Section, "instrument" | "musicians">[]): Seat[] {
  const total = sections.reduce((n, s) => n + s.musicians * roomFor(s.instrument), 0);
  if (total === 0) return [];
  // A small orchestra keeps to the front rows, near the seats, and sits together.
  const rows = ROWS.slice(0, total > 14 ? 3 : total > 4 ? 2 : 1);
  const reach = rows.reduce((n, row) => n + row.rx - 1, 0);
  const out: Seat[] = [];
  // A small orchestra sits together in the middle rather than spread along the whole arc.
  const spread = Math.min(SPREAD, 0.6 + total * 0.07);
  let from = -spread;
  sections.forEach((s, section) => {
    const wedge = (2 * spread * s.musicians * roomFor(s.instrument)) / total;
    // Players per row by its length, less the front row's tight ends.
    let left = s.musicians;
    const behind = s.instrument === "harp";
    (behind ? [...rows].reverse() : rows).forEach((row, k, order) => {
      const i = rows.indexOf(row);
      const last = k === order.length - 1;
      const part = (s.musicians * (row.rx - 1)) / reach;
      const share = last ? left : behind ? Math.ceil(part) : Math.round(part);
      const n = Math.min(left, share);
      left -= n;
      for (let k = 0; k < n; k++) {
        const even = from + (wedge * (k + 0.5)) / n;
        const a = Math.sign(even || 1) * (GAP + Math.abs(even) * (1 - GAP / spread));
        const x = PODIUM.x + row.rx * Math.sin(a);
        const z = PODIUM.z - row.rz * Math.cos(a);
        out.push({
          section,
          instrument: s.instrument,
          at: [x, STAGE.h + row.h, z],
          heading: outward(x, z),
          row: i,
        });
      }
    });
    from += wedge;
  });
  return out;
}

/** Between facing the conductor and facing the seats (which is heading 0). */
const outward = (x: number, z: number) => Math.atan2(PODIUM.x - x, PODIUM.z - z) * 0.6;

/**
 * The bass at the front right and the harp at the front left, just inside the curtains: they
 * play the piece's chords, not code, so they sit apart from the sections.
 */
export const CONTINUO: readonly Omit<Seat, "section">[] = [
  { instrument: "bass", at: [4.35, STAGE.h, -0.4], heading: -0.5, row: 0 },
  // Turned across the stage, so the harp is seen from its side.
  { instrument: "harp", at: [-4.25, STAGE.h, -0.35], heading: 1.15, row: 0 },
];

/** Where the three who play the beat stand: on a step of their own at the back right. */
export const BEAT_STAND = { x: 3.9, z: -7.1, h: 0.75, apart: 0.95, heading: -0.35 } as const;

/** The middle of a section, for its sign and the camera. */
export function centreOf(seats: readonly Seat[], section: number): V3 {
  const own = seats.filter((s) => s.section === section);
  const n = Math.max(1, own.length);
  const sum = own.reduce<V3>(
    (a, s) => [a[0] + s.at[0] / n, a[1] + s.at[1] / n, a[2] + s.at[2] / n],
    [0, 0, 0],
  );
  return own.length ? sum : [0, STAGE.h, -4];
}

// ------------------------------------------------------------------ walking about

/** The visitor comes in by the doors at the back and stands in the aisle. */
export const ENTRY: Walker = { x: 0, z: 8.6, heading: Math.PI };

/** The height of the floor: the parquet, the steps, or the stage. */
export function floorAt(x: number, z: number): number {
  if (z <= STEPS.top) return STAGE.h;
  const onSteps = Math.abs(x) > STEPS.from && Math.abs(x) < STEPS.to && z < STEPS.bottom;
  return onSteps ? (STAGE.h * (STEPS.bottom - z)) / (STEPS.bottom - STEPS.top) : 0;
}

const MARGIN = 0.35;

/** Whether the visitor may stand here: in the aisles, before the stage, or up on it. */
export function mayStand(x: number, z: number, taken: readonly { x: number; z: number }[] = []) {
  const ax = Math.abs(x);
  if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < 0.62)) return false;
  if (z > STEPS.top) {
    if (ax > ROOM.half - 1.15 || z > ROOM.back - MARGIN) return false;
    // The stage's front is a wall, but for the steps at both sides.
    if (z < STAGE.front + 0.45 + MARGIN && !(ax > STEPS.from + 0.2 && ax < STEPS.to - 0.2))
      return false;
    if (z < STEPS.bottom + 0.1 && ax > STEPS.from - MARGIN && ax < STEPS.from + 0.2) return false;
    const inRows = z > SEATS.first - 0.75 && z < SEATS.first + (SEATS.rows - 1) * SEATS.gap + 0.75;
    const inBlock =
      ax > SEATS.aisle - MARGIN && ax < SEATS.aisle + SEATS.pitch * SEATS.perRow + MARGIN;
    return !(inRows && inBlock);
  }
  // On the apron, or through the arch onto the stage itself.
  if (z > 0.4) return ax < STEPS.to - 0.2;
  return ax < STAGE.half - 0.6 && z > STAGE.back + 0.7;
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

/** At the doors at the back of the aisle: walking on leaves the hall. */
export const atDoors = (w: Walker) =>
  w.z > ROOM.back - 0.9 && Math.abs(w.x) < 1.6 && Math.cos(w.heading) > 0.5;

/**
 * The camera behind and above the visitor, kept inside the room. Further back in the hall
 * it looks a little up, so the arch and the name over it are in the first view.
 */
export function watch(w: Walker): { eye: V3; look: V3 } {
  const [fx, fz] = facing(w.heading);
  const g = floorAt(w.x, w.z);
  const back = 5.8;
  const wall = w.z < STAGE.front && Math.abs(w.x) < STAGE.half ? STAGE.half - 0.7 : ROOM.half - 1;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  // Over the right shoulder: the visitor stands left of the middle, the stage in clear view.
  const [rx, rz] = [-fz, fx];
  const eye: V3 = [
    clamp(w.x - fx * back + rx * 1.05, -wall, wall),
    g + 3.3,
    clamp(w.z - fz * back + rz * 1.05, STAGE.back + 0.8, ROOM.back - 0.7),
  ];
  return { eye, look: [w.x + fx * 8 + rx * 0.6, g + 2.9, w.z + fz * 8 + rz * 0.6] };
}

/** Whether a camera sees a section past the conductor, with room on both sides. */
export function conductorClear(eye: V3, centre: V3): boolean {
  const [dx, dz] = [centre[0] - eye[0], centre[2] - eye[2]];
  const t = ((PODIUM.x - eye[0]) * dx + (PODIUM.z - eye[2]) * dz) / (dx * dx + dz * dz);
  const u = Math.min(1, Math.max(0, t));
  return Math.hypot(PODIUM.x - eye[0] - dx * u, PODIUM.z - eye[2] - dz * u) > 1.5;
}

/**
 * The camera for one section: in front of its players, from the conductor's side. `aside`
 * moves the players that many metres to the left of the frame, clear of a panel at the side,
 * and `lift` moves them up, clear of one at the bottom. When the
 * conductor would stand in the way, the camera swings round until the view is clear.
 */
export function closeUp(centre: V3, aside = 0, lift = 0): { eye: V3; look: V3 } {
  const [x, y, z] = centre;
  const toward = [PODIUM.x - x * 0.35 - x, 3.4 - z] as const;
  const len = Math.hypot(...toward) || 1;
  const straight = Math.atan2(toward[0] / len, toward[1] / len);
  const view = (angle: number) => {
    const [tx, tz] = [Math.sin(angle), Math.cos(angle)];
    // To the right as the camera sees it, which looks back along `toward`.
    const [rx, rz] = [tz * aside, -tx * aside];
    const eye: V3 = [x + tx * 5.2 + rx, y + 2, z + tz * 5.2 + rz];
    const look: V3 = [x + rx, y + 1 - lift, z + rz];
    return { eye, look };
  };
  for (let k = 0; k < 24; k++) {
    const v = view(straight + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1);
    if (conductorClear(v.eye, centre)) return v;
  }
  return view(straight);
}
