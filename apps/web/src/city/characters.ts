/**
 * The people of the city as real 3D figures (checklist 4.x and 7.13): a small skeleton of
 * bones (hips, spine, head, arms and forearms, thighs and shins, a ponytail, a held prop, a
 * dog, a bicycle) carrying low-poly volumetric pieces (boxes, cones, cylinders and balls) in
 * palette colours. Poses are joint rotations, so every figure holds up from the front, the
 * side, the back and every angle between; the pixel pass gives them their pixel-art look.
 *
 * Pure: bones and pieces become plain matrices, tested without a browser.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { SWATCHES } from "./palette.ts";

type V3 = [number, number, number];
type Hex = (typeof SWATCHES)[number];

export type Shape = "box" | "cone" | "cyl" | "ball" | "shadow";

/** Bones, every parent before its children. */
export const BONES = [
  "root",
  "hips",
  "chest",
  "head",
  "tail",
  "tail2",
  "armL",
  "foreL",
  "armR",
  "foreR",
  "prop",
  "thighL",
  "shinL",
  "thighR",
  "shinR",
  "pet",
  "petFront",
  "petBack",
  "bike",
] as const;
export type Bone = (typeof BONES)[number];

/** Each bone's parent, and where its joint sits on the parent, in metres. */
export type Skeleton = Record<Bone, readonly [Bone | null, V3]>;

const SKELETON: Skeleton = {
  root: [null, [0, 0, 0]],
  hips: ["root", [0, 0.8, 0]],
  chest: ["hips", [0, 0.1, 0]],
  head: ["chest", [0, 0.5, 0]],
  tail: ["head", [0, 0.27, -0.16]],
  tail2: ["tail", [0, -0.22, -0.01]],
  armL: ["chest", [0.21, 0.44, 0]],
  foreL: ["armL", [0, -0.27, 0]],
  armR: ["chest", [-0.21, 0.44, 0]],
  foreR: ["armR", [0, -0.27, 0]],
  prop: ["foreR", [0, -0.26, 0.02]],
  thighL: ["hips", [0.09, -0.02, 0]],
  shinL: ["thighL", [0, -0.39, 0]],
  thighR: ["hips", [-0.09, -0.02, 0]],
  shinR: ["thighR", [0, -0.39, 0]],
  pet: ["root", [0.6, 0, 0.35]],
  petFront: ["pet", [0, 0.24, 0.15]],
  petBack: ["pet", [0, 0.24, -0.13]],
  bike: ["root", [0, 0, 0.18]],
};

export interface Piece {
  bone: Bone;
  shape: Shape;
  at: V3;
  size: V3;
  rot?: V3;
  colour: Hex;
  /** A lead or strap: stretched from this piece's point to a point on another bone. */
  to?: { bone: Bone; at: V3 };
}

export interface Model {
  pieces: Piece[];
  /** Overall size: 1 is about 1.75 m tall. */
  scale: number;
}

/** Joint rotations (x, y, z in radians), and how far the whole figure is lifted. */
export interface Pose {
  angles: Partial<Record<Bone, V3>>;
  lift: number;
  /** How far the hips are ahead of the feet they stood on: behind, on a bicycle's saddle. */
  ahead?: number;
}

// --------------------------------------------------------------------------- matrices

const tmpQ = new Quaternion();
const tmpE = new Euler();
const tmpV = new Vector3();
const ONE = new Vector3(1, 1, 1);

/** Reusable storage for one figure's bone matrices. */
export class Rig {
  readonly bones = new Map<Bone, Matrix4>(BONES.map((b) => [b, new Matrix4()]));
  private readonly local = new Matrix4();
  private readonly piece = new Matrix4();
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  /** A figure with other proportions (the visitor's) can bring its own skeleton. */
  private readonly skeleton: Skeleton;
  constructor(skeleton: Skeleton = SKELETON) {
    this.skeleton = skeleton;
  }

