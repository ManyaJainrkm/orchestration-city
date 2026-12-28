/**
 * How the city remembers La Diva between her visits (docs/la-diva.md): a poster by each hall
 * she has been to, her past season on the theatre columns, the city's notice about the last
 * incident on the quay, and one small sign by the fountain. All of it follows the incident
 * record; where nothing has happened there is only the notice, saying so. Pure.
 */
import type { Incident } from "@orchestration-city/schema";
import type { Board } from "../lettering.ts";
import { acrossCanal, fromLocal, type Lot, type Solid, VENUE } from "../layout.ts";
import { noticeBoard, seasonBoard, warningBoard, wasHereBoard } from "./boards.ts";
import { CASE } from "./memorial.ts";
import { MEMORIAL, MEMORIAL_RADIUS } from "./stage.ts";

/** A board in a frame on its own legs, or pasted onto something that is already there. */
export interface Stand {
  board: Board;
  x: number;
  z: number;
  turn: number;
  /** Metres, and how high its lower edge is. */
  w: number;
  h: number;
  low: number;
  legs: boolean;
}

/** Posters are only put up for this many halls, the latest first. */
const MOST = 3;
/** How far a poster on a theatre column stands off its middle. */
const PASTED = 0.645;
/** On the quay, just after where visitors arrive; and in front of the fountain's basin. */
const NOTICE = { x: -9.3, z: 52.1, turn: -0.24 };
const SIGN = { x: -0.7, z: 9.1, turn: -0.12 };

export function folklore(
  record: readonly Incident[],
  lots: readonly Lot[],
  { columns, asOf }: { columns: readonly (readonly [number, number])[]; asOf: string },
): Stand[] {
  const stands: Stand[] = [
    {
      board: noticeBoard(record[0] ?? null, asOf),
      ...NOTICE,
      w: 1.84,
      h: 1.24,
      low: 1,
      legs: true,
    },
  ];
  if (record.length === 0) return stands;
  stands.push({ board: warningBoard(), ...SIGN, w: 0.93, h: 0.6, low: 0.75, legs: true });
  for (const [x, z] of columns)
    stands.push({ board: seasonBoard(record), x, z: z + PASTED, turn: 0, w: 0.9, h: 1.19, low: 1.42, legs: false }); // prettier-ignore

  const been = new Set<string>();
  for (const i of record) {
    const key = `${i.owner}/${i.name}`;
    const lot = lots.find((l) => l.key === key);
    if (!lot || been.has(key) || been.size === MOST) continue;
    been.add(key);
    // Beside the steps; across the canal the street is the forecourt, so nearer the wall.
    const out = acrossCanal(lot.x, lot.z) ? 1.6 : 3;
    const [x, z] = fromLocal(lot, 3.4, VENUE.d / 2 + out);
    stands.push({ board: wasHereBoard(i), x, z, turn: lot.rotY - 0.3, w: 0.95, h: 1.12, low: 0.42, legs: true }); // prettier-ignore
  }
  return stands;
}

/** What nobody walks through: the stands, her memorial and its lit case. */
export function folkSolids(stands: readonly Stand[]): Solid[] {
  const c = Math.cos(MEMORIAL.heading);
  const s = Math.sin(MEMORIAL.heading);
  const [cx, , cz] = CASE.at;
  const wide = MEMORIAL_RADIUS * Math.SQRT2;
  return [
    // A square inside the steps' edge, so its corners never catch anyone on open ground.
    { x: MEMORIAL.x, z: MEMORIAL.z, rotY: MEMORIAL.heading, w: wide, d: wide, h: 4 },
    { x: MEMORIAL.x + cx * c + cz * s, z: MEMORIAL.z - cx * s + cz * c, rotY: MEMORIAL.heading + CASE.turn, w: CASE.w, d: 0.4, h: 2.4 }, // prettier-ignore
    ...stands
      .filter((b) => b.legs)
      .map((b) => ({ x: b.x, z: b.z, rotY: b.turn, w: b.w, d: 0.35, h: b.low + b.h })),
  ];
}
