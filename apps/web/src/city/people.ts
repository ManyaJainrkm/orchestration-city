/**
 * Everyone in the city as rounded 3D figures, in the same style as the visitor
 * (visitorFigure.ts), after the owner's pedestrian lineup and the art guide's NPC row: the
 * girl in a red beret, the curly-haired boy in a mustard coat, the grandmother with her
 * basket of roses, the old man with his cane, the musician with a guitar case, the woman in
 * a beige trench coat, the waiter with his tray, the cyclist, and more.
 *
 * A person is a `PersonSpec`: a build (their proportions), a face, hair, a hat, clothes,
 * a bag and what they hold. `personFigure` turns it into one merged geometry per bone, on
 * a skeleton for their build, so the poses in characters.ts drive them like everyone else.
 *
 * Pure: builds geometry only, tested without a browser.
 */
import { type BufferGeometry, SphereGeometry } from "three";
import type { Activity, Bone, Pose, Skeleton } from "./characters.ts";
import { type Body, bonesFor, instrumentParts, type Playing, sitsToPlay } from "./instruments.ts";
import {
  atDetail,
  blob,
  type FigurePart,
  lathe,
  leaf,
  limb,
  lock,
  merged,
  pack,
  paint,
  place,
  ring,
  segments,
  type V3,
} from "./figureKit.ts";

// --------------------------------------------------------------------------- builds

/** Proportions, in metres. The head is the same size for everyone, as in the lineup. */
interface Frame {
  thigh: number;
  shin: number;
  /** Chest bone to the base of the neck. */
  torso: number;
  /** Half the shoulders' width. */
  shoulder: number;
  upper: number;
  fore: number;
  /** How round the body is: 1 for a slim girl. */
  girth: number;
}

export type Build = "girl" | "boy" | "woman" | "man" | "grandmother" | "elder" | "child";

const FRAMES: Record<Build, Frame> = {
  girl: { thigh: 0.26, shin: 0.26, torso: 0.4, shoulder: 0.19, upper: 0.16, fore: 0.17, girth: 1 },
  boy: { thigh: 0.3, shin: 0.3, torso: 0.43, shoulder: 0.2, upper: 0.18, fore: 0.18, girth: 1.04 },
  woman: {
    thigh: 0.35,
    shin: 0.35,
    torso: 0.45,
    shoulder: 0.2,
    upper: 0.2,
    fore: 0.2,
    girth: 1.02,
  },
  man: {
    thigh: 0.36,
    shin: 0.36,
    torso: 0.48,
    shoulder: 0.22,
    upper: 0.21,
    fore: 0.21,
    girth: 1.12,
  },
  grandmother: {
    thigh: 0.26,
    shin: 0.27,
    torso: 0.42,
    shoulder: 0.2,
    upper: 0.17,
    fore: 0.17,
    girth: 1.18,
  },
  elder: {
    thigh: 0.33,
    shin: 0.33,
    torso: 0.47,
    shoulder: 0.22,
    upper: 0.2,
    fore: 0.2,
    girth: 1.12,
  },
  child: {
    thigh: 0.2,
    shin: 0.2,
    torso: 0.34,
    shoulder: 0.17,
    upper: 0.13,
    fore: 0.14,
    girth: 0.95,
  },
};

/** How high the hips are on a chair. */
export const SEAT = 0.41;

/** How high a build's hips stand above the ground. */
export const hipHeight = (build: Build) => 0.02 + FRAMES[build].thigh + FRAMES[build].shin;

const skeletons = new Map<Build, Skeleton>();

/** A build's skeleton: the same bones as everyone (characters.ts), its own proportions. */
export function skeletonFor(build: Build): Skeleton {
  const known = skeletons.get(build);
  if (known) return known;
  const f = FRAMES[build];
  const hip = 0.075 * f.girth;
  const s: Skeleton = {
    root: [null, [0, 0, 0]],
    hips: ["root", [0, hipHeight(build), 0]],
    chest: ["hips", [0, 0.05, 0]],
    head: ["chest", [0, f.torso, 0]],
    tail: ["head", [0, 0.06, -0.05]],
    tail2: ["tail", [0, -0.2, 0]],
    armL: ["chest", [f.shoulder, f.torso - 0.09, 0]],
    foreL: ["armL", [0, -f.upper, 0]],
    armR: ["chest", [-f.shoulder, f.torso - 0.09, 0]],
    foreR: ["armR", [0, -f.upper, 0]],
    prop: ["foreR", [0, -f.fore, 0.02]],
    thighL: ["hips", [hip, -0.02, 0]],
    shinL: ["thighL", [0, -f.thigh, 0]],
    thighR: ["hips", [-hip, -0.02, 0]],
    shinR: ["thighR", [0, -f.thigh, 0]],
    pet: ["root", [0.6, 0, 0.35]],
    petFront: ["pet", [0, 0.24, 0.15]],
    petBack: ["pet", [0, 0.24, -0.13]],
    bike: ["root", [0, 0, 0.18]],
  };
  skeletons.set(build, s);
  return s;
}

// --------------------------------------------------------------------------- the spec

/** Three shades of one colour: in shadow, in the light, and catching the sun. */
export interface Tones {
  base: string;
  dark: string;
  light: string;
}

export type HairStyle =
  | "curls-long"
  | "curls-short"
  | "bun-white"
  | "buns-bow"
  | "waves-long"
  | "cropped"
  | "messy"
  | "bob";

export type Held =
  | "none"
  | "basket"
  | "cane"
  | "tray"
  | "cup"
  | "book"
  | "accordion"
  | "guitar"
  | "watch"
  | "flowers"
  | "bags"
  | "case";

export interface PersonSpec {
  build: Build;
  skin: string;
  hair: Tones;
  style: HairStyle;
  /** A small accent in the hair: a bow, or a leaf. */
  hairBow?: string;
  hat?: { kind: "beret" | "flatcap" | "headphones"; tones: Tones };
  iris?: string;
  glasses?: boolean;
  beard?: boolean;
  /** Sunglasses pushed up into the hair. */
  shades?: boolean;
  earrings?: boolean;
  /** Older eyes: smaller and smiling. */
  old?: boolean;
  /** Shirt, blouse or sweater: shows at the neck, the cuffs and under an open coat. */
  top: string;
  /** Puffed sleeves, for a blouse worn without a coat. */
  puffed?: boolean;
  coat?: {
    tones: Tones;
    /** Below the waist, in metres: 0.05 a jacket, 0.5 or more a long coat. */
    length: number;
    open: boolean;
    buttons?: string;
    belt?: boolean;
  };
  vest?: string;
  scarf?: Tones;
  shawl?: Tones;
  bowTie?: string;
  suspenders?: string;
  apron?: { colour: string; long: boolean };
  skirt?: { tones: Tones; length: number; ruffle?: string };
  trousers?: { colour: string; cuffs?: string; wide?: boolean };
  /** Tights or socks under a skirt. */
  legs?: string;
  shoes: { colour: string; boots: boolean };
  bag?: { kind: "satchel" | "backpack" | "guitar"; tones: Tones };
  held?: Held;
  /** Where their free hands go, as in the lineup: in their coat pockets, or on their straps. */
  hands?: "pockets" | "straps";
}

