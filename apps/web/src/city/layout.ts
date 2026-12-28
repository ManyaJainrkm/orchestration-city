/**
 * Where everything stands on the plaza (PLAN 4.10, docs/plaza-design.md). Pure: the same
 * city data always gives the same layout, so it can be tested without WebGL.
 *
 * Units are metres, and the fountain is at the origin. The repo buildings ring the square
 * and line the boulevard to the concert hall. A canal curves past the square; across it,
 * on the near quay, a promenade, a road and a row of cafes face the water. The visitor
 * starts there, at eye level (D38), and sees the square across the water.
 */
import type { City, SiteCi } from "@orchestration-city/schema";
import { waysOf } from "../ways.ts";

/**
 * The opening view in metres, at eye height (D38), as in the stroll storyboard's second
 * frame: on the promenade under the trees, the canal and the bridge to the left, the cafes
 * and the quay road to the right, the square and the dome ahead across the water. The
 * lamp reflections on the canal point toward it.
 */
export const CAMERA = { position: [-12.9, 1.7, 60.1], target: [42, 10, -22], fov: 50 } as const;

export const SQUARE_RADIUS = 13;
export const RING_RADIUS = 25;
export const BOULEVARD_HALF_WIDTH = 5;
/** Centre-to-centre distance that keeps two 10 by 9 m blocks apart, with a lane between. */
export const BLOCK_SPACING = 12;

type XZ = readonly [number, number];

/** The boulevard's direction away from the square (toward +x and -z), and its normal. */
export const BOULEVARD_DIR: XZ = [Math.SQRT1_2, -Math.SQRT1_2];
const BOULEVARD_NORMAL: XZ = [Math.SQRT1_2, Math.SQRT1_2];
/** Distance from the fountain to the middle of the concert hall, along the boulevard. */
export const HALL_DISTANCE = 80;
/** The boulevard ends at the foot of the hall's steps. */
export const BOULEVARD_END = 62;

/** A point given by its distance along the boulevard and its offset across it. */
export function onBoulevard(along: number, across: number): XZ {
  return [
    along * BOULEVARD_DIR[0] + across * BOULEVARD_NORMAL[0],
    along * BOULEVARD_DIR[1] + across * BOULEVARD_NORMAL[1],
  ];
}

/** The same point read back: [along, across]. */
export function boulevardCoords(x: number, z: number): XZ {
  return [
    x * BOULEVARD_DIR[0] + z * BOULEVARD_DIR[1],
    x * BOULEVARD_NORMAL[0] + z * BOULEVARD_NORMAL[1],
  ];
}

/**
 * The canal's centre line, from beyond the bottom of the frame to beyond its right edge.
 * It passes the square on the camera's side and never meets the boulevard.
 */
export const CANAL: readonly XZ[] = [
  [-32, 72],
  [-13, 47],
  [8, 35],
  [32, 28],
  [58, 23],
  [90, 19],
  [150, 13],
];
export const CANAL_HALF_WIDTH = 4.5;
/** Where the two bridges cross: the index of the canal segment and how far along it. */
export const BRIDGES: readonly { segment: number; t: number }[] = [
  { segment: 1, t: 0.45 },
  { segment: 3, t: 0.55 },
];

/** Shortest distance from a point to the canal's centre line. */
export function distanceToCanal(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < CANAL.length; i++) {
    const [ax, az] = CANAL[i] as XZ;
    const [bx, bz] = CANAL[i + 1] as XZ;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** Whether a point is across the canal from the square: the camera's side of the water. */
export function acrossCanal(x: number, z: number): boolean {
  let best = Infinity;
  let across = false;
  for (let i = 0; i + 1 < CANAL.length; i++) {
    const [ax, az] = CANAL[i] as XZ;
    const [bx, bz] = CANAL[i + 1] as XZ;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < best) {
      best = d;
      // Which side of the segment a point is on, by the sign of a cross product.
      const side = (px: number, pz: number) => Math.sign(dx * (pz - az) - dz * (px - ax));
      across = side(x, z) !== side(0, 0);
    }
  }
  return across;
}

