/**
 * The carved parts of the city's grand buildings, after the plaza references: walls of cut
 * stone, tall arched windows with glazing bars in carved surrounds, lit doorways, fluted
 * columns, balustrades, treble clef banners and gilded lyres. Shapes are built once for each
 * size and drawn as instances through the shared Batch, like everything else (kit.tsx).
 */
import {
  BoxGeometry,
  type BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  LatheGeometry,
  MeshLambertMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Arch, band, banner, panel, wall } from "../hall/shapes.ts";
import {
  alpha,
  BALL_GLOW,
  type Batch,
  BOX,
  BUSHES,
  SPRIGS,
  CYL,
  DOME,
  foliage,
  glow,
  hex,
  type Swatch,
  type V3,
} from "./kit.tsx";
import { animate, type Surface } from "./motion.ts";

// ------------------------------------------------------------------ what they are made of

/**
 * Stone that holds the last light: `lift` is how much of its colour it keeps in the shade,
 * so a front that faces away from the sun stays pale, as in the references.
 */
const stone = (colour: Swatch, light: Swatch, lift: number, surface?: Surface) => {
  const m = new MeshLambertMaterial({
    color: colour,
    emissive: light,
    emissiveIntensity: lift,
    flatShading: true,
    ...alpha(0),
  });
  return surface ? animate(m, surface) : m;
};
const gilded = (colour: Swatch, lift: number) =>
  new MeshLambertMaterial({
    color: colour,
    emissive: colour,
    emissiveIntensity: lift,
    side: DoubleSide,
    ...alpha(0),
  });

/** A building's stone: its walls, its rougher ground floor, its mouldings and its columns. */
export interface Stone {
  wall: MeshLambertMaterial;
  base: MeshLambertMaterial;
  trim: MeshLambertMaterial;
  shaft: MeshLambertMaterial;
}
const quarry = (colour: Swatch, light: Swatch): Stone => ({
  wall: stone(colour, light, 0.44, "ashlar"),
  base: stone(colour, light, 0.34, "rustic"),
  trim: stone("#fce7b2", light, 0.6),
  shaft: stone("#fce7b2", light, 0.56, "flutes"),
});
/** Limestone, honey stone and rose stone: all of them cream where the sun is. */
export const STONES: readonly Stone[] = [
  quarry("#fce3ba", "#fce3ba"),
  quarry("#fcddaa", "#f7cd83"),
  quarry("#fcedc7", "#f4b98f"),
];

/** The street's own stone: the same courses, less sunlit, so the halls stay the brightest. */
const street = (colour: Swatch, light: Swatch): Stone => ({
  wall: stone(colour, light, 0.24, "ashlar"),
  base: stone(colour, light, 0.16, "rustic"),
  trim: stone("#fce3ba", light, 0.34),
  shaft: stone("#fce3ba", light, 0.3, "flutes"),
});
export const STREET: readonly Stone[] = [
  street("#fce3ba", "#f7cd83"),
  street("#f7cd83", "#e69b41"),
  street("#fcddaa", "#f4b98f"),
  street("#dbc2c5", "#f4b98f"),
];

export const F = {
  brick: stone("#c96b61", "#8c3b3e", 0.3, "brick"),
  roof: animate(hex("#5e5379").clone(), "slates"),
  roofDark: animate(hex("#4b3a4f").clone(), "slates"),
  /** A window's glass, with its bars drawn on: lit, dark, and a classified hall's frost. */
  pane: animate(glow("window", 0.4), "panes"),
  paneDark: animate(hex("#43234a").clone(), "panes"),
  /** An arched window's glass; its bars are real. */
  glass: glow("window", 0.45),
  glassHigh: glow("gold", 0.3),
  foyer: glow("sun", 0.55),
  frost: hex("#7aa0c8"),
  bars: hex("#39302d"),
  wood: hex("#6e3c2f"),
  iron: hex("#39302d"),
  ironwork: animate(hex("#39302d").clone(), "railing"),
  gold: gilded("#e69b41", 0.42),
  goldLight: gilded("#f7cd83", 0.5),
  velvet: gilded("#84233b", 0.3),
  carpet: hex("#ae3b41"),
  carpetEdge: hex("#c88843"),
  lamp: animate(glow("sun", 0.5), "flicker"),
  box: hex("#6e3c2f"),
  leaf: hex("#34502e"),
  topiary: foliage(
    ["#34502e", "#34502e", "#5a7a3a", "#5a7a3a", "#8aa84a"],
    "#8aa84a",
    "#f7cd83",
    0.03,
    0.09,
  ),
  flowers: foliage(
    ["#34502e", "#5a7a3a", "#94496e", "#c4729a", "#f2a6c4"],
    "#ee628e",
    "#f8a3d8",
    0.3,
    0.13,
  ),
};
F.ironwork.side = DoubleSide;
/** The banners' cloth: crimson, plum, midnight or bottle green, one for each hall. */
export const CLOTHS = [
  F.velvet,
  gilded("#5e2c56", 0.4),
  gilded("#2f3271", 0.4),
  gilded("#34502e", 0.35),
] as const;