  /** Places the skeleton for a pose, the root at `place` (position, heading, scale). */
  pose(pose: Pose, place: Matrix4): void {
    for (const bone of BONES) {
      const [parent, at] = this.skeleton[bone];
      const r = pose.angles[bone];
      tmpE.set(r?.[0] ?? 0, r?.[1] ?? 0, r?.[2] ?? 0, "YXZ");
      tmpQ.setFromEuler(tmpE);
      const hips = bone === "hips";
      tmpV.set(at[0], at[1] + (hips ? pose.lift : 0), at[2] + (hips ? (pose.ahead ?? 0) : 0));
      this.local.compose(tmpV, tmpQ, ONE);
      const out = this.bones.get(bone);
      if (!out) continue;
      if (parent) out.multiplyMatrices(this.bones.get(parent) ?? place, this.local);
      else out.multiplyMatrices(place, this.local);
    }
  }

  /** One piece's matrix in the world, for the pose last placed. */
  matrix(p: Piece, out: Matrix4): Matrix4 {
    const bone = this.bones.get(p.bone) ?? new Matrix4();
    if (p.to) {
      // Stretch a thin box between two points.
      this.a.set(...p.at).applyMatrix4(bone);
      this.b.set(...p.to.at).applyMatrix4(this.bones.get(p.to.bone) ?? bone);
      const d = this.b.clone().sub(this.a);
      const len = Math.max(d.length(), 0.001);
      tmpQ.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      tmpV.set(p.size[0], len, p.size[2]);
      return out.compose(this.a.add(this.b).multiplyScalar(0.5), tmpQ, tmpV);
    }
    const r = p.rot ?? [0, 0, 0];
    tmpE.set(r[0], r[1], r[2]);
    tmpQ.setFromEuler(tmpE);
    tmpV.set(...p.size);
    this.piece.compose(new Vector3(...p.at), tmpQ, tmpV);
    return out.multiplyMatrices(bone, this.piece);
  }
}

/** Where a figure stands: position, heading (0 faces +z) and size. */
export function placement(
  x: number,
  y: number,
  z: number,
  heading: number,
  scale: number,
  out = new Matrix4(),
): Matrix4 {
  tmpE.set(0, heading, 0);
  tmpQ.setFromEuler(tmpE);
  tmpV.set(scale, scale, scale);
  return out.compose(new Vector3(x, y, z), tmpQ, tmpV);
}

// --------------------------------------------------------------------------- looks

export interface Tones {
  dark: Hex;
  base: Hex;
  light: Hex;
}
const t = (dark: Hex, base: Hex, light: Hex): Tones => ({ dark, base, light });

export const SKIN = {
  fair: t("#c2816d", "#e3a775", "#f7cd83"),
  warm: t("#ad6e4f", "#c2816d", "#e3a775"),
  deep: t("#7d514a", "#956051", "#ad6e4f"),
};
export const CLOTH = {
  navy: t("#1e234a", "#2f3271", "#345198"),
  brown: t("#866324", "#a47926", "#c88843"),
  cream: t("#c0a6a8", "#dbc2c5", "#fce3ba"),
  plum: t("#5e2c56", "#743c6c", "#94496e"),
  grey: t("#4b3a4f", "#5e5379", "#7e5b70"),
  burgundy: t("#572626", "#84233b", "#ae3b41"),
  rust: t("#934e30", "#b05b35", "#ca6f2f"),
  olive: t("#34502e", "#5a7a3a", "#8aa84a"),
  peach: t("#c96b61", "#f79a7a", "#f7cd83"),
  rose: t("#ac5a6e", "#c4729a", "#ee828a"),
  red: t("#84233b", "#ae3b41", "#c96b61"),
  white: t("#c0a6a8", "#fce3ba", "#fffffe"),
  straw: t("#c88843", "#f5b669", "#f7cd83"),
  dark: t("#331b27", "#43234a", "#4b3a4f"),
  ink: t("#17132a", "#1e234a", "#2f3271"),
  vest: t("#572626", "#6e3c2f", "#934e30"),
};
export const HAIR = {
  black: t("#17132a", "#39302d", "#524026"),
  brown: t("#39302d", "#6e3c2f", "#934e30"),
  auburn: t("#6e3c2f", "#934e30", "#b05b35"),
  grey: t("#7e5b70", "#a58c98", "#c0a6a8"),
  blonde: t("#a47926", "#c88843", "#f5b669"),
};

