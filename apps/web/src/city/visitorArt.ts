/**
 * The visitor: the player's own character, as pixel art in the city palette (checklist 4.1
 * to 4.3 and 4.14). This is the preview sheet for the owner to approve before the full
 * avatar build; nothing in the city reads it yet.
 *
 * She is seen from behind, from behind at an angle, or side on with her head turned away
 * (a lost profile), so the camera never shows her face. Each frame is drawn from a pose: a
 * few numbers for the body (bob, sway, shoulders, arms, legs) and for what follows it
 * (ponytail, bow, backpack, coat hem). The poses are keyed by hand, frame by frame, with
 * small deliberate unevenness, rather than generated from one formula.
 *
 * Pure: frames are plain RGBA bytes, so they are tested without a browser.
 */
import { Canvas, drawTail, INK, Part, type Pt, type RGB, swatch } from "./pixelRig.ts";

export const VISITOR_W = 32;
export const VISITOR_H = 48;
const W = VISITOR_W;
const H = VISITOR_H;
/** The row her boots stand on. */
const FLOOR = H - 1;

const HAIR_DARK = swatch("#39302d");
const HAIR = swatch("#524026");
const HAIR_LIGHT = swatch("#6a5124");
const HAIR_GLINT = swatch("#934e30");
const SKIN = swatch("#e3a775");
const SKIN_SHADE = swatch("#c2816d");
const BOW = swatch("#ae3b41");
const BOW_DARK = swatch("#84233b");
const BOW_LIGHT = swatch("#ee828a");
const COAT = swatch("#2f3271");
const COAT_DARK = swatch("#1e234a");
const COAT_LIGHT = swatch("#345198");
const COAT_RIM = swatch("#6b69c8");
const SKIRT = swatch("#743c6c");
const SKIRT_DARK = swatch("#5e2c56");
const LEGS = swatch("#43234a");
const LEGS_DARK = swatch("#331b27");
const BOOT = swatch("#934e30");
const BOOT_DARK = swatch("#6e3c2f");
const BOOT_LIGHT = swatch("#b05b35");
const SOLE = swatch("#39302d");
const PACK = swatch("#c88843");
const PACK_LIGHT = swatch("#f5b669");
const PACK_SHADE = swatch("#a47926");
const PACK_DARK = swatch("#866324");
const BUCKLE = swatch("#ffe08a");

const HAIR_TONES: readonly RGB[] = [HAIR, HAIR_DARK, HAIR_LIGHT, HAIR_GLINT];

/** What an arm is doing: a number is the run swing, -1 back toward the camera to 1 forward. */
type Arm = number | "strap" | "tug" | "hair" | "up" | "out" | "wave";
/** One leg: how high the foot is lifted (0 to 1) and how far it moves sideways or forward. */
interface Leg {
  lift: number;
  x: number;
}
type View = "back" | "quarter" | "side";

/**
 * A pose. In the back and quarter views, index 0 of `legs`, `arms` and `shoulders` is her
 * left (the left of the picture); side on, index 0 is the far side.
 */
export interface Pose {
  view: View;
  /** Drawn facing the other way: the back-left run is the back-right run mirrored. */
  mirror: boolean;
  /** The whole body above the hips, in pixels; positive is down. */
  bob: number;
  /** The upper body sideways (back views) or the forward lean (side view). */
  sway: number;
  headX: number;
  headY: number;
  /** Which way she turns her head: -1 left, 1 right. Only a cheek edge shows, never a face. */
  look: -1 | 0 | 1;
  lookUp: boolean;
  /** Shoulder heights; negative is raised. */
  shoulders: readonly [number, number];
  arms: readonly [Arm, Arm];
  legs: readonly [Leg, Leg];
  /** Where the ponytail's tip is, relative to where it hangs at rest, and how its locks fan. */
  hair: { x: number; y: number; spread: number };
  /** The backpack relative to her back: it bounces late and settles late. */
  pack: { x: number; y: number };
  /** Which corners of the coat hem flare out. */
  hem: readonly [number, number];
  /** The bow's tilt, -1 to 1. */
  bow: number;
}

const BASE: Pose = {
  view: "back",
  mirror: false,
  bob: 0,
  sway: 0,
  headX: 0,
  headY: 0,
  look: 0,
  lookUp: false,
  shoulders: [0, 0],
  arms: [0, 0],
  legs: [
    { lift: 0, x: 0 },
    { lift: 0, x: 0 },
  ],
  hair: { x: 0, y: 0, spread: 0 },
  pack: { x: 0, y: 0 },
  hem: [0, 0],
  bow: 0,
};

const pose = (over: Partial<Pose>): Pose => ({ ...BASE, ...over });
const legs = (l0: number, l1: number, x0 = 0, x1 = 0): readonly [Leg, Leg] => [
  { lift: l0, x: x0 },
  { lift: l1, x: x1 },
];
const hair = (x: number, y = 0, spread = 0) => ({ x, y, spread });
const pack = (x: number, y: number) => ({ x, y });

/** True when neither foot touches the ground. */
export function airborne(p: Pose): boolean {
  return p.legs[0].lift > 0 && p.legs[1].lift > 0;
}

const hairSeam = (under: RGB): RGB => (HAIR_TONES.includes(under) ? HAIR_DARK : INK);
const isRaised = (a: Arm) => a === "hair" || a === "up" || a === "wave";

/** Draws one pose as RGBA bytes, VISITOR_W by VISITOR_H. */
export function drawVisitor(p: Pose): Uint8Array {
  const cv = new Canvas();
  if (p.view === "side") drawSideView(cv, p);
  else drawBackView(cv, p, p.view === "quarter");
  cv.outline();
  if (p.mirror) cv.mirror();
  return cv.rgba();
}

// ---------------------------------------------------------------------------------------
// From behind, and from behind at an angle (the quarter view, heading up and to the right).