// ------------------------------------------------------------------ shapes, once per size

const made = new Map<string, BufferGeometry>();
function once(key: string, make: () => BufferGeometry): BufferGeometry {
  const g = made.get(key) ?? make();
  made.set(key, g);
  return g;
}
const join = (parts: readonly BufferGeometry[]): BufferGeometry =>
  mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
const boxAt = (at: V3, size: V3, turn = 0) =>
  new BoxGeometry(...size).rotateZ(turn).translate(...at);

/** A window or doorway with a round top: `w` wide, `h` to where the curve starts. */
const opening = (w: number, h: number, x = 0, y = 0): Arch => ({
  x,
  half: w / 2,
  y0: y,
  spring: y + h,
  rise: w / 2,
});

/** Steps round a window's arch: there are hundreds of them, each a metre or two wide. */
const ARC = 12;

const paneShape = (w: number, h: number) =>
  once(`pane ${w} ${h}`, () => {
    const s = new Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2, h);
    s.absarc(0, h, w / 2, 0, Math.PI, false);
    s.closePath();
    return new ShapeGeometry(s, 14);
  });

/** The carved surround: a moulding round the arch, blocks where it springs, a keystone, a sill. */
const surround = (w: number, h: number, sill: boolean) =>
  once(`surround ${w} ${h} ${String(sill)}`, () => {
    const a = opening(w, h);
    const t = 0.1 + w * 0.05;
    return join([
      band(a, t, 0.14, ARC),
      band({ ...a, half: a.half + t, rise: a.rise + t }, 0.07, 0.2, ARC),
      ...[-1, 1].map((k) => boxAt([k * (w / 2 + t / 2), h, 0.12], [t + 0.16, 0.14, 0.26])),
      boxAt([0, h + w / 2 + t * 0.7, 0.16], [0.16 + w * 0.07, t * 2.1, 0.32]),
      ...(sill
        ? [
            boxAt([0, -0.08, 0.16], [w + 2 * t + 0.3, 0.16, 0.36]),
            ...[-1, 1].map((k) => boxAt([k * (w / 2), -0.27, 0.12], [0.16, 0.24, 0.24])),
          ]
        : []),
    ]);
  });

/** The glazing bars: uprights and crossbars below, a fan of spokes round a hub above. */
const glazing = (w: number, h: number, across: number, down: number) =>
  once(`glazing ${w} ${h} ${across} ${down}`, () => {
    // Big windows have stouter bars, so they still read from down the street.
    const bar = w > 1.7 ? 0.05 * w : 0.05;
    const parts: BufferGeometry[] = [
      band({ ...opening(w - 0.12, h), y0: 0 }, 0.06, 0.08, ARC),
      boxAt([0, 0.05, 0.04], [w, 0.1, 0.08]),
      boxAt([0, h, 0.05], [w, 0.1, 0.1]),
      band(opening(w * 0.34, 0.01, 0, h), 0.05, 0.08, 6),
    ];
    for (let i = 1; i < across; i++) {
      const thick = i * 2 === across ? 2 * bar : bar;
      parts.push(boxAt([-w / 2 + (w * i) / across, h / 2, 0.04], [thick, h, 0.07]));
    }
    for (let i = 1; i < down; i++) parts.push(boxAt([0, (h * i) / down, 0.04], [w, bar, 0.06]));
    for (const deg of [45, 90, 135]) {
      const t = (deg * Math.PI) / 180;
      const [from, to] = [w * 0.17, w * 0.49];
      const mid = (from + to) / 2;
      parts.push(
        boxAt([mid * Math.cos(t), h + mid * Math.sin(t), 0.04], [to - from, bar, 0.06], t),
      );
    }
    return join(parts);
  });

