/**
 * The visitor as a rounded, chibi-anime 3D figure, after the character style guide: a big
 * round head (about 3.5 heads tall in all), large anime eyes, wavy brown hair to the middle
 * of her back with a red bow, a fitted violet coat that flares at the hem, a cream scarf, a
 * tan backpack, dark tights and brown boots.
 *
 * Every part is a smooth solid (ellipsoids, tapered limbs, lathed coat panels, curved hair
 * locks), never a box. Parts ride the same bones as everyone else (characters.ts), on the
 * visitor's own shorter skeleton, so her run, idle and gestures (cast.ts) still drive her.
 * The parts of each bone are merged into one geometry with the colours in its vertices.
 *
 * Pure: builds geometry only, tested without a browser.
 */
import { type BufferGeometry, CylinderGeometry, SphereGeometry } from "three";
import type { Bone, Skeleton } from "./characters.ts";
import {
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
  type V3,
} from "./figureKit.ts";

export type { FigurePart } from "./figureKit.ts";

/** Her proportions: short legs and body under a big head. Joint positions in metres. */
export const VISITOR_SKELETON: Skeleton = {
  root: [null, [0, 0, 0]],
  hips: ["root", [0, 0.53, 0]],
  chest: ["hips", [0, 0.05, 0]],
  head: ["chest", [0, 0.4, 0]],
  // The lower half of her hair swings from the back of her head.
  tail: ["head", [0, 0.06, -0.05]],
  tail2: ["tail", [0, -0.2, 0]],
  armL: ["chest", [0.19, 0.31, 0]],
  foreL: ["armL", [0, -0.16, 0]],
  armR: ["chest", [-0.19, 0.31, 0]],
  foreR: ["armR", [0, -0.16, 0]],
  prop: ["foreR", [0, -0.17, 0.02]],
  thighL: ["hips", [0.068, -0.02, 0]],
  shinL: ["thighL", [0, -0.25, 0]],
  thighR: ["hips", [-0.068, -0.02, 0]],
  shinR: ["thighR", [0, -0.25, 0]],
  pet: ["root", [0, 0, 0]],
  petFront: ["pet", [0, 0, 0]],
  petBack: ["pet", [0, 0, 0]],
  bike: ["root", [0, 0, 0]],
};

// --------------------------------------------------------------------------- colours

const SKIN = { base: "#fce3ba", shade: "#e3a775" };
const BLUSH = "#f79a7a";
const MOUTH = "#c96b61";
const HAIR = { base: "#6e3c2f", dark: "#572626", light: "#934e30" };
const COAT = { base: "#4d3d9c", dark: "#2f3271", light: "#6b69c8" };
const SCARF = { base: "#fce3ba", shade: "#dbc2c5" };
const BAG = { base: "#d49374", flap: "#ad6e4f", strap: "#7d514a" };
const BOW = { base: "#ae3b41", dark: "#84233b", light: "#ee828a" };
const SOCK = "#331b27";
const TROUSERS = "#2f3271";
const BOOT = { base: "#934e30", cuff: "#ad6e4f", sole: "#39302d" };
const GOLD = "#ffe08a";
const LEAF = { base: "#8aa84a", vein: "#5a7a3a", stem: "#5a7a3a" };
const EYE = {
  dark: "#17132a",
  iris: "#572626",
  glow: "#8c3b3e",
  white: "#fffffe",
  glint: "#fffffe",
};

// --------------------------------------------------------------------------- the head

/** The face: round at the cheeks, narrowing gently to a small chin. */
const FACE = { at: [0, 0.21, 0.012] as V3, r: [0.2, 0.2, 0.19] as V3 };
/** Her head from chin to crown, the unit "heads tall" is counted in. */
export const HEAD_HEIGHT = FACE.r[1] * 2;
const chinTaper = (yRel: number) => {
  const t = Math.max(0, -yRel / FACE.r[1]);
  return { x: 1 - 0.24 * t * t, z: 1 - 0.1 * t * t };
};

function face(): BufferGeometry {
  const g = new SphereGeometry(1, 28, 20);
  g.scale(...FACE.r);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const k = chinTaper(pos.getY(i));
    pos.setXYZ(i, pos.getX(i) * k.x, pos.getY(i), pos.getZ(i) * k.z);
  }
  g.translate(...FACE.at);
  g.computeVertexNormals();
  return paint(g, SKIN.base);
}