/** A point on the canal: segment index and fraction along it. */
export function canalPoint(segment: number, t: number): XZ {
  const [ax, az] = CANAL[segment] as XZ;
  const [bx, bz] = CANAL[segment + 1] as XZ;
  return [ax + (bx - ax) * t, az + (bz - az) * t];
}

/**
 * The near quay, on the camera's side of the water, measured from the canal's centre line:
 * a promenade by the railing, a road, a pavement, then a row of buildings facing the water.
 */
export const QUAY = {
  promenade: [CANAL_HALF_WIDTH + 0.3, CANAL_HALF_WIDTH + 6.5],
  road: [CANAL_HALF_WIDTH + 6.5, CANAL_HALF_WIDTH + 13.5],
  front: CANAL_HALF_WIDTH + 17.5,
} as const;

/** Unit direction along canal segment `i`, and the unit normal toward the near quay. */
export function canalFrame(i: number): { along: XZ; near: XZ; length: number } {
  const [ax, az] = CANAL[i] as XZ;
  const [bx, bz] = CANAL[i + 1] as XZ;
  const length = Math.hypot(bx - ax, bz - az);
  const along: XZ = [(bx - ax) / length, (bz - az) / length];
  // The normal that points away from the square.
  const n: XZ = [along[1], -along[0]];
  const away = n[0] * ax + n[1] * az > 0 ? 1 : -1;
  return { along, near: [n[0] * away, n[1] * away], length };
}

/** A point beside the canal: segment, metres along it, metres out toward the near quay. */
export function besideCanal(i: number, s: number, out: number): XZ {
  const [ax, az] = CANAL[i] as XZ;
  const { along, near } = canalFrame(i);
  return [ax + along[0] * s + near[0] * out, az + along[1] * s + near[1] * out];
}

/**
 * The row of buildings along the near quay, fronts to the water. A street leaves the quay
 * at each bridge, so the row breaks there; at bends a building that would crowd another,
 * or stand too close to the water, is left out.
 */
export function quayRow(): Filler[] {
  const out: Filler[] = [];
  for (let i = 0; i + 1 < CANAL.length; i++) {
    const { near, length } = canalFrame(i);
    for (let s = 0; s <= length; s += 3) {
      if (BRIDGES.some((br) => br.segment === i && Math.abs(br.t * length - s) < 9)) continue;
      const [x, z] = besideCanal(i, s, QUAY.front + 4.5);
      if (distanceToCanal(x, z) < QUAY.front + 4) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < BLOCK_SPACING - 1)) continue;
      out.push({ x, z, rotY: facing(-near[0], -near[1]), storeys: 5 + (out.length % 2) });
    }
  }
  return out;
}

/**
 * The open ground between the square and the canal, kept free of buildings so the camera
 * sees the fountain, the quay and the water: the arc on the camera's side, out to the canal.
 */
export function inCanalStrip(x: number, z: number): boolean {
  const angle = (Math.atan2(z, x) * 180) / Math.PI;
  return angle > 25 && angle < 128 && Math.hypot(x, z) < 42;
}

export type Weather = "sun" | "rain" | "cloud" | "fog" | "none";

export interface Lot {
  key: string;
  label: string;
  /** Evidence Mode for a repo; null for the classified building. */
  href: string | null;
  x: number;
  z: number;
  /** Turns the building's front (+z before turning) toward the square or the boulevard. */
  rotY: number;
  storeys: number;
  weather: Weather;
  classified: boolean;
  /** A repo's concert hall, the Conservatoire of smaller repos, or the bandstand of forks. */
  kind: "hall" | "conservatoire" | "bandstand";
  /** For the Conservatoire and the bandstand: the repos in it, by name. Empty for a hall. */
  rooms: string[];
}