function drawBackView(cv: Canvas, p: Pose, q: boolean): void {
  // The foot kicked up behind is nearer the camera, so it goes on last.
  const order: readonly (0 | 1)[] = p.legs[0].lift > p.legs[1].lift ? [1, 0] : [0, 1];
  for (const i of order) backLeg(cv, p, i, q);
  backSkirt(cv, p, q);
  backCoat(cv, p, q);
  for (const i of [0, 1] as const) if (!isRaised(p.arms[i])) backArm(cv, p, i, q);
  backPack(cv, p, q);
  backHead(cv, p, q);
  for (const i of [0, 1] as const) if (isRaised(p.arms[i])) backArm(cv, p, i, q);
}

function backLeg(cv: Canvas, p: Pose, i: 0 | 1, q: boolean): void {
  const leg = p.legs[i];
  const out = i === 0 ? -1 : 1;
  const hipX = (i === 0 ? 12 : 17) + (q ? 1 : 0);
  const hipY = 36 + p.bob;
  // A lifted foot kicks up behind her, toward the camera, and shows its sole.
  const kicked = leg.lift >= 0.3;
  const footX = hipX + leg.x + (leg.lift > 0.5 ? -out : 0) + (q && kicked ? -1 : 0);
  const fy = FLOOR - Math.round(5 * leg.lift);
  const top = fy - (kicked ? 4 : 5);
  const far = q && i === 0;

  const tights = new Part();
  for (let y = hipY; y < top; y++) {
    const t = (y - hipY) / Math.max(1, top - hipY);
    const x = Math.round(hipX + (footX - hipX) * t);
    tights.row(y, x, x + 2, far ? LEGS_DARK : LEGS);
  }
  tights.edges({ right: LEGS_DARK });
  cv.stamp(tights, INK);

  const boot = new Part();
  const bx = footX - (i === 0 ? 1 : 0);
  if (!kicked) {
    for (let y = top; y <= fy; y++) boot.row(y, bx, bx + 3, far ? BOOT_DARK : BOOT);
    boot.edges({ right: BOOT_DARK, left: BOOT_LIGHT });
    boot.row(top, bx, bx + 2, BOOT_LIGHT);
    boot.row(fy, bx, bx + 3, SOLE);
  } else {
    boot.row(top, bx, bx + 3, BOOT_LIGHT);
    boot.row(top + 1, bx, bx + 3, BOOT);
    boot.row(top + 2, bx, bx + 3, BOOT_DARK);
    boot.row(top + 3, bx, bx + 3, SOLE);
    boot.row(fy, bx + 1, bx + 2, SOLE);
  }
  cv.stamp(boot, INK);
}

function backSkirt(cv: Canvas, p: Pose, q: boolean): void {
  const rows: readonly [number, number][] = q
    ? [
        [11, 21],
        [10, 22],
        [10, 22],
        [9, 22],
      ]
    : [
        [10, 21],
        [9, 22],
        [9, 22],
        [8, 23],
      ];
  const part = new Part();
  rows.forEach(([x0, x1], j) => {
    const flare = j === 3 ? 1 : 0;
    part.row(33 + j + p.bob, x0 - flare * p.hem[0], x1 + flare * p.hem[1], SKIRT);
  });
  part.edges({ right: SKIRT_DARK, bottom: SKIRT_DARK });
  for (const x of q ? [13, 16, 19] : [11, 14, 17, 20])
    for (let j = 1; j <= 3; j++) part.set(x, 33 + j + p.bob, SKIRT_DARK);
  cv.stamp(part, INK);
}

function backCoat(cv: Canvas, p: Pose, q: boolean): void {
  const b = p.bob;
  // The upper back twists with the arms; the hem stays with the hips.
  const shift = (y: number) => (y <= 25 ? p.sway : 0);
  const part = new Part();
  const [c0, c1] = q ? [13, 20] : [12, 19];
  part.row(18 + b, c0 + p.sway, c1 + p.sway, COAT);
  for (let y = 19; y <= 32; y++) {
    let [x0, x1] =
      y <= 29
        ? q
          ? [11, 21]
          : [10, 21]
        : y <= 31
          ? q
            ? [10, 22]
            : [9, 22]
          : q
            ? [9, 22]
            : [8, 23];
    if (y === 32) {
      x0 -= p.hem[0];
      x1 += p.hem[1];
    }
    part.row(y + b, x0 + shift(y), x1 + shift(y), COAT);
  }
  // Hem corners that flare also drop a pixel.
  const hemSpan = part.span(32 + b);
  if (hemSpan) {
    if (p.hem[0]) part.set(hemSpan[0], 33 + b, COAT);
    if (p.hem[1]) part.set(hemSpan[1], 33 + b, COAT);
  }
  // A raised shoulder lifts its corner; a dropped one loses it.
  const top = part.span(19 + b);
  if (top) {
    const corners = [
      [top[0], top[0] + 1, top[0] + 2],
      [top[1], top[1] - 1, top[1] - 2],
    ] as const;
    for (const i of [0, 1] as const) {
      const [x, x2, x3] = corners[i];
      if (p.shoulders[i] < 0) {
        part.set(x2, 18 + b, COAT);
        part.set(x3, 18 + b, COAT);
      } else if (p.shoulders[i] > 0) {
        part.delete(x, 19 + b);
        part.delete(x2, 19 + b);
      }
    }
  }
  part.edges({ left: COAT_LIGHT, right: COAT_DARK, bottom: COAT_DARK });
  part.row(18 + b, c0 + p.sway, c1 + p.sway, COAT_DARK);
  const shoulder = part.span(19 + b);
  if (shoulder) part.row(19 + b, shoulder[0], shoulder[0] + 3, COAT_LIGHT);
  for (let y = 21; y <= 25; y++) {
    const s = part.span(y + b);
    if (s) part.set(s[0], y + b, COAT_RIM);
  }
  // The visible hem: a fold line, then a top-stitched band.
  const fold = part.span(30 + b);
  if (fold) part.row(30 + b, fold[0] + 1, fold[1] - 1, COAT_DARK);
  const band = part.span(31 + b);
  if (band) for (let x = band[0] + 1; x < band[1]; x += 2) part.set(x, 31 + b, COAT_LIGHT);
  // The back vent.
  for (let y = 27; y <= 32; y++) if (y !== 31) part.set(q ? 14 : 16, y + b, COAT_DARK);
  cv.stamp(part, INK);
}

interface ArmShape {
  elbow: Pt;
  /** Null when the hand is in front of her, out of sight. */
  hand: Pt | null;
}

