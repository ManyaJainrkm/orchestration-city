/**
 * How the friends move (docs/friends.md): a walk beside the visitor, a run only if they sprint, an arm in the air to
 * greet, as in the storyboard's "Greet and interact with people", a hand towards the place he
 * shows, and leaning on the railing. Pure.
 */
import { activityPose, type Pose } from "../characters.ts";
import { between } from "../riderPose.ts";
import type { Friend } from "./company.ts";

const { sin, cos, min, max, abs } = Math;

/**
 * A walk with long, easy steps up to the visitor's usual pace (5.2 metres a second, CityView's
 * RUN_SPEED), and a run only beside one who sprints.
 */
function stride(phase: number, speed: number): Pose {
  const r = min(1, max(0, (speed - 5.8) / 2.4));
  const s = sin(phase);
  const c = cos(phase);
  const swing = 0.4 + 0.12 * min(1, speed / 5.2) + 0.25 * r;
  return {
    angles: {
      thighL: [-swing * s - 0.08 * r, 0, 0],
      thighR: [swing * s - 0.08 * r, 0, 0],
      shinL: [0.1 + 0.2 * r + (0.85 + 0.4 * r) * max(0, c), 0, 0],
      shinR: [0.1 + 0.2 * r + (0.85 + 0.4 * r) * max(0, -c), 0, 0],
      armL: [(0.38 + 0.3 * r) * s, 0, 0.08 + 0.06 * r],
      armR: [-(0.38 + 0.3 * r) * s, 0, -0.08 - 0.06 * r],
      foreL: [-0.3 - 0.95 * r, 0, 0],
      foreR: [-0.3 - 0.95 * r, 0, 0],
      chest: [0.04 + 0.12 * r, 0.1 * s, 0],
      hips: [0, -0.08 * s, 0],
      head: [-0.07 * r, -0.05 * s, 0],
      tail: [0.12 + 0.22 * r + 0.1 * sin(phase * 2 - 0.8), 0, 0.07 * s],
      tail2: [0.1 * sin(phase * 2 - 1.6), 0, 0],
    },
    lift: (0.03 + 0.035 * r) * abs(c) - 0.02,
  };
}

/** On the railing, elbows down, looking at the water. */
function leaning(time: number): Pose {
  return {
    angles: {
      armL: [-0.95, 0, 0.16],
      armR: [-0.95, 0, -0.16],
      foreL: [-0.75, -0.75, 0],
      foreR: [-0.75, 0.75, 0],
      chest: [0.24 + 0.015 * sin(time * 1.6), 0, 0],
      hips: [0, 0, 0.05],
      head: [-0.1 + 0.05 * sin(time * 0.35), 0.18 * sin(time * 0.27), 0.05],
      tail: [-0.2, 0, 0.03 * sin(time * 0.8)],
      tail2: [-0.05, 0, 0.03 * sin(time * 0.8 - 0.8)],
    },
    lift: 0,
  };
}

/** Arms up, away from there. */
function alarmed(phase: number): Pose {
  const pose = stride(phase, 7);
  const s = sin(phase);
  Object.assign(pose.angles, {
    armL: [-2.75 + 0.25 * s, 0, 0.3],
    armR: [-2.75 - 0.25 * s, 0, -0.3],
    foreL: [-0.35, 0, 0.1],
    foreR: [-0.35, 0, -0.1],
  });
  return pose;
}

/** Somebody at a moment, on their feet. */
export function friendPose(f: Friend, time: number): Pose {
  if (f.flight && f.speed > 4) return alarmed(f.phase);
  const rest = activityPose("stand", time, 0);
  const talk = activityPose("talk", time, 0);
  let pose = between(between(rest, talk, f.talks), leaning(time), f.leans * (1 - f.talks));
  pose = between(pose, stride(f.phase, f.speed), min(1, f.speed / 0.8));
  const arms = (k: number, angles: Pose["angles"]) => {
    if (k > 0.01)
      pose = between(pose, { angles: { ...pose.angles, ...angles }, lift: pose.lift }, k);
  };
  // The hand beside the head, waving from the elbow.
  arms(f.waves, {
    armR: [-0.25, 0, -1.25],
    foreR: [-0.2, 0, -1.55 - 0.32 * sin(time * 9)],
    head: [-0.04, 0.06, 0.07],
  });
  // "There": an arm out and back to the place behind them.
  const side = f.side;
  arms(f.points, {
    [side > 0 ? "armL" : "armR"]: [0.35, 0, side * (1.5 + 0.05 * sin(time * 2))],
    [side > 0 ? "foreL" : "foreR"]: [-0.1, 0, side * 0.12],
  });
  return pose;
}

/** On the bicycle: the cyclists' pose, with their own turn of the pedals. */
export const ridingPose = (f: Friend, time: number): Pose =>
  activityPose("cycle", time, f.phase * 0.55);

/** Metres from the ground to the middle of the bubble over their head. */
export const BUBBLE_AT = { theo: 1.98, colette: 2.12, margot: 2.06 } as const;

/** A bubble's pixels, as in the storyboard: "o" its edge, "." white, "#" what it says. */
export const BUBBLES = {
  theo: [
    ".ooooooooo.",
    "o.........o",
    "o...##....o",
    "o...##....o",
    "o...##....o",
    "o...##....o",
    "o.........o",
    "o...##....o",
    "o.........o",
    ".ooo..oooo.",
    "...o.o.....",
    "...oo......",
  ],
  colette: [
    ".ooooooooo.",
    "o.........o",
    "o.##...##.o",
    "o####.####o",
    "o#########o",
    "o.#######.o",
    "o..#####..o",
    "o...###...o",
    "o....#....o",
    ".oooo..ooo.",
    ".....o.o...",
    "......oo...",
  ],
  margot: [
    ".ooooooooo.",
    "o.........o",
    "o..######.o",
    "o..#....#.o",
    "o..#....#.o",
    "o..#....#.o",
    "o###..###.o",
    "o###..###.o",
    "o.........o",
    ".ooo..oooo.",
    "...o.o.....",
    "...oo......",
  ],
} as const;
