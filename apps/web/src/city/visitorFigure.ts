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
import {
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Bone, Skeleton } from "./characters.ts";

type V3 = [number, number, number];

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

const SKIN = { base: "#f7cd83", shade: "#e3a775" };
const HAIR = { base: "#6e3c2f", dark: "#572626", light: "#934e30" };
const COAT = { base: "#4d3d9c", dark: "#2f3271", light: "#6b69c8" };
const SCARF = { base: "#fce3ba", shade: "#dbc2c5" };
const BAG = { base: "#c88843", flap: "#a47926", strap: "#866324" };
const BOW = { base: "#ae3b41", dark: "#84233b", light: "#ee828a" };
const TIGHTS = "#331b27";
const BOOT = { base: "#934e30", cuff: "#ad6e4f", sole: "#39302d" };
const GOLD = "#ffe08a";
const EYE = { dark: "#17132a", iris: "#6e3c2f", glint: "#fffffe" };

// --------------------------------------------------------------------------- solids

const v = (p: V3) => new Vector3(p[0], p[1], p[2]);

/** Gives a geometry one colour in its vertices, and drops what merging does not need. */
function paint(shape: BufferGeometry, hex: string): BufferGeometry {
  // Some three.js shapes are indexed and some are not; all are merged unindexed.
  const g = shape.index ? shape.toNonIndexed() : shape;
  const c = new Color(hex);
  const n = g.getAttribute("position").count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  g.deleteAttribute("uv");
  return g;
}

/** Moves a part into place: scale, then turn (x, y, z in radians), then move. */
function place(g: BufferGeometry, at: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) {
  const q = new Quaternion().setFromEuler(new Euler(rot[0], rot[1], rot[2]));
  return g.applyMatrix4(new Matrix4().compose(v(at), q, v(scale)));
}

/** A smooth ellipsoid. */
function blob(at: V3, radii: V3, hex: string, rot?: V3, detail = 18): BufferGeometry {
  return paint(place(new SphereGeometry(1, detail, Math.round(detail * 0.7)), at, radii, rot), hex);
}

/** A limb from `a` to `b`, rounded at both ends, `ra` thick at a and `rb` at b. */
function limb(a: V3, b: V3, ra: number, rb: number, hex: string): BufferGeometry {
  const len = v(b).sub(v(a)).length();
  const profile: Vector2[] = [];
  for (let i = 0; i <= 5; i++) {
    const t = -Math.PI / 2 + (i / 5) * (Math.PI / 2);
    profile.push(new Vector2(ra * Math.cos(t), ra * Math.sin(t)));
  }
  for (let i = 0; i <= 5; i++) {
    const t = (i / 5) * (Math.PI / 2);
    profile.push(new Vector2(rb * Math.cos(t) + 1e-4, len + rb * Math.sin(t)));
  }
  const g = new LatheGeometry(profile, 14);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v(b).sub(v(a)).normalize());
  g.applyMatrix4(new Matrix4().compose(v(a), q, new Vector3(1, 1, 1)));
  return paint(g, hex);
}

/** A garment turned round the bone's upright axis from a profile of [radius, height]. */
function lathe(profile: [number, number][], hex: string, depth: number, at: V3 = [0, 0, 0]) {
  const g = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    22,
  );
  return paint(place(g, at, [1, 1, depth]), hex);
}

/** A ring, lying flat round the bone. */
function ring(at: V3, radius: number, tube: number, hex: string, depth = 1, rot?: V3) {
  const g = new TorusGeometry(radius, tube, 8, 22).rotateX(Math.PI / 2);
  return paint(place(g, at, [1, 1, depth], rot), hex);
}

/** A rounded box, for the backpack. */
function pack(at: V3, size: V3, radius: number, hex: string, rot?: V3) {
  return paint(
    place(new RoundedBoxGeometry(size[0], size[1], size[2], 3, radius), at, [1, 1, 1], rot),
    hex,
  );
}