/** CI as weather above the roof. No CI is clear sky, never a warning. */
export function weatherFor(ci: SiteCi): Weather {
  switch (ci.state) {
    case "passing":
      return "sun";
    case "failing":
      return "rain";
    case "in-progress":
      return "cloud";
    case "stale-unknown":
      return "fog";
    case "no-ci":
      return "none";
  }
}

/** 3 to 6 storeys, from the size of the code read: about one more per tenfold. */
export function storeysFor(lines: number): number {
  const tens = Math.floor(Math.log10(Math.max(lines, 1)));
  return Math.min(6, Math.max(3, tens + 1));
}

/** The turn that points a building's front (+z before turning) along a direction. */
const facing = (dx: number, dz: number) => Math.atan2(dx, dz);

interface Plot {
  x: number;
  z: number;
  rotY: number;
}

/**
 * A repo's concert hall (D38): its body, and how far its steps and marquee reach out in
 * front. Small next to the city's great hall on the boulevard, but a hall, not a block.
 */
export const VENUE = { w: 14, d: 12, porch: 2.4 } as const;

/** Taller for more code: 9 to 13.5 metres to the cornice, for 3 to 6 "storeys". */
export const venueHeight = (storeys: number) => 9 + (storeys - 3) * 1.5;

/** How far from the canal's middle the bridge streets run. */
const STREET_END = QUAY.front + 60;

/** The streets that leave the far quay at each bridge, as centre lines. */
export function bridgeStreets(): { from: XZ; to: XZ; along: XZ; across: XZ }[] {
  return BRIDGES.map((br) => {
    const { along, near, length } = canalFrame(br.segment);
    const s = br.t * length;
    return {
      from: besideCanal(br.segment, s, QUAY.road[1]),
      to: besideCanal(br.segment, s, STREET_END),
      along: near,
      across: along,
    };
  });
}

/** How far a point is from the nearest bridge street's centre line. */
export function distanceToBridgeStreet(x: number, z: number): number {
  return Math.min(
    ...bridgeStreets().map(({ from, along, across }) => {
      const u = (x - from[0]) * along[0] + (z - from[1]) * along[1];
      const v = (x - from[0]) * across[0] + (z - from[1]) * across[1];
      return u < 0 ? Math.hypot(u, v) : u > STREET_END - QUAY.road[1] ? Infinity : Math.abs(v);
    }),
  );
}

/** Repo halls are at least this far apart, centre to centre. */
export const VENUE_SPACING = 22;

/**
 * Where the repo halls stand, best seen first: spread through the city, not clustered
 * round the square. On the square's side of the water each stands in a small square of its
 * own on the street grid, its front turned toward the fountain. Across the water they line
 * the two streets that leave the bridges, facing the street, so crossing a bridge leads to
 * them. Past these eleven, more go on the grid, nearest the square first.
 */
export function repoPlots(count: number): Plot[] {
  const onGrid = (along: number, across: number): Plot => {
    const [x, z] = onBoulevard(along, across);
    return { x, z, rotY: gridFacing(x, z) };
  };
  const streets = bridgeStreets();
  const byStreet = (k: number, out: number, side: -1 | 1): Plot => {
    const st = streets[k];
    if (!st) throw new Error(`no bridge street ${String(k)}`);
    const u = out - QUAY.road[1];
    const x = st.from[0] + st.along[0] * u + st.across[0] * side * 13.5;
    const z = st.from[1] + st.along[1] * u + st.across[1] * side * 13.5;
    return { x, z, rotY: facing(-side * st.across[0], -side * st.across[1]) };
  };
  const plots: Plot[] = [
    onGrid(28, 28),
    byStreet(1, QUAY.front + 20, -1),
    onGrid(-42, 0),
    byStreet(0, QUAY.front + 38, -1),
    onGrid(56, 56),
    // Staggered along the street from the hall opposite, so neither stands in the other's way.
    byStreet(0, QUAY.front + 52, 1),
    onGrid(-70, -14),
    byStreet(1, QUAY.front + 42, 1),
    onGrid(0, -42),
    onGrid(42, -28),
    onGrid(-42, -42),
  ];
  const extra: Plot[] = [];
  for (let along = -70; along <= 130; along += 14)
    for (let across = -98; across <= 98; across += 14) extra.push(onGrid(along, across));
  extra.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  for (const p of extra) {
    if (plots.length >= count) break;
    const [along, across] = boulevardCoords(p.x, p.z);
    const clear =
      Math.hypot(p.x, p.z) > RING_RADIUS + 9 &&
      !(along > 0 && along < BOULEVARD_END + 4 && Math.abs(across) < 19) &&
      !onHall(p.x, p.z) &&
      distanceToCanal(p.x, p.z) > CANAL_HALF_WIDTH + 12 &&
      !inCanalStrip(p.x, p.z) &&
      !acrossCanal(p.x, p.z) &&
      plots.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= 28);
    if (clear) plots.push(p);
  }
  return plots.slice(0, count);
}