/** How far forward the face's surface is at (x, y), to set the eyes and blush on it. */
function faceZ(x: number, y: number): number {
  const yRel = y - FACE.at[1];
  const k = chinTaper(yRel);
  const u = 1 - (x / (FACE.r[0] * k.x)) ** 2 - (yRel / FACE.r[1]) ** 2;
  return FACE.at[2] + FACE.r[2] * k.z * Math.sqrt(Math.max(0, u));
}

/** The hair's cap: a little larger than the head, set back so the face shows. */
const CAP = { at: [0, 0.245, -0.04] as V3, r: [0.222, 0.222, 0.215] as V3 };
function capZ(x: number, y: number): number {
  const u = 1 - (x / CAP.r[0]) ** 2 - ((y - CAP.at[1]) / CAP.r[1]) ** 2;
  return CAP.at[2] + CAP.r[2] * Math.sqrt(Math.max(0, u));
}

/**
 * The guide's face: wide almond eyes set at the middle of the face, a warm red-brown iris
 * with a bright glint, a soft dark lash line along the top, thin brows, a faint blush and
 * a small smile.
 */
function eyes(): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const x = s * 0.082;
    const y = 0.17;
    const z = faceZ(x, y);
    const turn: V3 = [0, Math.atan2(x, z - FACE.at[2]) * 0.9, 0];
    const out = (dx: number, dy: number, dz: number): V3 => [
      x + dx,
      y + dy,
      faceZ(x + dx, y + dy) + dz,
    ];
    // The white of the eye, then the iris filling most of it, its dark pupil and glints.
    parts.push(blob([x, y, z - 0.004], [0.048, 0.05, 0.012], EYE.white, turn, 14));
    parts.push(blob(out(s * -0.004, -0.008, 0.004), [0.036, 0.042, 0.01], EYE.iris, turn, 12));
    parts.push(blob(out(s * -0.004, -0.004, 0.008), [0.019, 0.024, 0.006], EYE.dark, turn, 10));
    // A warm glow low in the iris, as in the guide.
    parts.push(blob(out(s * -0.004, -0.03, 0.009), [0.024, 0.01, 0.005], EYE.glow, turn, 10));
    parts.push(blob(out(s * -0.016, 0.012, 0.012), [0.012, 0.013, 0.004], EYE.glint, turn, 8));
    parts.push(blob(out(s * 0.01, -0.02, 0.011), [0.006, 0.005, 0.003], EYE.glint, turn, 6));
    // The lash line along the top, a little heavier at the outer corner.
    parts.push(blob(out(0, 0.05, 0.008), [0.054, 0.009, 0.009], EYE.dark, turn, 12));
    parts.push(
      blob(out(s * 0.05, 0.044, 0.006), [0.016, 0.007, 0.007], EYE.dark, [0, turn[1], s * 0.5], 8),
    );
    // A thin brow, well above.
    parts.push(blob(out(s * 0.004, 0.086, 0.006), [0.03, 0.006, 0.006], HAIR.base, turn, 8));
    // A faint blush.
    parts.push(blob(out(s * 0.035, -0.06, 0.001), [0.024, 0.01, 0.006], BLUSH, turn, 10));
  }
  // A small smile.
  parts.push(blob([0, 0.093, faceZ(0, 0.093)], [0.015, 0.006, 0.007], MOUTH, [0, 0, 0], 10));
  return parts;
}

/** A wave across a lock: a sideways offset that changes with height. */
const wave = (y: number, seed: number) => 0.014 * Math.sin(y * 26 + seed * 2.3);