// --------------------------------------------------------------------------- colours

const EYE = { dark: "#17132a", white: "#fffffe", glint: "#fffffe" };
const BLUSH = "#f79a7a";
const MOUTH = "#c96b61";
const GOLD = "#ffe08a";
const SOLE = "#39302d";
const WICKER = { base: "#c88843", dark: "#a47926" };
const ROSES = ["#f2a6c4", "#ee828a", "#fce3ba", "#ee628e"] as const;

// --------------------------------------------------------------------------- the head

const FACE = { at: [0, 0.21, 0.012] as V3, r: [0.2, 0.2, 0.19] as V3 };
const CAP = { at: [0, 0.245, -0.04] as V3, r: [0.222, 0.222, 0.215] as V3 };
const chinTaper = (yRel: number) => {
  const t = Math.max(0, -yRel / FACE.r[1]);
  return { x: 1 - 0.24 * t * t, z: 1 - 0.1 * t * t };
};

function face(skin: string): BufferGeometry {
  const g = new SphereGeometry(1, segments(22, 8), segments(16, 6));
  g.scale(...FACE.r);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const k = chinTaper(pos.getY(i));
    pos.setXYZ(i, pos.getX(i) * k.x, pos.getY(i), pos.getZ(i) * k.z);
  }
  g.translate(...FACE.at);
  g.computeVertexNormals();
  return paint(g, skin);
}

/** How far forward the face's surface is at (x, y). */
function faceZ(x: number, y: number): number {
  const yRel = y - FACE.at[1];
  const k = chinTaper(yRel);
  const u = 1 - (x / (FACE.r[0] * k.x)) ** 2 - (yRel / FACE.r[1]) ** 2;
  return FACE.at[2] + FACE.r[2] * k.z * Math.sqrt(Math.max(0, u));
}

/** Where a point on the hair's cap is, at an angle round the head and a height. */
function onCap(a: number, y: number, out = 0): V3 {
  const yRel = (y - CAP.at[1]) / CAP.r[1];
  const k = Math.sqrt(Math.max(0, 1 - yRel * yRel));
  return [(CAP.r[0] + out) * k * Math.sin(a), y, CAP.at[2] + (CAP.r[2] + out) * k * Math.cos(a)];
}

/** The guide's eyes, brows, blush and smile; older people's eyes are smaller and smiling. */
function features(p: PersonSpec): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const iris = p.iris ?? "#572626";
  for (const s of [1, -1]) {
    const x = s * 0.082;
    const y = 0.17;
    const turn: V3 = [0, Math.atan2(x, faceZ(x, y) - FACE.at[2]) * 0.9, 0];
    const out = (dx: number, dy: number, dz: number): V3 => [
      x + dx,
      y + dy,
      faceZ(x + dx, y + dy) + dz,
    ];
    if (p.old) {
      // A smiling, crinkled eye: a dark arc with a glint.
      parts.push(blob(out(0, 0.0, 0.004), [0.034, 0.014, 0.008], EYE.dark, turn, 10));
      parts.push(blob(out(s * -0.01, 0.004, 0.009), [0.007, 0.006, 0.003], EYE.glint, turn, 6));
    } else {
      parts.push(blob(out(0, 0, -0.004), [0.045, 0.046, 0.012], EYE.white, turn, 12));
      parts.push(blob(out(s * -0.004, -0.008, 0.004), [0.034, 0.039, 0.01], iris, turn, 10));
      parts.push(blob(out(s * -0.004, -0.004, 0.008), [0.018, 0.022, 0.006], EYE.dark, turn, 8));
      parts.push(blob(out(s * -0.015, 0.012, 0.012), [0.011, 0.012, 0.004], EYE.glint, turn, 6));
      parts.push(blob(out(0, 0.046, 0.008), [0.05, 0.009, 0.009], EYE.dark, turn, 10));
    }
    parts.push(blob(out(s * 0.004, 0.08, 0.006), [0.03, 0.007, 0.006], p.hair.dark, turn, 8));
    parts.push(blob(out(s * 0.035, -0.058, 0.001), [0.022, 0.009, 0.006], BLUSH, turn, 8));
    if (p.glasses) {
      parts.push(ring(out(0, 0, 0.018), 0.05, 0.006, "#39302d", 1, [Math.PI / 2, turn[1], 0]));
    }
    if (p.earrings)
      parts.push(ring([s * 0.19, 0.08, 0.02], 0.022, 0.005, GOLD, 1, [0, 0, Math.PI / 2]));
  }
  if (p.glasses)
    parts.push(
      limb(
        [-0.03, 0.175, faceZ(0, 0.175) + 0.02],
        [0.03, 0.175, faceZ(0, 0.175) + 0.02],
        0.005,
        0.005,
        "#39302d",
      ),
    );
  if (p.beard) {
    // A white moustache and a short round beard.
    for (const s of [1, -1])
      parts.push(
        blob(
          [s * 0.035, 0.105, faceZ(s * 0.035, 0.105) + 0.01],
          [0.045, 0.018, 0.02],
          p.hair.light,
          [0, 0, s * -0.25],
          10,
        ),
      );
    parts.push(
      blob([0, 0.05, faceZ(0, 0.05) - 0.02], [0.12, 0.09, 0.08], p.hair.base, undefined, 12),
    );
  } else {
    parts.push(blob([0, 0.093, faceZ(0, 0.093)], [0.015, 0.006, 0.007], MOUTH, undefined, 8));
  }
  return parts;
}

/** A small round curl of hair at a point. */
const curl = (at: V3, r: number, hex: string) => blob(at, [r, r * 0.9, r], hex, undefined, 9);

