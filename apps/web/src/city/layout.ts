/**
 * Where everything stands on the plaza (PLAN 4.10). Pure: the same city data always gives
 * the same layout, so it can be tested without WebGL.
 *
 * Units are metres. The fountain is at the origin. The boulevard runs from the square
 * toward -z, to the concert hall. The canal runs across the front edge, toward +z, where
 * the camera stands.
 */
import type { City, SiteCi } from "@orchestration-city/schema";
import { evidenceHref } from "../lib.ts";

export const SQUARE_RADIUS = 11;
export const RING_RADIUS = 21;
export const BOULEVARD_HALF_WIDTH = 5;
export const HALL_Z = -46;
export const CANAL_Z = 27;

export type Weather = "sun" | "rain" | "cloud" | "fog" | "none";

export interface Lot {
  key: string;
  label: string;
  /** Evidence Mode for a repo; null for the classified building. */
  href: string | null;
  x: number;
  z: number;
  /** Turns the building's front (+z before turning) toward the fountain. */
  rotY: number;
  storeys: number;
  weather: Weather;
  classified: boolean;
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

/** Each side of the square spans these angles, in degrees from the x axis (-z is back). */
const ARC_BACK = -62;
const ARC_FRONT = 18;

/**
 * One building per repo, then one per classified plaque, ringing the square. Buildings
 * alternate right and left of the boulevard, back to front. The gap toward the hall stays
 * open, and nothing stands between the camera and the square.
 */
export function plazaLayout(city: City): Lot[] {
  const items = [
    ...city.halls.flatMap((h) =>
      h.repos.map((r) => ({
        key: `${r.owner}/${r.name}`,
        label: r.name,
        href: evidenceHref(r),
        storeys: storeysFor(r.code.lines),
        weather: weatherFor(r.ci),
        classified: false,
      })),
    ),
    ...city.classified.map((c) => ({
      key: `classified/${c.id}`,
      label: "Classified",
      href: null,
      storeys: 4,
      weather: "none" as const,
      classified: true,
    })),
  ];
  const perSide = Math.ceil(items.length / 2);
  return items.map((item, i) => {
    const right = i % 2 === 0;
    const slot = Math.floor(i / 2);
    const t = perSide === 1 ? 0.5 : slot / (perSide - 1);
    const a = ((ARC_BACK + (ARC_FRONT - ARC_BACK) * t) * Math.PI) / 180;
    const x = (right ? 1 : -1) * RING_RADIUS * Math.cos(a);
    const z = RING_RADIUS * Math.sin(a);
    return { ...item, x, z, rotY: Math.atan2(-x, -z) };
  });
}

/** A background building: scenery only, with no repo, sign or weather. */
export interface Filler {
  x: number;
  z: number;
  rotY: number;
  storeys: number;
}

/** Fronts turn to face along an axis: toward the boulevard or toward the square. */
const FACE = { minusX: -Math.PI / 2, plusX: Math.PI / 2, plusZ: 0, minusZ: Math.PI };
/** Centre-to-centre distance that keeps two 10 by 9 m blocks apart, with a lane between. */
export const BLOCK_SPACING = 12;

/**
 * Unlabelled blocks that make the plaza read as a city: one row each side of the boulevard,
 * then a street grid around the square. A candidate is dropped if it would stand on the
 * square's ring of repo buildings, the boulevard, the hall, the canal or another block.
 */
export function fillerLayout(lots: readonly Lot[]): Filler[] {
  const candidates: { x: number; z: number; rotY: number }[] = [];
  for (const z of [-30, -41])
    for (const x of [-13.5, 13.5])
      candidates.push({ x, z, rotY: x > 0 ? FACE.minusX : FACE.plusX });
  for (const z of [-60, -46, -32, -18, -4, 10])
    for (const x of [-60, -46, -32, -18, 18, 32, 46, 60])
      candidates.push({
        x,
        z,
        rotY: Math.abs(x) >= Math.abs(z) ? (x > 0 ? FACE.minusX : FACE.plusX) : FACE.plusZ,
      });

  const out: Filler[] = [];
  for (const c of candidates) {
    const near = (o: { x: number; z: number }) => Math.hypot(c.x - o.x, c.z - o.z) < BLOCK_SPACING;
    const clear =
      Math.hypot(c.x, c.z) > RING_RADIUS + 9 &&
      Math.abs(c.x) >= BOULEVARD_HALF_WIDTH + 8 &&
      !(Math.abs(c.x) < 30 && c.z < HALL_Z + 4) &&
      c.z <= CANAL_Z - 10 &&
      !lots.some(near) &&
      !out.some(near);
    if (clear) out.push({ ...c, storeys: 4 + ((out.length * 7) % 3) });
  }
  return out;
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