function head(look: VisitorLook): BufferGeometry[] {
  const parts: BufferGeometry[] = [
    limb([0, -0.06, -0.01], [0, 0.06, 0], 0.05, 0.05, SKIN.shade),
    face(),
    ...eyes(),
    // The cap of hair over the crown and back.
    blob(CAP.at, CAP.r, HAIR.base, undefined, 24),
  ];
  // Bangs as in the guide: parted to one side, wavy locks swept across the forehead,
  // their tips at different heights just above the brows.
  const part = 0.06;
  for (const [i, x1] of [-0.165, -0.11, -0.05, 0.01, 0.1, 0.165].entries()) {
    const tip = i % 2 === 0 ? 0.262 : 0.284;
    const x0 = part + (x1 - part) * 0.25;
    const mid = (x0 + x1) / 2 + (i % 2 === 0 ? 0.012 : -0.012);
    parts.push(
      lock(
        [
          [x0, 0.46, capZ(x0, 0.46) - 0.02],
          [
            (x0 + mid) / 2,
            0.41,
            Math.max(capZ((x0 + mid) / 2, 0.41), faceZ((x0 + mid) / 2, 0.41)) + 0.016,
          ],
          [mid, 0.34, faceZ(mid, 0.34) + 0.024],
          [x1, tip, faceZ(x1, tip) + 0.016],
        ],
        0.05,
        0.012,
        i === 2 || i === 4 ? HAIR.light : HAIR.base,
      ),
    );
  }
  if (look === "boy") return [...parts, ...boyHair()];
  // Locks framing the face, falling past the chin and curling out at the shoulder.
  for (const s of [1, -1]) {
    parts.push(
      lock(
        [
          [s * 0.16, 0.38, 0.07],
          [s * 0.205, 0.27, 0.1],
          [s * 0.215, 0.15, 0.1],
          [s * 0.205, 0.03, 0.09],
          [s * 0.235, -0.07, 0.05],
        ],
        0.062,
        0.016,
        HAIR.base,
      ),
    );
  }
  // The upper half of the long hair: full, overlapping locks round the back of the head,
  // so it reads as one soft mass with waves in it.
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = -1.9 + (3.8 * i) / (n - 1);
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    const r = (k: number, y: number) => k + wave(y, i) * 0.6;
    parts.push(
      lock(
        [
          [0.12 * sx, 0.44, -0.04 + 0.12 * cz],
          [r(0.2, 0.3) * sx, 0.3, -0.04 + r(0.2, 0.3) * cz],
          [r(0.215, 0.16) * sx, 0.16, -0.045 + r(0.215, 0.16) * cz],
          [0.215 * sx, 0.04, -0.05 + 0.215 * cz],
        ],
        0.085,
        0.09,
        HAIR.base,
      ),
    );
  }
  // Sunlit streaks over the crown.
  for (const a of [-0.75, 0.05, 0.8]) {
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    parts.push(
      lock(
        [
          [0.15 * sx, 0.49, -0.04 + 0.15 * cz],
          [0.25 * sx, 0.38, -0.04 + 0.27 * cz],
          [0.3 * sx, 0.24, -0.045 + 0.3 * cz],
        ],
        0.022,
        0.008,
        HAIR.light,
      ),
    );
  }
  // The red bow, big and high on the back of the head: two loops, a knot, two ribbon ends.
  const B: V3 = [0, 0.43, -0.27];
  for (const s of [1, -1]) {
    parts.push(
      blob(
        [s * 0.105, B[1] + 0.02, B[2] - 0.005],
        [0.11, 0.075, 0.045],
        BOW.base,
        [0.15, 0, s * 0.25],
        16,
      ),
    );
    parts.push(
      blob(
        [s * 0.085, B[1] + 0.015, B[2] - 0.045],
        [0.05, 0.034, 0.008],
        BOW.dark,
        [0.15, 0, s * 0.25],
        10,
      ),
    );
    parts.push(
      blob(
        [s * 0.13, B[1] + 0.065, B[2] - 0.025],
        [0.04, 0.014, 0.012],
        BOW.light,
        [0.15, 0, s * 0.35],
        8,
      ),
    );
    parts.push(
      lock(
        [
          [s * 0.02, B[1] - 0.01, B[2] - 0.02],
          [s * 0.05, B[1] - 0.1, B[2] - 0.065],
          [s * 0.075, B[1] - 0.2, B[2] - 0.085],
        ],
        0.028,
        0.02,
        BOW.base,
      ),
    );
  }
  parts.push(blob([0, B[1], B[2] - 0.03], [0.042, 0.048, 0.04], BOW.dark, undefined, 12));
  return parts;
}

/**
 * The boy's hair: short and tousled, as on the boys in the guide's lineup. Tufts lift off
 * the crown, short locks cover the tops of the ears, and it is cut close at the nape.
 */