/** The hair, on the head bone; long hair's lower half hangs on the tail bone (hairEnds). */
function hair(p: PersonSpec): BufferGeometry[] {
  const { base, dark, light } = p.hair;
  const parts: BufferGeometry[] = [];
  parts.push(blob(CAP.at, CAP.r, base, undefined, 20));
  const tone = (i: number) => (i % 3 === 1 ? dark : i % 5 === 2 ? light : base);
  switch (p.style) {
    case "curls-short":
    case "curls-long": {
      // Curls all over the crown and down to the ears, and a curly fringe.
      let i = 0;
      for (let y = 0.47; y > 0.15; y -= 0.065)
        for (let a = -2.8; a <= 2.8; a += 0.55) {
          if (Math.abs(a) < 1.0 && y < 0.33) continue;
          parts.push(curl(onCap(a + (i % 2) * 0.2, y, 0.01), 0.058, tone(i++)));
        }
      for (const x of [-0.13, -0.065, 0, 0.065, 0.13])
        parts.push(
          curl([x, 0.33 + (x === 0 ? 0 : 0.015), faceZ(x, 0.33) + 0.03], 0.055, tone(i++)),
        );
      break;
    }
    case "messy": {
      // Tousled locks all round; those over the forehead stop above the brows.
      for (let k = 0; k < 14; k++) {
        const a = -Math.PI + (Math.PI * 2 * k) / 14;
        const front = Math.abs(a) < 1.0;
        const f = k % 2 === 0 ? 0.025 : -0.01;
        const end = front ? 0.29 + f * 0.5 : 0.16 + f;
        parts.push(
          lock(
            [
              onCap(a, 0.47, -0.12),
              onCap(a, 0.4, 0),
              onCap(a, (0.4 + end) / 2, 0.012),
              onCap(a, end, 0.03 + f),
            ],
            0.07,
            0.022,
            tone(k),
          ),
        );
      }
      break;
    }
    case "cropped": {
      // Short at the sides and back, under a cap.
      for (let k = 0; k < 9; k++) {
        const a = 1.2 + (3.9 * k) / 8;
        parts.push(lock([onCap(a, 0.34, 0), onCap(a, 0.2, 0.012)], 0.05, 0.03, tone(k)));
      }
      break;
    }
    case "bun-white":
    case "buns-bow": {
      // Swept up from a soft fringe into a bun.
      for (let k = 0; k < 7; k++) {
        const x = -0.15 + k * 0.05;
        parts.push(curl([x, 0.34 - Math.abs(x) * 0.4, faceZ(x, 0.34) + 0.02], 0.05, tone(k)));
      }
      for (const s of [1, -1]) parts.push(curl([s * 0.2, 0.2, 0.03], 0.055, base));
      if (p.style === "bun-white") {
        parts.push(blob([0, 0.5, -0.05], [0.12, 0.09, 0.11], base, undefined, 14));
        parts.push(curl([0.05, 0.56, -0.03], 0.05, light));
      } else {
        parts.push(blob([0, 0.42, -0.2], [0.1, 0.1, 0.09], base, undefined, 14));
        parts.push(curl([0.06, 0.46, -0.24], 0.045, light));
        // Wisps beside the face.
        for (const s of [1, -1])
          parts.push(
            lock(
              [
                [s * 0.17, 0.3, 0.1],
                [s * 0.2, 0.18, 0.1],
                [s * 0.19, 0.08, 0.06],
              ],
              0.03,
              0.01,
              base,
            ),
          );
      }
      // On the side of her head, seen from the front, as in the lineup.
      if (p.hairBow) bow(parts, [0.15, 0.43, -0.02], 0.6, p.hairBow);
      break;
    }
    case "waves-long":
    case "bob": {
      // Parted in the middle and falling round the face.
      for (const s of [1, -1])
        for (let k = 0; k < 3; k++) {
          // Out from the parting, then down beside the face, never over it.
          const x = s * (0.15 + k * 0.03);
          parts.push(
            lock(
              [
                [s * 0.02, 0.47, CAP.at[2] + 0.2],
                [s * (0.08 + k * 0.03), 0.43, 0.17 - k * 0.02],
                [x, 0.33, 0.12 - k * 0.02],
                [x * 1.25, 0.17, 0.07 - k * 0.02],
                [x * 1.3, 0.04, 0.04 - k * 0.02],
              ],
              0.055,
              0.025,
              tone(k),
            ),
          );
        }
      for (let k = 0; k < 9; k++) {
        // Round the back of the head (an angle of 0 is the face).
        const a = Math.PI - 2.0 + (4.0 * k) / 8;
        const end = p.style === "bob" ? 0.05 : 0.04;
        parts.push(
          lock(
            [onCap(a, 0.44, -0.05), onCap(a, 0.3, 0.005), onCap(a, end, 0.02)],
            0.08,
            0.06,
            tone(k),
          ),
        );
      }
      break;
    }
  }
  if (p.style === "curls-long") {
    // Long curls to the shoulders, round the sides and back.
    let i = 0;
    for (let k = 0; k <= 10; k++) {
      const a = 1.15 + (k / 10) * (Math.PI * 2 - 2.3);
      for (const y of [0.14, 0.05, -0.04]) {
        const r = 0.22 + (0.14 - y) * 0.25;
        parts.push(curl([r * Math.sin(a), y, CAP.at[2] + r * Math.cos(a)], 0.062, tone(i++)));
      }
    }
  }
  if (p.shades) {
    for (const s of [1, -1])
      parts.push(blob([s * 0.065, 0.45, 0.12], [0.05, 0.035, 0.015], EYE.dark, [-0.5, 0, 0], 10));
  }
  if (p.hat) parts.push(...hat(p.hat.kind, p.hat.tones));
  return parts;
}

/** A bow of two loops and a knot, `size` 1 for the visitor's. */
function bow(parts: BufferGeometry[], at: V3, size: number, hex: string) {
  for (const s of [1, -1])
    parts.push(
      blob(
        [at[0] + s * 0.07 * size, at[1], at[2]],
        [0.07 * size, 0.05 * size, 0.035 * size],
        hex,
        [0.15, 0, s * 0.3],
        10,
      ),
    );
  parts.push(blob(at, [0.03 * size, 0.035 * size, 0.03 * size], hex, undefined, 8));
}

function hat(kind: "beret" | "flatcap" | "headphones", t: Tones): BufferGeometry[] {
  switch (kind) {
    case "beret":
      // A soft red beret, tipped to one side, with its little stalk.
      return [
        blob([0.03, 0.43, -0.03], [0.27, 0.09, 0.26], t.base, [0.1, 0, -0.22], 18),
        ring([0.0, 0.39, -0.02], 0.2, 0.025, t.dark, 1, [0.1, 0, -0.18]),
        limb([0.06, 0.5, -0.04], [0.07, 0.54, -0.04], 0.012, 0.01, t.dark),
      ];
    case "flatcap":
      // A tweed flat cap: a soft crown pulled forward over a short brim.
      return [
        blob([0, 0.42, -0.01], [0.245, 0.1, 0.25], t.base, [0.18, 0, 0], 16),
        blob([0, 0.395, 0.2], [0.17, 0.025, 0.1], t.dark, [0.25, 0, 0], 12),
        blob([0, 0.47, 0.05], [0.15, 0.03, 0.15], t.light, [0.18, 0, 0], 10),
      ];
    case "headphones":
      // Big round headphones over the hair: a band across the crown, a cup over each ear.
      return [
        lock(
          [
            [-0.31, 0.26, -0.02],
            [-0.27, 0.48, -0.03],
            [0, 0.585, -0.04],
            [0.27, 0.48, -0.03],
            [0.31, 0.26, -0.02],
          ],
          0.028,
          0.028,
          t.dark,
        ),
        ...[1, -1].flatMap((s) => [
          blob([s * 0.315, 0.21, -0.02], [0.055, 0.09, 0.09], t.base, undefined, 12),
          blob([s * 0.35, 0.21, -0.02], [0.02, 0.062, 0.062], t.light, undefined, 8),
        ]),
      ];
  }
}