/** The grid turn (along the boulevard, across it, or back) that faces most nearly the fountain. */
function gridFacing(x: number, z: number): number {
  const turns = [0, 1, 2, 3].map((k) => facing(...turn(k)));
  return turns.reduce((a, r) =>
    Math.sin(r) * -x + Math.cos(r) * -z > Math.sin(a) * -x + Math.cos(a) * -z ? r : a,
  );
}

/**
 * One building per repo, then the Conservatoire and the bandstand when they have rooms,
 * then one per classified plaque, in that order (D40).
 */
export function plazaLayout(city: City): Lot[] {
  const ways = waysOf(city);
  const gathered = (kind: "conservatoire" | "bandstand", label: string, names: string[]) =>
    names.length === 0
      ? []
      : [
          {
            key: kind,
            label,
            href: kind === "conservatoire" ? ways.gallery : ways.bandstand,
            storeys: 4,
            weather: "none" as const,
            classified: false,
            kind,
            rooms: names,
          },
        ];
  const items = [
    ...city.halls.flatMap((h) =>
      h.repos.map((r) => ({
        key: `${r.owner}/${r.name}`,
        label: r.name,
        href: ways.hall(r),
        storeys: storeysFor(r.code.lines),
        weather: weatherFor(r.ci),
        classified: false,
        kind: "hall" as const,
        rooms: [],
      })),
    ),
    ...gathered(
      "conservatoire",
      "Conservatoire",
      city.conservatoire.map((n) => n.name),
    ),
    ...gathered(
      "bandstand",
      "Bandstand",
      city.bandstand.map((n) => n.name),
    ),
    ...city.classified.map((c) => ({
      key: `classified/${c.id}`,
      label: "Classified",
      href: null,
      storeys: 4,
      weather: "none" as const,
      classified: true,
      kind: "hall" as const,
      rooms: [],
    })),
  ];
  const plots = repoPlots(items.length);
  return items.map((item, i) => ({ ...item, ...(plots[i] as Plot) }));
}

/** A background building: scenery only, with no repo, sign or weather. */
export interface Filler {
  x: number;
  z: number;
  rotY: number;
  storeys: number;
}

/** Whether a point is on the hall's footprint, its steps included. */
export function onHall(x: number, z: number): boolean {
  const [along, across] = boulevardCoords(x, z);
  return Math.abs(along - HALL_DISTANCE) < 22 && Math.abs(across) < 34;
}

/**
 * Unlabelled blocks that make the plaza read as a city, on a street grid lined up with the
 * boulevard. A candidate is dropped if it would stand on the square's ring, the boulevard,
 * the hall, the canal, the open ground by the canal, the quay row on the camera's side of
 * the canal, or another block.
 */