function boyHair(): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  // Tufts round the crown and back, each a short lock flicking out at its tip.
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = -2.3 + (4.6 * i) / (n - 1);
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    const flick = i % 2 === 0 ? 0.025 : -0.01;
    parts.push(
      lock(
        [
          [0.1 * sx, 0.47, -0.04 + 0.1 * cz],
          [0.2 * sx, 0.39, -0.04 + 0.2 * cz],
          [0.232 * sx, 0.27, -0.045 + 0.232 * cz],
          [(0.25 + flick) * sx, 0.16 + flick, -0.045 + (0.245 + flick) * cz],
        ],
        0.07,
        0.022,
        i % 3 === 1 ? HAIR.dark : HAIR.base,
      ),
    );
  }
  // A few tufts sticking up on top, and sunlit streaks.
  for (const [x, z, h] of [
    [-0.06, -0.05, 0.05],
    [0.04, -0.1, 0.06],
    [0.1, 0.0, 0.04],
  ] as const) {
    parts.push(
      lock(
        [
          [x, 0.44, z],
          [x * 1.2, 0.47 + h * 0.6, z - 0.02],
          [x * 1.5 + 0.02, 0.47 + h, z - 0.05],
        ],
        0.045,
        0.012,
        HAIR.base,
      ),
    );
  }
  for (const a of [-0.7, 0.1, 0.9]) {
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    parts.push(
      lock(
        [
          [0.15 * sx, 0.48, -0.04 + 0.15 * cz],
          [0.24 * sx, 0.37, -0.04 + 0.255 * cz],
        ],
        0.02,
        0.008,
        HAIR.light,
      ),
    );
  }
  // A green leaf on his crown, as in a storybook: a short curved stem, and a pointed blade
  // leaning over to one side, with a darker vein down its middle.
  parts.push(
    lock(
      [
        [0.0, 0.45, -0.02],
        [0.008, 0.52, -0.015],
        [0.03, 0.565, -0.005],
      ],
      0.011,
      0.008,
      LEAF.stem,
    ),
  );
  // The blade leans well over to one side, as if it settled there.
  const at: V3 = [0.03, 0.565, -0.005];
  const turn: V3 = [-0.38, 0.9, -0.3];
  parts.push(place(leaf(0.2, 0.11, LEAF.base), at, [1, 1, 1], turn));
  parts.push(place(leaf(0.17, 0.012, LEAF.vein), [at[0], at[1] + 0.006, at[2]], [1, 1, 1], turn));
  return parts;
}

/**
 * The lower half of the hair, which swings: in the tail bone's frame. As in the guide it
 * stops at the shoulder blades, full and wavy, flaring out into curls above the backpack.
 */
function hairEnds(look: VisitorLook): BufferGeometry[] {
  const [ox, oy, oz] = VISITOR_SKELETON.tail[1];
  const local = ([x, y, z]: V3): V3 => [x - ox, y - oy, z - oz];
  // The boy's hair is cut close: a short tuft at the nape.
  if (look === "boy") return [blob(local([0, 0.12, -0.2]), [0.15, 0.07, 0.06], HAIR.base)];
  // A darker mass behind the locks, so no gaps show between them.
  const parts: BufferGeometry[] = [blob(local([0, 0.02, -0.16]), [0.24, 0.11, 0.13], HAIR.dark)];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = -1.6 + (3.2 * i) / (n - 1);
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    const w = wave(0.1, i) * 1.6;
    const out = Math.abs(a) < 0.2 ? 0 : Math.sign(a) * 0.035;
    const turn = i % 2 === 0 ? 1 : -1;
    // Each lock waves down and flares out, then turns up into a curl.
    const long = i % 2 === 0;
    const tone = i % 3 === 1 ? HAIR.dark : HAIR.base;
    const end: V3 = [0.255 * sx + out, long ? -0.095 : -0.06, -0.06 + 0.255 * cz];
    const pts: V3[] = [
      [0.215 * sx, 0.1, -0.05 + 0.215 * cz],
      [0.235 * sx + w, 0.035, -0.06 + 0.235 * cz],
      [0.255 * sx - w, -0.035, -0.07 + 0.25 * cz],
      end,
      [end[0] + out * 0.9 + turn * 0.02 * cz, end[1] + 0.03, end[2] - 0.025 * cz],
    ];
    parts.push(lock(pts.map(local), long ? 0.085 : 0.075, 0.03, tone));
    parts.push(
      blob(local([end[0], end[1] + 0.014, end[2]]), [0.04, 0.036, 0.04], tone, undefined, 10),
    );
  }
  // A few sunlit waves in the lower hair.
  for (const a of [-0.9, -0.2, 0.55, 1.2]) {
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    parts.push(
      lock(
        [
          [0.24 * sx, 0.08, -0.06 + 0.245 * cz],
          [0.262 * sx + 0.012, 0.0, -0.07 + 0.262 * cz],
          [0.275 * sx - 0.01, -0.06, -0.065 + 0.272 * cz],
        ].map((p) => local(p as V3)),
        0.02,
        0.008,
        HAIR.light,
      ),
    );
  }
  return parts;
}