function head(p: PersonSpec): BufferGeometry[] {
  return [
    limb([0, -0.06, -0.01], [0, 0.06, 0], 0.05, 0.05, p.skin),
    face(p.skin),
    ...features(p),
    ...hair(p),
  ];
}

/** Long hair's lower half, which swings: in the tail bone's frame. */
function hairEnds(p: PersonSpec, skeleton: Skeleton): BufferGeometry[] {
  const [ox, oy, oz] = skeleton.tail[1];
  const local = ([x, y, z]: V3): V3 => [x - ox, y - oy, z - oz];
  const { base, dark, light } = p.hair;
  const parts: BufferGeometry[] = [];
  if (p.style === "waves-long") {
    // Long waves to the middle of the back.
    parts.push(blob(local([0, -0.12, -0.17]), [0.22, 0.24, 0.1], dark));
    for (let k = 0; k < 9; k++) {
      const a = -1.6 + (3.2 * k) / 8;
      const sx = Math.sin(a);
      const cz = -Math.cos(a);
      const w = 0.02 * (k % 2 === 0 ? 1 : -1);
      const pts: V3[] = [
        [0.215 * sx, 0.06, -0.05 + 0.215 * cz],
        [0.235 * sx + w, -0.08, -0.07 + 0.235 * cz],
        [0.24 * sx - w, -0.22, -0.08 + 0.24 * cz],
        [0.235 * sx + w, -0.34, -0.07 + 0.235 * cz],
      ];
      parts.push(
        lock(pts.map(local), 0.08, 0.035, k % 3 === 1 ? dark : k % 4 === 2 ? light : base),
      );
    }
  }
  if (p.style === "buns-bow") {
    parts.push(
      lock(
        [
          [0, 0.36, -0.25],
          [0.02, 0.22, -0.27],
          [0.04, 0.1, -0.24],
        ].map((q) => local(q as V3)),
        0.05,
        0.02,
        base,
      ),
    );
  }
  return parts;
}

// --------------------------------------------------------------------------- the body

/** A torso garment's profile (radius, height) for a frame, from the visitor's coat. */
function torsoProfile(f: Frame, grow: number): [number, number][] {
  const h = f.torso / 0.4;
  const g = f.girth;
  return [
    [0, -0.05],
    [0.128 * g + grow, -0.05],
    [0.132 * g + grow, 0.03 * h],
    [0.142 * g + grow, 0.13 * h],
    [0.145 * g + grow, 0.22 * h],
    [(0.135 * g + grow) * (f.shoulder / 0.19), 0.28 * h],
    [(0.108 * g + grow) * (f.shoulder / 0.19), 0.33 * h],
    [0.065 + grow, f.torso - 0.04],
    [0, f.torso - 0.03],
  ];
}

function chest(p: PersonSpec, f: Frame): BufferGeometry[] {
  const parts: BufferGeometry[] = [lathe(torsoProfile(f, 0), p.top, 0.8)];
  const front = 0.112 * f.girth;
  const top = f.torso;
  if (p.vest) parts.push(lathe(torsoProfile(f, 0.006).slice(0, 6), p.vest, 0.8));
  if (p.coat) {
    const c = p.coat.tones;
    parts.push(lathe(torsoProfile(f, 0.012), c.base, 0.82));
    if (p.coat.open) {
      // Open over what is beneath: the top shows down the middle, edged by lapels.
      parts.push(
        blob([0, top * 0.45, front], [0.06, top * 0.42, 0.03], p.vest ?? p.top, undefined, 12),
      );
      for (const s of [1, -1])
        parts.push(
          lock(
            [
              [s * 0.06, top - 0.06, front - 0.005],
              [s * 0.075, top * 0.55, front + 0.01],
              [s * 0.08, -0.04, front + 0.005],
            ],
            0.016,
            0.016,
            c.dark,
          ),
        );
    } else {
      for (const s of [1, -1])
        for (const y of [0.04, 0.13, 0.22].map((k) => (k * top) / 0.4))
          parts.push(
            blob(
              [s * 0.045, y, front + 0.012],
              [0.012, 0.012, 0.008],
              p.coat.buttons ?? c.dark,
              undefined,
              8,
            ),
          );
      parts.push(
        lock(
          [
            [0, top - 0.06, front + 0.004],
            [0, -0.04, front + 0.01],
          ],
          0.008,
          0.008,
          c.dark,
        ),
      );
    }
    // A collar round the neck.
    parts.push(ring([0, top - 0.06, 0.0], 0.085, 0.025, c.dark, 0.95, [-0.2, 0, 0]));
    if (p.coat.belt) parts.push(ring([0, 0.0, 0], 0.137 * f.girth, 0.016, c.dark, 0.82));
  }
  if (p.shawl) {
    // A fringed shawl over the shoulders, coming to a point in front, with roses on it.
    const t = p.shawl;
    parts.push(
      lathe(
        [
          [0.075, top - 0.0],
          [0.19 * f.girth, top - 0.035],
          [0.245 * f.girth, top - 0.11],
          [0.255 * f.girth, top - 0.29],
          [0.23 * f.girth, top - 0.31],
        ],
        t.base,
        0.86,
      ),
    );
    parts.push(blob([0, top * 0.4, front + 0.01], [0.1, top * 0.36, 0.035], t.base, undefined, 12));
    // Little roses printed all over it, and a fringe round its edge.
    const g = f.girth;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + (k % 2) * 0.2;
      const y = top - (k % 2 ? 0.2 : 0.12);
      const r = (k % 2 ? 0.258 : 0.25) * g;
      parts.push(
        blob(
          [r * Math.sin(a), y, r * 0.86 * Math.cos(a)],
          [0.022, 0.02, 0.022],
          t.light,
          undefined,
          6,
        ),
      );
    }
    for (const [x, y] of [
      [0.05, top * 0.52],
      [-0.04, top * 0.66],
      [0.0, top * 0.3],
    ] as const)
      parts.push(blob([x, y, front + 0.045], [0.022, 0.02, 0.012], t.light, undefined, 6));
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      const r = 0.235 * g;
      const at: V3 = [r * Math.sin(a), top - 0.31, r * 0.86 * Math.cos(a)];
      parts.push(limb(at, [at[0] * 1.02, at[1] - 0.045, at[2] * 1.02], 0.008, 0.006, t.dark));
    }
  }
  if (p.scarf) {
    const t = p.scarf;
    parts.push(ring([0, top - 0.04, 0.005], 0.08, 0.04, t.base, 0.95));
    parts.push(ring([0, top - 0.08, 0.01], 0.1, 0.035, t.dark, 0.9, [0.12, 0, 0]));
    for (const [x, len] of [
      [0.045, 0.24],
      [-0.03, 0.18],
    ] as const)
      parts.push(
        lock(
          [
            [x, top - 0.06, front - 0.01],
            [x * 1.3, top - 0.12, front + 0.015],
            [x * 1.4, top - 0.06 - len, front + 0.01],
          ],
          0.035,
          0.028,
          t.base,
        ),
      );
  }
  if (p.bowTie) {
    for (const s of [1, -1])
      parts.push(
        blob(
          [s * 0.025, top - 0.06, front + 0.01],
          [0.028, 0.018, 0.012],
          p.bowTie,
          [0, 0, s * 0.4],
          8,
        ),
      );
  }
  if (p.suspenders) {
    for (const s of [1, -1])
      parts.push(
        lock(
          [
            [s * 0.07, -0.04, front + 0.002],
            [s * 0.08, top * 0.6, front + 0.01],
            [s * 0.09, top - 0.06, 0.02],
            [s * 0.08, top * 0.6, -front - 0.005],
            [s * 0.07, -0.04, -front],
          ],
          0.011,
          0.011,
          p.suspenders,
        ),
      );
  }
  if (p.bag) parts.push(...bag(p.bag.kind, p.bag.tones, f));
  return parts;
}