interface WindowLook {
  stone: Stone;
  /** Behind the glass: lit, or frosted on a classified hall. */
  glass?: typeof F.glass | typeof F.frost;
  across?: number;
  down?: number;
  sill?: boolean;
  /** A box of flowers on the sill. */
  flowers?: boolean;
  /** How far the glass sits behind the wall's face; the surround stays on the face. */
  recess?: number;
}

/** A tall arched window in its carved surround, its foot at `at`, facing local +z. */
export function archedWindow(b: Batch, at: V3, w: number, h: number, look: WindowLook) {
  const {
    stone: s,
    glass = F.glass,
    across = 2,
    down = 3,
    sill = true,
    flowers = false,
    recess = 0,
  } = look;
  b.within(at, 0, () => {
    b.part(paneShape(w, h), glass, [0, 0, 0.02 - recess], [1, 1, 1]);
    b.part(glazing(w, h, across, down), F.bars, [0, 0, 0.02 - recess], [1, 1, 1]);
    b.part(surround(w, h, sill), s.trim, [0, 0, 0], [1, 1, 1]);
    if (flowers) flowerBox(b, [0, 0.12, 0.34], w * 0.95);
  });
}

/** The frame of a street window 1.1 wide and 2 tall about `at`: jambs, a keystone, a sill. */
const CASEMENT = join([
  ...[-1, 1].map((k) => boxAt([k * 0.65, 0, 0.05], [0.18, 2.05, 0.14])),
  boxAt([0, 1.15, 0.07], [1.52, 0.26, 0.2]),
  boxAt([0, 1.32, 0.12], [1.7, 0.1, 0.32]),
  boxAt([0, 1.17, 0.13], [0.26, 0.34, 0.24]),
  boxAt([0, -1.08, 0.1], [1.5, 0.15, 0.3]),
]);
export const casement = (b: Batch, m: MeshLambertMaterial, at: V3) =>
  b.part(CASEMENT, m, at, [1, 1, 1]);

/** A box of flowers, spilling over its front. */
export function flowerBox(b: Batch, at: V3, w: number) {
  const n = Math.max(2, Math.round(w / 0.42));
  b.part(BOX, F.box, at, [w, 0.2, 0.24]);
  for (let i = 0; i < n; i++) {
    const x = at[0] - w / 2 + (w * (i + 0.5)) / n;
    const g = SPRIGS[i % SPRIGS.length] ?? SPRIGS[0];
    if (g)
      b.part(g, F.flowers, [x, at[1] + 0.14 - 0.1 * (i % 2), at[2] + 0.07], [0.29, 0.22, 0.24]);
  }
}

/** A wall with openings through it, `depth` thick, for a bay that stands forward. */
export function pierced(
  b: Batch,
  stoneWall: MeshLambertMaterial,
  at: V3,
  w: number,
  h: number,
  depth: number,
  holes: readonly { x: number; y: number; w: number; h: number }[],
) {
  const key = `pierced ${w} ${h} ${depth} ${JSON.stringify(holes)}`;
  const g = once(key, () =>
    wall(
      -w / 2,
      w / 2,
      0,
      h,
      depth,
      holes.map((o) => opening(o.w, o.h, o.x, o.y)),
    ),
  );
  b.part(g, stoneWall, at, [1, 1, 1]);
}

// ------------------------------------------------------------------ doorway

const doors = (w: number, h: number) =>
  once(`doors ${w} ${h}`, () => {
    const parts: BufferGeometry[] = [boxAt([0, h, 0.06], [w, 0.14, 0.14])];
    for (const k of [-1, 1]) {
      const x = (k * w) / 4;
      const leaf = w / 2;
      // Each leaf: stiles, rails, a solid panel at the foot, and panes above it.
      for (const s of [-1, 1])
        parts.push(boxAt([x + s * (leaf / 2 - 0.05), h / 2, 0.05], [0.1, h, 0.1]));
      parts.push(
        boxAt([x, 0.3, 0.05], [leaf, 0.6, 0.09]),
        boxAt([x, h - 0.12, 0.05], [leaf, 0.1, 0.1]),
      );
      parts.push(boxAt([x, h / 2 + 0.2, 0.05], [0.05, h, 0.06]));
      for (const t of [0.52, 0.74]) parts.push(boxAt([x, h * t, 0.05], [leaf, 0.05, 0.06]));
    }
    parts.push(
      band(opening(w - 0.12, 0.01, 0, h), 0.06, 0.08),
      band(opening(w * 0.34, 0.01, 0, h), 0.05, 0.08, 6),
    );
    for (const deg of [30, 60, 90, 120, 150]) {
      const t = (deg * Math.PI) / 180;
      const mid = w * 0.33;
      parts.push(
        boxAt([mid * Math.cos(t), h + mid * Math.sin(t), 0.05], [w * 0.32, 0.05, 0.06], t),
      );
    }
    return join(parts);
  });