/** Where the elbow and hand go for an arm seen from behind. */
function armFromBehind(arm: Arm, sh: Pt, out: number): ArmShape {
  if (typeof arm === "number") {
    // Swung back, the elbow comes out and the hand shows by the hip; swung forward, the
    // forearm goes in front of her and only the elbow shows.
    const back = Math.max(0, -arm);
    const fwd = Math.max(0, arm);
    return {
      elbow: {
        x: sh.x + out * Math.round(2 * back),
        y: sh.y + 5 - Math.round(back) + Math.round(fwd),
      },
      hand:
        arm > 0.35
          ? null
          : { x: sh.x + out * Math.round(back), y: sh.y + 9 - Math.round(2 * back) },
    };
  }
  switch (arm) {
    case "strap":
      return { elbow: { x: sh.x + out * 3, y: sh.y + 3 }, hand: null };
    case "tug":
      return { elbow: { x: sh.x + out * 2, y: sh.y + 6 }, hand: null };
    case "hair":
      return { elbow: { x: sh.x + out * 3, y: sh.y - 3 }, hand: { x: sh.x, y: sh.y - 8 } };
    case "up":
      return {
        elbow: { x: sh.x + out * 1, y: sh.y - 8 },
        hand: { x: sh.x - out * 2, y: sh.y - 17 },
      };
    case "out":
      return {
        elbow: { x: sh.x + out * 4, y: sh.y + 2 },
        hand: { x: sh.x + out * 7, y: sh.y + 1 },
      };
    case "wave":
      return {
        elbow: { x: sh.x + out * 3, y: sh.y - 1 },
        hand: { x: sh.x + out * 4, y: sh.y - 8 },
      };
  }
}

/** The near arm in the quarter view: swung forward it reaches ahead, up and to the right. */
function armQuarterNear(s: number, sh: Pt): ArmShape {
  const fwd = Math.max(0, s);
  const back = Math.max(0, -s);
  return {
    elbow: { x: sh.x + Math.round(fwd + back), y: sh.y + 5 - Math.round(back) },
    hand: {
      x: sh.x + Math.round(3 * fwd - 2 * back),
      y: sh.y + 9 - Math.round(6 * fwd + back),
    },
  };
}

function backArm(cv: Canvas, p: Pose, i: 0 | 1, q: boolean): void {
  const arm = p.arms[i];
  const out = i === 0 ? -1 : 1;
  const far = q && i === 0;
  if (far && typeof arm === "number" && arm > 0) return;
  const sh = {
    x: (i === 0 ? 8 + (q ? 1 : 0) : 22) + p.sway,
    y: 20 + p.bob + p.shoulders[i],
  };
  const shape =
    q && i === 1 && typeof arm === "number" ? armQuarterNear(arm, sh) : armFromBehind(arm, sh, out);
  drawArm(cv, sh, shape, out, far);
}

function drawArm(cv: Canvas, sh: Pt, shape: ArmShape, out: number, far: boolean): void {
  const sleeve = far ? COAT_DARK : COAT;
  const part = new Part();
  const { elbow, hand } = shape;
  part.line(sh.x, sh.y, elbow.x, elbow.y, sleeve, 2);
  if (hand) part.line(elbow.x, elbow.y, hand.x, hand.y, sleeve, 2);
  // A forearm bent in front of her leaves a stub past the elbow.
  else part.line(elbow.x, elbow.y, elbow.x - out, elbow.y - 1, sleeve, 2);
  if (!far) part.edges(out < 0 ? { left: COAT_LIGHT } : { right: COAT_DARK });
  if (hand) {
    const cx = hand.x + Math.sign(elbow.x - hand.x);
    const cy = hand.y + Math.sign(elbow.y - hand.y);
    if (!far) part.rect(cx, cy, 2, 2, COAT_LIGHT);
    part.rect(hand.x, hand.y, 2, 2, far ? SKIN_SHADE : SKIN);
    part.set(hand.x + (out < 0 ? 1 : 0), hand.y + 1, SKIN_SHADE);
  }
  cv.stamp(part, COAT_DARK);
}

function backPack(cv: Canvas, p: Pose, q: boolean): void {
  const b = p.bob;
  const ox = p.sway + p.pack.x;
  const oy = b + p.pack.y;
  const [x0, x1] = q ? [10, 18] : [11, 20];

  // The straps stay on the shoulders while the pack bounces.
  const straps = new Part();
  straps.rect(x0 + 1 + p.sway, 19 + b + Math.min(0, p.shoulders[0]), 1, 2, PACK_DARK);
  if (q) {
    straps.row(19 + b + Math.min(0, p.shoulders[1]), x1 + 1 + p.sway, x1 + 2 + p.sway, PACK_DARK);
    straps.rect(21 + p.sway, 20 + b, 1, 5, PACK_DARK);
  } else straps.rect(x1 - 1 + p.sway, 19 + b + Math.min(0, p.shoulders[1]), 1, 2, PACK_DARK);
  cv.stamp(straps);

  const part = new Part();
  part.row(21 + oy, x0 + 1 + ox, x1 - 1 + ox, PACK);
  for (let y = 22; y <= 29; y++) part.row(y + oy, x0 + ox, x1 + ox + (q ? 1 : 0), PACK);
  part.row(30 + oy, x0 + 1 + ox, x1 - 1 + ox, PACK);
  part.edges({ top: PACK_LIGHT, left: PACK_LIGHT, right: PACK_SHADE, bottom: PACK_SHADE });
  // Side on, the pack's depth shows, in shade.
  if (q) for (let y = 22; y <= 29; y++) part.set(x1 + 1 + ox, y + oy, PACK_DARK);
  // The flap, with a rounded edge.
  part.row(25 + oy, x0 + 2 + ox, x1 - 2 + ox, PACK_DARK);
  part.set(x0 + 1 + ox, 24 + oy, PACK_DARK);
  part.set(x1 - 1 + ox, 24 + oy, PACK_DARK);
  // Two straps down the flap, each with a buckle, either side of where the ponytail falls.
  for (const sx of q ? [x0 + 1, x1 - 2] : [x0 + 1, x1 - 2]) {
    const bx = sx + ox;
    for (let y = 22; y <= 24; y++) part.rect(bx, y + oy, 2, 1, PACK_SHADE);
    part.set(bx, 25 + oy, BUCKLE);
    part.set(bx + 1, 25 + oy, PACK_DARK);
    part.set(bx, 26 + oy, PACK_DARK);
  }
  // A front pocket.
  part.row(27 + oy, x0 + 2 + ox, x1 - 2 + ox, PACK_SHADE);
  for (const x of [x0 + 2, x1 - 2]) part.rect(x + ox, 28 + oy, 1, 2, PACK_SHADE);
  part.row(28 + oy, x0 + 3 + ox, x1 - 3 + ox, PACK_LIGHT);
  // Strap ends hang below and swing a pixel behind the body.
  const swing = -Math.sign(p.sway + p.pack.x);
  for (const x of [x0 + 1, x1 - 1]) {
    part.set(x + ox, 31 + oy, PACK_DARK);
    part.set(x + ox + swing, 32 + oy, PACK_DARK);
  }
  cv.stamp(part, INK);
}

