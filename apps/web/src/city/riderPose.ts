/**
 * How the visitor sits on the bicycle: hips on the saddle, each foot on its pedal wherever it
 * is in its turn, each hand on its grip as the handlebars turn. The measures are those of the
 * visitor's skeleton (visitorFigure.ts) and of the bicycle (Bicycle.tsx), in metres.
 */
import { Euler, type Matrix4 } from "three";
import type { Bone, Pose } from "./characters.ts";
import { reach, type Ride } from "./ride.ts";

type V3 = [number, number, number];

export const SADDLE: V3 = [0, 0.6, -0.16];
export const CRANK: V3 = [0, 0.27, 0.02];
export const CRANK_LENGTH = 0.085;
/** The right grip; the left one mirrors it. */
export const BARS: V3 = [0.2, 0.86, 0.2];

// The skeleton: where the joints are when she stands, and how long each part is.
const HIPS = 0.53;
const THIGH = 0.25;
/** From the knee to the sole, a little short, so the ball of the foot is on the pedal. */
const SHIN = 0.235;
const CHEST = 0.05;
const SHOULDER = 0.31;
const UPPER_ARM = 0.16;
const FOREARM = 0.17;

/** How far she leans to the handlebars: more when she pushes hard. */
const LEAN = 0.2;

export function riderPose(r: Ride, time: number): Pose {
  const lift = SADDLE[1] + 0.075 - HIPS;
  const hip: V3 = [0, SADDLE[1] + 0.055, SADDLE[2]];
  const leg = (side: 1 | -1) => {
    // The left pedal (+x) starts at the bottom, the right one at the top.
    const at = r.crank + (side > 0 ? 0 : Math.PI);
    const y = CRANK[1] - Math.cos(at) * CRANK_LENGTH;
    const z = CRANK[2] - Math.sin(at) * CRANK_LENGTH;
    return reach(y + 0.02 - hip[1], z - hip[2], THIGH, SHIN, 1);
  };
  const chest = LEAN + (r.pushing ? 0.07 : 0) + 0.012 * r.speed;
  const arm = (side: 1 | -1) => {
    const shoulderY = SADDLE[1] + 0.075 + CHEST + SHOULDER * Math.cos(chest);
    const shoulderZ = SADDLE[2] + SHOULDER * Math.sin(chest);
    const gripZ = BARS[2] - side * BARS[0] * Math.sin(r.steer);
    const [upper, lower] = reach(
      BARS[1] + 0.02 - shoulderY,
      gripZ - shoulderZ,
      UPPER_ARM,
      FOREARM,
      -1,
    );
    return [upper - chest, lower] as const;
  };
  const [thighL, shinL] = leg(1);
  const [thighR, shinR] = leg(-1);
  const [armL, foreL] = arm(1);
  const [armR, foreR] = arm(-1);
  const wind = Math.min(1, r.speed / 8);
  return {
    lift,
    angles: {
      hips: [0, 0, 0.03 * Math.sin(r.crank) * (r.pushing ? 1 : 0)],
      thighL: [thighL, 0, 0.02],
      shinL: [shinL, 0, 0],
      thighR: [thighR, 0, -0.02],
      shinR: [shinR, 0, 0],
      chest: [chest, 0, 0],
      armL: [armL, 0, 0.04],
      foreL: [foreL, 0, 0],
      armR: [armR, 0, -0.04],
      foreR: [foreR, 0, 0],
      // Looking where she is going, not at the ground, and into the curve.
      head: [-chest * 0.85, r.steer * 0.9, -r.lean * 0.4],
      // Her hair streams out behind her.
      tail: [0.05 + 0.75 * wind + 0.06 * Math.sin(time * 9) * wind, 0, 0.05 * Math.sin(time * 6)],
      tail2: [0.05 + 0.3 * wind + 0.1 * Math.sin(time * 9 - 0.8) * wind, 0, 0],
    },
    // The hips sit where the saddle is, behind the feet she stood on.
    ahead: SADDLE[2],
  };
}

/** One pose on the way to another: `k` 0 is the first, 1 the second. */
export function between(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const at = (x: number | undefined, y: number | undefined) => (x ?? 0) + ((y ?? 0) - (x ?? 0)) * k;
  const bones = new Set([...Object.keys(a.angles), ...Object.keys(b.angles)] as Bone[]);
  const angles: Pose["angles"] = {};
  for (const bone of bones) {
    const [p, q] = [a.angles[bone], b.angles[bone]];
    angles[bone] = [at(p?.[0], q?.[0]), at(p?.[1], q?.[1]), at(p?.[2], q?.[2])];
  }
  return { angles, lift: at(a.lift, b.lift), ahead: at(a.ahead, b.ahead) };
}

export interface Spot {
  x: number;
  z: number;
  ground: number;
  heading: number;
}

const turn = new Euler();

/** Where the bicycle stands or rides: on the ground, up a slope and leaning into the curve. */
export function rolling(at: Spot, lean: number, slope: number, out: Matrix4): Matrix4 {
  return out
    .makeRotationFromEuler(turn.set(-slope, at.heading, -lean, "YXZ"))
    .setPosition(at.x, at.ground, at.z);
}