/** One leaf of an iron gate, hinged at 0 and reaching to `hand`: a frame, spears and a curl. */
const gate = (w: number, h: number, hand: 1 | -1) =>
  once(`gate ${w} ${h} ${hand}`, () => {
    const parts: BufferGeometry[] = [];
    for (const y of [0.08, h * 0.36, h - 0.2])
      parts.push(boxAt([(hand * w) / 2, y, 0], [w, 0.06, 0.05]));
    const n = Math.round(w / 0.2);
    for (let i = 0; i <= n; i++) {
      const top = h + (i % 2 ? 0.02 : 0.14);
      const thick = i === 0 || i === n ? 0.07 : 0.035;
      parts.push(boxAt([(hand * w * i) / n, top / 2, 0], [thick, top, 0.04]));
    }
    parts.push(new TorusGeometry(w * 0.2, 0.025, 4, 12).translate((hand * w) / 2, h * 0.68, 0));
    return join(parts);
  });

/**
 * The way into a hall: a recess as deep as the bay, lit from inside, with glazed double
 * doors and a fanlight at its back, a hanging lantern, and iron gates standing open. A
 * classified hall's glass is frosted, and its gates are shut.
 */
export function doorway(
  b: Batch,
  at: V3,
  w: number,
  h: number,
  deep: number,
  s: Stone,
  shut: boolean,
) {
  b.within(at, 0, () => {
    b.part(paneShape(w, h), shut ? F.frost : F.foyer, [0, 0, 0.03], [1, 1, 1]);
    b.part(doors(w, h), shut ? F.iron : F.wood, [0, 0, 0.03], [1, 1, 1]);
    b.part(surround(w, h, false), s.trim, [0, 0, deep], [1, 1, 1]);
    b.part(BOX, shut ? s.trim : F.carpet, [0, 0.02, deep / 2], [w * 0.98, 0.04, deep]);
    if (!shut) {
      b.part(CYL, F.gold, [0, h + w / 2 - 0.35, deep * 0.62], [0.05, 0.7, 0.05]);
      b.part(BALL_GLOW, F.lamp, [0, h + w / 2 - 0.85, deep * 0.62], [0.34, 0.44, 0.34]);
      b.part(CYL, F.gold, [0, h + w / 2 - 0.62, deep * 0.62], [0.3, 0.06, 0.3]);
    }
    const leaf = w / 2;
    // Shut across the doorway, or folded back past a right angle, out of the way.
    for (const k of [-1, 1] as const)
      b.within([k * (w / 2 + 0.06), 0, deep + 0.2], shut ? 0 : k * 1.75, () => {
        b.part(gate(leaf, h + 0.25, k === 1 ? -1 : 1), F.iron, [0, 0, 0], [1, 1, 1]);
        b.part(BALL_GLOW, F.gold, [0, h + 0.46, 0], [0.14, 0.18, 0.14]);
      });
  });
}

// ------------------------------------------------------------------ columns and mouldings

const BASE = new LatheGeometry(
  [
    [0, 0],
    [0.72, 0],
    [0.72, 0.09],
    [0.62, 0.12],
    [0.68, 0.2],
    [0.58, 0.26],
    [0.52, 0.34],
    [0, 0.34],
  ].map(([x = 0, y = 0]) => new Vector2(x, y)),
  14,
);
/** A capital: a bell of leaves under a square slab, with curls at its corners. */
const CAPITAL = (() => {
  const bell = new LatheGeometry(
    [
      [0.48, 0],
      [0.56, 0.03],
      [0.5, 0.08],
      [0.58, 0.32],
      [0.74, 0.5],
      [0.6, 0.52],
      [0, 0.52],
    ].map(([x = 0, y = 0]) => new Vector2(x, y)),
    12,
  );
  const curls = [0, 1, 2, 3].map((k) =>
    new SphereGeometry(0.16, 6, 5)
      .scale(1, 1.1, 1)
      .translate(0.62, 0.42, 0)
      .rotateY((k * Math.PI) / 2 + Math.PI / 4),
  );
  const leaves = Array.from({ length: 8 }, (_, k) =>
    new BoxGeometry(0.05, 0.26, 0.2)
      .rotateZ(-0.25)
      .translate(0.55, 0.2, 0)
      .rotateY((k * Math.PI) / 4),
  );
  return join([bell, ...curls, ...leaves, boxAt([0, 0.58, 0], [1.3, 0.13, 1.3])]);
})();

