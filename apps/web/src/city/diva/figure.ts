/**
 * La Diva's body (PLAN 9; the concept sheets in references/): one smooth skin over nineteen
 * bones, modelled at a person's height and drawn thirteen times as large. Lavender updo with a
 * loose bun, heavy lids, plum mouth, pearl drops, a high-necked midnight dress of sequins,
 * long gloves and silver platform heels. The shapes come from the kit the people are made
 * with; what is new here is that every point knows which bones it follows, so the dress
 * stretches over a step instead of coming apart.
 *
 * She stands at rest with her arms down, facing +z, her left side toward +x, the soles on
 * y = 0. Pure: builds geometry only, tested without a browser.
 */
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  TubeGeometry,
  Uint16BufferAttribute,
  Vector3,
  type BufferAttribute,
  type InterleavedBufferAttribute,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { atDetail, blob, limb, lock, pack, paint, ring, segments, type V3 } from "../figureKit.ts";

/** She is modelled 1.84 m tall and stands about 24 m over the city. */
export const SCALE = 13;
/** Enough faces for smooth curves from the street below her, within PLAN 9's budget. */
const DETAIL = 0.56;

/** Every bone and its joint, at rest. */
export const REST = {
  hips: [0, 0.97, 0],
  chest: [0, 1.14, 0],
  neck: [0, 1.465, -0.008],
  head: [0, 1.545, 0],
  bun: [0, 1.72, -0.1],
  eyes: [0, 1.6275, 0.1],
  mouth: [0, 1.553, 0.098],
  upperL: [0.152, 1.425, 0],
  foreL: [0.162, 1.165, 0],
  handL: [0.166, 0.92, 0],
  upperR: [-0.152, 1.425, 0],
  foreR: [-0.162, 1.165, 0],
  handR: [-0.166, 0.92, 0],
  thighL: [0.088, 0.95, 0],
  shinL: [0.081, 0.53, 0.008],
  footL: [0.082, 0.185, -0.035],
  thighR: [-0.088, 0.95, 0],
  shinR: [-0.081, 0.53, 0.008],
  footR: [-0.082, 0.185, -0.035],
} satisfies Record<string, V3>;
export type DivaBone = keyof typeof REST;
export const DIVA_BONES = Object.keys(REST) as DivaBone[];
export type Side = "L" | "R";

/** Her colours, near swatches of the city's palette (palette.ts). */
const TONE = {
  skin: "#e3a775",
  shade: "#d49374",
  blush: "#e38056",
  hair: "#bb5fd0",
  hairDeep: "#9d50af",
  hairLight: "#ee9be6",
  hairInk: "#5e2c56",
  brow: "#5e2c56",
  lash: "#331b27",
  lid: "#c4729a",
  white: "#fffffe",
  lips: "#743c6c",
  inside: "#331b27",
  dress: "#2f3271",
  band: "#1e234a",
  glove: "#23265a",
  gloveDark: "#17132a",
  pearl: "#f5e9ec",
  shoe: "#c9bfe4",
  shoeDark: "#96a4cf",
} as const;

// ---------------------------------------------------------------------------- weights

/** How much a point follows each bone: up to four, adding up to one. */
type Follow = (x: number, y: number, z: number) => (readonly [DivaBone, number])[];

