/**
 * The orchestra's instruments and how they are held (docs/hall-design.md): violins and
 * violas under the chin, bowed or plucked, cellos between the knees, the double bass
 * standing, the harp on the shoulder, and for the light beat congas, a shaker and claves;
 * and the conductor's baton. Each is built like the people (figureKit.ts), as painted shapes
 * on a bone, so it is drawn with its player in the crowd's one batch. The congas stand on
 * the floor and are part of the stage (hall/orchestra.ts).
 *
 * Arms are not posed by hand: `playPose` places both hands, on the neck and on the bow, and
 * works out the shoulder and elbow from there, so hands always meet the instrument whatever
 * the player's build. `bow` slides the bow along the strings, from its tip to its heel.
 */
import {
  type BufferGeometry,
  CatmullRomCurve3,
  Euler,
  ExtrudeGeometry,
  Matrix4,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
} from "three";
import type { Instrument } from "@orchestration-city/schema";
import type { Bone, Pose } from "./characters.ts";
import { blob, limb, lock, pack, paint, segments, v, type V3 } from "./figureKit.ts";

/** Who plays the light beat, each with one thing to strike or shake. */
export const BEATERS = ["shaker", "congas", "claves"] as const;
export type Beater = (typeof BEATERS)[number];
export type Playing = Instrument | Beater | "baton";
type Fiddle = Exclude<Instrument, "harp">;

const isBeater = (p: Playing): p is Beater => (BEATERS as readonly string[]).includes(p);
/** Held under the chin. */
const isSmall = (p: Playing) => p === "violin" || p === "pizzicato" || p === "viola";

/** Who plays sitting down: everyone but the bass, the beat and the conductor. */
export const sitsToPlay = (p: Playing): boolean => p !== "bass" && p !== "baton" && !isBeater(p);

/** The bone an instrument rests on: under the chin, or on the floor. */
const heldOn = (p: Playing): Bone => (isSmall(p) ? "chest" : "root");

/** The bones that something hangs on for each instrument. */
export function bonesFor(p: Playing): Bone[] {
  if (p === "baton" || p === "shaker") return ["prop"];
  if (p === "congas") return [];
  if (p === "claves") return ["prop", "foreL"];
  return p === "harp" ? ["root"] : [heldOn(p), "prop"];
}

/** The lengths of a player's body that holding an instrument depends on, in metres. */
export interface Body {
  /** The chest bone's height over the floor while playing. */
  chest: number;
  torso: number;
  shoulder: number;
  upper: number;
  fore: number;
}

const WOOD = { top: "#ca6f2f", light: "#e69b41", rim: "#6e3c2f", dark: "#39302d", pale: "#fce3ba" };

/** Half the body's width along its length: lower bout, waist, upper bout. */
const OUTLINE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.03, 0.62],
  [0.2, 1],
  [0.4, 0.82],
  [0.53, 0.58],
  [0.66, 0.74],
  [0.84, 0.8],
  [0.96, 0.42],
  [1, 0],
];

function plate(length: number, half: number, depth: number, colour: string): BufferGeometry {
  const right = OUTLINE.map(([t, w]) => new Vector3(w * half, t * length, 0));
  const left = OUTLINE.slice(1, -1)
    .reverse()
    .map(([t, w]) => new Vector3(-w * half, t * length, 0));
  const curve = new CatmullRomCurve3([...right, ...left], true, "centripetal");
  const outline = new Shape(curve.getPoints(segments(36, 14)).map((p) => new Vector2(p.x, p.y)));
  const g = new ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 1 });
  return paint(g.translate(0, 0, -depth / 2), colour);
}

/**
 * One of the family, standing on its button at the origin: the neck up +y, the strings
 * toward +z, `length` long in all.
 */
function fiddle(length: number, half: number, depth: number, pin: number): BufferGeometry[] {
  const body = length * 0.58;
  const top = depth / 2;
  const parts = [
    plate(body, half, depth, WOOD.rim),
    plate(body * 0.96, half * 0.9, depth * 1.12, WOOD.top).translate(0, body * 0.02, 0),
    // The sheen down one side of the belly.
    blob(
      [-half * 0.42, body * 0.24, top * 1.1],
      [half * 0.2, body * 0.11, depth * 0.1],
      WOOD.light,
    ),
    // Fingerboard, tailpiece, neck, pegbox and scroll.
    pack(
      [0, length * 0.62, top * 1.35],
      [half * 0.3, length * 0.52, depth * 0.24],
      0.004,
      WOOD.dark,
    ),
    pack([0, body * 0.17, top * 1.3], [half * 0.34, body * 0.24, depth * 0.2], 0.004, WOOD.dark),
    limb([0, body * 0.96, 0], [0, length * 0.93, 0], half * 0.15, half * 0.12, WOOD.rim),
    blob([0, length * 0.97, -depth * 0.1], [half * 0.17, length * 0.035, half * 0.2], WOOD.rim),
    limb(
      [-half * 0.36, length * 0.92, 0],
      [half * 0.36, length * 0.92, 0],
      0.012,
      0.012,
      WOOD.dark,
    ),
  ];
  for (const s of [1, -1])
    parts.push(
      pack(
        [s * half * 0.42, body * 0.46, top * 1.12],
        [half * 0.09, body * 0.2, depth * 0.12],
        0.003,
        WOOD.dark,
        [0, 0, s * 0.12],
      ),
    );
  if (pin > 0) parts.push(limb([0, 0, 0], [0, -pin, 0], 0.012, 0.01, WOOD.dark));
  return parts;
}

