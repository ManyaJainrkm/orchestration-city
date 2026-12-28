/**
 * The camera while somebody talks to the visitor: over their shoulder, close, the friend beside
 * them in the picture, as in the storyboard; or further back, when a place is shown. Of all the
 * places it could stand, the one that sees the most: no wall between, no branch in front. Pure.
 */
import type { Sight, V3 } from "../sight.ts";
import { CAMERA_BACK, groundAt, tilt } from "../walk.ts";

interface Spot {
  x: number;
  z: number;
}

/** What is looked at: a friend who talks, or the place they show, and how high up it is. */
export interface Subject extends Spot {
  y: number;
  close: boolean;
}

export interface Shot {
  eye: V3;
  look: V3;
}

/** Metres back and to the side, and how much a place is liked before anything is in the way. */
type Stand = readonly [back: number, side: number, liked: number];

const CLOSE: readonly Stand[] = [2.4, 1.8].flatMap((back) =>
  [1.25, -1.25].map((side): Stand => [back, side, (side > 0 ? 0.2 : 0) + back * 0.2]),
);
const FAR: readonly Stand[] = [2.4, 1.2, 0, -1.4].flatMap((more) =>
  [0, 1.6, -1.6, 3.2, -3.2].map((side): Stand => [
    CAMERA_BACK + more,
    side,
    more * 0.12 - Math.abs(side) * 0.1,
  ]),
);

/** Ways to look across a picture, from its left to its right and from its foot to its top. */
const ACROSS = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9];
const UP = [-0.5, -0.2, 0.1, 0.4, 0.7];

/** How much of the picture something close to the camera fills, 0 to 1: a branch, a post. */
function inFront({ eye, look }: Shot, sight: Sight, wide: number): number {
  const d = [look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]] as const;
  const flat = Math.hypot(d[0], d[2]) || 1;
  const [fx, fy, fz] = [d[0] / flat, d[1] / flat, d[2] / flat];
  let met = 0;
  for (const a of ACROSS)
    for (const u of UP) {
      const [x, y, z] = [fx - fz * a * wide, fy + u * 0.5, fz + fx * a * wide];
      for (let s = 0.6; s < 4.5; s += 0.6)
        if (sight.at(eye[0] + x * s, eye[1] + y * s, eye[2] + z * s) > 0) {
          met++;
          break;
        }
    }
  return met / (ACROSS.length * UP.length);
}

/** How the picture is cut: tipped by so many radians, so that the words cover nobody. */
export interface Frame {
  down: number;
  /** Half its width, a metre in front of the camera. */
  wide: number;
}

/** Where the camera goes for a talk: `at` is the visitor, `friend` whoever is with them. */
export function shotOf(
  at: Spot,
  friend: Spot,
  subject: Subject,
  sight: Sight,
  { down, wide }: Frame = { down: 0.1, wide: 0.75 },
): Shot {
  const far = Math.hypot(subject.x - at.x, subject.z - at.z) || 1;
  const [fx, fz] = [(subject.x - at.x) / far, (subject.z - at.z) / far];
  const g = groundAt(at.x, at.z);
  const heads = [at, friend].map((s): V3 => [s.x, groundAt(s.x, s.z) + 1.5, s.z]);
  const shot = ([back, side]: Stand): Shot => {
    const [x, z] = [at.x - fx * back - fz * side, at.z - fz * back + fx * side];
    if (!subject.close) {
      const eye: V3 = [x, g + 2.9 + (back - CAMERA_BACK) * 0.25, z];
      return tilt({ eye, look: [at.x + fx * 8, g + 2.4, at.z + fz * 8] }, -down);
    }
    const beside = Math.sign(side) * 0.35;
    const look: V3 = [subject.x - fz * beside, groundAt(subject.x, subject.z) + 1.35, subject.z + fx * beside]; // prettier-ignore
    return tilt({ eye: [x, g + 1.85, z], look }, -down);
  };
  const sees = (stand: Stand) => {
    const view = shot(stand);
    const { eye } = view;
    let good = stand[2] + (sight.room(eye) ? 1.5 : 0) - inFront(view, sight, wide) * 6;
    for (const head of heads) {
      const [dx, dz] = [head[0] - eye[0], head[2] - eye[2]];
      const aside = Math.abs(dz * fx - dx * fz) / Math.max(0.1, dx * fx + dz * fz);
      good += aside < wide * 0.85 ? sight.clear(eye, head, 0.7) * 1.5 : 0;
    }
    if (!subject.close) good += sight.clear(eye, [subject.x, subject.y, subject.z], 3) * 2;
    return good;
  };
  const stands = subject.close ? CLOSE : FAR;
  return shot(stands.reduce((a, b) => (sees(b) > sees(a) ? b : a)));
}