/** 0 at `from`, 1 at `to`, eased between; the two may be either way round. */
export function ease(from: number, to: number, at: number): number {
  const t = Math.max(0, Math.min(1, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

const only =
  (bone: DivaBone): Follow =>
  () => [[bone, 1]];

/** From one bone to the next across a joint, going down through height `y`. */
const across =
  (above: DivaBone, below: DivaBone, y: number, half: number): Follow =>
  (_x, h) => {
    const t = ease(y + half, y - half, h);
    return [
      [above, 1 - t],
      [below, t],
    ];
  };

/** The dress: the chest, then the hips, then the skirt, which each thigh carries along. */
const followDress: Follow = (x, y) => {
  if (y > 1.05) {
    const neck = ease(1.44, 1.49, y) * 0.6;
    const chest = ease(1.06, 1.24, y);
    return [
      ["neck", neck],
      ["chest", (1 - neck) * chest],
      ["hips", (1 - neck) * (1 - chest)],
    ];
  }
  // All but the waist goes with the legs, so no thigh ever comes through the cloth.
  const skirt = ease(1.02, 0.84, y) * 0.97;
  const left = ease(-0.1, 0.1, x);
  return [
    ["hips", 1 - skirt],
    ["thighL", skirt * left],
    ["thighR", skirt * (1 - left)],
  ];
};

/** Marks a shape's points with the bones they follow, and where they are on the dress. */
function follows(g: BufferGeometry, who: Follow): BufferGeometry {
  const at = g.getAttribute("position");
  const index = new Uint16Array(at.count * 4);
  const weight = new Float32Array(at.count * 4);
  for (let i = 0; i < at.count; i++) {
    who(at.getX(i), at.getY(i), at.getZ(i)).forEach(([bone, w], k) => {
      index[i * 4 + k] = DIVA_BONES.indexOf(bone);
      weight[i * 4 + k] = w;
    });
  }
  g.setAttribute("skinIndex", new Uint16BufferAttribute(index, 4));
  g.setAttribute("skinWeight", new Float32BufferAttribute(weight, 4));
  if (!g.getAttribute("sequin"))
    g.setAttribute(
      "sequin",
      new Float32BufferAttribute(new Float32Array(at.count * 2).fill(-1), 2),
    );
  return g;
}

// ----------------------------------------------------------------------------- lofts

/** One level of a loft: its height and middle, half its width, and its depth to each side. */
interface Row {
  y: number;
  x?: number;
  z?: number;
  w: number;
  front: number;
  back?: number;
  hex?: string;
}

/**
 * A body drawn through level rings from top to bottom: an arm, a leg, a dress. `square`
 * under 1 makes the rings boxier. The seam runs down the back.
 */
function loft(
  rows: readonly Row[],
  hex: string,
  around: number,
  { square = 1, caps = false, sequins = false } = {},
): BufferGeometry {
  const n = segments(around, 8);
  const position: number[] = [];
  const colour: number[] = [];
  const sequin: number[] = [];
  const index: number[] = [];
  const bend = (v: number) => Math.sign(v) * Math.abs(v) ** square;
  const ringAt = (r: Row, size: number) => {
    const c = new Color(r.hex ?? hex);
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI * 2;
      const depth = Math.cos(a) > 0 ? r.front : (r.back ?? r.front);
      position.push(
        (r.x ?? 0) + bend(Math.sin(a)) * r.w * size,
        r.y,
        (r.z ?? 0) + bend(Math.cos(a)) * depth * size,
      );
      colour.push(c.r, c.g, c.b);
      sequin.push(sequins ? i / n : -1, sequins ? r.y : -1);
    }
  };
  const [first, last] = [rows[0], rows.at(-1)];
  if (caps && first) ringAt(first, 0.001);
  for (const r of rows) ringAt(r, 1);
  if (caps && last) ringAt(last, 0.001);
  const rings = position.length / 3 / (n + 1);
  for (let r = 0; r + 1 < rings; r++)
    for (let i = 0; i < n; i++) {
      const a = r * (n + 1) + i;
      const b = a + n + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new BufferGeometry();
  g.setIndex(index);
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("color", new Float32BufferAttribute(colour, 3));
  g.setAttribute("sequin", new Float32BufferAttribute(sequin, 2));
  g.computeVertexNormals();
  sewSeam(g, n);
  return g;
}

/** The first and last point of each ring are the same place, so they share one normal. */
function sewSeam(g: BufferGeometry, n: number) {
  const normal = g.getAttribute("normal");
  for (let a = 0; a + n < normal.count; a += n + 1) {
    const b = a + n;
    const sum: V3 = [
      normal.getX(a) + normal.getX(b),
      normal.getY(a) + normal.getY(b),
      normal.getZ(a) + normal.getZ(b),
    ];
    const long = Math.hypot(...sum) || 1;
    for (const k of [a, b]) normal.setXYZ(k, sum[0] / long, sum[1] / long, sum[2] / long);
  }
}

/** Rows made finer by a smooth curve through them, `per` steps between each two. */
function fine(rows: readonly Row[], per: number): Row[] {
  const pick = (i: number): Required<Row> => {
    const r = rows[Math.max(0, Math.min(rows.length - 1, i))] ?? { y: 0, w: 0, front: 0 };
    return { x: 0, z: 0, back: r.front, hex: "", ...r };
  };
  const curve = (p: number, a: number, b: number, q: number, t: number) =>
    0.5 *
    (2 * a + (b - p) * t + (2 * p - 5 * a + 4 * b - q) * t * t + (3 * a - p - 3 * b + q) * t ** 3);
  const out: Row[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [p, a, b, q] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
    for (let s = 0; s < per; s++) {
      const t = s / per;
      const along = (k: "y" | "x" | "z" | "w" | "front" | "back") =>
        curve(p[k], a[k], b[k], q[k], t);
      out.push({
        y: a.y + (b.y - a.y) * t,
        x: along("x"),
        z: along("z"),
        w: along("w"),
        front: along("front"),
        back: along("back"),
        ...(a.hex ? { hex: a.hex } : {}),
      });
    }
  }
  const end = rows.at(-1);
  return end ? [...out, end] : out;
}

/** Small hard pieces (brows, straps, ribs): plain corners are enough. */
const tile = (...of: Parameters<typeof pack>) => atDetail(0.3, () => pack(...of));

// ------------------------------------------------------------------------------ parts

function dress(): BufferGeometry[] {
  const rows = fine(
    [
      { y: 1.44, w: 0.082, front: 0.062, back: 0.062 },
      { y: 1.4, w: 0.116, front: 0.08, back: 0.076 },
      { y: 1.36, w: 0.13, front: 0.094, back: 0.08 },
      { y: 1.31, w: 0.14, front: 0.104, back: 0.078 },
      { y: 1.25, w: 0.132, front: 0.096, back: 0.074 },
      { y: 1.19, w: 0.114, front: 0.082, back: 0.07 },
      { y: 1.13, w: 0.105, front: 0.077, back: 0.071 },
      { y: 1.06, w: 0.127, front: 0.085, back: 0.09 },
      { y: 0.98, w: 0.153, front: 0.095, back: 0.112 },
      { y: 0.9, w: 0.164, front: 0.101, back: 0.115 },
      { y: 0.8, w: 0.168, front: 0.108, back: 0.112 },
      { y: 0.71, w: 0.173, front: 0.115, back: 0.115 },
      { y: 0.655, w: 0.178, front: 0.119, back: 0.119 },
    ],
    2,
  );
  const hem = [
    { y: 0.65, w: 0.174, front: 0.115, back: 0.115, hex: TONE.gloveDark },
    { y: 0.66, w: 0.164, front: 0.106, back: 0.106, hex: TONE.gloveDark },
    { y: 0.78, w: 0.15, front: 0.095, back: 0.095, hex: TONE.gloveDark },
  ];
  const body = loft([...rows, ...hem], TONE.dress, 30, { sequins: true });
  // The bust: two soft rises on the front, then the light has to be worked out again.
  const at = body.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    if (z <= 0 || y < 1.2) continue;
    const rise = (c: number) => Math.exp(-((x - c) ** 2 / 0.0021 + (y - 1.31) ** 2 / 0.0024));
    at.setZ(i, z + 0.03 * (rise(0.058) + rise(-0.058)));
  }
  body.computeVertexNormals();
  sewSeam(body, segments(30, 8));
  // The inside of the hem has no sequins.
  const sequin = body.getAttribute("sequin");
  for (let i = sequin.count - 3 * (segments(30, 8) + 1); i < sequin.count; i++)
    sequin.setXY(i, -1, -1);
  const collar = loft(
    fine(
      [
        { y: 1.503, w: 0.053, front: 0.05, back: 0.056, z: -0.004 },
        { y: 1.498, w: 0.057, front: 0.055, back: 0.06, z: -0.004 },
        { y: 1.465, w: 0.06, front: 0.057, back: 0.063, z: -0.004 },
        { y: 1.435, w: 0.09, front: 0.066, back: 0.066 },
      ],
      1,
    ),
    TONE.band,
    20,
  );
  return [follows(body, followDress), follows(collar, followDress)];
}

function shoulders(): BufferGeometry[] {
  return ([-1, 1] as const).map((s) =>
    follows(
      blob([s * 0.1, 1.412, -0.004], [0.075, 0.036, 0.05], TONE.skin, [0, 0, s * -0.22], 12),
      only("chest"),
    ),
  );
}

function arm(side: Side): BufferGeometry[] {
  const s = side === "L" ? 1 : -1;
  const [upper, fore, hand] = [`upper${side}`, `fore${side}`, `hand${side}`] as const;
  const elbow = across(upper, fore, 1.165, 0.055);
  const row = (y: number, r: number, x = 0.156): Row => ({ y, x: s * x, w: r, front: r * 1.04 });
  const bare = loft(
    fine([row(1.472, 0.012), row(1.462, 0.03), row(1.435, 0.045), row(1.39, 0.047), row(1.33, 0.043), row(1.27, 0.04)], 1), // prettier-ignore
    TONE.skin,
    14,
    { caps: true },
  );
  const glove = loft(
    fine(
      [
        { ...row(1.288, 0.04, 0.157), hex: TONE.gloveDark },
        { ...row(1.29, 0.048, 0.157), hex: TONE.gloveDark },
        { ...row(1.272, 0.048, 0.158), hex: TONE.glove },
        { ...row(1.22, 0.0425, 0.16), hex: TONE.glove },
        { ...row(1.165, 0.0405, 0.162), hex: TONE.glove },
        { ...row(1.1, 0.041, 0.163), hex: TONE.glove },
        { ...row(1.02, 0.036, 0.165), hex: TONE.glove },
        { ...row(0.95, 0.0285, 0.166), hex: TONE.glove },
        { ...row(0.905, 0.026, 0.166), hex: TONE.glove },
      ],
      1,
    ),
    TONE.glove,
    14,
  );
  const x = s * 0.166;
  const palm = blob([x, 0.882, 0.002], [0.019, 0.043, 0.034], TONE.glove, undefined, 10);
  const fingers = ([-0.026, -0.009, 0.009, 0.026] as const).map((z, i) => {
    const long = [0.066, 0.08, 0.084, 0.074][i] ?? 0.08;
    // Her left hand is closed round the microphone's stand; the right lies open.
    return side === "L"
      ? lock(
          [
            [x + 0.002, 0.862, z],
            [x - 0.004, 0.826, z],
            [x - 0.03, 0.818, z],
            [x - 0.037, 0.846, z * 0.95],
          ],
          0.0125,
          0.0105,
          TONE.glove,
        )
      : lock(
          [
            [x, 0.862, z],
            [x + 0.003, 0.862 - long * 0.5, z * 1.2],
            [x + 0.011, 0.862 - long, z * 1.45],
          ],
          0.0115,
          0.0075,
          TONE.glove,
        );
  });
  const thumb =
    side === "L"
      ? lock(
          [
            [x - 0.004, 0.898, 0.022],
            [x - 0.024, 0.872, 0.038],
            [x - 0.036, 0.846, 0.026],
          ],
          0.013,
          0.0105,
          TONE.glove,
        )
      : lock(
          [
            [x, 0.9, 0.022],
            [x + 0.006, 0.874, 0.05],
            [x + 0.01, 0.846, 0.064],
          ],
          0.0125,
          0.008,
          TONE.glove,
        );
  return [
    follows(bare, elbow),
    follows(glove, (px, y, z) =>
      y > 1 ? elbow(px, y, z) : across(fore, hand, 0.92, 0.022)(px, y, z),
    ),
    ...[palm, ...fingers, thumb].map((g) => follows(g, only(hand))),
  ];
}

function leg(side: Side): BufferGeometry[] {
  const s = side === "L" ? 1 : -1;
  const [thigh, shin, foot] = [`thigh${side}`, `shin${side}`, `foot${side}`] as const;
  const row = (y: number, w: number, front: number, back: number, x: number, z = 0): Row => ({
    y,
    x: s * x,
    z,
    w,
    front,
    back,
  });
  const bare = loft(
    fine(
      [
        // Slim where the dress covers it.
        row(0.94, 0.045, 0.05, 0.055, 0.08),
        row(0.82, 0.066, 0.07, 0.072, 0.083),
        row(0.7, 0.071, 0.073, 0.074, 0.084, 0.003),
        row(0.6, 0.061, 0.063, 0.062, 0.082, 0.006),
        row(0.53, 0.0545, 0.06, 0.054, 0.081, 0.007),
        row(0.47, 0.0535, 0.054, 0.058, 0.081, 0.003),
        row(0.4, 0.0565, 0.05, 0.068, 0.081, -0.006),
        row(0.33, 0.051, 0.045, 0.06, 0.082, -0.016),
        row(0.26, 0.04, 0.038, 0.044, 0.082, -0.026),
        row(0.205, 0.0345, 0.036, 0.036, 0.082, -0.033),
        row(0.165, 0.034, 0.038, 0.034, 0.082, -0.034),
      ],
      2,
    ),
    TONE.skin,
    16,
  );
  const x = s * 0.082;
  const flesh = [
    blob([x, 0.158, -0.055], [0.032, 0.034, 0.036], TONE.skin, undefined, 10),
    limb([x, 0.172, -0.026], [x, 0.088, 0.082], 0.037, 0.034, TONE.skin),
    blob([x, 0.076, 0.112], [0.04, 0.02, 0.036], TONE.skin, undefined, 10),
    ...[-0.027, -0.01, 0.007, 0.024].map((t) =>
      blob([x - s * t, 0.074, 0.144], [0.0095, 0.011, 0.012], TONE.shade, undefined, 6),
    ),
  ];
  const plan = (y: number, grow: number): Row => ({
    y,
    x,
    z: 0.092,
    w: 0.048 * grow,
    front: 0.078 * grow,
    back: 0.074 * grow,
  });
  const heel = (y: number, grow: number): Row => ({
    y,
    x,
    z: -0.072,
    w: 0.034 * grow,
    front: 0.034 * grow,
    back: 0.036 * grow,
  });
  const shoe = [
    loft([plan(0.058, 0.97), plan(0.053, 1), plan(0.006, 1), plan(0, 0.96)], TONE.shoe, 18, {
      square: 0.75,
      caps: true,
    }),
    tile([x, 0.097, -0.004], [0.062, 0.016, 0.142], 0.006, TONE.shoe, [0.56, 0, 0]),
    tile([x, 0.134, -0.07], [0.07, 0.016, 0.074], 0.006, TONE.shoe),
    loft([heel(0.13, 1.06), heel(0.05, 0.94), heel(0, 0.98)], TONE.shoeDark, 12, {
      square: 0.6,
      caps: true,
    }),
    // Two straps over the toes: hoops, their lower halves inside the sole.
    ring([x, 0.062, 0.082], 0.0425, 0.0125, TONE.shoe, 1.02, [Math.PI / 2 - 0.12, 0, 0]),
    ring([x, 0.058, 0.108], 0.0425, 0.0125, TONE.shoe, 0.96, [Math.PI / 2 - 0.12, 0, 0]),
    lock(
      [
        [x, 0.104, 0.082],
        [x, 0.158, 0.034],
        [x, 0.202, 0.005],
      ],
      0.01,
      0.009,
      TONE.shoe,
    ),
    ring([x, 0.206, -0.033], 0.0385, 0.0125, TONE.shoe, 1.03),
    tile([x + s * 0.046, 0.206, -0.03], [0.012, 0.03, 0.03], 0.004, TONE.pearl),
  ];
  return [
    follows(bare, (px, y, z) =>
      y > 0.36
        ? across(thigh, shin, 0.53, 0.06)(px, y, z)
        : across(shin, foot, 0.185, 0.03)(px, y, z),
    ),
    ...[...flesh, ...shoe].map((g) => follows(g, only(foot))),
  ];
}

function face(): BufferGeometry[] {
  const still = [
    limb([0, 1.42, -0.012], [0, 1.555, -0.004], 0.047, 0.045, TONE.skin),
    // One smooth oval from the hairline to a small chin.
    loft(
      fine(
        [
          { y: 1.742, w: 0.03, front: 0.03, back: 0.06 },
          { y: 1.715, w: 0.074, front: 0.08, back: 0.09 },
          { y: 1.68, w: 0.092, front: 0.1, back: 0.1 },
          { y: 1.64, w: 0.0985, front: 0.105, back: 0.1 },
          { y: 1.605, w: 0.096, front: 0.105, back: 0.095 },
          { y: 1.575, w: 0.086, front: 0.102, back: 0.08 },
          { y: 1.55, w: 0.07, front: 0.0965, back: 0.066 },
          { y: 1.53, w: 0.05, front: 0.086, back: 0.055 },
          { y: 1.518, w: 0.03, front: 0.068, back: 0.045 },
        ],
        2,
      ),
      TONE.skin,
      24,
      { square: 0.94, caps: true },
    ),
    blob([0, 1.594, 0.1055], [0.0095, 0.0165, 0.0125], TONE.shade, [0.25, 0, 0], 8),
    ...([-1, 1] as const).flatMap((s) => [
      // The brow: straight and unimpressed, a little lower toward the nose.
      tile([s * 0.044, 1.659, 0.0995], [0.05, 0.0105, 0.012], 0.004, TONE.brow, [
        0,
        s * 0.36,
        s * 0.07,
      ]),
      // The heavy lid, its shadow, and the line of the lashes.
      blob([s * 0.043, 1.638, 0.091], [0.029, 0.0145, 0.017], TONE.lid, [0, s * 0.36, 0], 10),
      tile([s * 0.0445, 1.6295, 0.1035], [0.057, 0.0085, 0.013], 0.003, TONE.lash, [
        0,
        s * 0.4,
        s * -0.05,
      ]),
      blob([s * 0.061, 1.587, 0.079], [0.019, 0.011, 0.0075], TONE.blush, [0, s * 0.62, 0], 10),
      blob([s * 0.1, 1.605, -0.004], [0.013, 0.028, 0.019], TONE.shade, undefined, 8),
      blob([s * 0.108, 1.566, 0.004], [0.013, 0.013, 0.013], TONE.pearl, undefined, 8),
      blob([s * 0.109, 1.53, 0.006], [0.0205, 0.0225, 0.0205], TONE.pearl, undefined, 10),
    ]),
  ].map((g) => follows(g, only("head")));
  // Below the lash line, on a bone of their own: pressed flat, the eyes are shut.
  const eyes = ([-1, 1] as const)
    .flatMap((s) => [
      tile([s * 0.0435, 1.6185, 0.0975], [0.044, 0.0175, 0.012], 0.0045, TONE.white, [
        0,
        s * 0.38,
        0,
      ]),
      tile([s * 0.0405, 1.6192, 0.1035], [0.0185, 0.0185, 0.011], 0.004, TONE.lash, [
        0,
        s * 0.38,
        0,
      ]),
    ])
    .map((g) => follows(g, only("eyes")));
  // Closed it is a dark line between two lips; stretched, it is open and singing.
  const mouth = [
    blob([0, 1.553, 0.0925], [0.0235, 0.0098, 0.0115], TONE.lips, undefined, 12),
    blob([0, 1.5525, 0.0985], [0.0165, 0.0042, 0.0078], TONE.inside, undefined, 10),
  ].map((g) => follows(g, only("mouth")));
  return [...still, ...eyes, ...mouth];
}

/**
 * One big wave of hair: thin at the parting, full in the middle, closing to a rounded tip.
 * The light lies along its upper side as a band of its own.
 */
function wave(points: V3[], r: number, hex: string, light = true): BufferGeometry[] {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  const full = (t: number) => r * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.78)));
  const tube = (from: number, to: number, size: (t: number) => number, out: number, c: string) => {
    const [segs, sides] = [segments(20, 6), segments(12, 6)];
    const g = new TubeGeometry(curve, segs, 1, sides, false);
    const pos = g.getAttribute("position");
    const [p, was, now, head] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i <= segs; i++) {
      const t = from + ((to - from) * i) / segs;
      curve.getPointAt(i / segs, was);
      curve.getPointAt(t, now);
      // Lifted off the middle of the head, for what lies on top of the wave.
      head.set(0, 1.64, -0.03).sub(now).normalize().multiplyScalar(-out);
      // Closed at both ends.
      const u = i / segs;
      const end = Math.sqrt(
        Math.max(0, 1 - Math.max(0, Math.abs(u - 0.5) * 2 - 0.82) ** 2 / 0.0324),
      );
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        p.fromBufferAttribute(pos, k)
          .sub(was)
          .multiplyScalar(size(t) * Math.max(0.02, end));
        p.add(now).add(head);
        pos.setXYZ(k, p.x, p.y, p.z);
      }
    }
    g.computeVertexNormals();
    return paint(g, c);
  };
  const all = [tube(0, 1, full, 0, hex)];
  if (light) all.push(tube(0.16, 0.56, (t) => full(t) * 0.3, r * 0.74, TONE.hairLight));
  return all;
}