export type HairStyle = "bob" | "long" | "ponytail" | "short" | "bun";
export type Hat = "none" | "beret" | "flatcap" | "straw" | "baker";
export type Held =
  "none" | "flowers" | "cane" | "case" | "bags" | "book" | "cup" | "watch" | "accordion";

export interface Look {
  skin: Tones;
  hair: Tones;
  style: HairStyle;
  hat: Hat;
  hatTones?: Tones;
  coat: Tones;
  /** Length of coat below the waist, in metres: 0 a jacket, 0.6 or more a long coat. */
  hem: number;
  skirt?: Tones;
  legs: Tones;
  shoes?: Hex;
  scarf?: Tones;
  belt?: boolean;
  apron?: Tones;
  glasses?: boolean;
  held: Held;
  /** Half the shoulders' width, in metres. */
  build: number;
  scale: number;
}

const EYE: Hex = "#39302d";
const BLUSH: Hex = "#ee828a";

/** A person's pieces, from their look. */
export function person(look: Look, extra?: "dog" | "bike"): Model {
  const P: Piece[] = [];
  const add = (bone: Bone, shape: Shape, at: V3, size: V3, colour: Hex, rot?: V3) =>
    P.push(rot ? { bone, shape, at, size, colour, rot } : { bone, shape, at, size, colour });
  const { skin, hair, coat, legs } = look;
  const shoes = look.shoes ?? "#39302d";
  const w = look.build * 2;

  // A soft shadow on the ground, long toward +z like everything else's at sunset.
  add("root", "shadow", [0.05, 0.02, 0.35], [0.55, 0.01, 1.1], "#17132a");

  // Legs and boots.
  for (const side of ["L", "R"] as const) {
    const thigh = side === "L" ? "thighL" : "thighR";
    const shin = side === "L" ? "shinL" : "shinR";
    add(thigh, "box", [0, -0.19, 0], [0.13, 0.41, 0.14], legs.base);
    add(shin, "box", [0, -0.18, 0], [0.115, 0.36, 0.125], legs.base);
    add(shin, "box", [0, -0.345, 0.035], [0.135, 0.09, 0.22], shoes);
  }
  // Hips, then a skirt or the coat's lower half flaring out.
  add("hips", "box", [0, 0.02, 0], [0.3, 0.2, 0.2], look.skirt?.base ?? legs.dark);
  if (look.skirt) add("hips", "cone", [0, -0.1, 0], [0.42, 0.3, 0.32], look.skirt.base);
  if (look.hem > 0)
    add("hips", "cone", [0, 0.1 - look.hem / 2, 0], [w + 0.06, look.hem + 0.05, 0.3], coat.base);

  // The body: coat, its opening, collar, buttons, belt, apron, scarf.
  add("chest", "box", [0, 0.23, 0], [w, 0.48, 0.24], coat.base);
  add("chest", "box", [0, 0.44, 0.01], [w - 0.04, 0.07, 0.23], coat.light);
  if (look.hem > 0.1) add("chest", "box", [0, 0.18, 0.121], [0.025, 0.4, 0.01], coat.dark);
  if (!look.apron)
    for (const y of [0.3, 0.16])
      add("chest", "box", [0.04, y, 0.122], [0.025, 0.025, 0.01], "#ffe08a");
  if (look.belt) {
    add("chest", "box", [0, 0.02, 0], [w + 0.01, 0.05, 0.25], coat.dark);
    add("chest", "box", [0, 0.02, 0.127], [0.05, 0.045, 0.01], "#ffe08a");
  }
  if (look.apron) {
    add("chest", "box", [0, 0.08, 0.125], [w - 0.08, 0.58, 0.012], look.apron.base);
    add("hips", "box", [0, -0.15, 0.13], [w - 0.06, 0.4, 0.012], look.apron.base);
  }
  if (look.scarf) {
    add("chest", "box", [0, 0.47, 0], [0.27, 0.09, 0.27], look.scarf.base);
    add("chest", "box", [0.06, 0.33, 0.13], [0.07, 0.22, 0.03], look.scarf.dark);
  }

  // Arms: sleeve, cuff, hand.
  for (const side of ["L", "R"] as const) {
    const arm = side === "L" ? "armL" : "armR";
    const fore = side === "L" ? "foreL" : "foreR";
    add(arm, "box", [0, -0.13, 0], [0.1, 0.29, 0.11], coat.base);
    add(fore, "box", [0, -0.11, 0], [0.095, 0.24, 0.105], coat.base);
    add(fore, "box", [0, -0.215, 0], [0.1, 0.03, 0.11], coat.dark);
    add(fore, "box", [0, -0.265, 0], [0.08, 0.08, 0.08], skin.base);
  }

  // Head, neck and face.
  add("head", "box", [0, -0.01, 0], [0.1, 0.08, 0.1], skin.dark);
  // A big head and big eyes with a glint, as in the references' characters.
  add("head", "box", [0, 0.16, 0], [0.3, 0.3, 0.28], skin.base);
  add("head", "box", [0, 0.03, 0.01], [0.24, 0.05, 0.24], skin.base);
  for (const s of [1, -1]) {
    add("head", "box", [s * 0.07, 0.13, 0.143], [0.048, 0.075, 0.01], EYE);
    add("head", "box", [s * 0.07 + 0.012, 0.155, 0.149], [0.016, 0.02, 0.004], "#fffffe");
    add("head", "box", [s * 0.105, 0.075, 0.142], [0.045, 0.02, 0.008], BLUSH);
    add("head", "box", [s * 0.155, 0.13, 0], [0.025, 0.06, 0.05], skin.base);
  }
  add("head", "box", [0, 0.09, 0.146], [0.03, 0.03, 0.015], skin.dark);
  if (look.glasses) {
    add("head", "box", [0, 0.17, 0.144], [0.26, 0.015, 0.008], EYE);
    for (const s of [1, -1])
      add("head", "box", [s * 0.07, 0.13, 0.141], [0.085, 0.085, 0.005], "#dbc2c5");
  }

  // Hair, by style.
  const H = hair.base;
  // A rounded mass of hair over the top and back, its fringe over the forehead.
  add("head", "ball", [0, 0.25, -0.02], [0.37, 0.3, 0.35], H);
  add("head", "box", [0, 0.17, -0.12], [0.31, 0.26, 0.07], H);
  for (const s of [1, -1]) add("head", "box", [s * 0.155, 0.2, -0.03], [0.03, 0.17, 0.22], H);
  add("head", "box", [0.03, 0.27, 0.128], [0.22, 0.05, 0.03], hair.light);
  if (look.style === "bob") {
    for (const s of [1, -1]) add("head", "box", [s * 0.162, 0.1, -0.01], [0.045, 0.26, 0.25], H);
    add("head", "box", [0, 0.07, -0.13], [0.33, 0.26, 0.07], H);
  }
  if (look.style === "long") {
    add("head", "box", [0, -0.04, -0.14], [0.32, 0.56, 0.08], H);
    for (const s of [1, -1]) add("head", "box", [s * 0.165, 0.04, 0.02], [0.045, 0.38, 0.13], H);
  }
  if (look.style === "bun") add("head", "ball", [0, 0.34, -0.15], [0.16, 0.16, 0.16], H);
  if (look.style === "ponytail") {
    add("tail", "box", [0, -0.11, 0], [0.11, 0.26, 0.09], H);
    add("tail", "box", [0, 0.0, 0.01], [0.12, 0.04, 0.1], "#ae3b41");
    add("tail2", "box", [0, -0.1, 0], [0.08, 0.22, 0.07], hair.light);
  }

  // Hats.
  const ht = look.hatTones;
  if (ht && look.hat === "beret") {
    add("head", "cyl", [0.03, 0.37, 0.01], [0.4, 0.09, 0.37], ht.base, [0, 0, -0.18]);
    add("head", "ball", [0.04, 0.425, 0.01], [0.045, 0.045, 0.045], ht.dark);
  }
  if (ht && look.hat === "flatcap") {
    add("head", "box", [0, 0.36, 0], [0.35, 0.09, 0.34], ht.base);
    add("head", "box", [0, 0.325, 0.19], [0.3, 0.03, 0.11], ht.dark);
  }
  if (ht && look.hat === "straw") {
    add("head", "cyl", [0, 0.33, 0], [0.6, 0.025, 0.6], ht.base);
    add("head", "cyl", [0, 0.39, 0], [0.34, 0.12, 0.34], ht.light);
    add("head", "cyl", [0, 0.35, 0], [0.35, 0.035, 0.35], "#ae3b41");
  }
  if (ht && look.hat === "baker") {
    add("head", "cyl", [0, 0.46, 0], [0.34, 0.26, 0.34], ht.light);
    add("head", "cyl", [0, 0.34, 0], [0.33, 0.05, 0.33], ht.base);
  }

  // What they hold.
  switch (look.held) {
    case "flowers":
      add("prop", "cone", [0, 0.04, 0.05], [0.14, 0.24, 0.14], "#fce3ba", [Math.PI, 0, 0]);
      for (const [x, y, z, c] of [
        [0, 0.2, 0.05, "#f2a6c4"],
        [0.05, 0.18, 0.08, "#ee628e"],
        [-0.05, 0.19, 0.03, "#fce3ba"],
        [0.02, 0.22, 0.0, "#ffe08a"],
        [-0.03, 0.17, 0.1, "#ae3b41"],
      ] as const)
        add("prop", "ball", [x, y, z], [0.07, 0.07, 0.07], c);
      add("prop", "box", [0.04, 0.13, 0.1], [0.04, 0.06, 0.02], "#5a7a3a");
      break;
    case "cane":
      add("prop", "box", [0, -0.34, 0.06], [0.03, 0.72, 0.03], "#6e3c2f");
      add("prop", "box", [0, 0.01, 0.03], [0.03, 0.03, 0.08], "#6e3c2f");
      break;
    case "case":
      add("prop", "box", [0, -0.24, 0], [0.08, 0.5, 0.17], "#43234a");
      add("prop", "box", [0, -0.05, 0], [0.03, 0.06, 0.06], "#39302d");
      break;
    case "bags":
      add("prop", "box", [0, -0.14, 0], [0.12, 0.24, 0.2], "#c88843");
      add("prop", "box", [0, -0.02, 0], [0.13, 0.03, 0.21], "#866324");
      add("prop", "cyl", [0, 0.06, 0.04], [0.04, 0.3, 0.04], "#e69b41", [0.15, 0, 0]);
      break;
    case "book":
      add("prop", "box", [0, 0.03, 0.07], [0.16, 0.21, 0.035], "#ae3b41");
      add("prop", "box", [0, 0.03, 0.09], [0.14, 0.19, 0.01], "#fce3ba");
      break;
    case "cup":
      add("prop", "cyl", [0, 0.05, 0.04], [0.06, 0.07, 0.06], "#fffffe");
      add("prop", "cyl", [0, 0.015, 0.04], [0.1, 0.01, 0.1], "#fce3ba");
      break;
    case "watch":
      add("foreL", "box", [0, -0.2, 0], [0.105, 0.03, 0.115], "#ffe08a");
      break;
    case "accordion":
      // The bellows hang from the chest; the two ends move with the hands.
      add("chest", "box", [0, 0.15, 0.2], [0.24, 0.26, 0.16], "#ae3b41");
      for (const x of [-0.08, -0.03, 0.03, 0.08])
        add("chest", "box", [x, 0.15, 0.281], [0.012, 0.24, 0.005], "#572626");
      add("foreL", "box", [0.02, -0.25, 0.06], [0.06, 0.26, 0.17], "#fce3ba");
      add("foreR", "box", [-0.02, -0.25, 0.06], [0.06, 0.26, 0.17], "#fce3ba");
      break;
    case "none":
      break;
  }

  if (extra === "dog") dog(P);
  if (extra === "bike") bike(P);
  return { pieces: P, scale: look.scale };
}