function bag(kind: "satchel" | "backpack" | "guitar", t: Tones, f: Frame): BufferGeometry[] {
  const top = f.torso;
  const back = -0.12 * f.girth;
  switch (kind) {
    case "backpack":
      return [
        pack([0, top * 0.45, back - 0.06], [0.27, top * 0.72, 0.11], 0.045, t.base),
        pack([0, top * 0.68, back - 0.12], [0.276, top * 0.32, 0.022], 0.012, t.dark, [0.08, 0, 0]),
        pack([0, top * 0.2, back - 0.12], [0.16, top * 0.18, 0.02], 0.01, t.dark),
        ...[1, -1].map((s) =>
          lock(
            [
              [s * 0.085, top * 0.75, back - 0.01],
              [s * 0.095, top - 0.02, 0.0],
              [s * 0.09, top * 0.8, 0.11 * f.girth],
              [s * 0.085, top * 0.2, 0.11 * f.girth],
            ],
            0.013,
            0.012,
            t.dark,
          ),
        ),
      ];
    case "satchel":
      // A crossbody satchel at the hip, its strap across the chest.
      return [
        pack([0.16 * f.girth, -0.06, 0.05], [0.07, 0.16, 0.19], 0.025, t.base, [0, 0.3, 0]),
        pack([0.18 * f.girth, -0.02, 0.06], [0.04, 0.1, 0.19], 0.012, t.dark, [0, 0.3, 0]),
        lock(
          [
            [0.15 * f.girth, 0.0, 0.1],
            [0.05, top * 0.5, 0.12 * f.girth],
            [-0.1, top - 0.04, 0.06],
            [-0.12, top - 0.02, -0.08],
            [0.1, 0.05, -0.13],
          ],
          0.012,
          0.012,
          t.dark,
        ),
      ];
    case "guitar":
      // A guitar case slung across her back, as in the lineup: its round body low on her
      // right, showing beside her from the front, its neck rising past her head.
      return [
        blob([-0.17, -0.1, back - 0.07], [0.16, 0.23, 0.08], t.base, [0, 0, -0.22], 14),
        blob([-0.11, top * 0.38, back - 0.07], [0.12, 0.15, 0.07], t.base, [0, 0, -0.22], 12),
        limb([-0.09, top * 0.5, back - 0.07], [0.02, top + 0.3, back - 0.08], 0.05, 0.045, t.base),
        ring([-0.17, -0.1, back - 0.07], 0.13, 0.01, t.light, 0.6, [Math.PI / 2, 0, -0.22]),
        ...[1, -1].map((s) =>
          lock(
            [
              [s * 0.08, top * 0.7, back - 0.04],
              [s * 0.095, top - 0.02, 0.0],
              [s * 0.09, top * 0.8, 0.11 * f.girth],
              [s * 0.085, top * 0.2, 0.11 * f.girth],
            ],
            0.013,
            0.012,
            t.dark,
          ),
        ),
      ];
  }
}

function hips(p: PersonSpec, f: Frame): BufferGeometry[] {
  const g = f.girth;
  const parts: BufferGeometry[] = [];
  const under = p.trousers?.colour ?? p.skirt?.tones.base ?? p.legs ?? p.top;
  parts.push(blob([0, -0.045, 0], [0.13 * g, 0.075, 0.1 * g], under, undefined, 14));
  if (p.skirt) {
    const { tones, length, ruffle } = p.skirt;
    parts.push(
      lathe(
        [
          [0.126 * g, 0.08],
          [0.136 * g, 0.02],
          [0.17 * g, -length * 0.45],
          [0.2 * g, -length],
          [0.19 * g, -length - 0.012],
          [0.15 * g, -length - 0.006],
        ],
        tones.base,
        0.86,
      ),
    );
    // Soft pleats: darker folds down the skirt.
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      parts.push(
        lock(
          [
            [0.14 * g * Math.sin(a), 0.0, 0.12 * g * Math.cos(a)],
            [0.198 * g * Math.sin(a), -length + 0.01, 0.172 * g * Math.cos(a)],
          ],
          0.008,
          0.006,
          tones.dark,
        ),
      );
    }
    if (ruffle) parts.push(ring([0, -length - 0.01, 0], 0.2 * g, 0.018, ruffle, 0.86));
  }
  if (p.coat && p.coat.length > 0.02) {
    const L = p.coat.length;
    const c = p.coat.tones;
    parts.push(
      lathe(
        [
          [0.13 * g, 0.1],
          [0.14 * g, 0.03],
          [(0.145 + L * 0.03) * g, -L * 0.4],
          [(0.15 + L * 0.06) * g, -L],
          [(0.14 + L * 0.06) * g, -L - 0.012],
          [(0.13 + L * 0.05) * g, -L - 0.006],
        ],
        c.base,
        0.86,
      ),
    );
    if (p.coat.open)
      parts.push(
        lock(
          [
            [0, 0.05, 0.13 * g],
            [0, -L, (0.15 + L * 0.06) * g * 0.86 + 0.005],
          ],
          0.01,
          0.012,
          c.dark,
        ),
      );
  }
  if (p.apron) {
    // A long apron to the shins, or one to just above a skirt's hem.
    const L = p.apron.long ? hipFrac(p.build) * 0.85 : p.skirt ? p.skirt.length - 0.05 : 0.28;
    parts.push(
      pack(
        [0, 0.03 - L / 2, 0.11 * g + (p.apron.long ? 0.01 : 0.02)],
        [0.26 * g, L, 0.02],
        0.01,
        p.apron.colour,
        [-0.06, 0, 0],
      ),
    );
    parts.push(ring([0, 0.04, 0], 0.135 * g, 0.012, p.apron.colour, 0.85));
  }
  return parts;
}