/** A fluted column `h` tall and `r` round at its foot, with a carved base and capital. */
export function column(b: Batch, at: V3, h: number, r: number, s: Stone) {
  const [x, y, z] = at;
  const d = r * 2;
  b.part(BASE, s.trim, [x, y, z], [d, d, d]);
  b.part(SHAFT, s.shaft, [x, y + (h + 0.34 * d - 0.62 * d) / 2, z], [d, h - 0.96 * d, d]);
  b.part(CAPITAL, s.trim, [x, y + h - 0.65 * d, z], [d, d, d]);
}
/** A column's shaft: a little narrower at the top. */
const SHAFT = new CylinderGeometry(0.42, 0.5, 1, 14);

/**
 * A moulding along a front: steps that stand further out as they rise, over a row of small
 * blocks. `out` is how far its top reaches.
 */
export function cornice(
  b: Batch,
  m: MeshLambertMaterial,
  at: V3,
  w: number,
  tall: number,
  out: number,
) {
  const g = once(`cornice ${w} ${tall} ${out}`, () => {
    const parts = [
      boxAt([0, tall * 0.86, out / 2], [w + 2 * out, tall * 0.28, out]),
      boxAt([0, tall * 0.62, out * 0.39], [w + 1.5 * out, tall * 0.22, out * 0.78]),
      boxAt([0, tall * 0.1, out * 0.2], [w + 0.7 * out, tall * 0.2, out * 0.4]),
    ];
    const n = Math.round(w / 0.42);
    for (let i = 0; i < n; i++)
      parts.push(
        boxAt(
          [-w / 2 + (w * (i + 0.5)) / n, tall * 0.36, out * 0.3],
          [0.2, tall * 0.32, out * 0.6],
        ),
      );
    return join(parts);
  });
  b.part(g, m, at, [1, 1, 1]);
}

const BALUSTER = new LatheGeometry(
  [
    [0.07, 0],
    [0.07, 0.07],
    [0.04, 0.1],
    [0.085, 0.26],
    [0.045, 0.46],
    [0.07, 0.5],
    [0.07, 0.56],
  ].map(([x = 0, y = 0]) => new Vector2(x, y)),
  6,
);
/** A stone balustrade `w` long, 0.9 high, with a pier at each end and between. */
export function balustrade(b: Batch, m: MeshLambertMaterial, at: V3, w: number) {
  const g = once(`balustrade ${w}`, () => {
    const parts: BufferGeometry[] = [
      boxAt([0, 0.07, 0], [w, 0.14, 0.26]),
      boxAt([0, 0.8, 0], [w, 0.14, 0.3]),
    ];
    const bays = Math.max(1, Math.round(w / 2.6));
    for (let k = 0; k <= bays; k++)
      parts.push(boxAt([-w / 2 + (w * k) / bays, 0.45, 0], [0.34, 0.9, 0.34]));
    const n = Math.round(w / 0.3);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      const inPier = Math.abs(((x + w / 2) / w) * bays - Math.round(((x + w / 2) / w) * bays));
      if ((inPier * w) / bays > 0.26) parts.push(BALUSTER.clone().translate(x, 0.14, 0));
    }
    return join(parts);
  });
  b.part(g, m, at, [1, 1, 1]);
}

// ------------------------------------------------------------------ ornament