/** A curved lock of hair (or a strap): a tube along points, `r0` thick at the root to `r1` at the tip. */
function lock(points: V3[], r0: number, r1: number, hex: string): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map(v));
  const segs = 18;
  const sides = 9;
  const g = new TubeGeometry(curve, segs, 1, sides, false);
  const pos = g.getAttribute("position");
  const centre = new Vector3();
  const p = new Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // Full near the root, rounding off to the tip.
    const r = r1 + (r0 - r1) * Math.sqrt(1 - t * t * t);
    curve.getPointAt(t, centre);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      p.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(r).add(centre);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  return paint(g, hex);
}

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

/** Big anime eyes: a dark lens, a warm iris low in it, two glints and a lash line. */
function eyes(): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const x = s * 0.078;
    const y = 0.18;
    const z = faceZ(x, y);
    const turn: V3 = [0, Math.atan2(x, z - FACE.at[2]) * 0.9, 0];
    const out = (dx: number, dy: number, dz: number): V3 => [
      x + dx,
      y + dy,
      faceZ(x + dx, y + dy) + dz,
    ];
    parts.push(blob([x, y, z - 0.004], [0.047, 0.061, 0.014], EYE.dark, turn, 14));
    parts.push(blob(out(0, -0.018, 0.006), [0.035, 0.035, 0.01], EYE.iris, turn, 12));
    parts.push(blob(out(s * -0.015, 0.022, 0.012), [0.016, 0.019, 0.006], EYE.glint, turn, 10));
    parts.push(blob(out(s * 0.012, -0.024, 0.012), [0.007, 0.007, 0.004], EYE.glint, turn, 8));
    // The upper lash: a thick dark stroke over the eye, flicking out at the corner.
    parts.push(
      blob(
        out(s * 0.006, 0.058, 0.006),
        [0.056, 0.012, 0.01],
        EYE.dark,
        [0, turn[1], s * -0.18],
        12,
      ),
    );
    parts.push(
      blob(out(s * 0.056, 0.046, 0.004), [0.02, 0.008, 0.008], EYE.dark, [0, turn[1], s * -0.6], 8),
    );
    // Rosy cheeks.
    parts.push(blob(out(s * 0.045, -0.072, 0.0), [0.03, 0.013, 0.008], BOW.light, turn, 10));
  }
  // A small smile.
  parts.push(blob([0, 0.095, faceZ(0, 0.095)], [0.02, 0.008, 0.008], BOW.base, [0, 0, 0], 10));
  return parts;
}

/** A wave across a lock: a sideways offset that changes with height. */
const wave = (y: number, seed: number) => 0.014 * Math.sin(y * 26 + seed * 2.3);