/** The back of her head, row by row from y = 4: a little wider than her shoulders. */
const HEAD_BACK: readonly [number, number][] = [
  [12, 19],
  [10, 21],
  [9, 22],
  [8, 23],
  [8, 23],
  [8, 23],
  [8, 23],
  [8, 23],
  [8, 23],
  [8, 23],
  [9, 22],
  [9, 22],
  [10, 21],
  [11, 20],
];

function backHead(cv: Canvas, p: Pose, q: boolean): void {
  const look = q ? 1 : p.look;
  const hx = p.sway + p.headX + look;
  const hy = p.bob + p.headY;
  // Head-local coordinates, mirrored when she looks left.
  const at = (x: number, y: number): [number, number] => [(look < 0 ? 31 - x : x) + hx, y + hy];

  const neck = new Part();
  neck.rect(14 + p.sway, 15 + hy, 4, Math.max(1, 19 + p.bob - (15 + hy)), SKIN_SHADE);
  cv.stamp(neck);

  const head = new Part();
  HEAD_BACK.forEach(([x0, x1], j) => head.row(4 + j + hy, x0 + hx, x1 + hx, HAIR));
  // Messy bits: tufts at the sides and a strand on top.
  for (const [x, y] of [
    [7, 8],
    [7, 9],
    [24, 10],
    [17, 3],
    [18, 2],
  ] as const)
    head.set(...at(x, y), HAIR);
  head.edges({ right: HAIR_DARK, bottom: HAIR_DARK });
  for (const [x, y] of [
    [10, 17],
    [21, 17],
  ] as const)
    head.set(...at(x, y), HAIR_DARK);
  // Sunset light on the crown, and a glint.
  for (const [x, y] of [
    [11, 5],
    [12, 5],
    [10, 6],
    [9, 7],
    [8, 8],
    [8, 9],
  ] as const)
    head.set(...at(x, y), HAIR_LIGHT);
  head.set(...at(11, 6), HAIR_GLINT);
  // Strands pulled up toward the tie.
  const strand = (x0: number, y0: number, x1: number, y1: number, c: RGB) => {
    const [a, b] = at(x0, y0);
    const [c2, d] = at(x1, y1);
    head.line(a, b, c2, d, c);
  };
  strand(9, 15, 13, 11, HAIR_DARK);
  strand(13, 17, 15, 12, HAIR_DARK);
  strand(18, 17, 16, 12, HAIR_DARK);
  strand(22, 15, 18, 11, HAIR_DARK);
  strand(9, 11, 13, 10, HAIR_LIGHT);
  strand(12, 5, 14, 8, HAIR_LIGHT);
  strand(19, 5, 17, 8, HAIR_DARK);
  // Ears, or the edge of a cheek when she turns her head: never more of her face.
  if (look === 0) {
    head.set(...at(7, 12), SKIN);
    head.set(...at(7, 13), SKIN_SHADE);
    head.set(...at(24, 12), SKIN);
    head.set(...at(24, 13), SKIN_SHADE);
  } else {
    head.set(...at(21, 11), SKIN);
    head.set(...at(21, 12), SKIN_SHADE);
    head.set(...at(23, 13), SKIN);
    head.set(...at(23, 14), SKIN);
    head.set(...at(23, 15), SKIN_SHADE);
    head.set(...at(22, 16), SKIN_SHADE);
  }
  cv.stamp(head, INK);

  // A high ponytail: when she turns her head, the tie moves the other way.
  const tieY = 10 + hy + (p.lookUp ? 2 : 0);
  const rootX = 15.5 + hx - 2 * look;
  drawPony(
    cv,
    { x: rootX, y: tieY },
    { x: rootX + p.hair.x - look, y: 25 + p.bob + p.hair.y },
    p.hair.spread,
  );
  drawBow(cv, rootX, tieY - 2, p.bow, Math.sign(p.hair.x), q);
}

/** The ponytail: a thick tail that splits into three chunky locks, the side ones shorter. */
function drawPony(cv: Canvas, root: Pt, tip: Pt, spread: number): void {
  drawTail(
    cv,
    root,
    tip,
    spread,
    { dark: HAIR_DARK, base: HAIR, light: HAIR_LIGHT, glint: HAIR_GLINT },
    hairSeam,
  );
}