/** A small cream terrier with rust patches, on a red lead from the walker's hand. */
function dog(P: Piece[]) {
  const add = (bone: Bone, shape: Shape, at: V3, size: V3, colour: Hex, rot?: V3) =>
    P.push(rot ? { bone, shape, at, size, colour, rot } : { bone, shape, at, size, colour });
  const cream: Hex = "#fce3ba";
  const patch: Hex = "#b05b35";
  add("pet", "shadow", [0, 0.02, 0.15], [0.35, 0.01, 0.7], "#17132a");
  add("pet", "box", [0, 0.3, 0], [0.19, 0.17, 0.42], cream);
  add("pet", "box", [0, 0.39, -0.04], [0.2, 0.02, 0.2], patch);
  add("pet", "box", [0, 0.43, 0.26], [0.17, 0.16, 0.17], cream);
  add("pet", "box", [0, 0.4, 0.37], [0.09, 0.07, 0.08], cream);
  add("pet", "box", [0, 0.42, 0.415], [0.04, 0.03, 0.02], "#17132a");
  for (const s of [1, -1]) {
    add("pet", "box", [s * 0.065, 0.53, 0.24], [0.05, 0.07, 0.04], patch);
    add("pet", "box", [s * 0.045, 0.46, 0.345], [0.025, 0.03, 0.01], "#17132a");
  }
  add("pet", "box", [0, 0.36, 0.17], [0.18, 0.04, 0.05], "#ae3b41");
  add("pet", "box", [0, 0.44, -0.25], [0.04, 0.04, 0.15], cream, [-0.7, 0, 0]);
  for (const bone of ["petFront", "petBack"] as const)
    for (const s of [1, -1]) add(bone, "box", [s * 0.06, -0.12, 0], [0.05, 0.25, 0.05], cream);
  P.push({
    bone: "prop",
    shape: "box",
    at: [0, 0, 0],
    size: [0.015, 1, 0.015],
    colour: "#ae3b41",
    to: { bone: "pet", at: [0, 0.37, 0.2] },
  });
}