/**
 * The updo, as in the sheets: a few large sculpted waves swept back from a side parting, each
 * its own lobe with the dark showing between them, curls at the nape and a loose bun.
 */
function hair(): BufferGeometry[] {
  const { hair: main, hairDeep: deep, hairInk: ink } = TONE;
  const head = [
    // What is seen between the waves.
    blob([0, 1.662, -0.026], [0.113, 0.106, 0.112], ink, undefined, 16),
    blob([0, 1.6, -0.075], [0.094, 0.06, 0.05], ink, undefined, 12),
    // Across the brow to her right, the long way round: down past the cheek.
    ...wave([[0.036, 1.735, 0.086], [-0.03, 1.748, 0.1], [-0.09, 1.705, 0.08], [-0.119, 1.645, 0.04], [-0.115, 1.59, 0], [-0.096, 1.566, -0.035]], 0.036, main), // prettier-ignore
    ...wave([[0.03, 1.765, 0.05], [-0.045, 1.79, 0.052], [-0.112, 1.745, 0.03], [-0.14, 1.675, -0.015], [-0.12, 1.605, -0.055]], 0.042, main), // prettier-ignore
    ...wave([[0.022, 1.775, 0], [-0.05, 1.808, -0.02], [-0.116, 1.765, -0.05], [-0.134, 1.69, -0.09], [-0.096, 1.62, -0.112]], 0.043, deep), // prettier-ignore
    // And the short way, to her left.
    ...wave([[0.04, 1.738, 0.084], [0.074, 1.735, 0.09], [0.108, 1.69, 0.068], [0.123, 1.635, 0.03], [0.108, 1.582, -0.012]], 0.032, main), // prettier-ignore
    ...wave([[0.036, 1.765, 0.046], [0.088, 1.775, 0.042], [0.13, 1.725, 0.01], [0.137, 1.655, -0.036], [0.112, 1.6, -0.072]], 0.038, main), // prettier-ignore
    ...wave([[0.026, 1.775, 0], [0.082, 1.793, -0.02], [0.124, 1.74, -0.058], [0.125, 1.67, -0.098], [0.088, 1.612, -0.116]], 0.041, deep), // prettier-ignore
    // Curls low behind the ears and along the nape.
    ...(
      [
        [-0.088, 1.572, -0.072],
        [-0.05, 1.553, -0.1],
        [0, 1.56, -0.112],
        [0.05, 1.553, -0.1],
        [0.088, 1.572, -0.072],
      ] as V3[]
    ).map(
      // prettier-ignore
      (at, i) => blob(at, [0.037, 0.041, 0.036], i % 2 ? deep : main, undefined, 10),
    ),
    // A few strands got away.
    lock([[0.07, 1.56, -0.1], [0.092, 1.525, -0.112], [0.078, 1.5, -0.1], [0.09, 1.478, -0.108]], 0.017, 0.005, main), // prettier-ignore
    lock([[-0.07, 1.56, -0.1], [-0.094, 1.52, -0.112], [-0.08, 1.492, -0.1], [-0.098, 1.468, -0.112]], 0.018, 0.005, deep), // prettier-ignore
  ];
  const bun = [
    blob([0, 1.745, -0.165], [0.062, 0.056, 0.05], ink, undefined, 12),
    blob([-0.035, 1.728, -0.2], [0.056, 0.053, 0.047], deep, undefined, 12),
    ...wave([[0.066, 1.725, -0.14], [0.078, 1.772, -0.165], [0.03, 1.806, -0.175], [-0.035, 1.797, -0.185], [-0.068, 1.757, -0.195]], 0.039, main), // prettier-ignore
    ...wave([[-0.08, 1.795, -0.15], [-0.088, 1.745, -0.175], [-0.045, 1.7, -0.2], [0.015, 1.695, -0.21], [0.058, 1.725, -0.2]], 0.039, main), // prettier-ignore
    blob([0.022, 1.762, -0.212], [0.042, 0.04, 0.036], main, undefined, 12),
    // What the bun let go of falls behind her neck.
    lock([[0.03, 1.69, -0.18], [0.05, 1.63, -0.205], [0.024, 1.58, -0.185], [0.045, 1.535, -0.198]], 0.034, 0.008, main), // prettier-ignore
  ];
  return [...head.map((g) => follows(g, only("head"))), ...bun.map((g) => follows(g, only("bun")))];
}