/** A treble clef, one tall, drawn as one line from the curl at its foot to the curl inside. */
const CLEF = (() => {
  const line = [
    [-0.11, -0.4],
    [-0.1, -0.46],
    [-0.02, -0.5],
    [0.06, -0.46],
    [0.07, -0.36],
    [0.03, -0.12],
    [-0.02, 0.14],
    [-0.05, 0.32],
    [-0.01, 0.45],
    [0.06, 0.5],
    [0.1, 0.4],
    [0.05, 0.24],
    [-0.07, 0.1],
    [-0.19, -0.04],
    [-0.21, -0.17],
    [-0.11, -0.28],
    [0.04, -0.3],
    [0.17, -0.23],
    [0.19, -0.11],
    [0.1, -0.02],
    [-0.02, -0.04],
    [-0.07, -0.12],
    [-0.02, -0.19],
  ].map(([x = 0, y = 0]) => new Vector3(x, y, 0));
  return join([
    new TubeGeometry(new CatmullRomCurve3(line), 90, 0.026, 5).scale(1, 1, 0.8),
    new SphereGeometry(0.055, 7, 6).translate(-0.1, -0.4, 0),
  ]);
})();
export const clef = (b: Batch, m: MeshLambertMaterial, at: V3, tall: number) =>
  b.part(CLEF, m, at, [tall, tall, tall]);

/** A gilded lyre, one tall: a foot, two curved arms, a crossbar and strings. */
const LYRE = (() => {
  const arm = (k: number) =>
    new TubeGeometry(
      new CatmullRomCurve3(
        [
          [0.05, 0.14],
          [0.3, 0.24],
          [0.33, 0.44],
          [0.2, 0.64],
          [0.24, 0.86],
          [0.36, 0.94],
        ].map(([x = 0, y = 0]) => new Vector3(k * x, y, 0)),
      ),
      24,
      0.045,
      6,
    );
  return join([
    arm(1),
    arm(-1),
    boxAt([0, 0.05, 0], [0.34, 0.1, 0.2]),
    boxAt([0, 0.15, 0], [0.18, 0.12, 0.12]),
    boxAt([0, 0.78, 0], [0.52, 0.06, 0.06]),
    ...[-0.1, 0, 0.1].map((x) => boxAt([x, 0.47, 0], [0.02, 0.6, 0.02])),
    new SphereGeometry(0.07, 6, 5).translate(-0.37, 0.95, 0),
    new SphereGeometry(0.07, 6, 5).translate(0.37, 0.95, 0),
  ]);
})();
export const lyre = (b: Batch, at: V3, tall: number) =>
  b.part(LYRE, F.gold, at, [tall, tall, tall * 1.2]);

/** A velvet banner on a gold rod, with a gold edge and a treble clef. `at` is its top. */
export function clefBanner(
  b: Batch,
  at: V3,
  w: number,
  h: number,
  cloth: MeshLambertMaterial = F.velvet,
) {
  b.within(at, 0, () => {
    b.part(
      once(`banner ${w} ${h}`, () => banner(w / 2, h, 0.05)),
      F.gold,
      [0, 0, 0],
      [1, 1, 1],
    );
    const [iw, ih] = [w - 0.16, h - 0.2];
    b.part(
      once(`banner ${iw} ${ih}`, () => banner(iw / 2, ih, 0.05)),
      cloth,
      [0, -0.04, 0.03],
      [1, 1, 1],
    );
    clef(b, F.goldLight, [0, -h * 0.44, 0.12], Math.min(h * 0.62, w * 1.75));
    b.part(CYL, F.gold, [0, 0.04, 0.05], [0.09, w + 0.4, 0.09], [0, 0, Math.PI / 2]);
    for (const k of [-1, 1])
      b.part(BALL_GLOW, F.goldLight, [k * (w / 2 + 0.24), 0.04, 0.05], [0.17, 0.17, 0.17]);
  });
}

/** A round medallion: gold ring in ring, a dark field, and a treble clef. */
const RING = new TorusGeometry(1, 0.11, 6, 26);
export function medallion(b: Batch, at: V3, r: number) {
  b.within(at, 0, () => {
    b.part(CYL, F.velvet, [0, 0, 0], [2 * r, 0.1, 2 * r], [Math.PI / 2, 0, 0]);
    b.part(RING, F.gold, [0, 0, 0.05], [r, r, r]);
    b.part(RING, F.goldLight, [0, 0, 0.09], [r * 0.8, r * 0.8, r * 0.4]);
    clef(b, F.goldLight, [0, 0, 0.12], r * 1.3);
  });
}