/** The red bow over the tie, its loops tipping with `tilt` and its tails trailing. */
function drawBow(cv: Canvas, cx: number, y: number, tilt: number, flutter: number, q: boolean) {
  const kx = Math.round(cx - 0.5);
  const t = Math.max(-1, Math.min(1, Math.round(tilt)));
  const part = new Part();
  const left: readonly [number, number, number][] = [
    [-1, -4, -2],
    [0, -5, -1],
    [1, -5, -1],
    [2, -4, -3],
  ];
  const right: readonly [number, number, number][] = q
    ? [
        [-1, 3, 4],
        [0, 2, 5],
        [1, 2, 4],
      ]
    : [
        [-1, 3, 5],
        [0, 2, 6],
        [1, 2, 6],
        [2, 4, 5],
      ];
  for (const [dy, a, b] of left) part.row(y + dy + t, kx + a, kx + b, BOW);
  for (const [dy, a, b] of right) part.row(y + dy - t, kx + a, kx + b, BOW);
  part.rect(kx, y, 2, 2, BOW);
  part.edges({ bottom: BOW_DARK });
  for (const dy of [0, 1]) {
    part.set(kx - 1, y + dy + t, BOW_DARK);
    part.set(kx + 2, y + dy - t, BOW_DARK);
  }
  // The loops' openings and a highlight on each.
  part.set(kx - 3, y + t, BOW_DARK);
  part.set(kx + (q ? 3 : 4), y - t, BOW_DARK);
  part.set(kx - 4, y - 1 + t, BOW_LIGHT);
  part.set(kx + 3, y - 1 - t, BOW_LIGHT);
  part.set(kx, y, BOW_LIGHT);
  part.set(kx + 1, y + 1, BOW_DARK);
  // The tails.
  part.set(kx, y + 2, BOW);
  part.set(kx - 1, y + 3, BOW);
  part.set(kx - 1 + flutter, y + 4, BOW_DARK);
  part.set(kx + 1, y + 2, BOW);
  part.set(kx + 2, y + 3, BOW);
  part.set(kx + 2 + flutter, y + 4, BOW_DARK);
  cv.stamp(part, INK);
}

// ---------------------------------------------------------------------------------------
// Side on, facing right, her head turned a little away from the camera.

function drawSideView(cv: Canvas, p: Pose): void {
  sideArm(cv, p, 0);
  sideLeg(cv, p, 0);
  sideLeg(cv, p, 1);
  sideSkirt(cv, p);
  sideCoat(cv, p);
  sidePack(cv, p);
  sideArm(cv, p, 1);
  sideHead(cv, p);
}

function sideLeg(cv: Canvas, p: Pose, i: 0 | 1): void {
  const leg = p.legs[i];
  const far = i === 0;
  const hip = { x: 15 + i, y: 36 + p.bob };
  const bottom = FLOOR - Math.round(8 * leg.lift);
  const ankle = { x: 16 + leg.x, y: bottom - 3 };
  // Two segments; the knee always bends forward.
  const L = 4.8;
  const dx = ankle.x - hip.x;
  const dy = ankle.y - hip.y;
  const d = Math.hypot(dx, dy);
  let knee: Pt = { x: (hip.x + ankle.x) / 2, y: (hip.y + ankle.y) / 2 };
  if (d < 2 * L && d > 0) {
    const h = Math.sqrt(L * L - (d / 2) ** 2);
    let px = -dy / d;
    let py = dx / d;
    if (px < 0) {
      px = -px;
      py = -py;
    }
    knee = { x: knee.x + h * px, y: knee.y + h * py };
  }
  const tights = new Part();
  const colour = far ? LEGS_DARK : LEGS;
  tights.line(hip.x, hip.y, knee.x, knee.y, colour, 3);
  tights.line(knee.x, knee.y, ankle.x, ankle.y, colour, 2);
  cv.stamp(tights, INK);

  const boot = new Part();
  const body = far ? BOOT_DARK : BOOT;
  if (leg.lift >= 0.45 && leg.x < 0) {
    // Kicked up behind: the toe points down and the sole faces back.
    boot.rect(ankle.x - 1, ankle.y, 3, 3, body);
    boot.rect(ankle.x - 1, ankle.y, 1, 3, SOLE);
    boot.set(ankle.x, ankle.y + 3, BOOT_DARK);
  } else {
    boot.rect(ankle.x - 1, ankle.y, 3, 2, body);
    boot.row(ankle.y, ankle.x - 1, ankle.x + 1, far ? BOOT : BOOT_LIGHT);
    boot.row(ankle.y + 2, ankle.x - 1, ankle.x + 2, body);
    boot.row(ankle.y + 3, ankle.x - 1, ankle.x + 3, SOLE);
  }
  cv.stamp(boot, INK);
}

function sideSkirt(cv: Canvas, p: Pose): void {
  const part = new Part();
  const rows: readonly [number, number][] = [
    [12, 20],
    [12, 20],
    [11, 21],
    [11, 21],
  ];
  rows.forEach(([x0, x1], j) => part.row(33 + j + p.bob, x0 - (j >= 2 ? p.hem[0] : 0), x1, SKIRT));
  part.edges({ right: SKIRT_DARK, bottom: SKIRT_DARK });
  for (const x of [14, 17, 20])
    for (let j = 1; j <= 3; j++) part.set(x, 33 + j + p.bob, SKIRT_DARK);
  cv.stamp(part, INK);
}

function sideCoat(cv: Canvas, p: Pose): void {
  const b = p.bob;
  const lean = (y: number) => (y <= 25 ? p.sway : 0);
  const part = new Part();
  part.row(18 + b, 14 + p.sway, 18 + p.sway, COAT);
  for (let y = 19; y <= 32; y++) {
    const [x0, x1] = y <= 29 ? [13, 19] : y <= 31 ? [12, 20] : [11 - p.hem[0], 20];
    part.row(y + b, x0 + lean(y), x1 + lean(y), COAT);
  }
  if (p.hem[0]) part.set(11 - p.hem[0], 33 + b, COAT);
  part.edges({ left: COAT_LIGHT, right: COAT_DARK, bottom: COAT_DARK });
  part.row(18 + b, 14 + p.sway, 18 + p.sway, COAT_DARK);
  const fold = part.span(30 + b);
  if (fold) part.row(30 + b, fold[0] + 1, fold[1] - 1, COAT_DARK);
  const band = part.span(31 + b);
  if (band) for (let x = band[0] + 1; x < band[1]; x += 2) part.set(x, 31 + b, COAT_LIGHT);
  cv.stamp(part, INK);
}