/** Where an instrument lies, from its button to its scroll, and which way its strings face. */
interface Lie {
  from: Vector3;
  to: Vector3;
  face: Vector3;
  half: number;
  depth: number;
  pin: number;
}

function lie(what: Fiddle, b: Body): Lie {
  if (what === "cello" || what === "bass") {
    const big = what === "bass";
    return {
      from: big ? v([0.02, 0.16, 0.45]) : v([-0.02, 0.2, 0.47]),
      to: big ? v([0.2, 1.98, 0.12]) : v([0.23, b.chest + b.torso + 0.32, 0.1]),
      face: v([0, 0.35, 1]),
      half: big ? 0.31 : 0.2,
      depth: big ? 0.2 : 0.13,
      pin: big ? 0.16 : 0.2,
    };
  }
  const size = what === "viola" ? 0.6 : 0.53;
  const from = v([0.07, b.torso - 0.03, 0.1]);
  const along = v([0.74, -0.06, 0.67]).normalize();
  return {
    from,
    to: from.clone().addScaledVector(along, size),
    face: v([0, 1, 0.25]),
    half: size * 0.19,
    depth: 0.05,
    pin: 0,
  };
}

// ------------------------------------------------------------------ the harp

const GILT = { gold: "#f5b669", light: "#ffe08a", dark: "#c88843" };
const SILVER = "#fffffe";

/** The harp's plane is a little to the player's right, clear of the face. */
const HARP_X = -0.19;

/** The harp, standing on the floor before its player and leaning on the right shoulder. */
function harp(): BufferGeometry[] {
  const p = (y: number, z: number): V3 => [HARP_X, y, z];
  const top = (t: number) =>
    1.62 - 0.52 * Math.sin(Math.PI * Math.min(1, t * 1.25)) * 0.42 - 0.1 * t;
  const strings = Array.from({ length: 11 }, (_, i) => {
    const t = (i + 1) / 12.5;
    const z = 0.86 - 0.62 * t;
    // The soundboard rises toward the player.
    return limb(
      p(0.16 + 1.2 * t, z),
      p(top(t) - 0.02, z),
      0.0045,
      0.0045,
      i % 4 === 0 ? "#cc444e" : SILVER,
    );
  });
  return [
    limb(p(0.1, 0.9), p(1.62, 0.9), 0.038, 0.034, GILT.gold),
    blob(p(1.68, 0.9), [0.07, 0.06, 0.07], GILT.light),
    blob(p(1.55, 0.9), [0.055, 0.025, 0.055], GILT.dark),
    lock(
      [p(1.62, 0.9), p(1.48, 0.72), p(1.36, 0.5), p(1.42, 0.3), p(1.46, 0.2)],
      0.045,
      0.04,
      GILT.gold,
    ),
    limb(p(0.1, 0.86), p(1.44, 0.19), 0.085, 0.045, WOOD.rim),
    limb(p(0.13, 0.9), p(1.44, 0.23), 0.045, 0.028, WOOD.top),
    blob(p(0.06, 0.88), [0.15, 0.06, 0.16], GILT.dark),
    ...strings,
  ];
}

// ------------------------------------------------------------------ in the hands