/** Her whole body as one geometry: positions, normals, colours, bones and sequins. */
export const divaBody = (detail = DETAIL) => atDetail(detail, body);

function body(): BufferGeometry {
  const parts = [
    ...dress(),
    ...shoulders(),
    ...arm("L"),
    ...arm("R"),
    ...leg("L"),
    ...leg("R"),
    ...face(),
    ...hair(),
  ];
  const all = mergeGeometries(parts);
  if (!all) throw new Error("could not merge La Diva");
  for (const g of parts) g.dispose();
  return all;
}

// ------------------------------------------------------------------------- microphone

/** Where her hand holds the stand, and where the microphone is, up from the floor. */
export const GRIP = 1.12;
export const MICROPHONE = 1.325;

/** A ribbon microphone of the forties on its stand; it stands on y = 0 and faces -z. */
export const microphone = (detail = DETAIL) => atDetail(detail, stand);

function stand(): BufferGeometry {
  const [silver, dark, pale] = ["#c0a6a8", "#4b3a4f", TONE.pearl];
  const y = MICROPHONE;
  const parts = [
    loft([{ y: 0.03, w: 0.045, front: 0.045 }, { y: 0.022, w: 0.09, front: 0.09 }, { y: 0, w: 0.098, front: 0.098 }], dark, 18, { caps: true }), // prettier-ignore
    limb([0, 0.02, 0], [0, 1.24, 0], 0.0095, 0.0085, silver),
    limb([0, 0.62, 0], [0, 0.66, 0], 0.014, 0.014, dark),
    limb([0, 1.225, 0], [0, 1.262, 0], 0.017, 0.022, dark),
    tile([0, y, 0], [0.078, 0.126, 0.06], 0.026, silver),
    tile([0, y, 0], [0.087, 0.018, 0.067], 0.008, dark),
    ...[-0.044, -0.027, 0.027, 0.044].map((up) =>
      tile([0, y + up, 0], [0.083, 0.0075, 0.064], 0.003, up > 0 ? pale : dark),
    ),
    ...[-0.024, 0, 0.024].map((x) =>
      tile([x, y, 0], [0.0075, 0.118, 0.0655], 0.003, x === 0 ? pale : dark),
    ),
  ];
  for (const g of parts) follows(g, only("handL"));
  const all = mergeGeometries(parts);
  if (!all) throw new Error("could not merge the microphone");
  for (const g of parts) g.dispose();
  for (const name of ["skinIndex", "skinWeight"]) all.deleteAttribute(name);
  return all;
}

/** How many triangles a geometry draws. */
export const triangles = (g: BufferGeometry) =>
  (g.index?.count ??
    (g.getAttribute("position") as BufferAttribute | InterleavedBufferAttribute).count) / 3;