function sidePack(cv: Canvas, p: Pose): void {
  const b = p.bob;
  const ox = p.sway + p.pack.x;
  const oy = b + p.pack.y;
  const straps = new Part();
  straps.row(19 + b, 13 + p.sway, 15 + p.sway, PACK_DARK);
  straps.rect(17 + p.sway, 20 + b, 1, 6, PACK_DARK);
  straps.set(17 + p.sway, 23 + b, BUCKLE);
  cv.stamp(straps);

  const part = new Part();
  part.row(20 + oy, 9 + ox, 12 + ox, PACK);
  for (let y = 21; y <= 29; y++) part.row(y + oy, 8 + ox, 12 + ox, PACK);
  part.row(30 + oy, 9 + ox, 12 + ox, PACK);
  part.edges({ top: PACK_LIGHT, left: PACK_LIGHT, bottom: PACK_SHADE, right: PACK_SHADE });
  part.row(24 + oy, 9 + ox, 11 + ox, PACK_DARK);
  part.set(8 + ox, 24 + oy, BUCKLE);
  part.row(26 + oy, 9 + ox, 11 + ox, PACK_SHADE);
  part.rect(9 + ox, 27 + oy, 1, 3, PACK_SHADE);
  part.set(9 + ox - Math.sign(p.pack.x || 1), 31 + oy, PACK_DARK);
  cv.stamp(part, INK);
}

function sideArm(cv: Canvas, p: Pose, i: 0 | 1): void {
  const far = i === 0;
  const arm = p.arms[i];
  const s = typeof arm === "number" ? arm : 0;
  const sh = { x: 15 + p.sway + (far ? 1 : 0), y: 20 + p.bob + p.shoulders[i] };
  const fwd = Math.max(0, s);
  const back = Math.max(0, -s);
  const elbow = {
    x: sh.x + Math.round(3 * fwd - 3 * back),
    y: sh.y + 5 - Math.round(fwd + back),
  };
  const hand = { x: elbow.x + Math.round(3 * fwd + back), y: elbow.y + 3 - Math.round(5 * fwd) };
  drawArm(cv, sh, { elbow, hand }, 1, far);
}

/** Her head side on, row by row from y = 4; the face is at the right, turned away. */
const HEAD_SIDE: readonly [number, number][] = [
  [11, 18],
  [9, 20],
  [8, 21],
  [8, 22],
  [8, 22],
  [8, 22],
  [8, 22],
  [8, 22],
  [8, 22],
  [8, 22],
  [8, 22],
  [9, 21],
  [10, 20],
  [12, 19],
];

function sideHead(cv: Canvas, p: Pose): void {
  const hx = p.sway + p.headX;
  const hy = p.bob + p.headY;
  const neck = new Part();
  neck.rect(15 + p.sway, 16 + hy, 3, Math.max(1, 19 + p.bob - (16 + hy)), SKIN_SHADE);
  cv.stamp(neck);

  const head = new Part();
  HEAD_SIDE.forEach(([x0, x1], j) => head.row(4 + j + hy, x0 + hx, x1 + hx, HAIR));
  for (const [x, y] of [
    [15, 3],
    [16, 2],
    [23, 8],
    [7, 7],
  ] as const)
    head.set(x + hx, y + hy, HAIR);
  head.edges({ left: HAIR_LIGHT, right: HAIR_DARK, bottom: HAIR_DARK });
  head.set(10 + hx, 17 + hy, HAIR_DARK);
  head.line(20 + hx, 6 + hy, 12 + hx, 8 + hy, HAIR_DARK);
  head.line(18 + hx, 14 + hy, 11 + hx, 10 + hy, HAIR_DARK);
  head.line(16 + hx, 5 + hy, 11 + hx, 8 + hy, HAIR_LIGHT);
  head.set(13 + hx, 6 + hy, HAIR_GLINT);
  // A crescent of cheek and jaw, and an ear: a lost profile, no eye, no mouth.
  for (const [x, y] of [
    [22, 11],
    [21, 12],
    [22, 12],
    [21, 13],
    [22, 13],
    [21, 14],
    [22, 14],
    [20, 15],
    [21, 15],
    [19, 16],
    [20, 16],
  ] as const)
    head.set(x + hx, y + hy, SKIN);
  for (const [x, y] of [
    [21, 15],
    [19, 16],
    [18, 17],
  ] as const)
    head.set(x + hx, y + hy, SKIN_SHADE);
  head.rect(16 + hx, 11 + hy, 2, 2, SKIN);
  head.set(16 + hx, 12 + hy, SKIN_SHADE);
  cv.stamp(head, INK);

  const root = { x: 9.5 + hx, y: 9 + hy };
  drawPony(cv, root, { x: 8 + p.hair.x, y: 24 + p.bob + p.hair.y }, p.hair.spread);

  // The bow side on: the near loop over the crown, the far loop behind, in shade.
  const bow = new Part();
  const kx = 9 + hx;
  const ky = 8 + hy;
  bow.row(ky - 2, kx - 3, kx - 2, BOW_DARK);
  bow.row(ky - 1, kx - 4, kx - 2, BOW_DARK);
  bow.row(ky, kx - 3, kx - 2, BOW_DARK);
  bow.row(ky - 2, kx + 1, kx + 2, BOW);
  bow.row(ky - 1, kx + 1, kx + 3, BOW);
  bow.row(ky, kx + 2, kx + 3, BOW);
  bow.set(kx + 1, ky - 2, BOW_LIGHT);
  bow.rect(kx - 1, ky - 1, 2, 2, BOW);
  bow.set(kx, ky, BOW_DARK);
  bow.set(kx - 1, ky + 1, BOW);
  bow.set(kx - 2 + Math.sign(p.hair.x), ky + 2, BOW_DARK);
  cv.stamp(bow, INK);
}

// ---------------------------------------------------------------------------------------
// The animations, keyed by hand. The unevenness is on purpose (checklist 4.8): one heel
// kicks higher than the other, one arm swings wider, a shoulder rides up, the head tips.

export interface VisitorFrame {
  label: string;
  pose: Pose;
}

export interface VisitorAnimation {
  name: string;
  label: string;
  /** Frames per second for the preview loop. */
  fps: number;
  frames: readonly VisitorFrame[];
}

const f = (label: string, over: Partial<Pose>): VisitorFrame => ({ label, pose: pose(over) });

const IDLE: readonly VisitorFrame[] = [
  f("breathing out", { legs: legs(0, 0, -1, 0), arms: [0, -0.2] }),
  f("breathing in", {
    legs: legs(0, 0, -1, 0),
    arms: [0, -0.2],
    headY: -1,
    shoulders: [-1, -1],
    pack: pack(0, -1),
    hair: hair(1, -1),
  }),
];