// --------------------------------------------------------------------------- the body

function chest(): BufferGeometry[] {
  const parts: BufferGeometry[] = [
    // The coat's body: fitted at the waist, round over the chest, sloping shoulders.
    lathe(
      [
        [0, -0.05],
        [0.128, -0.05],
        [0.132, 0.03],
        [0.142, 0.13],
        [0.145, 0.22],
        [0.135, 0.28],
        [0.108, 0.33],
        [0.065, 0.36],
        [0, 0.37],
      ],
      COAT.base,
      0.8,
    ),
    // The scarf, wound twice round the neck, one end hanging down the front.
    ring([0, 0.365, 0.005], 0.075, 0.042, SCARF.base, 0.95),
    ring([0, 0.33, 0.01], 0.098, 0.038, SCARF.shade, 0.9, [0.12, 0, 0]),
    lock(
      [
        [0.04, 0.34, 0.1],
        [0.065, 0.27, 0.125],
        [0.07, 0.17, 0.125],
        [0.068, 0.11, 0.12],
      ],
      0.036,
      0.026,
      SCARF.base,
    ),
    // A half belt across the back, below the backpack.
    pack([0, 0.005, -0.108], [0.16, 0.034, 0.024], 0.01, COAT.dark),
  ];
  // The coat hangs open over a cream top, as in the guide, its front edges darker.
  parts.push(blob([0, 0.13, 0.085], [0.07, 0.15, 0.035], SCARF.base, undefined, 14));
  for (const x of [-0.072, 0.072]) {
    parts.push(
      lock(
        [
          [x * 0.9, 0.3, 0.1],
          [x, 0.18, 0.115],
          [x * 1.05, 0.05, 0.108],
          [x * 1.1, -0.045, 0.1],
        ],
        0.014,
        0.014,
        COAT.dark,
      ),
    );
    for (const y of [0.05, 0.13])
      parts.push(blob([x * 1.3, y, 0.104], [0.012, 0.012, 0.008], GOLD, undefined, 8));
  }
  for (const x of [-0.05, 0.05])
    parts.push(blob([x, 0.005, -0.122], [0.011, 0.011, 0.006], GOLD, undefined, 8));
  // The backpack, big as in the guide: body, a flap with two strapped gold buckles, a
  // front pocket, and straps over the shoulders.
  parts.push(pack([0, 0.175, -0.18], [0.3, 0.32, 0.12], 0.05, BAG.base));
  parts.push(pack([0, 0.27, -0.243], [0.306, 0.14, 0.024], 0.012, BAG.flap, [0.08, 0, 0]));
  for (const x of [-0.075, 0.075]) {
    parts.push(pack([x, 0.215, -0.258], [0.03, 0.075, 0.008], 0.004, BAG.strap));
    parts.push(pack([x, 0.198, -0.263], [0.04, 0.03, 0.008], 0.004, GOLD));
  }
  parts.push(pack([0, 0.08, -0.247], [0.18, 0.08, 0.022], 0.01, BAG.flap));
  for (const s of [1, -1])
    parts.push(
      lock(
        [
          [s * 0.085, 0.29, -0.13],
          [s * 0.095, 0.355, -0.04],
          [s * 0.09, 0.32, 0.075],
          [s * 0.085, 0.2, 0.112],
          [s * 0.08, 0.07, 0.108],
        ],
        0.013,
        0.012,
        BAG.strap,
      ),
    );
  return parts;
}