const hipFrac = (build: Build) => hipHeight(build) - 0.02;

function arm(p: PersonSpec, f: Frame): BufferGeometry[] {
  const sleeve = p.coat?.tones.base ?? p.top;
  const r = p.puffed ? 0.07 : 0.06;
  return [limb([0, 0.02, 0], [0, -f.upper, 0], r * Math.sqrt(f.girth), 0.052, sleeve)];
}

function forearm(p: PersonSpec, f: Frame): BufferGeometry[] {
  const sleeve = p.coat?.tones.base ?? p.top;
  const cuff = p.coat ? p.coat.tones.dark : p.top;
  return [
    limb([0, 0, 0], [0, -f.fore + 0.05, 0], 0.052, 0.054, sleeve),
    ring([0, -f.fore + 0.045, 0], 0.05, 0.015, cuff),
    blob([0, -f.fore + 0.008, 0.006], [0.036, 0.042, 0.034], p.skin, undefined, 10),
  ];
}

function thigh(p: PersonSpec, f: Frame): BufferGeometry[] {
  const t = p.trousers;
  const colour = t?.colour ?? p.legs ?? p.skin;
  return [
    limb([0, 0.03, 0], [0, -f.thigh, 0], t?.wide ? 0.07 : 0.06, t?.wide ? 0.064 : 0.05, colour),
  ];
}

function shin(p: PersonSpec, f: Frame): BufferGeometry[] {
  const t = p.trousers;
  const colour = t?.colour ?? p.legs ?? p.skin;
  const L = f.shin;
  const parts = [
    limb([0, 0, 0], [0, -L + 0.1, 0], t?.wide ? 0.064 : 0.05, t?.wide ? 0.07 : 0.046, colour),
  ];
  if (t?.cuffs) parts.push(ring([0, -L + 0.11, 0], t.wide ? 0.068 : 0.052, 0.016, t.cuffs));
  const shoe = p.shoes.colour;
  if (p.shoes.boots)
    parts.push(
      lathe(
        [
          [0.05, -L + 0.14],
          [0.054, -L + 0.12],
          [0.055, -L + 0.04],
          [0.05, -L + 0.012],
          [0, -L + 0.008],
        ],
        shoe,
        1,
      ),
    );
  parts.push(blob([0, -L + 0.02, 0.032], [0.056, 0.044, 0.09], shoe, undefined, 12));
  parts.push(blob([0, -L - 0.016, 0.032], [0.058, 0.013, 0.092], SOLE, undefined, 10));
  return parts;
}

// --------------------------------------------------------------------------- held

/** What they hold, in the hand's frame (the prop bone). */
function held(what: Held, f: Frame, build: Build): BufferGeometry[] {
  switch (what) {
    case "none":
      return [];
    case "flowers": {
      // A big bunch of roses wrapped in paper, held upright in front of her.
      const parts = [
        limb([0, -0.08, 0.04], [0, 0.1, 0.06], 0.022, 0.085, "#fce3ba"),
        place(leaf(0.1, 0.05, "#5a7a3a"), [0.06, 0.12, 0.06], [1, 1, 1], [-0.8, 0.6, 0]),
        place(leaf(0.1, 0.05, "#5a7a3a"), [-0.06, 0.12, 0.06], [1, 1, 1], [-0.8, -0.6, 0]),
      ];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const c = ROSES[k % ROSES.length] ?? "#f2a6c4";
        parts.push(
          blob(
            [0.065 * Math.cos(a), 0.15, 0.06 + 0.055 * Math.sin(a)],
            [0.042, 0.038, 0.042],
            c,
            undefined,
            8,
          ),
        );
      }
      parts.push(blob([0, 0.19, 0.06], [0.045, 0.04, 0.045], ROSES[1], undefined, 8));
      return parts;
    }
    case "basket": {
      // A wicker basket of roses on her arm.
      const parts = [
        ring([0, -0.04, 0.03], 0.09, 0.01, WICKER.dark, 1, [0, 0, Math.PI / 2]),
        lathe(
          [
            [0.09, -0.24],
            [0.15, -0.21],
            [0.17, -0.12],
            [0.16, -0.12],
            [0, -0.13],
          ],
          WICKER.base,
          0.7,
          [0, 0, 0.03],
        ),
        ring([0, -0.12, 0.03], 0.165, 0.014, WICKER.dark, 0.7),
      ];
      ROSES.forEach((c, i) => {
        const a = (i / ROSES.length) * Math.PI * 2;
        parts.push(
          blob(
            [0.08 * Math.cos(a), -0.09, 0.03 + 0.05 * Math.sin(a)],
            [0.04, 0.035, 0.04],
            c,
            undefined,
            8,
          ),
        );
      });
      parts.push(leaf(0.08, 0.04, "#5a7a3a"));
      return parts;
    }
    case "cane": {
      // Down from the hand to the ground, with the arms hanging.
      const down = hipHeight(build) + 0.05 + f.torso - 0.09 - f.upper - f.fore - 0.01;
      return [
        limb([0, 0.04, 0.02], [0, -down, 0.06], 0.016, 0.014, "#7d514a"),
        lock(
          [
            [0, 0.04, 0.02],
            [0, 0.08, 0.06],
            [0, 0.04, 0.11],
          ],
          0.018,
          0.016,
          "#7d514a",
        ),
      ];
    }
    case "tray":
      return [
        lathe(
          [
            [0, 0.01],
            [0.17, 0.01],
            [0.18, 0.03],
            [0.17, 0.03],
            [0, 0.02],
          ],
          "#39302d",
          1,
          [0, 0.02, 0.12],
        ),
        ...[-0.06, 0.06].flatMap((x) => [
          lathe(
            [
              [0.03, 0.03],
              [0.04, 0.08],
              [0, 0.08],
            ],
            "#fffffe",
            1,
            [x, 0.02, 0.12],
          ),
          ring([x, 0.03, 0.12], 0.05, 0.008, "#fffffe"),
        ]),
      ];
    case "cup":
      return [
        lathe(
          [
            [0.028, -0.03],
            [0.035, 0.04],
            [0, 0.04],
          ],
          "#fffffe",
          1,
          [0, 0.02, 0.04],
        ),
      ];
    case "book":
      return [pack([0, 0, 0.06], [0.16, 0.2, 0.03], 0.006, "#84233b", [-0.6, 0, 0])];
    case "watch":
      return [ring([0, 0.06, 0], 0.045, 0.01, GOLD)];
    case "accordion":
      return [
        pack([0.21, 0.05, 0.16], [0.42, 0.24, 0.16], 0.02, "#ae3b41"),
        ...[0.08, 0.16, 0.26, 0.34].map((x) =>
          pack([x, 0.05, 0.245], [0.02, 0.24, 0.01], 0.004, "#fce3ba"),
        ),
      ];
    case "guitar":
      // An acoustic guitar across the body: a round wooden body by the strumming hand,
      // its neck reaching over to the other hand.
      return [
        blob([0.06, 0.02, 0.13], [0.15, 0.13, 0.05], "#c88843", [0, 0, 0.5], 14),
        blob([0.17, 0.1, 0.13], [0.11, 0.1, 0.045], "#c88843", [0, 0, 0.5], 12),
        blob([0.1, 0.05, 0.18], [0.04, 0.04, 0.01], "#39302d", undefined, 10),
        limb([0.2, 0.12, 0.14], [0.5, 0.3, 0.13], 0.025, 0.022, "#6e3c2f"),
        pack([0.53, 0.32, 0.13], [0.06, 0.08, 0.03], 0.01, "#572626", [0, 0, 0.5]),
      ];
    case "bags":
      return [
        pack([0, -0.15, 0.03], [0.22, 0.24, 0.1], 0.02, "#fce3ba"),
        limb([0, -0.03, 0.03], [0.32, -0.02, 0.04], 0.04, 0.03, "#c88843"),
      ];
    case "case":
      return [pack([0, -0.2, 0.03], [0.1, 0.38, 0.16], 0.04, "#572626")];
  }
}