const RUN_BACK: readonly VisitorFrame[] = [
  f("left foot lands", {
    legs: legs(0, 0.35),
    arms: [-0.8, 0.8],
    headY: 1,
    hair: hair(1),
    pack: pack(0, -1),
    hem: [0, 1],
  }),
  f("down, right heel kicks", {
    bob: 1,
    legs: legs(0, 1),
    arms: [-1, 1],
    sway: 1,
    headY: 1,
    hair: hair(2, -2, 1),
    pack: pack(0, -1),
    hem: [0, 1],
    bow: 1,
  }),
  f("push off", {
    legs: legs(0.15, 0.6),
    arms: [-0.4, 0.5],
    sway: 1,
    headY: 1,
    hair: hair(2, -1, 1),
    pack: pack(1, 1),
    hem: [0, 1],
    bow: 1,
  }),
  f("in the air", {
    bob: -1,
    legs: legs(0.3, 0.15),
    arms: [0.2, -0.1],
    headY: 1,
    hair: hair(1, 1),
    pack: pack(0, 1),
    hem: [1, 0],
  }),
  f("right foot lands", {
    legs: legs(0.4, 0),
    arms: [0.9, -0.7],
    headY: 1,
    hair: hair(-1),
    pack: pack(0, -1),
    hem: [1, 0],
  }),
  f("down, left heel kicks lower, shoulder up", {
    bob: 1,
    legs: legs(0.85, 0),
    arms: [1, -1],
    sway: -1,
    headY: 1,
    shoulders: [0, -1],
    hair: hair(-2, -1, 1),
    hem: [1, 0],
    bow: -1,
  }),
  f("push off, head tips", {
    legs: legs(0.55, 0.15),
    arms: [0.5, -0.5],
    sway: -1,
    headX: 1,
    headY: 1,
    hair: hair(-2, -1),
    pack: pack(-1, 1),
    hem: [1, 0],
    bow: -1,
  }),
  f("in the air", {
    bob: -1,
    legs: legs(0.1, 0.35),
    arms: [-0.2, 0.1],
    headY: 1,
    hair: hair(0, 2),
    hem: [0, 1],
  }),
];

const RUN_QUARTER: readonly VisitorFrame[] = [
  f("left foot lands", {
    view: "quarter",
    legs: legs(0, 0.4),
    arms: [-0.8, 0.8],
    headY: 1,
    hair: hair(-2),
    pack: pack(0, -1),
    hem: [1, 0],
    bow: -1,
  }),
  f("down, right heel kicks", {
    view: "quarter",
    bob: 1,
    legs: legs(0, 1),
    arms: [-1, 1],
    headY: 1,
    hair: hair(-3, -2, 1),
    pack: pack(0, -1),
    hem: [1, 1],
    bow: -1,
  }),
  f("in the air", {
    view: "quarter",
    bob: -1,
    legs: legs(0.3, 0.2),
    arms: [0, 0],
    headY: 1,
    hair: hair(-3, 1),
    pack: pack(0, 1),
    hem: [1, 0],
  }),
  f("right foot lands, shoulder up", {
    view: "quarter",
    legs: legs(0.4, 0),
    arms: [0.8, -0.8],
    headY: 1,
    shoulders: [0, -1],
    hair: hair(-1),
    pack: pack(1, 0),
    hem: [1, 0],
    bow: -1,
  }),
  f("down, left heel kicks", {
    view: "quarter",
    bob: 1,
    legs: legs(0.9, 0),
    arms: [1, -1],
    headY: 1,
    hair: hair(-2, -2, 1),
    pack: pack(0, -1),
    hem: [1, 1],
  }),
  f("in the air, head tips", {
    view: "quarter",
    bob: -1,
    legs: legs(0.15, 0.3),
    arms: [-0.1, 0.2],
    headX: 1,
    headY: 1,
    hair: hair(-3, 2),
    pack: pack(0, 1),
    hem: [1, 0],
  }),
];

const RUN_SIDE: readonly VisitorFrame[] = [
  f("front foot lands", {
    view: "side",
    sway: 1,
    legs: [
      { x: -5, lift: 0.3 },
      { x: 5, lift: 0 },
    ],
    arms: [1, -1],
    hair: hair(-3),
    pack: pack(0, -1),
    hem: [1, 0],
  }),
  f("down, back heel kicks", {
    view: "side",
    sway: 1,
    bob: 1,
    legs: [
      { x: -5, lift: 0.85 },
      { x: 1, lift: 0 },
    ],
    arms: [0.6, -0.6],
    hair: hair(-4, -2, 1),
    pack: pack(-1, -1),
    hem: [1, 0],
  }),
  f("push off", {
    view: "side",
    sway: 1,
    bob: -1,
    legs: [
      { x: 1, lift: 0.7 },
      { x: -3, lift: 0.1 },
    ],
    arms: [-0.2, 0.3],
    hair: hair(-5, 1),
    pack: pack(0, 1),
    hem: [1, 0],
  }),
  f("other foot lands", {
    view: "side",
    sway: 1,
    legs: [
      { x: 5, lift: 0 },
      { x: -5, lift: 0.3 },
    ],
    arms: [-1, 1],
    hair: hair(-4),
    pack: pack(0, -1),
    hem: [1, 0],
  }),
  f("down, near heel kicks higher", {
    view: "side",
    sway: 1,
    bob: 1,
    legs: [
      { x: 1, lift: 0 },
      { x: -5, lift: 0.95 },
    ],
    arms: [-0.6, 0.7],
    hair: hair(-4, -2, 1),
    pack: pack(-1, 0),
    hem: [1, 0],
  }),
  f("push off", {
    view: "side",
    sway: 1,
    bob: -1,
    legs: [
      { x: -3, lift: 0.15 },
      { x: 2, lift: 0.6 },
    ],
    arms: [0.3, -0.2],
    hair: hair(-5, 2),
    pack: pack(0, 1),
    hem: [1, 0],
  }),
];