function hips(look: VisitorLook): BufferGeometry[] {
  if (look === "boy")
    return [
      // A short jacket to the hip, and dark trousers.
      lathe(
        [
          [0.126, 0.1],
          [0.134, 0.03],
          [0.142, -0.035],
          [0.138, -0.045],
          [0.12, -0.042],
        ],
        COAT.base,
        0.86,
      ),
      ring([0, -0.04, 0], 0.139, 0.01, COAT.light, 0.86),
      blob([0, -0.04, 0], [0.13, 0.08, 0.1], TROUSERS),
    ];
  return [
    // The coat's skirt: short as in the guide, flaring a little to a hem at the upper thigh.
    lathe(
      [
        [0.126, 0.1],
        [0.135, 0.03],
        [0.158, -0.03],
        [0.18, -0.075],
        [0.175, -0.087],
        [0.145, -0.083],
      ],
      COAT.base,
      0.86,
    ),
    ring([0, -0.082, 0], 0.177, 0.011, COAT.light, 0.86),
    // Dark shorts beneath.
    blob([0, -0.045, 0], [0.125, 0.05, 0.095], "#43234a"),
  ];
}

function arm(): BufferGeometry[] {
  return [limb([0, 0.02, 0], [0, -0.155, 0], 0.062, 0.054, COAT.base)];
}

function forearm(): BufferGeometry[] {
  return [
    limb([0, 0.0, 0], [0, -0.115, 0], 0.054, 0.058, COAT.base),
    ring([0, -0.12, 0], 0.052, 0.017, COAT.light),
    blob([0, -0.162, 0.006], [0.036, 0.042, 0.034], SKIN.base, undefined, 12),
  ];
}

function thigh(look: VisitorLook): BufferGeometry[] {
  if (look === "boy") return [limb([0, 0.03, 0], [0, -0.26, 0], 0.062, 0.05, TROUSERS)];
  // Bare legs below the coat, as in the guide, and the tops of dark knee socks.
  return [
    limb([0, 0.02, 0], [0, -0.235, 0], 0.054, 0.045, SKIN.base),
    limb([0, -0.225, 0], [0, -0.26, 0], 0.047, 0.046, SOCK),
    ring([0, -0.225, 0], 0.046, 0.009, SOCK),
  ];
}

function shin(look: VisitorLook): BufferGeometry[] {
  return [
    limb([0, 0, 0], [0, -0.12, 0], 0.05, 0.047, look === "boy" ? TROUSERS : SOCK),
    // A brown ankle boot with a turned-down cuff, a round toe and a dark sole.
    lathe(
      [
        [0.05, -0.085],
        [0.054, -0.1],
        [0.055, -0.19],
        [0.05, -0.215],
        [0, -0.22],
      ],
      BOOT.base,
      1,
    ),
    ring([0, -0.088, 0], 0.052, 0.015, BOOT.cuff),
    blob([0, -0.212, 0.032], [0.056, 0.046, 0.09], BOOT.base, undefined, 14),
    blob([0, -0.248, 0.032], [0.058, 0.013, 0.092], BOOT.sole, undefined, 12),
  ];
}

// --------------------------------------------------------------------------- the figure

/** Which player the visitor chose: the girl from the guide, or the boy in the same style. */
export type VisitorLook = "girl" | "boy";
export const VISITOR_LOOKS: readonly VisitorLook[] = ["girl", "boy"];

/** The player's parts, one merged geometry per bone, in each bone's own frame. */
export function visitorFigure(look: VisitorLook = "girl"): FigurePart[] {
  const byBone: [Bone, BufferGeometry[]][] = [
    ["head", head(look)],
    ["tail", hairEnds(look)],
    ["chest", chest()],
    ["hips", hips(look)],
    ["armL", arm()],
    ["armR", arm()],
    ["foreL", forearm()],
    ["foreR", forearm()],
    ["thighL", thigh(look)],
    ["thighR", thigh(look)],
    ["shinL", shin(look)],
    ["shinR", shin(look)],
  ];
  return merged(byBone);
}

/** Her soft sunset shadow, long toward +z like everything else's. */
export function visitorShadow(): BufferGeometry {
  return place(new CylinderGeometry(0.5, 0.5, 1, 16), [0.04, 0.02, 0.3], [0.5, 0.01, 0.95]);
}