// --------------------------------------------------------------------------- how they hold things

type Angles = Partial<Record<Bone, [number, number, number]>>;

/**
 * How a person holds their arms, as in the lineup: hands in their pockets, the basket in
 * front in both hands, the tray level at the side, a hand on the cane, the bouquet at the
 * chest, both hands on the backpack's straps. `prop` turns what the right hand holds so it
 * stays upright with the forearm at that angle.
 */
const CARRY: Record<string, { arms: Angles; prop: number }> = {
  pockets: {
    arms: {
      armL: [0.12, 0, 0.16],
      foreL: [-0.6, 0, 0],
      armR: [0.12, 0, -0.16],
      foreR: [-0.6, 0, 0],
    },
    prop: 0,
  },
  basket: {
    arms: {
      armL: [-0.3, 0, -0.18],
      foreL: [-0.85, 0, 0],
      armR: [-0.3, 0, 0.16],
      foreR: [-0.85, 0, 0],
    },
    prop: 1.15,
  },
  tray: { arms: { armR: [0.08, 0, -0.14], foreR: [-1.45, 0, 0] }, prop: 1.37 },
  cane: { arms: { armR: [-0.12, 0, -0.08], foreR: [-0.25, 0, 0] }, prop: 0.37 },
  flowers: {
    arms: {
      armL: [-0.3, 0, -0.05],
      foreL: [-1.2, -0.7, 0],
      armR: [-0.3, 0, 0.05],
      foreR: [-1.2, 0.7, 0],
    },
    prop: 1.6,
  },
  straps: {
    arms: {
      armL: [0.12, 0, 0.1],
      foreL: [-1.85, -0.55, 0],
      armR: [0.12, 0, -0.1],
      foreR: [-1.85, 0.55, 0],
    },
    prop: 0,
  },
};

function carryOf(p: PersonSpec) {
  const what = p.held && p.held in CARRY ? p.held : p.hands;
  return what ? CARRY[what] : undefined;
}

/** The activities in which people carry things their own way: walking and standing about. */
const CARRYING: ReadonlySet<Activity> = new Set(["walk", "stand", "browse"]);

/** A pose with the person's arms set for what they carry, when walking or standing about. */
export function carryPose(p: PersonSpec, activity: Activity, pose: Pose): Pose {
  const carry = CARRYING.has(activity) ? carryOf(p) : undefined;
  if (carry) Object.assign(pose.angles, carry.arms);
  return pose;
}

// --------------------------------------------------------------------------- the dog and the bike

function dog(): [Bone, BufferGeometry[]][] {
  const cream = "#fce3ba";
  const patch = "#b05b35";
  const dark = "#17132a";
  return [
    [
      "pet",
      [
        blob([0, 0.3, 0], [0.11, 0.1, 0.22], cream, undefined, 14),
        blob([0, 0.37, -0.04], [0.1, 0.04, 0.1], patch, undefined, 10),
        blob([0, 0.44, 0.25], [0.1, 0.095, 0.1], cream, undefined, 14),
        blob([0, 0.41, 0.35], [0.05, 0.045, 0.05], cream, undefined, 10),
        blob([0, 0.42, 0.4], [0.02, 0.016, 0.012], dark, undefined, 6),
        ...[1, -1].flatMap((s) => [
          blob([s * 0.07, 0.52, 0.22], [0.03, 0.05, 0.025], patch, [0, 0, s * 0.3], 8),
          blob([s * 0.04, 0.46, 0.34], [0.012, 0.012, 0.006], dark, undefined, 6),
        ]),
        ring([0, 0.37, 0.18], 0.07, 0.012, "#ae3b41", 1, [0.5, 0, 0]),
        lock(
          [
            [0, 0.36, -0.2],
            [0, 0.46, -0.27],
            [0, 0.5, -0.24],
          ],
          0.025,
          0.012,
          cream,
        ),
      ],
    ],
    [
      "petFront",
      [1, -1].map((s) => limb([s * 0.06, 0, 0], [s * 0.06, -0.24, 0], 0.03, 0.03, cream)),
    ],
    [
      "petBack",
      [1, -1].map((s) => limb([s * 0.06, 0, 0], [s * 0.06, -0.24, 0], 0.033, 0.03, cream)),
    ],
  ];
}