const STOP: readonly VisitorFrame[] = [
  f("last step, braking", {
    legs: legs(0, 0.25),
    arms: [0.6, -0.8],
    headY: -1,
    hair: hair(1, -3, 1),
    pack: pack(0, -2),
    hem: [1, 1],
    bow: 1,
  }),
  f("dip, feet apart", {
    bob: 1,
    legs: legs(0, 0, -1, 1),
    arms: [0.2, -0.4],
    hair: hair(-1, 1, 1),
    pack: pack(0, 1),
    bow: -1,
  }),
  f("settling, right arm late", {
    legs: legs(0, 0, -1, 1),
    arms: [0, -0.3],
    hair: hair(1),
    pack: pack(0, 1),
  }),
  f("weight on one hip", {
    sway: 1,
    legs: legs(0, 0, -1, 1),
    shoulders: [0, 1],
    arms: [0, 0],
    pack: pack(1, 0),
  }),
];

const TURN: readonly VisitorFrame[] = [
  f("head turns first", { look: 1, legs: legs(0, 0, -1, 0), hair: hair(-1) }),
  f("shoulders follow, leaning in", {
    view: "quarter",
    sway: 1,
    arms: [0, -0.4],
    hair: hair(-3, -1, 1),
    bow: -1,
  }),
  f("small corrective step", {
    view: "quarter",
    legs: legs(0, 0.35, 0, 1),
    arms: [-0.3, 0.5],
    hair: hair(-2),
    pack: pack(0, -1),
  }),
  f("facing right, settling", {
    view: "side",
    legs: [
      { x: -2, lift: 0 },
      { x: 2, lift: 0 },
    ],
    arms: [0.1, -0.1],
    hair: hair(1),
  }),
];

const LOOK: readonly VisitorFrame[] = [
  f("looks left", { look: -1, legs: legs(0, 0, -1, 0), hair: hair(1) }),
  f("looks right", { look: 1, legs: legs(0, 0, -1, 0), hair: hair(-1) }),
  f("looks up at a hall", { lookUp: true, headY: -1, legs: legs(0, 0, -1, 0), hair: hair(0, 1) }),
  f("hesitates at a crossing", {
    look: -1,
    shoulders: [-1, -1],
    arms: ["strap", "strap"],
    legs: legs(0, 0.2),
    hair: hair(1),
  }),
];

const CONTEXT: readonly VisitorFrame[] = [
  f("adjusts her strap", { arms: [0, "strap"], shoulders: [0, -1] }),
  f("tugs it down", { arms: [0, "tug"], pack: pack(1, -1) }),
  f("touches her hair", { arms: ["hair", 0], headX: 1, hair: hair(-1) }),
  f("stretches", { arms: ["up", "up"], bob: -1, hair: hair(0, 1) }),
  f("waves to a passer-by", { arms: [0, "wave"], look: 1, hair: hair(-1) }),
];

const WOBBLE: readonly VisitorFrame[] = [
  f("steps off a kerb", {
    legs: legs(0, 0.25, 0, 1),
    sway: -1,
    shoulders: [1, -1],
    arms: ["out", -0.5],
    hair: hair(3, -1, 1),
    pack: pack(1, -1),
    hem: [0, 1],
    bow: 1,
  }),
  f("wobbles", {
    bob: 1,
    legs: legs(0, 0, -1, 1),
    sway: 1,
    headX: -1,
    shoulders: [-1, 1],
    arms: [-0.4, "out"],
    hair: hair(-3, 1, 1),
    pack: pack(-1, 1),
    bow: -1,
  }),
  f("steadies, holding her strap", {
    arms: [0, "strap"],
    shoulders: [0, -1],
    hair: hair(1),
    pack: pack(0, 1),
  }),
  f("steps aside for a cyclist", {
    legs: legs(0.2, 0, -2, 0),
    sway: -1,
    look: 1,
    arms: [-0.3, "strap"],
    hair: hair(1, 0, 1),
  }),
];

export const VISITOR_ANIMATIONS: readonly VisitorAnimation[] = [
  { name: "idle", label: "Idle, breathing", fps: 2, frames: IDLE },
  { name: "run", label: "Run, from behind", fps: 12, frames: RUN_BACK },
  { name: "run-back-right", label: "Run, back right", fps: 11, frames: RUN_QUARTER },
  {
    name: "run-back-left",
    label: "Run, back left (mirrored)",
    fps: 11,
    frames: RUN_QUARTER.map((fr) => ({ ...fr, pose: { ...fr.pose, mirror: true } })),
  },
  { name: "run-side", label: "Run, side on (head turned away)", fps: 11, frames: RUN_SIDE },
  { name: "stop", label: "Stopping", fps: 6, frames: STOP },
  { name: "turn", label: "Turning right", fps: 6, frames: TURN },
  { name: "look", label: "Looking round", fps: 1.5, frames: LOOK },
  { name: "context", label: "Small idles", fps: 1.5, frames: CONTEXT },
  { name: "wobble", label: "Small vulnerable moments", fps: 3, frames: WOBBLE },
];

export interface SheetFrame {
  animation: string;
  index: number;
  label: string;
  col: number;
  row: number;
  airborne: boolean;
}

export interface VisitorSheet {
  width: number;
  height: number;
  columns: number;
  rows: number;
  /** RGBA, top row first. */
  data: Uint8Array;
  frames: readonly SheetFrame[];
}

/** Every animation in one sheet, one row each. */
export function visitorSheet(
  animations: readonly VisitorAnimation[] = VISITOR_ANIMATIONS,
): VisitorSheet {
  const columns = Math.max(...animations.map((a) => a.frames.length));
  const width = columns * W;
  const height = animations.length * H;
  const data = new Uint8Array(width * height * 4);
  const frames: SheetFrame[] = [];
  animations.forEach((anim, row) =>
    anim.frames.forEach((fr, col) => {
      const px = drawVisitor(fr.pose);
      for (let y = 0; y < H; y++)
        data.set(px.subarray(y * W * 4, (y + 1) * W * 4), ((row * H + y) * width + col * W) * 4);
      frames.push({
        animation: anim.name,
        index: col,
        label: fr.label,
        col,
        row,
        airborne: airborne(fr.pose),
      });
    }),
  );
  return { width, height, columns, rows: animations.length, data, frames };
}