/** What a player has on each bone: the instrument, and what the hands hold. */
export function instrumentParts(what: Playing, b: Body): [Bone, BufferGeometry[]][] {
  if (what === "baton")
    return [
      [
        "prop",
        [
          limb([0, 0, 0], [0, 0, 0.4], 0.017, 0.013, WOOD.pale),
          blob([0, 0, -0.01], [0.024, 0.024, 0.03], WOOD.rim, undefined, 8),
        ],
      ],
    ];
  if (what === "harp") return [["root", harp()]];
  if (what === "congas") return [];
  if (what === "shaker")
    return [
      [
        "prop",
        [
          limb([-0.1, 0, 0.03], [0.1, 0, 0.03], 0.045, 0.045, GILT.gold),
          limb([-0.115, 0, 0.03], [-0.095, 0, 0.03], 0.05, 0.05, WOOD.rim),
          limb([0.095, 0, 0.03], [0.115, 0, 0.03], 0.05, 0.05, WOOD.rim),
        ],
      ],
    ];
  if (what === "claves")
    return [
      ["prop", [limb([0, 0, -0.05], [0, 0, 0.2], 0.02, 0.02, WOOD.top)]],
      ["foreL", [limb([-0.13, -b.fore, 0.03], [0.09, -b.fore, 0.03], 0.02, 0.02, WOOD.top)]],
    ];
  const l = lie(what, b);
  const along = l.to.clone().sub(l.from);
  const length = along.length();
  const y = along.normalize();
  const x = new Vector3().crossVectors(y, l.face).normalize();
  const z = new Vector3().crossVectors(x, y);
  const m = new Matrix4().makeBasis(x, y, z).setPosition(l.from);
  const parts = fiddle(length, l.half, l.depth, l.pin).map((g) => g.applyMatrix4(m));
  const long = isSmall(what) ? 0.6 : 0.56;
  return [
    [heldOn(what), parts],
    [
      "prop",
      [
        limb([0, 0, -0.05], [0, 0.012, long], 0.015, 0.012, WOOD.rim),
        limb([0, -0.022, 0], [0, -0.016, long - 0.03], 0.008, 0.008, WOOD.pale),
      ],
    ],
  ];
}

/** How high the congas' skins are, and how far before their player, in metres. */
export const CONGA = { top: 0.84, z: 0.36 } as const;

const DOWN = new Vector3(0, -1, 0);
const AHEAD = new Vector3(0, 0, 1);

/** A rotation as the skeleton wants it (characters.ts: about y, then x, then z). */
function angles(q: Quaternion): V3 {
  const e = new Euler().setFromQuaternion(q, "YXZ");
  return [e.x, e.y, e.z];
}

/** The shoulder and elbow that put the hand on a point of the chest's own space. */
export function reach(b: Body, side: 1 | -1, hand: Vector3, elbow: Vector3) {
  const shoulder = v([side * b.shoulder, b.torso - 0.09, 0]);
  const to = hand.clone().sub(shoulder);
  const d = Math.min(to.length(), (b.upper + b.fore) * 0.995);
  const dir = to.normalize();
  const along = (b.upper ** 2 - b.fore ** 2 + d ** 2) / (2 * d);
  const out = Math.sqrt(Math.max(0, b.upper ** 2 - along ** 2));
  const bend = elbow.clone().addScaledVector(dir, -elbow.dot(dir)).normalize();
  const upper = dir.clone().multiplyScalar(along).addScaledVector(bend, out);
  const fore = dir.clone().multiplyScalar(d).sub(upper);
  const q1 = new Quaternion().setFromUnitVectors(DOWN, upper.clone().normalize());
  const local = fore.normalize().applyQuaternion(q1.clone().invert());
  const q2 = new Quaternion().setFromUnitVectors(DOWN, local);
  return {
    arm: angles(q1),
    fore: angles(q2),
    /** The forearm's turn in the chest's space, and where the hand really is. */
    turn: q1.clone().multiply(q2),
    at: shoulder.addScaledVector(dir, d),
  };
}

/** Where the hands of a beat player are, the right one first; `bow` as in `playPose`. */
function beaterHands(what: Beater, b: Body, bow: number): readonly [Vector3, Vector3] {
  if (what === "congas") {
    // A hand for each drum: one falls as the other rises.
    const over = (side: 1 | -1) =>
      v([side * 0.15, CONGA.top + 0.05 - b.chest + 0.07 * (1 + side * bow), CONGA.z - 0.04]);
    return [over(-1), over(1)];
  }
  if (what === "shaker")
    return [
      v([-0.2, b.torso - 0.02 + 0.03 * bow, 0.3 + 0.07 * bow]),
      v([0.2, b.torso - 0.33, 0.16]),
    ];
  return [v([-0.14, b.torso - 0.1 + 0.05 * (1 + bow), 0.27]), v([0.09, b.torso - 0.14, 0.29])];
}

/** Points what the right hand holds along a direction of the chest's space. */
function point(turn: Quaternion, dir: Vector3): V3 {
  const want = new Quaternion().setFromUnitVectors(AHEAD, dir.clone().normalize());
  return angles(turn.clone().invert().multiply(want));
}