/** A town bicycle with a basket of roses, sized for the rider's build. */
function bike(build: Build): [Bone, BufferGeometry[]][] {
  const h = hipHeight(build);
  const frame = "#c4729a";
  const tyre = "#17132a";
  const r = Math.min(0.33, h * 0.42);
  const parts: BufferGeometry[] = [];
  for (const z of [-0.52, 0.52]) {
    parts.push(ring([0, r, z], r, 0.025, tyre, 1, [0, 0, Math.PI / 2]));
    parts.push(ring([0, r, z], r - 0.03, 0.01, "#a58c98", 1, [0, 0, Math.PI / 2]));
    parts.push(blob([0, r, z], [0.03, 0.04, 0.04], "#a58c98", undefined, 8));
  }
  const seat: V3 = [0, h + 0.02, -0.22];
  const bars: V3 = [0, h + 0.18, 0.42];
  const crank: V3 = [0, r, 0.02];
  for (const [a, b] of [
    [crank, seat],
    [crank, [0, h - 0.04, 0.38]],
    [
      [0, h - 0.04, -0.2],
      [0, h - 0.04, 0.38],
    ],
    [[0, r, -0.52], crank],
    [[0, r, -0.52], seat],
    [[0, r, 0.52], bars],
  ] as [V3, V3][])
    parts.push(limb(a, b, 0.02, 0.02, frame));
  parts.push(blob(seat, [0.06, 0.025, 0.12], "#39302d", undefined, 10));
  parts.push(limb([-0.25, bars[1], bars[2]], [0.25, bars[1], bars[2]], 0.016, 0.016, "#39302d"));
  // The wicker basket on the front, heaped with roses and a few leaves.
  parts.push(pack([0, bars[1] - 0.12, 0.66], [0.3, 0.18, 0.22], 0.04, WICKER.base));
  parts.push(ring([0, bars[1] - 0.03, 0.66], 0.14, 0.014, WICKER.dark, 0.75));
  for (let k = 0; k < 9; k++) {
    const x = -0.1 + (k % 3) * 0.1;
    const z = 0.59 + Math.floor(k / 3) * 0.07;
    const c = ROSES[k % ROSES.length] ?? "#f2a6c4";
    parts.push(
      blob([x, bars[1] + 0.01 + (k % 2) * 0.02, z], [0.045, 0.04, 0.045], c, undefined, 8),
    );
  }
  for (const [x, a] of [
    [-0.13, 0.6],
    [0.13, -0.6],
  ] as const)
    parts.push(place(leaf(0.09, 0.05, "#5a7a3a"), [x, bars[1] + 0.01, 0.62], [1, 1, 1], [0, a, 0]));
  return [["bike", parts]];
}

// --------------------------------------------------------------------------- the figure

/**
 * How to build one bone's part of a person. People who share a part (the same trousers on
 * the same build, say) share its `key`, so the crowd builds and stores it once.
 */
export interface PartRecipe {
  bone: Bone;
  key: string;
  make: () => BufferGeometry[];
}

/** What can come with a person: the dog, the bike, or the instrument they play. */
export type Extra = "dog" | "bike" | Playing;

/** A build's measures for holding an instrument, seated on a chair or standing. */
export function bodyOf(build: Build, seated: boolean): Body {
  const { torso, shoulder, upper, fore } = FRAMES[build];
  return { chest: (seated ? SEAT : hipHeight(build)) + 0.05, torso, shoulder, upper, fore };
}

/** A person's parts, bone by bone; the dog, the bike or their instrument come with them. */
export function personParts(p: PersonSpec, extra?: Extra): PartRecipe[] {
  const f = FRAMES[p.build];
  const skeleton = skeletonFor(p.build);
  const key = (part: string, ...fields: unknown[]) => JSON.stringify([part, p.build, ...fields]);
  const sleeves = key("arm", p.coat?.tones, p.top, p.puffed);
  const hands = key("forearm", p.coat?.tones, p.top, p.skin);
  const thighs = key("thigh", p.trousers, p.legs, p.skin);
  const shins = key("shin", p.trousers, p.legs, p.skin, p.shoes);
  const list: PartRecipe[] = [
    {
      bone: "head",
      key: key(
        "head",
        p.skin,
        p.hair,
        p.style,
        p.hairBow,
        p.hat,
        p.iris,
        p.glasses,
        p.beard,
        p.shades,
        p.earrings,
        p.old,
      ),
      make: () => head(p),
    },
    { bone: "tail", key: key("tail", p.hair, p.style), make: () => hairEnds(p, skeleton) },
    {
      bone: "chest",
      key: key("chest", p.top, p.vest, p.coat, p.shawl, p.scarf, p.bowTie, p.suspenders, p.bag),
      make: () => chest(p, f),
    },
    {
      bone: "hips",
      key: key("hips", p.top, p.trousers, p.skirt, p.legs, p.coat, p.apron),
      make: () => hips(p, f),
    },
    { bone: "armL", key: sleeves, make: () => arm(p, f) },
    { bone: "armR", key: sleeves, make: () => arm(p, f) },
    { bone: "foreL", key: hands, make: () => forearm(p, f) },
    { bone: "foreR", key: hands, make: () => forearm(p, f) },
    {
      bone: "prop",
      key: key("prop", p.held),
      make: () => {
        // Turned to stay upright in a hand held as the lineup holds it.
        const turn = carryOf(p)?.prop ?? 0;
        const parts = held(p.held ?? "none", f, p.build);
        return turn ? parts.map((g) => place(g, [0, 0, 0], [1, 1, 1], [turn, 0, 0])) : parts;
      },
    },
    { bone: "thighL", key: thighs, make: () => thigh(p, f) },
    { bone: "thighR", key: thighs, make: () => thigh(p, f) },
    { bone: "shinL", key: shins, make: () => shin(p, f) },
    { bone: "shinR", key: shins, make: () => shin(p, f) },
  ];
  // Built only when asked for, so they come out at the level of detail being built.
  const add = (bones: readonly Bone[], name: string, build: () => [Bone, BufferGeometry[]][]) =>
    bones.forEach((bone) =>
      list.push({
        bone,
        key: key(name, bone),
        make: () => build().find((b) => b[0] === bone)?.[1] ?? [],
      }),
    );
  if (extra === "dog") add(["pet", "petFront", "petBack"], "dog", dog);
  if (extra === "bike") add(["bike"], "bike", () => bike(p.build));
  if (extra && extra !== "dog" && extra !== "bike") {
    const body = bodyOf(p.build, sitsToPlay(extra));
    add(bonesFor(extra), extra, () => instrumentParts(extra, body));
  }
  return list;
}

/** One part, merged, at a level of detail (1 for the nearest); null if the bone has nothing. */
export function partGeometry(recipe: PartRecipe, level = 1): BufferGeometry | null {
  return atDetail(level, () => merged([[recipe.bone, recipe.make()]])[0]?.geometry ?? null);
}

/** A person's parts, one merged geometry per bone; bones they have nothing on are left out. */
export function personFigure(p: PersonSpec, extra?: Extra, level = 1): FigurePart[] {
  return personParts(p, extra).flatMap((r) => {
    const geometry = partGeometry(r, level);
    return geometry ? [{ bone: r.bone, geometry }] : [];
  });
}

/** A soft round shadow at a person's feet, long toward +z like the visitor's. */
export function personShadow(): BufferGeometry {
  return place(
    paint(new SphereGeometry(1, 12, 4), "#17132a"),
    [0.04, 0.01, 0.3],
    [0.32, 0.005, 0.6],
  );
}