/** A burgundy town bicycle with a wicker basket of flowers on the front. */
function bike(P: Piece[]) {
  const add = (bone: Bone, shape: Shape, at: V3, size: V3, colour: Hex, rot?: V3) =>
    P.push(rot ? { bone, shape, at, size, colour, rot } : { bone, shape, at, size, colour });
  const frame: Hex = "#84233b";
  add("bike", "shadow", [0, 0.02, 0.2], [0.4, 0.01, 1.6], "#17132a");
  for (const z of [-0.52, 0.52]) {
    add("bike", "cyl", [0, 0.33, z], [0.66, 0.04, 0.66], "#17132a", [0, 0, Math.PI / 2]);
    add("bike", "cyl", [0, 0.33, z], [0.5, 0.045, 0.5], "#4b3a4f", [0, 0, Math.PI / 2]);
    add("bike", "box", [0, 0.33, z], [0.06, 0.06, 0.06], "#a58c98");
  }
  add("bike", "box", [0, 0.72, 0.05], [0.04, 0.04, 0.7], frame);
  add("bike", "box", [0, 0.52, 0.18], [0.04, 0.04, 0.62], frame, [0.9, 0, 0]);
  add("bike", "box", [0, 0.6, -0.2], [0.04, 0.6, 0.04], frame, [-0.3, 0, 0]);
  add("bike", "box", [0, 0.52, -0.37], [0.04, 0.04, 0.4], frame, [-0.6, 0, 0]);
  add("bike", "box", [0, 0.68, 0.48], [0.04, 0.72, 0.04], frame, [0.2, 0, 0]);
  add("bike", "box", [0, 0.92, -0.27], [0.12, 0.05, 0.22], "#39302d");
  add("bike", "box", [0, 1.03, 0.42], [0.5, 0.035, 0.035], "#39302d");
  add("bike", "box", [0, 0.33, 0.05], [0.09, 0.09, 0.09], "#a58c98");
  add("bike", "box", [0, 0.92, 0.66], [0.3, 0.2, 0.24], "#c88843");
  add("bike", "box", [0, 0.92, 0.785], [0.28, 0.16, 0.01], "#866324");
  for (const [x, z, c] of [
    [-0.08, 0.62, "#f2a6c4"],
    [0.06, 0.66, "#ee628e"],
    [0, 0.72, "#fce3ba"],
    [0.09, 0.6, "#ffe08a"],
    [-0.05, 0.74, "#ae3b41"],
  ] as const)
    add("bike", "ball", [x, 1.05, z], [0.09, 0.09, 0.09], c);
}