export function fillerLayout(lots: readonly Lot[]): Filler[] {
  const out: Filler[] = [];
  const quay = quayRow();
  const near = (c: { x: number; z: number }, o: { x: number; z: number }) =>
    Math.hypot(c.x - o.x, c.z - o.z) < BLOCK_SPACING;
  // The grid covers the whole walkable city (radius 130), so every way the visitor looks
  // ends in streets, not open ground.
  for (let along = -126; along <= 130; along += 14)
    for (let across = -126; across <= 126; across += 14) {
      const [x, z] = onBoulevard(along, across);
      const clear =
        Math.hypot(x, z) > RING_RADIUS + 9 &&
        !(along > 0 && along < BOULEVARD_END + 4 && Math.abs(across) < 19) &&
        !onHall(x, z) &&
        distanceToCanal(x, z) > CANAL_HALF_WIDTH + 8 &&
        !inCanalStrip(x, z) &&
        !(acrossCanal(x, z) && distanceToCanal(x, z) < QUAY.front + 22) &&
        !quay.some((q) => near({ x, z }, q)) &&
        Math.hypot(x, z) < 130 &&
        // Each hall keeps the eight plots round it as its own small square.
        !lots.some((l) => Math.hypot(x - l.x, z - l.z) < 21 || inForecourt(l, x, z)) &&
        distanceToBridgeStreet(x, z) > 10 &&
        !out.some((o) => near({ x, z }, o));
      if (!clear) continue;
      // Fronts turn along the grid, toward whichever axis points most nearly at the square.
      out.push({ x, z, rotY: gridFacing(x, z), storeys: 4 + ((out.length * 7) % 3) });
    }
  return out;
}

/** The four grid directions: along the boulevard, across it, and their opposites. */
function turn(k: number): [number, number] {
  const [ux, uz] = BOULEVARD_DIR;
  const [nx, nz] = BOULEVARD_NORMAL;
  return (
    (
      [
        [ux, uz],
        [nx, nz],
        [-ux, -uz],
        [-nx, -nz],
      ] as [number, number][]
    )[k] ?? [ux, uz]
  );
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * How far to move each sign down so no two overlap. Signs are taken top first; a sign that
 * would cover one already placed goes just below it. Pure, so it is tested without a DOM.
 */
export function unstack(boxes: readonly Box[], gap = 2): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => (boxes[a]?.top ?? 0) - (boxes[b]?.top ?? 0));
  const placed: Box[] = [];
  const shift = boxes.map(() => 0);
  for (const i of order) {
    const b = boxes[i];
    if (!b) continue;
    let top = b.top;
    const height = b.bottom - b.top;
    for (let moved = true; moved;) {
      moved = false;
      for (const p of placed) {
        const across = b.left < p.right && p.left < b.right;
        if (across && top < p.bottom + gap && p.top < top + height + gap) {
          top = p.bottom + gap;
          moved = true;
        }
      }
    }
    shift[i] = top - b.top;
    // Fields by name: a DOMRect keeps them as getters, which a spread would drop.
    placed.push({ left: b.left, right: b.right, top, bottom: top + height });
  }
  return shift;
}

/**
 * How far to move a sign across so it stays whole inside the frame, `margin` pixels from
 * each edge. A sign near the edge of a narrow screen slides in instead of being cut off.
 */
export function keepInside(box: Box, left: number, right: number, margin = 4): number {
  if (box.left < left + margin) return left + margin - box.left;
  if (box.right > right - margin)
    return Math.max(right - margin - box.right, left + margin - box.left);
  return 0;
}

/** A building as a box on the ground: centre, turn, and its width, depth and height. */
export interface Solid {
  x: number;
  z: number;
  rotY: number;
  w: number;
  d: number;
  h: number;
}

/**
 * Whether anything solid stands between the eye and a point: the straight line between
 * them passes through one of the boxes. Used to hide the sign of a building that another
 * building covers, so signs never float over the wrong roof.
 */