/** Gold scrollwork running out from a medallion to one side. */
const SCROLL = (() => {
  const curve = (pts: readonly (readonly [number, number])[], r: number) =>
    new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y]) => new Vector3(x, y, 0))), 26, r, 5);
  return join([
    curve(
      [
        [0, 0],
        [0.25, 0.16],
        [0.55, 0.1],
        [0.72, -0.06],
        [0.62, -0.17],
        [0.5, -0.09],
        [0.58, -0.02],
      ],
      0.045,
    ),
    curve(
      [
        [0.55, 0.1],
        [0.8, 0.12],
        [1, 0.0],
        [0.97, -0.12],
        [0.87, -0.07],
      ],
      0.035,
    ),
    ...[0.2, 0.42].map((x) =>
      new SphereGeometry(0.06, 5, 4).scale(1.4, 0.8, 0.6).translate(x, 0.03, 0),
    ),
  ]);
})();
export const scrolls = (b: Batch, at: V3, reach: number) => {
  for (const k of [-1, 1])
    b.part(
      SCROLL,
      F.gold,
      [at[0] + k * reach * 0.42, at[1], at[2]],
      [k * reach * 0.6, reach * 0.6, reach * 0.6],
    );
};

/** A wall lantern on an iron arm, lit. */
export function lantern(b: Batch, at: V3, size = 1) {
  b.within(at, 0, () => {
    b.part(BOX, F.gold, [0, 0, 0.03], [0.14 * size, 0.42 * size, 0.06]);
    b.part(BOX, F.iron, [0, 0.16 * size, 0.16 * size], [0.05, 0.05, 0.32 * size]);
    b.part(BALL_GLOW, F.lamp, [0, 0, 0.32 * size], [0.26 * size, 0.36 * size, 0.26 * size]);
    b.part(CYL, F.iron, [0, 0.2 * size, 0.32 * size], [0.3 * size, 0.06, 0.3 * size]);
    b.part(CYL, F.iron, [0, -0.2 * size, 0.32 * size], [0.18 * size, 0.05, 0.18 * size]);
  });
}

/** A clipped tree in a stone urn, for either side of a door. */
export function topiary(b: Batch, at: V3, s: Stone, tall: number) {
  b.within(at, 0, () => {
    b.part(BOX, s.trim, [0, 0.12, 0], [0.7, 0.24, 0.7]);
    b.part(DOME, s.trim, [0, 0.72, 0], [0.4, 0.48, 0.4], [Math.PI, 0, 0]);
    b.part(CYL, F.gold, [0, 0.72, 0], [0.84, 0.07, 0.84]);
    b.part(CYL, F.box, [0, 0.72 + tall * 0.2, 0], [0.08, tall * 0.4, 0.08]);
    const [low, high] = [BUSHES[0], BUSHES[1]];
    if (low && high) {
      b.part(low, F.topiary, [0, 0.72 + tall * 0.42, 0], [0.46, 0.44, 0.46]);
      b.part(high, F.topiary, [0, 0.72 + tall * 0.78, 0], [0.3, 0.3, 0.3]);
      b.part(high, F.flowers, [0, 0.84, 0], [0.42, 0.18, 0.42]);
    }
    b.post([0, 0, 0], 0.7, 1.4);
  });
}

/** A concert poster behind glass, in a gilt frame under a small lamp. */
export function poster(b: Batch, at: V3, w: number, h: number, sheet: Swatch) {
  b.within(at, 0, () => {
    b.part(BOX, F.gold, [0, 0, 0.03], [w, h, 0.08]);
    b.part(BOX, hex(sheet), [0, 0, 0.06], [w - 0.16, h - 0.16, 0.06]);
    b.part(BOX, hex("#fce3ba"), [0, h * 0.3, 0.095], [w * 0.62, 0.1, 0.01]);
    for (const [k, len] of [0.55, 0.4, 0.48].entries())
      b.part(BOX, hex("#fce3ba"), [0, -h * (0.22 + k * 0.07), 0.095], [w * len, 0.035, 0.01]);
    clef(b, F.goldLight, [0, h * 0.04, 0.11], h * 0.36);
    b.part(BOX, F.iron, [0, h / 2 + 0.1, 0.16], [w * 0.5, 0.05, 0.05]);
    b.part(BOX, F.lamp, [0, h / 2 + 0.06, 0.18], [w * 0.42, 0.03, 0.06]);
  });
}

/** A gold vase for a roofline. */
const VASE = new LatheGeometry(
  [
    [0, 0],
    [0.2, 0],
    [0.2, 0.06],
    [0.07, 0.12],
    [0.3, 0.42],
    [0.33, 0.62],
    [0.2, 0.7],
    [0.26, 0.78],
    [0.1, 0.86],
    [0.05, 1.02],
    [0, 1.05],
  ].map(([x = 0, y = 0]) => new Vector2(x, y)),
  10,
);
export const vase = (b: Batch, at: V3, tall: number) =>
  b.part(VASE, F.gold, at, [tall, tall, tall]);