/**
 * Sets a pose's arms (and legs, for a cello) for playing. `bow` runs from -1 to 1: the bow
 * from its tip to its heel, or a hand from the string or skin it strikes to well away from
 * it; `sway` leans the player a little, in radians.
 */
export function playPose(what: Playing, b: Body, pose: Pose, bow = 0, sway = 0): Pose {
  const A = pose.angles;
  A.chest = [0.02, 0, sway];
  A.head = [0.12, 0.12, -sway];
  if (what === "baton") {
    // Both arms up and open, ready: the next beat is about to fall.
    const lift = bow * 0.07;
    const right = reach(b, -1, v([-0.36, b.torso + 0.1 + lift, 0.2]), v([-0.8, -1, -0.2]));
    const left = reach(b, 1, v([0.38, b.torso + 0.06 + lift, 0.17]), v([0.8, -1, -0.2]));
    Object.assign(A, {
      armR: right.arm,
      foreR: right.fore,
      prop: point(right.turn, v([-0.25, 0.95, 0.3])),
      armL: left.arm,
      foreL: left.fore,
    });
    A.head = [0.02, 0, 0];
    return pose;
  }
  if (isBeater(what)) {
    const [r, l] = beaterHands(what, b, bow);
    const right = reach(b, -1, r, v([-1, -0.6, -0.35]));
    const left = reach(b, 1, l, v([1, -0.6, -0.35]));
    Object.assign(A, {
      armR: right.arm,
      foreR: right.fore,
      prop: point(right.turn, what === "claves" ? v([0.8, 0.1 + 0.3 * bow, 0.5]) : v([0, 0, 1])),
      armL: left.arm,
      foreL: left.fore,
    });
    A.head = [what === "congas" ? 0.2 : 0.06, 0, -sway];
    return pose;
  }
  if (what === "harp") {
    const y = b.torso - 0.06;
    const right = reach(b, -1, v([HARP_X - 0.05, y + 0.03 * bow, 0.33]), v([-1, -0.3, -0.3]));
    const left = reach(b, 1, v([HARP_X + 0.07, y - 0.05 - 0.03 * bow, 0.38]), v([1, -0.5, 0]));
    Object.assign(A, { armR: right.arm, foreR: right.fore, armL: left.arm, foreL: left.fore });
    A.head = [0.1, -0.35, -sway];
    // Knees either side of the harp's foot.
    A.thighL = [-1.5, 0.3, 0];
    A.thighR = [-1.5, -0.42, 0];
    return pose;
  }
  const l = lie(what, b);
  // Everything below is in the chest's space; the big instruments stand on the floor.
  const shift = heldOn(what) === "root" ? v([0, -b.chest, 0]) : v([0, 0, 0]);
  const at = (t: number) => l.from.clone().lerp(l.to, t).add(shift);
  const face = l.face.clone().normalize();
  const high = isSmall(what);
  const neck = at(high ? 0.8 : what === "cello" ? 0.78 : 0.74);
  const left = reach(
    b,
    1,
    high ? neck.add(v([0, -0.035, 0])) : neck.addScaledVector(face, 0.04),
    high ? v([0.35, -1, 0]) : v([1, -0.35, 0.1]),
  );
  const plucked = what === "pizzicato";
  // The bow crosses the strings between the bridge and the fingerboard; fingers pluck them
  // over the fingerboard, where they are soft.
  const strings = at(plucked ? 0.5 : high ? 0.36 : 0.4).addScaledVector(face, l.depth * 0.9);
  const across = (high ? v([-0.9, 0.06, 0.42]) : v([-0.93, 0.1, -0.12])).normalize();
  const hand = plucked
    ? strings
        .clone()
        .addScaledVector(across, 0.06 + 0.035 * (1 + bow))
        .addScaledVector(face, 0.03 + 0.03 * (1 + bow))
    : strings.clone().addScaledVector(across, 0.3 - bow * 0.13);
  const right = reach(b, -1, hand, high ? v([-0.9, -0.7, -0.1]) : v([-1, -0.1, -0.2]));
  Object.assign(A, {
    armL: left.arm,
    foreL: left.fore,
    armR: right.arm,
    foreR: right.fore,
    // Plucking, the bow stays in the hand and points up, out of the way.
    prop: point(right.turn, plucked ? v([-0.45, 0.85, 0.25]) : strings.sub(right.at)),
  });
  if (high) A.head = [0.1, 0.28, -0.14 - sway];
  if (what === "cello") {
    // Knees either side of the body.
    A.thighL = [-1.5, 0.42, 0];
    A.thighR = [-1.5, -0.42, 0];
    A.head = [0.1, -0.1, -0.06 - sway];
  }
  return pose;
}