export function hidden(
  eye: readonly [number, number, number],
  point: readonly [number, number, number],
  solids: readonly Solid[],
): boolean {
  return solids.some((b) => {
    // Into the box's own frame, where it is axis aligned and centred on the origin.
    const c = Math.cos(b.rotY);
    const s = Math.sin(b.rotY);
    const local = (p: readonly [number, number, number]) => {
      const dx = p[0] - b.x;
      const dz = p[2] - b.z;
      return [dx * c - dz * s, p[1], dx * s + dz * c] as const;
    };
    const a = local(eye);
    const e = local(point);
    const lo = [-b.w / 2, 0, -b.d / 2];
    const hi = [b.w / 2, b.h, b.d / 2];
    let t0 = 0;
    let t1 = 0.98;
    for (let k = 0; k < 3; k++) {
      const from = a[k] ?? 0;
      const step = (e[k] ?? 0) - from;
      const l = lo[k] ?? 0;
      const h = hi[k] ?? 0;
      if (Math.abs(step) < 1e-9) {
        if (from < l || from > h) return false;
        continue;
      }
      const ta = (l - from) / step;
      const tb = (h - from) / step;
      t0 = Math.max(t0, Math.min(ta, tb));
      t1 = Math.min(t1, Math.max(ta, tb));
      if (t0 > t1) return false;
    }
    return true;
  });
}

/**
 * Every building as a box, for walking into and for seeing past: the repo buildings (each
 * keyed, so its own sign can ignore it), the background blocks, the quay row, the hall,
 * and the fountain's basin.
 */
export function cityBlocks(lots: readonly Lot[]): (Solid & { key?: string })[] {
  const block = (b: { x: number; z: number; rotY: number; storeys: number }) => ({
    x: b.x,
    z: b.z,
    rotY: b.rotY,
    w: 10,
    d: 9,
    h: 4.2 + b.storeys * 3.2,
  });
  const [hx, hz] = onBoulevard(HALL_DISTANCE, 0);
  return [
    ...lots.map((l) => ({
      x: l.x,
      z: l.z,
      rotY: l.rotY,
      w: VENUE.w,
      d: VENUE.d,
      h: venueHeight(l.storeys),
      key: l.key,
    })),
    ...fillerLayout(lots).map(block),
    ...quayRow().map(block),
    { x: hx, z: hz, rotY: Math.atan2(-hx, -hz), w: 52, d: 22, h: 22 },
    { x: 0, z: 0, rotY: 0, w: 7.6, d: 7.6, h: 1 },
  ];
}

/** A point given in a building's own frame (front toward +z), in the world. */
export function fromLocal(b: { x: number; z: number; rotY: number }, lx: number, lz: number): XZ {
  const c = Math.cos(b.rotY);
  const n = Math.sin(b.rotY);
  return [b.x + lx * c + lz * n, b.z - lx * n + lz * c];
}

/** A world point in a building's own frame. */
export function toLocal(b: { x: number; z: number; rotY: number }, x: number, z: number): XZ {
  const c = Math.cos(b.rotY);
  const n = Math.sin(b.rotY);
  const dx = x - b.x;
  const dz = z - b.z;
  return [dx * c - dz * n, dx * n + dz * c];
}

/** Where a hall's name hangs: on its marquee over the doors, at about eye level. */
export const MARQUEE = { y: 4.45, out: 3.2 } as const;

/** Whether a point is in a hall's open doorway, between the gates, where walking enters. */
export function inDoorway(lot: { x: number; z: number; rotY: number }, x: number, z: number) {
  const [lx, lz] = toLocal(lot, x, z);
  return Math.abs(lx) < 1.3 && lz > VENUE.d / 2 - 0.5 && lz < VENUE.d / 2 + 0.9;
}

/** The open approach in front of a hall, kept clear so its whole front can be seen. */
export function inForecourt(lot: { x: number; z: number; rotY: number }, x: number, z: number) {
  const [lx, lz] = toLocal(lot, x, z);
  return lz > 0 && lz < 36 && Math.abs(lx) < 15;
}