function head(): BufferGeometry[] {
  const parts: BufferGeometry[] = [
    limb([0, -0.06, -0.01], [0, 0.06, 0], 0.05, 0.05, SKIN.shade),
    face(),
    ...eyes(),
    // The cap of hair over the crown and back.
    blob(CAP.at, CAP.r, HAIR.base, undefined, 24),
  ];
  // Bangs: five soft locks swept a little to one side, stopping just above the eyes.
  for (const [i, x0] of [-0.13, -0.065, 0, 0.065, 0.13].entries()) {
    const sweep = i === 0 ? -0.012 : 0.026;
    const tip = i === 2 ? 0.272 : 0.288;
    parts.push(
      lock(
        [
          [x0 * 0.4, 0.46, capZ(x0 * 0.4, 0.46) - 0.03],
          [x0 * 0.75, 0.4, Math.max(capZ(x0 * 0.75, 0.4), faceZ(x0 * 0.75, 0.4)) + 0.015],
          [x0 * 0.95 + sweep * 0.5, 0.335, faceZ(x0 * 0.95 + sweep * 0.5, 0.335) + 0.024],
          [x0 + sweep, tip, faceZ(x0 + sweep, tip) + 0.018],
        ],
        0.058,
        0.01,
        HAIR.base,
      ),
    );
  }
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

/** The lower half of the long hair, which swings: in the tail bone's frame. */
function hairEnds(): BufferGeometry[] {
  const [ox, oy, oz] = VISITOR_SKELETON.tail[1];
  const local = ([x, y, z]: V3): V3 => [x - ox, y - oy, z - oz];
  // A darker mass behind the locks, so no gaps show between them.
  const parts: BufferGeometry[] = [blob(local([0, 0.0, -0.17]), [0.2, 0.16, 0.11], HAIR.dark)];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = -1.35 + (2.7 * i) / (n - 1);
    const sx = Math.sin(a);
    const cz = -Math.cos(a);
    const w = wave(0.1, i);
    const out = a === 0 ? 0 : Math.sign(a) * 0.03;
    // Down over the top of the backpack, each ending in a curl.
    const pts: V3[] = [
      [0.215 * sx, 0.1, -0.05 + 0.215 * cz],
      [0.225 * sx + w, 0.0, -0.07 + 0.24 * cz],
      [0.22 * sx - w, -0.1, -0.09 + 0.25 * cz],
      [0.24 * sx + out, -0.155, -0.075 + 0.26 * cz],
      [0.25 * sx + out * 1.6, -0.18, -0.04 + 0.25 * cz],
    ];
    parts.push(lock(pts.map(local), 0.088, 0.02, HAIR.base));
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
  // Two rows of gold buttons down the front.
  for (const x of [-0.048, 0.048])
    for (const y of [0.04, 0.115, 0.19])
      parts.push(blob([x, y, 0.108], [0.013, 0.013, 0.008], GOLD, undefined, 8));
  for (const x of [-0.05, 0.05])
    parts.push(blob([x, 0.005, -0.122], [0.011, 0.011, 0.006], GOLD, undefined, 8));
  // The backpack: body, flap with a buckle, a front pocket, and straps over the shoulders.
  parts.push(pack([0, 0.17, -0.177], [0.27, 0.29, 0.12], 0.05, BAG.base));
  parts.push(pack([0, 0.262, -0.236], [0.278, 0.13, 0.024], 0.012, BAG.flap, [0.1, 0, 0]));
  parts.push(pack([0, 0.214, -0.253], [0.032, 0.06, 0.008], 0.004, BAG.strap));
  parts.push(pack([0, 0.205, -0.26], [0.04, 0.034, 0.008], 0.004, GOLD));
  parts.push(pack([0, 0.085, -0.244], [0.17, 0.08, 0.022], 0.01, BAG.flap));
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

function hips(): BufferGeometry[] {
  return [
    // The coat's skirt, flaring to a hem just above the knee, with a lip of thickness.
    lathe(
      [
        [0.126, 0.1],
        [0.135, 0.03],
        [0.16, -0.06],
        [0.19, -0.15],
        [0.208, -0.2],
        [0.2, -0.212],
        [0.165, -0.205],
      ],
      COAT.base,
      0.86,
    ),
    ring([0, -0.2, 0], 0.203, 0.011, COAT.light, 0.86),
    // A dark skirt beneath.
    blob([0, -0.09, 0], [0.13, 0.1, 0.105], "#43234a"),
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

function thigh(): BufferGeometry[] {
  return [limb([0, 0.02, 0], [0, -0.25, 0], 0.058, 0.046, TIGHTS)];
}

function shin(): BufferGeometry[] {
  return [
    limb([0, 0, 0], [0, -0.12, 0], 0.046, 0.042, TIGHTS),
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

export interface FigurePart {
  bone: Bone;
  geometry: BufferGeometry;
}

/** Her parts, one merged geometry per bone, in each bone's own frame. */
export function visitorFigure(): FigurePart[] {
  const byBone: [Bone, BufferGeometry[]][] = [
    ["head", head()],
    ["tail", hairEnds()],
    ["chest", chest()],
    ["hips", hips()],
    ["armL", arm()],
    ["armR", arm()],
    ["foreL", forearm()],
    ["foreR", forearm()],
    ["thighL", thigh()],
    ["thighR", thigh()],
    ["shinL", shin()],
    ["shinR", shin()],
  ];
  return byBone.map(([bone, parts]) => {
    const geometry = mergeGeometries(parts);
    if (!geometry) throw new Error(`could not merge the ${bone}`);
    for (const g of parts) g.dispose();
    return { bone, geometry };
  });
}

/** Her soft sunset shadow, long toward +z like everything else's. */
export function visitorShadow(): BufferGeometry {
  return place(new CylinderGeometry(0.5, 0.5, 1, 16), [0.04, 0.02, 0.3], [0.5, 0.01, 0.95]);
}