/** Gold ribs over a dome of radius 1, from its rim to its top. */
const RIBS = join(
  Array.from({ length: 10 }, (_, k) =>
    new TorusGeometry(1.005, 0.022, 4, 12, Math.PI / 2).rotateY((k * Math.PI) / 5),
  ),
);

/** A slate dome on a drum with a ring of lit windows, gold ribs and a lantern on top. */
export function dome(
  b: Batch,
  at: V3,
  r: number,
  s: Stone,
  glass: typeof F.glass | typeof F.frost,
) {
  b.within(at, 0, () => {
    b.part(CYL, s.wall, [0, 0.8, 0], [2 * r, 1.6, 2 * r]);
    b.part(CYL, s.trim, [0, 1.62, 0], [2 * r + 0.4, 0.2, 2 * r + 0.4]);
    b.part(CYL, s.trim, [0, 0.08, 0], [2 * r + 0.3, 0.16, 2 * r + 0.3]);
    for (let k = 0; k < 10; k++)
      b.within([0, 0, 0], (k * Math.PI) / 5, () => {
        b.part(paneShape(0.7, 0.55), glass, [0, 0.4, r + 0.04], [1, 1, 1]);
        b.part(surround(0.7, 0.55, false), s.trim, [0, 0.4, r - 0.04], [1, 1, 1]);
      });
    b.part(DOME, F.roof, [0, 1.7, 0], [r, r * 1.15, r]);
    b.part(RIBS, F.gold, [0, 1.7, 0], [r, r * 1.15, r]);
    const top = 1.7 + r * 1.15;
    b.part(CYL, F.gold, [0, top + 0.05, 0], [0.9, 0.16, 0.9]);
    b.part(CYL, F.lamp, [0, top + 0.45, 0], [0.5, 0.7, 0.5]);
    b.part(DOME, F.gold, [0, top + 0.8, 0], [0.4, 0.45, 0.4]);
    b.part(CYL, F.gold, [0, top + 1.5, 0], [0.06, 0.7, 0.06]);
  });
}

/** The front of an upper storey stands on a pediment: round or pointed, with a medallion. */
export function pediment(b: Batch, at: V3, w: number, rise: number, round: boolean, s: Stone) {
  b.within(at, 0, () => {
    const half = w / 2;
    if (round) {
      const a: Arch = { x: 0, half: half - 0.35, y0: 0, spring: 0.02, rise: rise - 0.35 };
      b.part(
        once(`tympanum ${w} ${rise}`, () => panel(a, 0.4)),
        s.wall,
        [0, 0, 0],
        [1, 1, 1],
      );
      b.part(
        once(`archivolt ${w} ${rise}`, () => band(a, 0.3, 0.75)),
        s.trim,
        [0, 0, 0],
        [1, 1, 1],
      );
      b.part(
        once(`archivolt gold ${w} ${rise}`, () =>
          band({ ...a, half: a.half - 0.12, rise: a.rise - 0.12 }, 0.06, 0.5),
        ),
        F.gold,
        [0, 0, 0],
        [1, 1, 1],
      );
    } else {
      b.part(
        once(`gable ${w} ${rise}`, () => {
          const t = new Shape();
          t.moveTo(-half + 0.2, 0);
          t.lineTo(half - 0.2, 0);
          t.lineTo(0, rise - 0.2);
          t.closePath();
          return new ExtrudeGeometry(t, { depth: 0.4, bevelEnabled: false });
        }),
        s.wall,
        [0, 0, 0],
        [1, 1, 1],
      );
      const slope = Math.atan2(rise, half);
      const long = Math.hypot(rise, half) + 0.12;
      for (const k of [-1, 1])
        b.part(BOX, s.trim, [(k * half) / 2, rise / 2, 0.4], [long, 0.28, 0.8], [0, 0, -k * slope]);
    }
    const r = round ? rise * 0.36 : rise * 0.27;
    const y = round ? rise * 0.44 : rise * 0.34;
    medallion(b, [0, y, 0.46], r);
    scrolls(b, [0, y - r * 0.35, 0.46], half * (round ? 0.72 : 0.6));
    lyre(b, [0, rise + 0.02, 0.4], 1.15);
  });
}