// --------------------------------------------------------------------------- poses

export type Activity =
  | "walk"
  | "stand"
  | "talk"
  | "nod"
  | "sit"
  | "sip"
  | "read"
  | "play"
  | "wave"
  | "wait"
  | "cycle"
  | "browse";

/**
 * A pose for an activity at a time (seconds) and, for walking, a phase (radians, two steps
 * per turn). `hand` makes a walker hold hands with someone on that side.
 */
export function activityPose(
  activity: Activity,
  time: number,
  phase: number,
  hand?: "L" | "R",
): Pose {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const breath = Math.sin(time * 1.7) * 0.02;
  const A: Pose["angles"] = {};
  let lift = 0;
  const rest = () => {
    A.armL = [0.05, 0, 0.08];
    A.armR = [0.05, 0, -0.08];
    A.foreL = [-0.15, 0, 0];
    A.foreR = [-0.15, 0, 0];
    A.chest = [breath, 0, 0];
  };
  const seated = () => {
    lift = -0.39;
    A.thighL = [-1.5, 0, 0.05];
    A.thighR = [-1.5, 0, -0.05];
    A.shinL = [1.45, 0, 0];
    A.shinR = [1.45, 0, 0];
    A.armL = [-0.45, 0, 0.05];
    A.armR = [-0.45, 0, -0.05];
    A.foreL = [-0.7, 0, 0];
    A.foreR = [-0.7, 0, 0];
    A.chest = [0.05 + breath, 0, 0];
  };
  switch (activity) {
    case "walk": {
      A.thighL = [-0.45 * s, 0, 0];
      A.thighR = [0.45 * s, 0, 0];
      A.shinL = [0.1 + 0.85 * Math.max(0, c), 0, 0];
      A.shinR = [0.1 + 0.85 * Math.max(0, -c), 0, 0];
      A.armL = [0.38 * s, 0, 0.06];
      A.armR = [-0.38 * s, 0, -0.06];
      A.foreL = [-0.25 - 0.15 * Math.max(0, -s), 0, 0];
      A.foreR = [-0.25 - 0.15 * Math.max(0, s), 0, 0];
      A.chest = [0.04, 0.08 * s, 0];
      A.hips = [0, -0.07 * s, 0];
      A.head = [0, -0.05 * s, 0];
      A.tail = [0.15 + 0.12 * Math.sin(phase * 2 - 0.8), 0, 0.08 * s];
      A.tail2 = [0.1 * Math.sin(phase * 2 - 1.6), 0, 0];
      lift = 0.03 * Math.abs(c) - 0.02;
      if (hand === "L") A.armL = [-0.1, 0, 0.35];
      if (hand === "R") A.armR = [-0.1, 0, -0.35];
      break;
    }
    case "stand":
    case "browse":
      rest();
      A.head = [activity === "browse" ? 0.15 : 0, Math.sin(time * 0.4) * 0.25, 0];
      A.hips = [0, 0, Math.sin(time * 0.5) * 0.03];
      break;
    case "talk": {
      rest();
      const g = Math.max(0, Math.sin(time * 2.3)) * (0.6 + 0.4 * Math.sin(time * 0.7));
      A.armR = [-0.35 - 0.45 * g, 0, -0.25];
      A.foreR = [-1.1 - 0.4 * g, 0.4, 0];
      A.head = [
        0.05 * Math.sin(time * 3),
        0.15 * Math.sin(time * 0.8),
        0.05 * Math.sin(time * 1.3),
      ];
      break;
    }
    case "nod":
      rest();
      A.armL = [-0.3, 0, 0.3];
      A.armR = [-0.3, 0, -0.3];
      A.foreL = [-1.5, -0.7, 0];
      A.foreR = [-1.5, 0.7, 0];
      A.head = [Math.max(0, Math.sin(time * 2.2)) * 0.18, -0.1, 0];
      break;
    case "sit":
      seated();
      A.head = [0.05, Math.sin(time * 0.3) * 0.3, 0];
      break;
    case "read":
      seated();
      A.armR = [-0.9, 0, -0.15];
      A.foreR = [-1.0, 0, 0];
      A.armL = [-0.9, 0, 0.15];
      A.foreL = [-1.0, 0, 0];
      A.head = [0.35, 0, 0];
      break;
    case "sip": {
      seated();
      const up = Math.max(0, Math.sin(time * 0.6) - 0.3) / 0.7;
      A.armR = [-0.6 - 0.5 * up, 0, -0.1];
      A.foreR = [-0.9 - 1.0 * up, 0, 0];
      A.head = [0.1 - 0.15 * up, 0.2, 0];
      break;
    }
    case "play": {
      const squeeze = Math.sin(time * 3.2);
      A.armL = [-0.6, 0, 0.35 + 0.2 * squeeze];
      A.armR = [-0.6, 0, -0.35 - 0.2 * squeeze];
      A.foreL = [-1.2, 0, 0];
      A.foreR = [-1.2, 0, 0];
      A.head = [0.05, 0, 0.12 * Math.sin(time * 1.6)];
      A.hips = [0, 0, 0.05 * Math.sin(time * 1.6)];
      A.chest = [breath, 0, -0.04 * Math.sin(time * 1.6)];
      lift = 0.015 * Math.abs(Math.sin(time * 3.2));
      break;
    }
    case "wave":
      rest();
      if (Math.sin(time * 0.5) > 0) {
        A.armR = [0, 0, -2.5];
        A.foreR = [0, 0, -0.35 * Math.sin(time * 9)];
      }
      A.head = [-0.05, 0.1, 0];
      break;
    case "wait": {
      rest();
      const check = Math.sin(time * 0.35) > 0.6;
      if (check) {
        A.armL = [-0.9, 0, 0.1];
        A.foreL = [-1.4, -0.6, 0];
        A.head = [0.35, 0.1, 0];
      } else A.head = [0, Math.sin(time * 0.6) * 0.5, 0];
      A.hips = [0, 0, Math.sin(time * 0.3) * 0.04];
      break;
    }
    case "cycle":
      lift = 0.02;
      A.chest = [0.45, 0, 0];
      A.head = [-0.35, 0, 0];
      A.thighL = [-1.15 + 0.4 * s, 0, 0.04];
      A.thighR = [-1.15 - 0.4 * s, 0, -0.04];
      A.shinL = [1.2 - 0.35 * c, 0, 0];
      A.shinR = [1.2 + 0.35 * c, 0, 0];
      A.armL = [-1.05, 0, 0.1];
      A.armR = [-1.05, 0, -0.1];
      A.foreL = [-0.35, 0, 0];
      A.foreR = [-0.35, 0, 0];
      A.tail = [0.8, 0, 0];
      break;
  }
  // The dog trots alongside a walker, faster steps than the person's.
  A.petFront = [0.6 * Math.sin(phase * 2), 0, 0];
  A.petBack = [-0.6 * Math.sin(phase * 2), 0, 0];
  A.pet = [0, 0, 0];
  return { angles: A, lift };
}
