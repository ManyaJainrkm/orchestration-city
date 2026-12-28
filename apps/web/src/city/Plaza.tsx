/**
 * The plaza (PLAN 4.10, D38): fountain square, boulevard to the concert hall, one
 * Haussmann-style block per repo, background blocks, a canal with arched bridges, and on
 * the near quay a promenade, a road and a row of cafes. Streets with crossings, lamps,
 * plane and cherry trees, benches, advertising columns, kiosks, booksellers' boxes, a
 * barge, people and cars; a far tower and an invented skyline. Every part is a shared
 * box, cylinder, dome or clump, scaled.
 *
 * Parts are not separate meshes. The builders below add each part's transform to a Batch,
 * and every (shape, colour) pair is drawn once as an instanced mesh: under a hundred draw
 * calls for the whole scene, which is what makes the phone frame rate possible.
 * Text never lives in the scene; CityView puts the signs in the DOM.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  NoBlending,
  Quaternion,
  RGBAFormat,
  RingGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import {
  acrossCanal,
  besideCanal,
  boulevardCoords,
  bridgeStreets,
  cityBlocks,
  BOULEVARD_DIR,
  CAMERA,
  canalFrame,
  BOULEVARD_END,
  BOULEVARD_HALF_WIDTH,
  BRIDGES,
  CANAL,
  CANAL_HALF_WIDTH,
  canalPoint,
  distanceToCanal,
  type Filler,
  fillerLayout,
  HALL_DISTANCE,
  type Lot,
  onBoulevard,
  onHall,
  fromLocal,
  MARQUEE,
  QUAY,
  quayRow,
  type Solid,
  SQUARE_RADIUS,
  VENUE,
  venueHeight,
  type Weather,
} from "./layout.ts";
import {
  animate,
  CAR_FRAGMENT,
  CAR_VERTEX,
  clock,
  PARTICLE_FRAGMENT,
  PETAL_VERTEX,
  SPRAY_FRAGMENT,
  SPRAY_VERTEX,
} from "./motion.ts";
import { Crowd, type Scene, shadowMaterial, type Stroll, visitor } from "./Crowd.tsx";
import { Falling } from "./Falling.tsx";
import { wintry } from "./snow.ts";
import { evenPace, gapBetween, LANES, onLane, seenFrom } from "./lanes.ts";
import { type Car, driveOn } from "./ride.ts";
import type { Musician } from "../sound/street.ts";
import { CAST, cast, distinctNeighbours, PASSERS_BY, sceneName } from "./cast.ts";
import type { Activity } from "./characters.ts";
import { canStand } from "./walk.ts";
import { boardSize, directoryBoard, nameBoard } from "./lettering.ts";
import {
  type V3,
  type XZ,
  type Route,
  BOX,
  CYL,
  ROOF,
  DOME,
  BLOB,
  CLUMP,
  CLUSTERS,
  BUSHES,
  BALL_GLOW,
  LIMB,
  DROP,
  PETAL,
  DISC,
  OCTA,
  SKIRT,
  SPIRE,
  ARCH,
  TAPER,
  alpha,
  lit,
  leaves,
  glow,
  foliage,
  type Swatch,
  hex,
  Batch,
  Instances,
  boardTexture,
  Clock,
  things,
} from "./kit.tsx";
import {
  archedWindow,
  casement,
  balustrade,
  clefBanner,
  CLOTHS,
  column as flutedColumn,
  cornice,
  dome,
  doorway,
  F,
  flowerBox,
  lyre,
  medallion,
  pediment,
  pierced,
  poster,
  type Stone,
  STONES,
  STREET,
  topiary,
  vase,
} from "./facade.ts";
import { type FingerPost, fingerPosts } from "./wayfinding.ts";
import { PALETTE, type PaletteName } from "./palette.ts";
import { drama } from "./diva/drama.ts";
import { scenery, Sight } from "./sight.ts";

const M = {
  shadow: shadowMaterial,
  // Cherry blossom: plum shade through rose and pink to pale blush, peach where the sun is.
  blossomCrown: foliage(
    ["#7e5b70", "#c4729a", "#ee828a", "#f2a6c4", "#fce3ba"],
    "#f79a7a",
    "#fffffe",
    0.06,
  ),
  // Plane trees: deep forest green to olive, a gold rim, and a few sunlit yellow-green clumps.
  leafCrown: foliage(
    ["#34502e", "#34502e", "#5a7a3a", "#8aa84a", "#8aa84a"],
    "#e69b41",
    "#f7cd83",
    0.05,
  ),
  // Garden bushes: rounder and finer-leaved than the trees, green to their edges.
  bush: foliage(
    ["#34502e", "#34502e", "#5a7a3a", "#5a7a3a", "#8aa84a"],
    "#8aa84a",
    "#f7cd83",
    0.02,
    0.075,
  ),
  cherryBark: lit("dark"),
  ground: animate(lit("cobble"), "tiles"),
  square: animate(lit("square"), "rings"),
  paving: animate(lit("paving"), "tiles"),
  stone: lit("stone"),
  cream: lit("cream"),
  sand: lit("sand"),
  pot: lit("pot"),
  bronze: lit("bronze"),
  blossom: lit("blossom"),
  bloomRose: new MeshLambertMaterial({ color: "#ee628e", flatShading: true, ...alpha(0) }),
  // The hall's stone catches more light than its neighbours.
  hallWall: new MeshLambertMaterial({
    color: PALETTE.cream,
    emissive: PALETTE.sand,
    emissiveIntensity: 0.3,
    flatShading: true,
    ...alpha(0),
  }),
  shade: lit("shade"),
  slate: lit("slate"),
  slateDark: lit("slateDark"),
  iron: lit("iron"),
  awning: lit("awning"),
  leaf: lit("leaf"),
  leafDark: lit("leafDark"),
  far: lit("far"),
  farDark: lit("farDark"),
  haze: lit("haze"),
  frost: lit("frost"),
  cloud: lit("white"),
  dark: lit("dark"),
  arch: new MeshLambertMaterial({
    color: PALETTE.shade,
    flatShading: true,
    side: DoubleSide,
    ...alpha(0),
  }),
  mist: glow("haze"),
  window: glow("window", 0.5),
  // Amber glass with a held-back halo: warm light, not a white blob.
  lamp: animate(glow("sun", 0.45), "flicker"),
  sun: glow("sun", 0.6),
  water: animate(glow("water"), "ripple"),
  waterLight: glow("waterLight"),
  // The fountain's pools: the one strong mirror in the square.
  pond: animate(glow("waterLight"), "fountain"),
  gold: glow("gold", 0.8),
  rib: glow("gold", 0.3),
  hallWindow: glow("sun", 0.9),
  // Lamp light on the paving, and its broken reflection on the canal.
  pool: new MeshBasicMaterial({ color: PALETTE.stone, ...alpha(0) }),
  reflection: animate(glow("sun", 0.5), "shimmer"),
  // The flowers on the barge move in the wind.
  blossomTree: animate(leaves("blossom"), "sway"),
  // The far landmark, as in the references.
  // The far tower's iron: deep blue, kept out of the fog so its openwork reads against the
  // sky as in the reference; the pixel pass hazes it by distance like the rest.
  tower: animate(
    new MeshLambertMaterial({ color: "#18275d", flatShading: true, fog: false, ...alpha(0) }),
    "lattice",
  ),
  towerBase: animate(
    new MeshLambertMaterial({ color: "#18275d", flatShading: true, fog: false, ...alpha(0) }),
    "arch",
  ),
  // Streets: asphalt, kerbs and painted lines; bark; Paris's dark green street furniture.
  road: lit("slate"),
  kerb: lit("skylight"),
  line: lit("cream"),
  bark: lit("shade"),
  green: lit("leafDark"),
  poster: lit("rose"),
  hull: lit("dark"),
};

// ------------------------------------------------------------------ street furniture

/** A street lamp: a fluted iron post on a base, and a glass lantern under a little roof. */
function lamp(b: Batch, at: V3) {
  b.thing("lamp", at, 0.3, 5.2, () =>
    b.within(at, 0, () => {
      b.part(CYL, M.iron, [0, 0.3, 0], [0.5, 0.6, 0.5]);
      b.post([0, 0, 0], 0.5, 4.5);
      b.part(CYL, M.iron, [0, 2.2, 0], [0.2, 3.6, 0.2]);
      b.part(CYL, M.iron, [0, 3.95, 0], [0.34, 0.15, 0.34]);
      b.part(TAPER, M.lamp, [0, 4.35, 0], [0.75, 0.65, 0.75], [Math.PI, 0, 0]);
      b.part(ROOF, M.iron, [0, 4.82, 0], [0.62, 0.3, 0.62]);
      b.part(CYL, M.iron, [0, 5.08, 0], [0.07, 0.25, 0.07]);
      b.part(CYL, M.pool, [0, 0.05, 0], [1.9, 0.01, 1.9]);
    }),
  );
}

/** A piece of wood from one point to another, `thick` across at its foot. */
function limb(b: Batch, mat: Material, from: V3, to: V3, thick: number) {
  const d = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const length = d.length();
  const turn = new Euler().setFromQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()),
  );
  b.part(
    LIMB,
    mat,
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
    [thick, length, thick],
    [turn.x, turn.y, turn.z],
  );
}

interface TreeShape {
  trunk: number;
  lean: number;
  /** How far limbs tilt out from upright, in radians. */
  spread: number;
  reach: number;
  thick: number;
  /** Cluster radius range, in metres, and clusters per branch tip. */
  cluster: readonly [number, number];
  bunch: number;
  /** 0 to 1: tips left bare, so branches show through the crown. */
  gaps: number;
}

/** Cherries spread wide and low; plane trees stand tall with a high crown. */
const SHAPES: Record<"cherry" | "plane", readonly TreeShape[]> = {
  cherry: [
    {
      trunk: 1.9,
      lean: 0.06,
      spread: 0.95,
      reach: 2.2,
      thick: 0.45,
      cluster: [0.45, 0.8],
      bunch: 4,
      gaps: 0.08,
    },
    {
      trunk: 2.4,
      lean: 0.03,
      spread: 0.6,
      reach: 2.4,
      thick: 0.4,
      cluster: [0.4, 0.7],
      bunch: 4,
      gaps: 0.12,
    },
    {
      trunk: 1.7,
      lean: 0.2,
      spread: 0.85,
      reach: 2.1,
      thick: 0.4,
      cluster: [0.4, 0.7],
      bunch: 3,
      gaps: 0.25,
    },
  ],
  plane: [
    {
      trunk: 4.2,
      lean: 0.03,
      spread: 0.8,
      reach: 2.6,
      thick: 0.6,
      cluster: [0.6, 1.05],
      bunch: 4,
      gaps: 0.06,
    },
    {
      trunk: 4.8,
      lean: 0.05,
      spread: 0.5,
      reach: 2.7,
      thick: 0.55,
      cluster: [0.55, 0.95],
      bunch: 4,
      gaps: 0.1,
    },
    {
      trunk: 3.9,
      lean: 0.14,
      spread: 0.9,
      reach: 2.4,
      thick: 0.55,
      cluster: [0.55, 0.95],
      bunch: 3,
      gaps: 0.25,
    },
  ],
};

/**
 * A tree, as in the references, built in 3D: a tapered trunk splitting into limbs that
 * branch twice more in every direction, and a crown of lumpy leaf clusters gathered at the
 * branch tips, with a darker mass inside so it reads as one canopy with depth. Bare tips
 * leave gaps where the branches show through. Each tree's shape (full, narrow or leaning),
 * size and turn come from its place, so a row of them looks planted, not printed. Its trunk
 * is solid, and it casts a long shadow away from the sun.
 */
function tree(b: Batch, at: V3, s = 1, blossom = false) {
  const seed = Math.floor(rand(at[0] * 7 + at[2], 9) * 1000);
  const size = s * (0.85 + 0.3 * rand(seed, 1));
  const shape = SHAPES[blossom ? "cherry" : "plane"][seed % 3] ?? SHAPES.plane[0];
  if (!shape) return;
  const r = (k: number) => rand(seed, 200 + k);
  let k = 0;
  const bark = blossom ? M.cherryBark : M.bark;
  const crown = blossom ? M.blossomCrown : M.leafCrown;
  b.thing("tree", at, shape.thick * size, 7 * size, () =>
    b.within(at, r(0) * Math.PI * 2, () => {
      const tips: V3[] = [];
      const lean = shape.lean * size;
      const top: V3 = [lean * shape.trunk, shape.trunk * size, 0];
      limb(b, bark, [0, 0, 0], top, shape.thick * size);
      // A flared foot.
      b.part(LIMB, bark, [0, 0.2, 0], [shape.thick * size * 1.35, 0.4, shape.thick * size * 1.35]);
      const branch = (from: V3, dir: Vector3, len: number, thick: number, level: number) => {
        const end: V3 = [from[0] + dir.x * len, from[1] + dir.y * len, from[2] + dir.z * len];
        limb(b, bark, from, end, thick);
        if (level === 0) {
          tips.push(end);
          return;
        }
        if (level === 1) tips.push(end);
        const n = r(k++) < 0.35 ? 3 : 2;
        for (let c = 0; c < n; c++) {
          const az = (c / n) * Math.PI * 2 + r(k++) * 2;
          const tilt = shape.spread * (0.5 + 0.5 * r(k++));
          const d = new Vector3(
            Math.sin(tilt) * Math.cos(az),
            Math.cos(tilt),
            Math.sin(tilt) * Math.sin(az),
          )
            .multiplyScalar(0.6)
            .add(dir.clone().multiplyScalar(0.4))
            .normalize();
          branch(end, d, len * (0.6 + 0.2 * r(k++)), Math.max(0.08, thick * 0.6), level - 1);
        }
      };
      const firsts = blossom ? 4 : 3;
      for (let c = 0; c < firsts; c++) {
        const az = (c / firsts) * Math.PI * 2 + r(k++);
        const tilt = shape.spread * (0.7 + 0.3 * r(k++));
        const d = new Vector3(
          Math.sin(tilt) * Math.cos(az),
          Math.cos(tilt),
          Math.sin(tilt) * Math.sin(az),
        );
        branch(top, d, shape.reach * size, shape.thick * size * 0.65, 2);
      }
      // Clusters at the tips, a darker mass inside, all at random sizes and turns.
      let lowest = Infinity;
      let highest = -Infinity;
      for (const t of tips) {
        lowest = Math.min(lowest, t[1]);
        highest = Math.max(highest, t[1]);
      }
      const centre: V3 = [
        tips.reduce((a, t) => a + t[0], 0) / tips.length,
        (lowest + highest) / 2,
        tips.reduce((a, t) => a + t[2], 0) / tips.length,
      ];
      const [lo, hi] = shape.cluster;
      for (const t of tips) {
        if (r(k++) < shape.gaps) continue;
        for (let c = 0; c < shape.bunch; c++) {
          const rad = (lo + (hi - lo) * r(k++)) * size;
          const q = () => (r(k++) - 0.5) * rad * 1.6;
          b.part(
            CLUSTERS[k % 3] ?? BOX,
            crown,
            [t[0] + q(), t[1] + q() * 0.7 + rad * 0.2, t[2] + q()],
            [rad, rad * (0.8 + 0.3 * r(k++)), rad],
            [0, r(k++) * 6, 0],
          );
        }
      }
      const spreadX = Math.max(...tips.map((t) => Math.abs(t[0] - centre[0]))) * 0.6;
      const spreadZ = Math.max(...tips.map((t) => Math.abs(t[2] - centre[2]))) * 0.6;
      for (let c = 0; c < 8; c++) {
        const rad = hi * size * (1 + 0.3 * r(k++));
        b.part(
          CLUSTERS[c % 3] ?? BOX,
          crown,
          [
            centre[0] + (r(k++) - 0.5) * 2 * spreadX,
            centre[1] + (r(k++) - 0.5) * (highest - lowest) * 0.5,
            centre[2] + (r(k++) - 0.5) * 2 * spreadZ,
          ],
          [rad, rad * 0.85, rad],
        );
      }
      b.post([0, 0, 0], shape.thick * size + 0.1, 3);
      b.shadow([0, 0, 0], (spreadX + spreadZ + 1.5) * 1.6, 9 * size);
      if (blossom) b.mark(centre);
    }),
  );
}

/** A bench of slats on iron legs, its seat facing local +z. */
function bench(b: Batch, at: V3, rotY: number) {
  b.thing("bench", at, 0.9, 1, () =>
    b.within(at, rotY, () => {
      b.part(BOX, M.bark, [0, 0.45, 0], [1.8, 0.08, 0.5]);
      b.part(BOX, M.bark, [0, 0.8, -0.25], [1.8, 0.4, 0.08]);
      for (const x of [-0.75, 0.75]) b.part(BOX, M.iron, [x, 0.22, 0], [0.08, 0.45, 0.5]);
    }),
  );
}

/** An advertising column, as on every Paris corner: green base and dome, posters between. */
function column(b: Batch, at: V3) {
  b.thing("column", at, 0.75, 4.2, () =>
    b.within(at, 0, () => {
      b.post([0, 0, 0], 1.5, 4);
      b.part(CYL, M.green, [0, 0.4, 0], [1.4, 0.8, 1.4]);
      b.part(CYL, M.cream, [0, 1.9, 0], [1.2, 2.2, 1.2]);
      for (let k = 0; k < 4; k++)
        b.within([0, 0, 0], (k * Math.PI) / 2, () =>
          b.part(BOX, k % 2 ? M.poster : M.awning, [0, 2, 0.61], [0.7, 1.2, 0.04]),
        );
      b.part(CYL, M.green, [0, 3.1, 0], [1.5, 0.25, 1.5]);
      b.part(DOME, M.green, [0, 3.2, 0], [0.7, 0.6, 0.7]);
      b.part(CYL, M.gold, [0, 4, 0], [0.12, 0.5, 0.12]);
    }),
  );
}

/** A newspaper kiosk: a green booth with a lit hatch and a pointed roof. */
function kiosk(b: Batch, at: V3, rotY: number) {
  b.thing("kiosk", at, 1.2, 3.6, () =>
    b.within(at, rotY, () => {
      b.post([0, 0, 0], 2.3, 3.4);
      b.part(BOX, M.green, [0, 1.3, 0], [2.2, 2.6, 2]);
      b.part(BOX, M.window, [0, 1.5, 1.01], [1.5, 0.9, 0.05]);
      b.part(BOX, M.poster, [1.11, 1.6, 0], [0.04, 1, 1.2]);
      b.part(ROOF, M.green, [0, 3, 0], [2.6, 0.8, 2.4]);
      b.part(CYL, M.gold, [0, 3.6, 0], [0.1, 0.5, 0.1]);
    }),
  );
}

/** A bookseller's box on the quay wall, lid propped open over its books. */
function bookstall(b: Batch, at: V3, rotY: number) {
  b.thing("stall", at, 1, 1.3, () =>
    b.within(at, rotY, () => {
      b.part(BOX, M.green, [0, 0.35, 0], [2, 0.7, 0.8]);
      b.part(BOX, M.poster, [-0.4, 0.72, 0.05], [0.8, 0.06, 0.6]);
      b.part(BOX, M.cream, [0.45, 0.72, 0.05], [0.8, 0.06, 0.6]);
      b.part(BOX, M.green, [0, 1.05, -0.55], [2, 0.06, 0.8], [1.2, 0, 0]);
    }),
  );
}

// ------------------------------------------------------------------ street furniture

/**
 * A Metro entrance in the Art Nouveau manner: a stairwell going down inside a green iron
 * balustrade, two stems curling up to amber lamps, and the lettered sign on the arch
 * between them. The open end faces local +z.
 */
function metroEntrance(b: Batch, at: V3, rotY: number) {
  const iron = hex("#34502e");
  const pale = hex("#5a7a3a");
  b.within(at, rotY, () => {
    b.post([0, 0, -0.4], 2.2, 1.2);
    b.post([0, 0, 1.0], 2.2, 1.2);
    // The well: a dark opening with steps dropping away into it.
    b.part(BOX, hex("#c0a6a8"), [0, 0.06, 0], [1.9, 0.12, 3.4]);
    b.part(BOX, hex("#17132a"), [0, 0.13, 0.1], [1.6, 0.02, 3.0]);
    // Steps going down, each a shade darker than the one above.
    const steps = [
      "#916e7d",
      "#7e5b70",
      "#5e5379",
      "#4b3a4f",
      "#43234a",
      "#2f3271",
      "#17132a",
    ] as const;
    steps.forEach((c, k) => b.part(BOX, hex(c), [0, 0.14, 1.45 - k * 0.4], [1.55, 0.02, 0.3]));
    // The balustrade on three sides: a rail, a foot and panels of curling bars.
    const side = (x: number) => {
      b.part(BOX, iron, [x, 0.95, -0.1], [0.08, 0.08, 3.2]);
      b.part(BOX, iron, [x, 0.2, -0.1], [0.1, 0.12, 3.2]);
      for (let k = 0; k < 8; k++) {
        const z = -1.6 + k * 0.42;
        b.part(BOX, iron, [x, 0.58, z], [0.05, 0.74, 0.05]);
        b.part(BALL_GLOW, pale, [x, 0.62, z + 0.21], [0.06, 0.32, 0.22]);
      }
    };
    side(-0.95);
    side(0.95);
    b.part(BOX, iron, [0, 0.95, -1.7], [1.98, 0.08, 0.08]);
    b.part(BOX, iron, [0, 0.2, -1.7], [1.98, 0.12, 0.1]);
    for (let k = 0; k < 5; k++) b.part(BOX, iron, [-0.8 + k * 0.4, 0.58, -1.7], [0.05, 0.74, 0.05]);
    // Two stems at the open end, leaning in, each topped with an amber lamp in a green cup.
    for (const sx of [-1, 1]) {
      limb(b, iron, [sx * 0.95, 0.1, 1.55], [sx * 0.98, 1.9, 1.6], 0.11);
      limb(b, iron, [sx * 0.98, 1.9, 1.6], [sx * 0.85, 2.75, 1.62], 0.09);
      limb(b, iron, [sx * 0.85, 2.75, 1.62], [sx * 0.55, 3.15, 1.62], 0.07);
      b.part(BALL_GLOW, iron, [sx * 0.5, 3.16, 1.62], [0.24, 0.16, 0.24]);
      b.part(BALL_GLOW, hex("#f79a7a", 0.6), [sx * 0.5, 3.3, 1.62], [0.17, 0.28, 0.17]);
    }
    // The arch and its sign.
    b.part(BOX, iron, [0, 2.45, 1.62], [1.8, 0.07, 0.07]);
    b.part(BOX, hex("#fce3ba"), [0, 2.25, 1.62], [1.62, 0.3, 0.05]);
    b.sign("METROPOLITAIN", "leafDark", "cream", [0, 2.25, 1.66], 0.32);
    b.within([0, 2.25, 1.62], Math.PI, () =>
      b.sign("METROPOLITAIN", "leafDark", "cream", [0, 0, 0.04], 0.32),
    );
  });
}

/** A bicycle standing on its own: two wheels, a frame, a saddle and handlebars, along local z. */
function parkedBike(b: Batch, at: V3, rotY: number, frame: Swatch) {
  const f = hex(frame);
  const tyre = hex("#17132a");
  const steel = hex("#c0a6a8");
  b.thing("small", at, 0.6, 1, () =>
    b.within(at, rotY, () => {
      for (const z of [-0.52, 0.52]) {
        b.part(DISC, tyre, [0, 0.34, z], [0.68, 0.68, 0.05], [0, Math.PI / 2, 0]);
        b.part(DISC, steel, [0, 0.34, z], [0.5, 0.5, 0.055], [0, Math.PI / 2, 0]);
        b.part(DISC, tyre, [0, 0.34, z], [0.1, 0.1, 0.07], [0, Math.PI / 2, 0]);
      }
      limb(b, f, [0, 0.34, -0.52], [0, 0.78, -0.12], 0.05);
      limb(b, f, [0, 0.34, -0.52], [0, 0.4, 0.05], 0.05);
      limb(b, f, [0, 0.4, 0.05], [0, 0.82, -0.18], 0.05);
      limb(b, f, [0, 0.8, -0.15], [0, 0.82, 0.38], 0.05);
      limb(b, f, [0, 0.4, 0.05], [0, 0.84, 0.4], 0.05);
      limb(b, f, [0, 0.34, 0.52], [0, 0.95, 0.42], 0.045);
      b.part(BOX, hex("#39302d"), [0, 0.9, -0.2], [0.12, 0.05, 0.24]);
      b.part(BOX, steel, [0, 1.0, 0.42], [0.46, 0.035, 0.035]);
    }),
  );
}

/** Bike parking: a row of iron hoops, with two bicycles locked to them. */
function bikeStand(b: Batch, at: V3, rotY: number, seed: number) {
  const iron = hex("#39302d");
  b.thing("small", at, 1.4, 1, () =>
    b.within(at, rotY, () => {
      b.post([0, 0, 0], 2.6, 1);
      b.post([1.2, 0, 0], 1.4, 1);
      b.post([-1.2, 0, 0], 1.4, 1);
      for (let k = 0; k < 4; k++) {
        const x = -1.5 + k;
        for (const z of [-0.35, 0.35]) b.part(CYL, iron, [x, 0.4, z], [0.06, 0.8, 0.06]);
        b.part(BOX, iron, [x, 0.8, 0], [0.06, 0.06, 0.76]);
      }
      const colours = ["#2f3271", "#ae3b41", "#5a7a3a", "#e69b41"] as const;
      parkedBike(b, [-1.0 + (seed % 2) * 0.2, 0, 0], 0, colours[seed % 4] ?? "#2f3271");
      parkedBike(b, [1.05, 0, 0.05], 0.06, colours[(seed + 2) % 4] ?? "#ae3b41");
    }),
  );
}

/** A street bin as in Paris: a green hoop on a post holding a pale bag. */
function bin(b: Batch, at: V3) {
  b.thing("small", at, 0.35, 1, () =>
    b.within(at, 0, () => {
      b.post([0, 0, 0], 0.5, 1.1);
      b.part(CYL, hex("#34502e"), [0, 0.5, 0], [0.08, 1, 0.08]);
      b.part(CYL, hex("#5a7a3a"), [0, 0.95, 0.22], [0.48, 0.06, 0.48]);
      b.part(CYL, hex("#c0a6a8"), [0, 0.65, 0.22], [0.42, 0.62, 0.42]);
    }),
  );
}

/** A short iron bollard with a rounded cap. */
function bollard(b: Batch, at: V3) {
  b.thing("small", at, 0.2, 0.9, () =>
    b.within(at, 0, () => {
      b.post([0, 0, 0], 0.3, 0.9);
      b.part(CYL, hex("#39302d"), [0, 0.4, 0], [0.18, 0.8, 0.18]);
      b.part(CYL, hex("#39302d"), [0, 0.05, 0], [0.26, 0.1, 0.26]);
      b.part(BALL_GLOW, hex("#866324"), [0, 0.84, 0], [0.2, 0.14, 0.2]);
    }),
  );
}

/** A drain grate in the gutter: a dark slot under iron bars. */
function drain(b: Batch, at: V3, rotY: number) {
  b.within(at, rotY, () => {
    b.part(BOX, hex("#17132a"), [0, 0, 0], [0.42, 0.012, 0.8]);
    for (let k = 0; k < 5; k++)
      b.part(BOX, hex("#4b3a4f"), [0, 0.008, -0.32 + k * 0.16], [0.4, 0.012, 0.05]);
  });
}

/** A round manhole cover, its raised rings catching the light. */
function manhole(b: Batch, at: V3) {
  b.within(at, 0, () => {
    b.part(CYL, hex("#43234a"), [0, 0, 0], [0.8, 0.012, 0.8]);
    b.part(CYL, hex("#5e5379"), [0, 0.006, 0], [0.62, 0.012, 0.62]);
    b.part(CYL, hex("#43234a"), [0, 0.012, 0], [0.4, 0.012, 0.4]);
    b.part(CYL, hex("#5e5379"), [0, 0.018, 0], [0.16, 0.012, 0.16]);
  });
}

// ------------------------------------------------------------------ the square

/** Where the ring road round the square runs: from its inner kerb to its outer one. */
const RING_ROAD = [SQUARE_RADIUS + 0.6, SQUARE_RADIUS + 6] as const;
/** The two by the square, which also carry La Diva's season (diva/folklore.ts). */
export const THEATRE_COLUMNS = [-62, 105].map((deg) => {
  const a = (deg * Math.PI) / 180;
  const r = RING_ROAD[1] + 1.6;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
});
const RING_ROAD_GEO = new RingGeometry(RING_ROAD[0], RING_ROAD[1], 64).rotateX(-Math.PI / 2);

/**
 * A curved flower bed on a ring round the square's centre: a low stone kerb, earth, and
 * bushes built of many small leaf clusters like the trees' crowns, tallest along the
 * middle, with blossom gathered on top in drifts of one colour.
 */
function flowerBed(b: Batch, mid: number, ring: number, reach: number) {
  const r = (n: number) => {
    const v = Math.sin(n * 127.1 + mid * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const at = (a: number, d: number, y: number): V3 => [d * Math.cos(a), y, d * Math.sin(a)];
  const half = 0.85;
  const cuts = 7;
  const step = (reach * 2) / cuts;
  for (let i = 0; i < cuts; i++) {
    const a = mid - reach + (i + 0.5) * step;
    // Local x runs along the ring.
    const turn: V3 = [0, Math.PI / 2 - a, 0];
    b.part(BOX, M.shade, at(a, ring, 0.26), [ring * step * 1.12, 0.2, half * 2], turn);
    for (const side of [-1, 1]) {
      const d = ring + side * half;
      b.part(BOX, M.cream, at(a, d, 0.3), [d * step * 1.06, 0.32, 0.16], turn);
    }
    b.post(at(a, ring, 0), half * 1.6, 0.9);
  }
  for (const end of [-1, 1]) {
    const a = mid + end * reach;
    b.part(BOX, M.cream, at(a, ring, 0.3), [0.16, 0.32, half * 2 + 0.16], [0, Math.PI / 2 - a, 0]);
  }
  let k = 0;
  const bushes = 7;
  for (let i = 0; i < bushes; i++) {
    const a = mid + (reach - 0.09) * ((2 * i) / (bushes - 1) - 1);
    const tall = 0.75 + 0.3 * r(k++);
    for (let c = 0; c < 7; c++) {
      const out = c === 0 ? 0 : 0.42;
      const turn = (c / 6) * Math.PI * 2 + r(k++);
      const rad = c === 0 ? 0.42 : 0.26 + 0.1 * r(k++);
      b.part(
        BUSHES[k % 3] ?? BOX,
        M.bush,
        at(
          a + (Math.cos(turn) * out) / ring,
          ring + Math.sin(turn) * out,
          c === 0 ? tall : 0.52 + 0.14 * r(k++),
        ),
        [rad, rad * 0.9, rad],
        [0, r(k++) * 6, 0],
      );
    }
    const bloom = [M.blossom, M.cloud, M.bloomRose][i % 3] ?? M.blossom;
    for (let f = 0; f < 14; f++) {
      const turn = f * 2.4 + r(k++);
      const out = 0.12 + 0.44 * r(k++);
      const size = 0.05 + 0.035 * r(k++);
      b.part(
        CLUMP,
        bloom,
        at(
          a + (Math.cos(turn) * out) / ring,
          ring + Math.sin(turn) * out,
          0.36 + tall - out * 0.75,
        ),
        [size, size, size],
      );
    }
  }
}

function square(b: Batch) {
  // The square, its kerb, the ring road round it and the pavement on the far side.
  b.part(CYL, M.paving, [0, 0.08, 0], [(RING_ROAD[1] + 3) * 2, 0.16, (RING_ROAD[1] + 3) * 2]);
  b.part(RING_ROAD_GEO, M.road, [0, 0.17, 0], [1, 1, 1]);
  b.part(CYL, M.square, [0, 0.09, 0], [SQUARE_RADIUS * 2, 0.18, SQUARE_RADIUS * 2]);
  // Zebra crossings to the boulevard, to the bridge path, and to either side.
  for (const deg of [-45, 84, 160, -125]) {
    const a = (deg * Math.PI) / 180;
    const mid = (RING_ROAD[0] + RING_ROAD[1]) / 2;
    zebra(b, [mid * Math.cos(a), mid * Math.sin(a)], [-Math.sin(a), Math.cos(a)], 5);
  }
  // The fountain: basin, column, upper bowl and a spout.
  b.part(CYL, M.stone, [0, 0.4, 0], [8, 0.8, 8]);
  b.part(CYL, M.pond, [0, 0.82, 0], [7.2, 0.05, 7.2]);
  b.part(CYL, M.stone, [0, 1.8, 0], [1.1, 2.6, 1.1]);
  b.part(CYL, M.stone, [0, 3.1, 0], [3.6, 0.4, 3.6]);
  b.part(CYL, M.pond, [0, 3.32, 0], [3.1, 0.05, 3.1]);
  b.part(CYL, M.waterLight, [0, 3.9, 0], [0.3, 1.2, 0.3]);
  // Four curved flower beds around it, leaving paths on the axes.
  for (let q = 0; q < 4; q++) flowerBed(b, ((q + 0.5) * Math.PI) / 2, 7, 0.46);
  // A ring of lamps at the edge, benches facing the fountain between them, and two
  // advertising columns and a kiosk on the corners.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
    const r = SQUARE_RADIUS - 0.8;
    lamp(b, [r * Math.cos(a), 0, r * Math.sin(a)]);
    const m = a + Math.PI / 10;
    if (i % 2)
      bench(b, [10.5 * Math.cos(m), 0, 10.5 * Math.sin(m)], Math.atan2(-Math.cos(m), -Math.sin(m)));
  }
  for (const [x, z] of THEATRE_COLUMNS) column(b, [x, 0, z]);
  // Off every hall's line of approach to the square.
  const k = 3.6;
  kiosk(
    b,
    [(RING_ROAD[1] + 1.8) * Math.cos(k), 0, (RING_ROAD[1] + 1.8) * Math.sin(k)],
    Math.atan2(-Math.cos(k), -Math.sin(k)),
  );
}

/**
 * A zebra crossing at a point on a road: white bars lying along the road, side by side
 * across it, `width` metres of road wide. `along` is the road's direction.
 */
function zebra(b: Batch, [x, z]: XZ, along: XZ, width: number) {
  const n: XZ = [along[1], -along[0]];
  const heading = Math.atan2(along[0], along[1]);
  for (let k = -width / 2 + 0.5; k <= width / 2 - 0.4; k += 1)
    b.part(BOX, M.line, [x + n[0] * k, 0.18, z + n[1] * k], [0.5, 0.02, 2.6], [0, heading, 0]);
}

/** A road between two points: asphalt, a dashed centre line, and kerbs on both edges. */
function road(b: Batch, from: XZ, to: XZ, width: number, kerbs = true) {
  strip(b, M.road, from, to, width, 0.09, 0.16);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u: XZ = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  for (let d = 2; d + 2 < length; d += 5)
    strip(
      b,
      M.line,
      [from[0] + u[0] * d, from[1] + u[1] * d],
      [from[0] + u[0] * (d + 2), from[1] + u[1] * (d + 2)],
      0.18,
      0.175,
      0.01,
    );
  if (kerbs)
    for (const side of [-1, 1]) {
      const o = (side * (width + 0.3)) / 2;
      strip(
        b,
        M.kerb,
        [from[0] - u[1] * o, from[1] + u[0] * o],
        [to[0] - u[1] * o, to[1] + u[0] * o],
        0.3,
        0.1,
        0.2,
      );
    }
}

// ------------------------------------------------------------------ buildings

const BLOCK_W = 10;
const BLOCK_D = 9;
const GROUND_FLOOR = 4.2;
const STOREY = 3.2;
const WINDOW_X = [-3.3, -1.1, 1.1, 3.3];
const SIDE_Z = [-2.4, 0, 2.4];
const SHOP_X = [-3.2, 3.2];
/** Half the depth of the mansard where the dormers stand, so they sit on its slope. */
const DORMER_Z = 3.5;

/** A repeatable number from 0 to 1 for building `n`, so each building always looks the same. */
function rand(n: number, salt: number): number {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** An arched opening on a front: a pane `w` wide from `y` up `h`, under a round top. */
function arched(b: Batch, mat: Material, x: number, y: number, z: number, w: number, h: number) {
  b.part(BOX, mat, [x, y + h / 2, z], [w, h, 0.1]);
  b.part(DISC, mat, [x, y + h, z], [w, w, 0.1]);
}

function weather(b: Batch, kind: Weather, y: number) {
  switch (kind) {
    case "sun":
      b.part(DOME, M.sun, [0, y, 0], [1.4, 1.4, 0.3], [Math.PI / 2, 0, 0]);
      return;
    case "cloud":
    case "rain":
      b.part(BLOB, M.cloud, [-1.2, y, 0], [1.6, 1, 1.2]);
      b.part(BLOB, M.cloud, [0.8, y + 0.3, 0], [2, 1.3, 1.4]);
      if (kind === "rain")
        [-1.6, -0.5, 0.6, 1.7].forEach((x, i) =>
          b.part(BOX, M.waterLight, [x, y - 1.8 - (i % 2) * 0.6, 0], [0.12, 1.2, 0.12]),
        );
      return;
    case "fog":
      [-3, 0.5, 3.5].forEach((x, i) =>
        b.part(BLOB, M.mist, [x, y - 3 + i * 0.4, i - 1], [2.2, 0.7, 1.6]),
      );
      return;
    case "none":
      return;
  }
}

// ------------------------------------------------------------------ shops

export type Shop = "cafe" | "bakery" | "florist" | "books" | "boutique" | "restaurant";

/** A round bistro table: a marble top on an iron stem and foot. */
function bistroTable(b: Batch, x: number, z: number) {
  b.post([x, 0, z], 0.9, 0.8);
  b.part(CYL, hex("#fce3ba"), [x, 0.74, z], [0.72, 0.05, 0.72]);
  b.part(CYL, hex("#dbc2c5"), [x, 0.71, z], [0.66, 0.03, 0.66]);
  b.part(CYL, M.iron, [x, 0.37, z], [0.07, 0.72, 0.07]);
  b.part(CYL, M.iron, [x, 0.02, z], [0.45, 0.04, 0.45]);
}

/** A woven bistro chair facing local `rotY`: checked seat, rattan back, iron legs. */
function bistroChair(b: Batch, x: number, z: number, rotY: number, red: boolean) {
  b.thing("small", [x, 0, z], 0.3, 1, () =>
    b.within([x, 0, z], rotY, () => {
      b.part(CYL, hex(red ? "#ae3b41" : "#fce3ba"), [0, 0.46, 0], [0.44, 0.06, 0.44]);
      for (const [cx, cz] of [
        [-0.1, -0.1],
        [0.1, 0.1],
      ] as const)
        b.part(BOX, hex(red ? "#fce3ba" : "#ae3b41"), [cx, 0.495, cz], [0.1, 0.01, 0.1]);
      b.part(BOX, hex("#c88843"), [0, 0.78, -0.2], [0.42, 0.5, 0.05]);
      b.part(BOX, hex("#a47926"), [0, 1.04, -0.2], [0.44, 0.05, 0.07]);
      for (const dx of [-0.17, 0.17])
        for (const dz of [-0.17, 0.17]) b.part(BOX, M.iron, [dx, 0.22, dz], [0.035, 0.44, 0.035]);
    }),
  );
}

/** A terracotta pot of real 3D blossom or leaves. */
function flowerPot(b: Batch, x: number, z: number, size: number, blossom: boolean) {
  b.post([x, 0, z], 0.6 * size, 0.9 * size);
  b.part(CYL, M.pot, [x, 0.3 * size, z], [0.55 * size, 0.6 * size, 0.55 * size]);
  b.part(CYL, hex("#934e30"), [x, 0.61 * size, z], [0.6 * size, 0.06 * size, 0.6 * size]);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3;
    b.part(
      CLUSTERS[k % 3] ?? BOX,
      blossom && k % 2 === 0 ? M.blossomCrown : M.leafCrown,
      [x + Math.cos(a) * 0.15 * size, (0.8 + (k % 2) * 0.18) * size, z + Math.sin(a) * 0.15 * size],
      [0.26 * size, 0.24 * size, 0.26 * size],
    );
  }
}

/** A bunch of flowers in a zinc bucket. */
function bucket(b: Batch, x: number, y: number, z: number, colour: Swatch) {
  b.part(CYL, hex("#a58c98"), [x, y + 0.18, z], [0.34, 0.36, 0.34]);
  b.part(CYL, hex("#c0a6a8"), [x, y + 0.37, z], [0.36, 0.03, 0.36]);
  b.part(CLUSTERS[0] ?? BOX, M.leafCrown, [x, y + 0.5, z], [0.2, 0.16, 0.2]);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05;
    b.part(
      BLOB,
      hex(colour),
      [x + Math.cos(a) * 0.09, y + 0.6 + (k % 2) * 0.06, z + Math.sin(a) * 0.09],
      [0.08, 0.08, 0.08],
    );
  }
}

/**
 * A shop window seen lit from inside: the warm room at the back, what is on show or who is
 * inside in front of it, and the frame of glazing bars over it all.
 */
function shopWindow(
  b: Batch,
  x: number,
  w: number,
  z: number,
  frame: Material,
  inside: () => void,
) {
  b.part(BOX, hex("#f5b669", 0.35), [x, 1.85, z], [w, 2.5, 0.06]);
  b.part(BOX, hex("#e69b41", 0.2), [x, 1.0, z + 0.02], [w, 0.8, 0.04]);
  inside();
  // Glazing bars, a sill and a stall riser under the window.
  b.part(BOX, frame, [x, 3.15, z + 0.12], [w + 0.2, 0.14, 0.1]);
  b.part(BOX, frame, [x, 0.55, z + 0.12], [w + 0.2, 0.14, 0.14]);
  b.part(BOX, frame, [x, 0.25, z + 0.08], [w + 0.2, 0.5, 0.1]);
  for (const dx of [-w / 2, -w / 6, w / 6, w / 2])
    b.part(BOX, frame, [x + dx, 1.85, z + 0.12], [0.08, 2.7, 0.08]);
  b.part(BOX, frame, [x, 2.45, z + 0.12], [w, 0.05, 0.06]);
}

/** A wall lantern on a bracket, amber and held back so it does not flare. */
function wallLantern(b: Batch, x: number, y: number, z: number) {
  b.part(BOX, M.iron, [x, y + 0.1, z + 0.15], [0.05, 0.05, 0.3]);
  b.part(BOX, M.iron, [x, y + 0.32, z + 0.3], [0.26, 0.06, 0.26]);
  b.part(BOX, hex("#ffe08a", 0.45), [x, y + 0.12, z + 0.3], [0.18, 0.32, 0.18]);
  b.part(BOX, M.iron, [x, y - 0.08, z + 0.3], [0.22, 0.05, 0.22]);
}

/** A striped awning over the shop, with a scalloped valance along its front. */
function shopAwning(b: Batch, front: number, stripe: Material, other: Material, stripes = 8) {
  const width = (BLOCK_W - 0.6) / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = -(BLOCK_W - 0.6) / 2 + width * (i + 0.5);
    const mat = i % 2 ? other : stripe;
    b.part(BOX, mat, [x, 2.95, front + 1.15], [width, 0.12, 2.5], [0.42, 0, 0]);
    b.part(BOX, mat, [x, 2.3, front + 2.3], [width, 0.32, 0.05]);
    b.part(CYL, mat, [x, 2.14, front + 2.3], [width * 0.9, 0.05, 0.12], [Math.PI / 2, 0, 0]);
  }
}

/** Shop names by kind, in the lettering's capitals, digits and spaces. */
const SHOP_NAMES: Record<Shop, readonly string[]> = {
  cafe: ["Cafe de l Orchestre", "Cafe des Arts", "Le Petit Cafe", "Cafe Lumiere", "Cafe du Canal"],
  bakery: ["Boulangerie", "Patisserie", "Patisserie Fleur", "Boulangerie Martin"],
  florist: ["Fleurs", "Au Jardin", "La Rose"],
  books: ["Librairie", "Livres Anciens", "La Page"],
  boutique: ["Chapeaux", "Boutique", "Atelier Mode"],
  restaurant: ["Bistrot", "Brasserie Lune", "Bistrot du Coin"],
};

/** A chalkboard menu on its A-frame, with chalk lines both sides. */
function chalkboard(b: Batch, x: number, z: number, rotY: number) {
  b.post([x, 0, z], 0.7, 1.2);
  b.thing("small", [x, 0, z], 0.4, 1.2, () =>
    b.within([x, 0, z], rotY, () => {
      for (const sz of [1, -1]) {
        b.part(BOX, hex("#934e30"), [0, 0.6, sz * 0.12], [0.66, 1.2, 0.05], [sz * 0.18, 0, 0]);
        b.part(BOX, hex("#1e234a"), [0, 0.65, sz * 0.15], [0.54, 0.9, 0.02], [sz * 0.18, 0, 0]);
        for (let l = 0; l < 4; l++)
          b.part(
            BOX,
            hex("#fce3ba"),
            [-0.05 + (l % 2) * 0.04, 0.95 - l * 0.18, sz * 0.18 - sz * l * 0.03],
            [0.32 - (l % 2) * 0.1, 0.03, 0.01],
            [sz * 0.18, 0, 0],
          );
      }
    }),
  );
}

/** A dress form in a shop window: a stand, a torso and a skirt in the season's colour. */
function dressForm(b: Batch, x: number, z: number, colour: Swatch) {
  b.part(CYL, M.iron, [x, 0.75, z], [0.04, 0.7, 0.04]);
  b.part(CYL, M.iron, [x, 0.42, z], [0.3, 0.03, 0.3]);
  b.part(CYL, hex(colour), [x, 1.5, z], [0.32, 0.5, 0.22]);
  b.part(TAPER, hex(colour), [x, 1.05, z], [0.55, 0.55, 0.45], [Math.PI, 0, 0]);
  b.part(BALL_GLOW, hex("#dbc2c5"), [x, 1.82, z], [0.12, 0.14, 0.12]);
}

/** Shopfront options: the sign's name, and a narrow lane in front instead of a pavement. */
interface FrontOptions {
  name?: string | undefined;
  lane?: boolean | undefined;
}

/**
 * A shop's ground floor, in the block's own frame (front face at local z = `front`): its
 * painted fascia and sign, lit windows with what is inside, a door, lanterns, an awning,
 * and the people and things outside. The kinds are the references' café, a bakery or
 * pâtisserie, a florist, a bookshop, a boutique and a bistro. On a narrow lane the terrace
 * and stands keep close to the wall, leaving the lane open to walk.
 */
function shopFront(b: Batch, kind: Shop, n: number, front: number, opts: FrontOptions = {}) {
  const z = front + 0.04;
  const lane = opts.lane ?? false;
  const names = SHOP_NAMES[kind];
  const name = opts.name ?? names[0] ?? "Boutique";
  const r = (k: number) => rand(n, 300 + k);
  // Someone different at each shop: a look chosen from the shop's own number.
  const who = (activity: Parameters<typeof sceneName>[0], k: number) =>
    sceneName(activity, Math.floor(r(k) * 1000));
  const fascia = (ground: Swatch, ink: PaletteName, signGround: PaletteName) => {
    b.part(BOX, hex(ground), [0, 3.86, z + 0.1], [BLOCK_W - 0.2, 0.68, 0.2]);
    b.part(BOX, hex(ground), [-BLOCK_W / 2 + 0.25, 1.9, z + 0.1], [0.4, 3.8, 0.2]);
    b.part(BOX, hex(ground), [BLOCK_W / 2 - 0.25, 1.9, z + 0.1], [0.4, 3.8, 0.2]);
    b.sign(name, ink, signGround, [0, 3.86, z + 0.21], 0.85);
  };
  const door = (frame: Material) => {
    b.part(BOX, frame, [0, 1.35, z + 0.08], [1.5, 2.7, 0.1]);
    b.part(BOX, hex("#f5b669", 0.3), [0, 1.75, z + 0.12], [1.0, 1.4, 0.04]);
    b.part(BOX, frame, [0, 1.75, z + 0.15], [0.06, 1.4, 0.04]);
    b.part(BOX, hex("#ffe08a"), [0.4, 1.2, z + 0.17], [0.06, 0.15, 0.05]);
    b.part(BOX, hex("#c0a6a8"), [0, 0.05, z + 0.35], [1.6, 0.1, 0.5]);
  };
  const lanterns = () => {
    wallLantern(b, -1.15, 2.7, z);
    wallLantern(b, 1.15, 2.7, z);
  };
  /**
   * A terrace of round tables with a chair either side, some taken: by people sipping,
   * talking, reading. `cloth` lays white cloths and candles for a bistro.
   */
  const terrace = (xs: readonly number[], tz: number, cloth: boolean) =>
    xs.forEach((x, i) => {
      bistroTable(b, x, tz);
      if (cloth) {
        b.part(CYL, hex("#fffffe"), [x, 0.77, tz], [0.78, 0.04, 0.78]);
        b.part(CYL, hex("#fce3ba"), [x, 0.84, tz], [0.05, 0.1, 0.05]);
        b.part(BALL_GLOW, hex("#ffe08a", 0.5), [x, 0.93, tz], [0.06, 0.08, 0.06]);
      } else {
        b.part(CYL, hex("#fffffe"), [x - 0.18, 0.8, tz + 0.1], [0.08, 0.08, 0.08]);
        b.part(CYL, hex("#fce3ba"), [x + 0.15, 0.79, tz - 0.12], [0.07, 0.1, 0.07]);
        b.part(BLOB, M.blossomCrown, [x + 0.15, 0.88, tz - 0.12], [0.09, 0.09, 0.09]);
      }
      for (const side of [-1, 1]) {
        bistroChair(
          b,
          x + side * 0.62,
          tz,
          (-side * Math.PI) / 2,
          (i + (side > 0 ? 1 : 0)) % 2 === 0,
        );
        const k = i * 2 + (side > 0 ? 1 : 0);
        if (r(10 + k) < 0.72) {
          const activity =
            (["sip", "talk", "read", "sip", "nod"] as const)[Math.floor(r(20 + k) * 5)] ?? "sip";
          b.person(
            who(activity, 30 + k),
            [x + side * 0.58, 0.05, tz],
            (-side * Math.PI) / 2,
            k * 1.7,
          );
        }
      }
    });
  switch (kind) {
    case "cafe": {
      const wood = hex("#572626");
      fascia("#84233b", "gold", "awning");
      // Inside: lamps hanging over a counter and the heads and shoulders of people at tables.
      const inside = (x0: number) => () => {
        for (const dx of [-0.8, 0.5]) {
          b.part(BOX, M.iron, [x0 + dx, 2.75, z + 0.06], [0.02, 0.5, 0.02]);
          b.part(BALL_GLOW, hex("#fff1b8", 0.6), [x0 + dx, 2.45, z + 0.08], [0.22, 0.18, 0.22]);
        }
        for (const [dx, tone] of [
          [-0.6, "#743c6c"],
          [0.3, "#2f3271"],
          [0.95, "#6e3c2f"],
        ] as const) {
          b.part(BOX, hex(tone), [x0 + dx, 1.25, z + 0.07], [0.36, 0.45, 0.04]);
          b.part(BOX, hex("#c2816d"), [x0 + dx, 1.62, z + 0.07], [0.2, 0.22, 0.04]);
          b.part(BOX, hex("#39302d"), [x0 + dx, 1.74, z + 0.075], [0.22, 0.1, 0.04]);
        }
        b.part(BOX, hex("#934e30"), [x0, 0.95, z + 0.09], [2.3, 0.08, 0.06]);
      };
      shopWindow(b, -2.85, 2.9, z, wood, inside(-2.85));
      shopWindow(b, 2.85, 2.9, z, wood, inside(2.85));
      door(wood);
      lanterns();
      shopAwning(b, front, hex(r(1) < 0.5 ? "#84233b" : "#ae3b41"), hex("#fce3ba"));
      terrace(lane ? [-2.7, 2.7] : [-3.3, 0, 3.3], front + (lane ? 1.05 : 1.75), false);
      // The waiter, by the door with an eye on the tables.
      b.person("waiter", [lane ? 0.9 : 1.6, 0, front + 0.75], r(2) < 0.5 ? 0.4 : -0.6, n);
      chalkboard(b, lane ? 4.45 : 4.35, front + (lane ? 0.55 : 1.0), -0.35);
      flowerPot(b, -4.4, front + 0.45, 1.0, true);
      if (!lane) {
        flowerPot(b, -0.95, front + 0.45, 0.8, true);
        // A low planter along the terrace's road side.
        b.part(BOX, hex("#6e3c2f"), [-2, 0.25, front + 3.05], [3, 0.5, 0.45]);
        for (const px of [-3, -2, -1]) b.post([px, 0, front + 3.05], 1, 0.6);
        for (let k = 0; k < 6; k++)
          b.part(
            CLUSTERS[k % 3] ?? BOX,
            k % 2 ? M.leafCrown : M.blossomCrown,
            [-3.2 + k * 0.48, 0.62, front + 3.05],
            [0.28, 0.24, 0.24],
          );
      }
      break;
    }
    case "bakery": {
      const patisserie = name.startsWith("Patisserie");
      const frame = hex(patisserie ? "#743c6c" : "#1e234a");
      fascia(patisserie ? "#c4729a" : "#2f3271", "cream", patisserie ? "mauve" : "water");
      // Shelves of bread and cakes in the window; a pâtisserie's are pink and pale.
      const pastries = (x0: number) => () => {
        for (const y of [0.95, 1.65, 2.3]) {
          b.part(BOX, hex("#fce3ba"), [x0, y, z + 0.1], [2.5, 0.05, 0.16]);
          for (let k = 0; k < 6; k++) {
            const px = x0 - 1.05 + k * 0.42;
            const what = (k + Math.round(y * 3)) % 3;
            if (what === 0 && !patisserie)
              b.part(BLOB, hex("#c88843"), [px, y + 0.09, z + 0.12], [0.16, 0.1, 0.12]);
            else if (what === 0)
              // A little stack of macarons.
              for (let m = 0; m < 3; m++)
                b.part(
                  CYL,
                  hex((["#f2a6c4", "#8aa84a", "#ffe08a"] as const)[m] ?? "#f2a6c4"),
                  [px, y + 0.05 + m * 0.07, z + 0.12],
                  [0.13, 0.06, 0.13],
                );
            else if (what === 1)
              b.part(
                CYL,
                hex(k % 2 ? "#f2a6c4" : "#f79a7a"),
                [px, y + 0.07, z + 0.12],
                [0.18, 0.09, 0.18],
              );
            else
              b.part(BOX, hex("#e69b41"), [px, y + 0.07, z + 0.12], [0.24, 0.08, 0.1], [0, 0, 0.3]);
          }
        }
        // Baguettes standing in a basket.
        b.part(BOX, hex("#a47926"), [x0 + 1.0, 0.75, z + 0.14], [0.35, 0.3, 0.12]);
        for (let k = 0; k < 4; k++)
          b.part(
            CYL,
            hex("#e69b41"),
            [x0 + 0.9 + k * 0.07, 1.15, z + 0.14],
            [0.05, 0.75, 0.05],
            [0, 0, 0.1 - k * 0.07],
          );
      };
      shopWindow(b, -2.85, 2.9, z, frame, pastries(-2.85));
      shopWindow(b, 2.85, 2.9, z, frame, pastries(2.85));
      door(frame);
      lanterns();
      shopAwning(b, front, hex(patisserie ? "#c4729a" : "#2f3271"), hex("#fce3ba"), 10);
      b.person("baker", [0.2, 0, front + 0.7], 0, n);
      b.person(who("browse", 1), [-2.6, 0, front + (lane ? 0.9 : 1.1)], Math.PI, 3);
      if (r(3) < 0.6) b.person(who("talk", 2), [2.4, 0, front + 1.1], Math.PI * 0.8, 5);
      // A bread crate outside.
      b.part(BOX, hex("#934e30"), [3.9, 0.25, front + 0.6], [0.7, 0.5, 0.45]);
      b.post([3.9, 0, front + 0.6], 0.7, 0.8);
      for (let k = 0; k < 3; k++)
        b.part(
          CYL,
          hex("#e69b41"),
          [3.7 + k * 0.2, 0.6, front + 0.6],
          [0.06, 0.7, 0.06],
          [0.2, 0, 0.15 * k],
        );
      flowerPot(b, -4.4, front + 0.45, 0.9, false);
      break;
    }
    case "florist": {
      const green = hex("#34502e");
      fascia("#34502e", "cream", "leafDark");
      const colours = [
        "#f2a6c4",
        "#ee628e",
        "#fce3ba",
        "#ffe08a",
        "#ae3b41",
        "#c4729a",
        "#f79a7a",
        "#fffffe",
      ] as const;
      const blooms = (x0: number) => () => {
        for (let k = 0; k < 7; k++) {
          const c = colours[(k + Math.round(x0)) % 7] ?? "#f2a6c4";
          b.part(
            BLOB,
            hex(c),
            [x0 - 1.1 + k * 0.36, 1.05 + (k % 3) * 0.35, z + 0.1],
            [0.22, 0.2, 0.08],
          );
          b.part(
            BLOB,
            M.leafCrown,
            [x0 - 0.95 + k * 0.36, 0.85 + (k % 2) * 0.3, z + 0.08],
            [0.2, 0.16, 0.06],
          );
        }
      };
      shopWindow(b, -2.85, 2.9, z, green, blooms(-2.85));
      shopWindow(b, 2.85, 2.9, z, green, blooms(2.85));
      door(green);
      lanterns();
      shopAwning(b, front, hex("#34502e"), hex("#fce3ba"), 8);
      // Stepped stands of buckets either side of the door: one step on a lane, three on a
      // pavement.
      const steps = lane ? 1 : 3;
      for (const side of [-1, 1]) {
        const x0 = side * 2.9;
        for (const dx of [-0.8, 0, 0.8]) b.post([x0 + dx, 0, front + (lane ? 0.7 : 1.0)], 0.9, 1.2);
        for (let step = 0; step < steps; step++) {
          const sz = front + (lane ? 0.75 : 1.4) - step * 0.35;
          b.part(BOX, hex("#5a7a3a"), [x0, 0.15 + step * 0.3, sz], [2.4, 0.3 + step * 0.6, 0.35]);
          for (let k = 0; k < 4; k++)
            bucket(
              b,
              x0 - 0.85 + k * 0.57,
              0.3 + step * 0.3 * 2,
              sz,
              colours[(k + step * 3 + (side > 0 ? 2 : 0) + n) % colours.length] ?? "#f2a6c4",
            );
        }
      }
      if (!lane) {
        flowerPot(b, -4.5, front + 2.4, 1.2, true);
        flowerPot(b, 4.5, front + 2.4, 1.0, false);
      }
      b.person("florist", [0.7, 0, front + 0.9], -0.3, n);
      b.person(who("wave", 1), [1.6, 0, front + (lane ? 1.9 : 2.6)], 2.6, 4);
      break;
    }
    case "books": {
      const frame = hex("#572626");
      fascia("#572626", "gold", "dark");
      const spines = (x0: number) => () => {
        const colours = [
          "#ae3b41",
          "#2f3271",
          "#5a7a3a",
          "#e69b41",
          "#743c6c",
          "#fce3ba",
          "#345198",
          "#c96b61",
        ] as const;
        for (const y of [0.85, 1.55, 2.25]) {
          b.part(BOX, hex("#6e3c2f"), [x0, y - 0.03, z + 0.09], [2.6, 0.05, 0.14]);
          for (let k = 0; k < 14; k++) {
            const h = 0.4 + r(k + y * 10) * 0.18;
            b.part(
              BOX,
              hex(colours[(k * 3 + Math.round(y * 7)) % colours.length] ?? "#ae3b41"),
              [x0 - 1.2 + k * 0.18, y + h / 2, z + 0.1],
              [0.14, h, 0.1],
            );
          }
        }
      };
      shopWindow(b, -2.85, 2.9, z, frame, spines(-2.85));
      shopWindow(b, 2.85, 2.9, z, frame, spines(2.85));
      door(frame);
      lanterns();
      shopAwning(b, front, hex("#572626"), hex("#f7cd83"), 8);
      // A cart of books outside.
      const cz = front + (lane ? 0.75 : 1.2);
      b.part(BOX, frame, [-3, 0.7, cz], [1.6, 0.1, 0.7]);
      for (const dx of [-0.5, 0.5]) b.post([-3 + dx, 0, cz], 0.9, 1);
      for (let k = 0; k < 8; k++)
        b.part(
          BOX,
          hex((["#ae3b41", "#2f3271", "#e69b41", "#5a7a3a"] as const)[k % 4] ?? "#ae3b41"),
          [-3.6 + k * 0.17, 0.88, cz],
          [0.13, 0.26, 0.5],
        );
      for (const dx of [-0.7, 0.7]) b.part(BOX, M.iron, [-3 + dx, 0.33, cz], [0.06, 0.66, 0.6]);
      b.person(who("read", 1), [-3, 0, cz + 0.75], Math.PI, 2);
      break;
    }
    case "boutique": {
      const tones = ["#2f3271", "#743c6c", "#34502e", "#17132a"] as const;
      const tone = tones[Math.floor(r(1) * tones.length)] ?? "#2f3271";
      const frame = hex(tone);
      fascia(tone, "gold", "dark");
      const dresses = ["#ae3b41", "#f2a6c4", "#ffe08a", "#7aa0c8", "#fce3ba", "#c4729a"] as const;
      const display = (x0: number) => () => {
        dressForm(b, x0 - 0.75, z + 0.25, dresses[(n + 1) % 6] ?? "#ae3b41");
        dressForm(b, x0 + 0.55, z + 0.25, dresses[(n + 3) % 6] ?? "#f2a6c4");
        // Hats on stands and a handbag on a plinth between them.
        b.part(BOX, hex("#fce3ba"), [x0 - 0.1, 0.6, z + 0.2], [0.4, 0.5, 0.3]);
        b.part(
          BOX,
          hex(dresses[(n + 5) % 6] ?? "#c4729a"),
          [x0 - 0.1, 0.95, z + 0.2],
          [0.3, 0.22, 0.1],
        );
        b.part(CYL, M.iron, [x0 + 1.15, 1.2, z + 0.2], [0.03, 1.2, 0.03]);
        b.part(CYL, hex("#f5b669"), [x0 + 1.15, 1.85, z + 0.2], [0.42, 0.03, 0.42]);
        b.part(CYL, hex("#f5b669"), [x0 + 1.15, 1.93, z + 0.2], [0.22, 0.14, 0.22]);
      };
      shopWindow(b, -2.85, 2.9, z, frame, display(-2.85));
      shopWindow(b, 2.85, 2.9, z, frame, display(2.85));
      door(frame);
      lanterns();
      shopAwning(b, front, frame, hex(tone === "#17132a" ? "#e69b41" : "#fce3ba"), 6);
      b.person(who("browse", 1), [-2.4, 0, front + 0.95], Math.PI, 1);
      b.person(who("talk", 2), [2.7, 0, front + 1.0], Math.PI + 0.5, 2);
      b.person(who("nod", 3), [3.3, 0, front + 1.6], -0.7 + Math.PI, 3);
      flowerPot(b, 4.5, front + 0.45, 0.9, r(4) < 0.5);
      break;
    }
    case "restaurant": {
      const wood = hex("#572626");
      fascia("#572626", "cream", "awning");
      // Inside: tables with white cloths and candles, and diners.
      const room = (x0: number) => () => {
        for (const dx of [-0.7, 0.7]) {
          b.part(BOX, hex("#fffffe"), [x0 + dx, 0.95, z + 0.08], [0.8, 0.08, 0.04]);
          b.part(BALL_GLOW, hex("#ffe08a", 0.6), [x0 + dx, 1.05, z + 0.09], [0.06, 0.08, 0.04]);
          b.part(BOX, hex("#5e5379"), [x0 + dx - 0.3, 1.25, z + 0.07], [0.3, 0.4, 0.04]);
          b.part(BOX, hex("#c2816d"), [x0 + dx - 0.3, 1.58, z + 0.07], [0.18, 0.2, 0.04]);
        }
        b.part(BOX, M.iron, [x0, 2.6, z + 0.06], [2.2, 0.03, 0.02]);
        for (const dx of [-0.9, 0, 0.9])
          b.part(BALL_GLOW, hex("#fff1b8", 0.5), [x0 + dx, 2.5, z + 0.08], [0.16, 0.12, 0.16]);
      };
      shopWindow(b, -2.85, 2.9, z, wood, room(-2.85));
      shopWindow(b, 2.85, 2.9, z, wood, room(2.85));
      door(wood);
      lanterns();
      shopAwning(b, front, hex("#572626"), hex("#e69b41"), 8);
      terrace(lane ? [-2.7, 2.7] : [-3.3, 0, 3.3], front + (lane ? 1.05 : 1.75), true);
      b.person("waiter", [lane ? -0.9 : -1.6, 0, front + 0.75], r(2) < 0.5 ? -0.4 : 0.6, n + 3);
      chalkboard(b, lane ? -4.45 : -4.35, front + (lane ? 0.55 : 1.0), 0.35);
      flowerPot(b, 4.4, front + 0.45, 1.0, false);
      break;
    }
  }
}

/** Shutter colours seen on Paris streets: grey-mauve, sage, slate, cream. */
const SHUTTERS = ["#a58c98", "#5a7a3a", "#5e5379", "#fce3ba", "#916e7d"] as const;

/**
 * What a window shows, so no two read alike: a lit window has curtains drawn to its sides
 * and sometimes a lamp or a plant against the light; a dark one has its shutters folded
 * back against the wall, or closed, or half closed.
 */
function dressWindow(
  b: Batch,
  lit: boolean,
  x: number,
  y: number,
  front: number,
  r: number,
  shutter: Swatch,
) {
  const z = front + 0.11;
  if (lit) {
    const curtain = hex(r < 0.5 ? "#fce3ba" : r < 0.75 ? "#ee828a" : "#dbc2c5");
    const drawn = 0.2 + ((r * 7) % 0.15);
    b.part(BOX, curtain, [x - 0.55 + drawn / 2, y + 0.05, z], [drawn, 1.85, 0.03]);
    b.part(BOX, curtain, [x + 0.55 - drawn / 2, y + 0.05, z], [drawn, 1.85, 0.03]);
    b.part(BOX, curtain, [x, y + 0.92, z], [1.1, 0.16, 0.03]);
    if (r > 0.7) {
      // A table lamp's shade, or a plant on the sill, against the light.
      b.part(BOX, hex("#6e3c2f"), [x + 0.2, y - 0.55, z - 0.02], [0.1, 0.35, 0.02]);
      b.part(
        BOX,
        hex(r > 0.85 ? "#34502e" : "#934e30"),
        [x + 0.2, y - 0.3, z - 0.02],
        [0.32, 0.22, 0.02],
      );
    }
    return;
  }
  const leaf = hex(shutter);
  const slat = hex("#39302d");
  if (r < 0.45) {
    // Folded back against the wall either side.
    for (const s of [-1, 1]) {
      b.part(BOX, leaf, [x + s * 0.86, y, front + 0.06], [0.55, 2.05, 0.06]);
      for (let k = 0; k < 6; k++)
        b.part(BOX, slat, [x + s * 0.86, y - 0.8 + k * 0.32, front + 0.095], [0.5, 0.025, 0.01]);
    }
  } else if (r < 0.75) {
    // Closed over the window.
    b.part(BOX, leaf, [x, y, z], [1.12, 2.02, 0.05]);
    b.part(BOX, slat, [x, y, z + 0.03], [0.025, 2.0, 0.01]);
    for (let k = 0; k < 8; k++)
      b.part(BOX, slat, [x, y - 0.85 + k * 0.245, z + 0.03], [1.05, 0.02, 0.01]);
  } else {
    // One leaf closed, one folded back.
    b.part(BOX, leaf, [x - 0.28, y, z], [0.56, 2.02, 0.05]);
    for (let k = 0; k < 8; k++)
      b.part(BOX, slat, [x - 0.28, y - 0.85 + k * 0.245, z + 0.03], [0.5, 0.02, 0.01]);
    b.part(BOX, leaf, [x + 0.86, y, front + 0.06], [0.55, 2.05, 0.06]);
  }
}

interface BlockSpec {
  x: number;
  z: number;
  rotY: number;
  storeys: number;
  /** A repo's building: every window lit, a cafe awning, weather. */
  repo: Lot | null;
  /** A cafe on the ground floor, its tables out on the pavement. */
  cafe?: boolean;
  /** A named shop with its own front and the people in and around it (shopFront). */
  shop?: Shop | undefined;
  /** The shop's name on its sign; the kind's first name when not given. */
  shopName?: string | undefined;
  /** A narrow lane in front rather than a pavement: the terrace keeps to the wall. */
  lane?: boolean | undefined;
}

/** About one window in three is dark in a background block. */
const litWindow = (seed: number) => (seed * 2654435761) % 7 > 2;

/**
 * One building from the kit (docs/plaza-design.md): a rusticated ground floor with arched
 * shop fronts and a striped awning, tall windows with hoods, iron balconies on the first and
 * top storeys and balconettes between, flower boxes, a cornice, and a mansard roof with
 * dormers and chimney pots. The seed `n` varies the wall tone, roof, awning, flowers and
 * an occasional corner rotunda, so no two neighbours match.
 */
export function block(b: Batch, s: BlockSpec, n: number) {
  const top = GROUND_FLOOR + s.storeys * STOREY;
  const eave = top + 0.4;
  const front = BLOCK_D / 2;
  const side = BLOCK_W / 2;
  const repo = s.repo;
  const pane = (i: number) =>
    repo?.classified ? M.frost : repo || litWindow(n * 97 + i) ? F.pane : F.paneDark;
  const stone = pick(STREET, rand(n, 1));
  const { wall, base: rough, trim } = stone;
  const roof = rand(n, 2) < 0.6 ? F.roof : F.roofDark;
  const awning = repo
    ? repo.classified
      ? null
      : M.awning
    : s.cafe || rand(n, 3) < 0.4
      ? rand(n, 4) < 0.7
        ? M.awning
        : M.slate
      : null;
  const flowers = rand(n, 5) < 0.7;
  const shutters = SHUTTERS[Math.floor(rand(n, 7) * SHUTTERS.length)] ?? "#a58c98";
  const rotunda = !repo && rand(n, 6) < 0.12;

  b.within([s.x, 0, s.z], s.rotY, () => {
    // Body, the ground floor's stone base, and cornices over the shops and under the roof.
    b.part(BOX, wall, [0, top / 2, 0], [BLOCK_W, top, BLOCK_D]);
    b.part(BOX, rough, [0, GROUND_FLOOR / 2, 0], [BLOCK_W + 0.2, GROUND_FLOOR, BLOCK_D + 0.2]);
    b.part(BOX, trim, [0, GROUND_FLOOR + 0.15, 0], [BLOCK_W + 0.4, 0.3, BLOCK_D + 0.4]);
    b.part(BOX, trim, [0, top + 0.2, 0], [BLOCK_W + 0.5, 0.4, BLOCK_D + 0.5]);
    cornice(b, trim, [0, top - 0.45, front], BLOCK_W, 0.6, 0.45);

    if (s.shop) shopFront(b, s.shop, n, front, { name: s.shopName, lane: s.lane });
    // Shop fronts: two arched windows and an arched door.
    const shop = front + 0.16;
    if (!s.shop)
      SHOP_X.forEach((x, i) => {
        const glass = repo?.classified
          ? M.frost
          : repo || rand(n, 10 + i) < 0.65
            ? M.window
            : M.dark;
        arched(b, glass, x, 0.3, shop, 2.4, 2.4);
      });
    if (!s.shop) arched(b, M.shade, 0, 0, shop, 1.4, 2.8);
    if (awning && !s.shop) {
      // Six stripes sloping out over the pavement, each with a short flap at the front.
      const width = (BLOCK_W - 0.4) / 6;
      for (let i = 0; i < 6; i++) {
        const x = -(BLOCK_W - 0.4) / 2 + width * (i + 0.5);
        const mat = i % 2 ? M.cream : awning;
        b.part(BOX, mat, [x, 3.6, front + 1.1], [width, 0.2, 2.4], [0.45, 0, 0]);
        b.part(BOX, mat, [x, 2.85, front + 2.2], [width, 0.45, 0.06]);
      }
    }

    if (s.cafe && !s.shop)
      // The terrace: small round tables, each with two chairs, under the awning.
      for (const x of [-3.2, 0, 3.2]) {
        const z = front + 2;
        b.part(CYL, M.cream, [x, 0.75, z], [0.8, 0.06, 0.8]);
        b.part(CYL, M.iron, [x, 0.37, z], [0.08, 0.75, 0.08]);
        for (const dx of [-0.65, 0.65]) {
          b.part(BOX, M.awning, [x + dx, 0.45, z], [0.42, 0.06, 0.42]);
          b.part(BOX, M.awning, [x + dx * 1.4, 0.75, z], [0.06, 0.6, 0.42]);
        }
      }

    // Upper storeys: windows on every side; on the front, hoods, balconies and flowers.
    for (let f = 0; f < s.storeys; f++) {
      const base = GROUND_FLOOR + f * STOREY;
      const y = base + 1.6;
      const balcony = f === 0 || f === s.storeys - 1;
      WINDOW_X.forEach((x, i) => {
        const glass = pane(f * 16 + i);
        b.part(BOX, glass, [x, y, front + 0.05], [1.1, 2, 0.1]);
        if (!repo)
          dressWindow(b, glass === F.pane, x, y, front, rand(n, 200 + f * 8 + i), shutters);
        b.part(BOX, pane(f * 16 + 4 + i), [x, y, -front - 0.05], [1.1, 2, 0.1]);
        casement(b, trim, [x, y, front]);
        if (balcony) {
          if (flowers && rand(n, 20 + f * 4 + i) < 0.5)
            flowerBox(b, [x, base + 0.7, front + 0.7], 1.2);
        } else {
          b.part(BOX, F.ironwork, [x, base + 0.85, front + 0.26], [1.36, 0.62, 0.03]);
          if (flowers && rand(n, 20 + f * 4 + i) < 0.45)
            flowerBox(b, [x, base + 0.55, front + 0.36], 1.2);
        }
      });
      SIDE_Z.forEach((z, i) => {
        b.part(BOX, pane(f * 16 + 8 + i), [side + 0.05, y, z], [0.1, 2, 1.1]);
        b.part(BOX, pane(f * 16 + 12 + i), [-side - 0.05, y, z], [0.1, 2, 1.1]);
      });
      if (balcony) {
        b.part(BOX, trim, [0, base + 0.5, front + 0.45], [BLOCK_W, 0.2, 0.9]);
        b.part(BOX, F.ironwork, [0, base + 0.96, front + 0.88], [BLOCK_W, 0.74, 0.03]);
        for (const k of [-1, 1])
          b.part(BOX, F.ironwork, [k * side, base + 0.96, front + 0.45], [0.03, 0.74, 0.86]);
      }
    }

    // The mansard, dormers on its slopes, and chimney stacks with orange pots.
    b.part(ROOF, roof, [0, eave + 1.6, 0], [BLOCK_W * 1.02, 3.2, BLOCK_D * 1.02]);
    [-3, 0, 3].forEach((x, i) => {
      b.part(BOX, wall, [x, eave + 1.5, DORMER_Z], [1.3, 1.6, 1.6]);
      b.part(BOX, pane(50 + i), [x, eave + 1.4, DORMER_Z + 0.83], [0.7, 1, 0.08]);
      b.part(BOX, roof, [x, eave + 2.4, DORMER_Z], [1.6, 0.35, 1.9]);
    });
    [-2.2, 2.2].forEach((x, i) => {
      b.part(BOX, wall, [x, eave + 1.5, -DORMER_Z], [1.3, 1.6, 1.6]);
      b.part(BOX, pane(53 + i), [x, eave + 1.4, -DORMER_Z - 0.83], [0.7, 1, 0.08]);
    });
    for (const [x, z] of [
      [-3.2, -1.2],
      [3, 1.4],
    ] as const) {
      b.part(BOX, trim, [x, eave + 3.4, z], [1.6, 1.8, 0.9]);
      for (const dx of [-0.45, 0, 0.45])
        b.part(BOX, M.pot, [x + dx, eave + 4.55, z], [0.28, 0.5, 0.28]);
    }

    // A corner rotunda with a small dome, on a few background blocks.
    if (rotunda) {
      const cx = side - 0.6;
      const cz = front - 0.4;
      b.part(CYL, wall, [cx, top / 2, cz], [4.4, top, 4.4]);
      b.part(DOME, roof, [cx, top, cz], [2.4, 3.4, 2.4]);
      b.part(BOX, M.iron, [cx, top + 3.9, cz], [0.15, 1.2, 0.15]);
      b.within([cx, 0, cz], Math.PI / 4, () => {
        for (let f = 0; f < s.storeys; f++)
          b.part(BOX, pane(70 + f), [0, GROUND_FLOOR + f * STOREY + 1.6, 2.25], [1, 2, 0.1]);
      });
    }

    if (repo) weather(b, repo.weather, top + 7);
  });
}

/**
 * The small square every hall stands in: paving round it, trees either side, benches and
 * lamps in front. On a bridge street the street itself is the forecourt.
 */
function smallSquare(b: Batch, n: number, onStreet: boolean) {
  const front = VENUE.d / 2;
  const reach = onStreet ? 1.5 : 10;
  b.part(BOX, M.paving, [0, 0.02, reach / 2], [VENUE.w + 12, 0.04, VENUE.d + 6 + reach]);
  for (const side of [-1, 1]) {
    const at: V3 = [side * (VENUE.w / 2 + 3.6), 0, front - 2.5 + rand(n, 8 + side) * 2];
    tree(b, at, 0.9 + rand(n, 9 + side) * 0.2);
    if (!onStreet) bench(b, [side * 5.2, 0, front + 7.2], Math.PI);
    lamp(b, [side * 4.3, 0, front + 3.4]);
  }
}

/** Where the Conservatoire's and the bandstand's room directory stands, in the lot's frame. */
const DIRECTORY = {
  x: -8.2,
  z: VENUE.d / 2 + 5.4,
  turn: 0.3,
  bottom: 0.5,
  pixel: 0.042,
  max: 16,
} as const;
const directoryTitle = (lot: Lot) => (lot.kind === "bandstand" ? "Contributed to" : "Rooms");

/** The directory's iron frame and legs; its lettering is drawn by Directories. */
function directoryStand(b: Batch, lot: Lot) {
  const art = directoryBoard(directoryTitle(lot), lot.rooms, DIRECTORY.max);
  const bw = art.width * DIRECTORY.pixel;
  const bh = art.height * DIRECTORY.pixel;
  b.within([DIRECTORY.x, 0, DIRECTORY.z], DIRECTORY.turn, () => {
    b.part(BOX, M.green, [0, DIRECTORY.bottom + bh / 2, -0.05], [bw + 0.24, bh + 0.24, 0.08]);
    for (const x of [-bw / 2 - 0.1, bw / 2 + 0.1]) {
      b.part(
        BOX,
        M.green,
        [x, (DIRECTORY.bottom + bh + 0.3) / 2, -0.05],
        [0.1, DIRECTORY.bottom + bh + 0.3, 0.1],
      );
      b.post([x, 0, 0], 0.3, DIRECTORY.bottom + bh);
    }
    b.part(BOX, M.green, [0, DIRECTORY.bottom + bh + 0.3, -0.05], [bw + 0.5, 0.12, 0.2]);
    b.part(BLOB, M.gold, [0, DIRECTORY.bottom + bh + 0.5, -0.05], [0.16, 0.22, 0.12]);
  });
}

/**
 * The Conservatoire (D40): one building for the owner's other public repos, each a room
 * behind one of the tall lit windows of its piano nobile. Red brick with stone dressings,
 * like a Paris school of music rather than an opera house: quoins at the corners, a stone
 * portal with the name board on its marquee, a pediment carrying a gold lyre, and a clock
 * belvedere on the roof. A directory in the forecourt names every room.
 */
function conservatoire(b: Batch, lot: Lot, n: number) {
  const h = venueHeight(lot.storeys);
  const w = VENUE.w;
  const d = VENUE.d;
  const front = d / 2;
  const deep = 0.8;
  const bay = front + deep;
  const ground = 4.6;
  const rooms = Math.min(Math.max(lot.rooms.length, 3), 7);
  const s = STONE;
  const onStreet = acrossCanal(lot.x, lot.z);
  b.within([lot.x, 0, lot.z], lot.rotY, () => {
    smallSquare(b, n, onStreet);
    directoryStand(b, lot);

    // Brick on a stone ground floor, a moulding at each floor, a cornice and a brick attic.
    b.part(BOX, s.trim, [0, 0.25, 0], [w + 0.4, 0.5, d + 0.4]);
    b.part(BOX, F.brick, [0, h / 2, 0], [w, h, d]);
    b.part(BOX, s.base, [0, (ground + 0.5) / 2, 0], [w + 0.15, ground - 0.5, d + 0.15]);
    for (const y of [ground, h - 2.4]) b.part(BOX, s.trim, [0, y, 0], [w + 0.4, 0.3, d + 0.4]);
    b.part(BOX, s.trim, [0, h, 0], [w + 0.7, 0.4, d + 0.7]);
    cornice(b, s.trim, [0, h - 0.75, front], w, 0.75, 0.45);
    for (const k of [-1, 1]) balustrade(b, s.trim, [k * 5.1, h + 0.2, front + 0.1], 3.6);
    // Stone quoins up every corner, long and short in turn.
    for (const x of [-w / 2, w / 2])
      for (const z of [front, -front])
        for (let y = ground + 0.25, k = 0; y < h - 0.7; y += 0.5, k++)
          b.part(BOX, s.trim, [x, y, z], [k % 2 ? 0.9 : 0.55, 0.4, k % 2 ? 0.55 : 0.9]);

    // One tall lit window per room on the first floor, each with an iron balcony and
    // flowers; low windows above.
    const span = w - 2.4;
    const tall = h - 2.55 - ground - 0.55 - 1.05;
    for (let i = 0; i < rooms; i++) {
      const x = -span / 2 + (span * (i + 0.5)) / rooms;
      if (Math.abs(x) < 1.6) continue;
      archedWindow(b, [x, ground + 0.4, front], 1.05, Math.min(2.5, tall), {
        stone: s,
        sill: false,
        down: 4,
      });
      b.part(BOX, s.trim, [x, ground + 0.32, front + 0.35], [1.6, 0.14, 0.7]);
      b.part(BOX, F.ironwork, [x, ground + 0.72, front + 0.68], [1.56, 0.68, 0.03]);
      flowerBox(b, [x, ground + 0.52, front + 0.82], 1.4);
      b.part(BOX, s.trim, [x, h - 1.5, front + 0.03], [1.2, 1.2, 0.1]);
      b.part(BOX, F.pane, [x, h - 1.5, front + 0.07], [0.9, 0.9, 0.06]);
    }
    // Arched windows along the stone ground floor, either side of the portal.
    for (const x of [-5.5, -3.6, 3.6, 5.5])
      archedWindow(b, [x, 1, front + 0.08], 1.2, 1.8, { stone: s });

    // The stone portal: a bay with a recessed doorway, a window over it, and pilasters.
    const high = h - 1.1;
    pierced(b, s.base, [0, 0, front], 4.8, ground, deep, [{ x: 0, y: 0.5, w: 2.4, h: 1.9 }]);
    b.within([0, ground, 0], 0, () =>
      pierced(b, s.wall, [0, 0, front], 4.8, high - ground, deep, [
        { x: 0, y: 0.7, w: 1.8, h: Math.min(2.4, tall) },
      ]),
    );
    doorway(b, [0, 0.5, front + 0.12], 2.4, 1.9, deep - 0.12, s, false);
    archedWindow(b, [0, ground + 0.7, bay], 1.8, Math.min(2.4, tall), {
      stone: s,
      across: 3,
      down: 4,
      recess: 0.55,
      flowers: true,
    });
    for (const x of [-2, 2]) {
      b.part(BOX, s.trim, [x, 0.85, bay + 0.18], [0.72, 0.7, 0.4]);
      b.part(BOX, s.shaft, [x, (high + 1.2) / 2, bay + 0.1], [0.5, high - 1.2, 0.24]);
      b.part(BOX, s.trim, [x, high - 0.15, bay + 0.16], [0.76, 0.32, 0.42]);
    }
    const [bw, bh] = boardSize(lot.label);
    b.part(BOX, F.iron, [0, 4.05, bay + 1.15], [4.0, 0.1, 2.3]);
    b.part(BOX, F.glassHigh, [0, 3.98, bay + 1.15], [3.8, 0.05, 2.1]);
    b.part(BOX, F.iron, [0, MARQUEE.y, bay + 2.3], [bw + 0.3, bh + 0.2, 0.12]);
    for (const k of [-1, 1]) {
      b.part(BOX, F.ironwork, [k * 2, 3.82, bay + 1.15], [0.03, 0.4, 2.3]);
      b.part(BOX, F.iron, [k * 1.8, 4.8, bay + 1.2], [0.06, 1.4, 0.06], [0.9, 0, 0]);
      b.part(BALL_GLOW, F.lamp, [k * 2, 3.72, bay + 2.25], [0.3, 0.36, 0.3]);
    }
    cornice(b, s.trim, [0, high, bay], 4.8, 0.5, 0.35);
    pediment(b, [0, high + 0.5, front + 0.35], 5.6, 1.9, false, s);

    // Tall windows down both sides.
    for (const side of [-1, 1])
      b.within([side * (w / 2), 0, 0], (side * Math.PI) / 2, () => {
        for (const z of [-3.4, 0, 3.4]) {
          archedWindow(b, [z, 1, 0.08], 1.2, 1.8, { stone: s });
          archedWindow(b, [z, ground + 0.5, 0], 1.05, Math.min(2.4, tall), { stone: s, down: 4 });
        }
      });

    // A steep slate roof with dormers, and the clock belvedere with a gold lyre on top.
    b.part(ROOF, F.roof, [0, h + 2, 0], [w * 1.0, 3.6, d * 1.0]);
    for (const x of [-4.6, 4.6]) {
      b.part(BOX, s.trim, [x, h + 1.5, front - 1.5], [1.2, 1.7, 1.2]);
      archedWindow(b, [x, h + 1.05, front - 0.9], 0.6, 0.6, { stone: s, down: 2, sill: false });
      b.part(ROOF, F.roof, [x, h + 2.6, front - 1.5], [1.5, 0.6, 1.5]);
    }
    b.part(BOX, s.wall, [0, h + 4.4, 0], [2.6, 3.2, 2.6]);
    b.part(BOX, s.trim, [0, h + 6, 0], [3, 0.24, 3]);
    for (let k = 0; k < 4; k++)
      b.within([0, h + 4.7, 0], (k * Math.PI) / 2, () => {
        b.part(DISC, F.gold, [0, 0, 1.32], [1.9, 1.9, 0.06]);
        b.part(DISC, M.lamp, [0, 0, 1.36], [1.55, 1.55, 0.04]);
        for (let i = 0; i < 12; i++)
          b.part(
            BOX,
            F.bars,
            [Math.sin((i * Math.PI) / 6) * 0.64, Math.cos((i * Math.PI) / 6) * 0.64, 1.39],
            [0.05, i % 3 ? 0.1 : 0.18, 0.02],
            [0, 0, (-i * Math.PI) / 6],
          );
        b.part(BOX, F.bars, [0, 0.24, 1.4], [0.07, 0.55, 0.03]);
        b.part(BOX, F.bars, [0.18, 0, 1.4], [0.4, 0.07, 0.03]);
      });
    b.part(ROOF, F.roofDark, [0, h + 6.75, 0], [3.0, 1.3, 3.0]);
    lyre(b, [0, h + 7.35, 0], 1.3);

    [0.17, 0.34, 0.5].forEach((top, i) => {
      const z = bay + 1.75 - i * 0.6;
      b.part(BOX, s.trim, [0, top / 2, z], [6 - i * 0.4, top, 0.62]);
      b.part(BOX, F.carpet, [0, top / 2 + 0.02, z + 0.01], [1.7, top, 0.62]);
    });
    if (!onStreet) for (const k of [-1, 1]) topiary(b, [k * 4.4, 0.04, bay + 1.4], s, 1.6);
  });
}

/**
 * The bandstand (D40): forks the owner contributed to, played like guest music in a
 * Paris park. An eight-sided iron kiosk on a stone base in a railed garden, slim green
 * columns, a zinc roof that flares at the eaves, lamps under them and a gold finial. The
 * name hangs on an iron arch over the path in; a directory names each fork.
 */
function bandstand(b: Batch, lot: Lot, n: number) {
  const w = VENUE.w;
  const d = VENUE.d;
  const front = d / 2;
  const r = 4.6;
  b.within([lot.x, 0, lot.z], lot.rotY, () => {
    smallSquare(b, n, acrossCanal(lot.x, lot.z));
    directoryStand(b, lot);

    // The garden: lawn, beds of flowers in the corners, a gravel path, a low iron railing.
    b.part(BOX, M.leaf, [0, 0.05, 0], [w, 0.06, d]);
    b.part(BOX, M.sand, [0, 0.07, front - 1], [2.2, 0.04, 2.6]);
    for (const x of [-w / 2 + 1.4, w / 2 - 1.4])
      for (const z of [-front + 1.4, front - 1.4]) {
        b.part(BOX, STONE.trim, [x, 0.16, z], [2.1, 0.26, 2.1]);
        for (const [dx, dz] of [
          [-0.5, -0.45],
          [0.5, -0.5],
          [-0.45, 0.5],
          [0.5, 0.45],
        ] as const)
          flowerBox(b, [x + dx, 0.3, z + dz], 0.9);
        for (let k = 0; k < 5; k++)
          b.mark([x - 0.7 + rand(n, 20 + k) * 1.4, 0.6, z - 0.7 + rand(n, 30 + k) * 1.4]);
      }
    for (const [x, z, sw, sd] of [
      [0, -front, w, 0.06],
      [-w / 2, 0, 0.06, d],
      [w / 2, 0, 0.06, d],
      [-(w / 4 + 0.7), front, w / 2 - 1.4, 0.06],
      [w / 4 + 0.7, front, w / 2 - 1.4, 0.06],
    ] as const) {
      b.part(BOX, F.ironwork, [x, 0.55, z], [sw, 0.9, sd]);
      b.part(BOX, STONE.trim, [x, 0.08, z], [sw + 0.2, 0.16, sd + 0.2]);
    }
    // Stone gate piers with gold urns either side of the path.
    for (const x of [-1.5, 1.5]) {
      b.part(BOX, STONE.wall, [x, 0.7, front], [0.5, 1.4, 0.5]);
      b.part(BOX, STONE.trim, [x, 1.44, front], [0.66, 0.14, 0.66]);
      vase(b, [x, 1.5, front], 0.7);
    }

    // The arch over the path, carrying the name board at the height of a hall's marquee.
    const [bw, bh] = boardSize(lot.label);
    // The same place as a hall's board frame, just behind the lettering NameBoards draws.
    const z = front + 0.8 + 2.3;
    for (const x of [-(bw / 2 + 0.35), bw / 2 + 0.35]) {
      b.part(CYL, M.green, [x, (MARQUEE.y + 0.7) / 2, z], [0.18, MARQUEE.y + 0.7, 0.18]);
      b.part(CYL, M.green, [x, 0.15, z], [0.36, 0.3, 0.36]);
      b.part(BLOB, M.gold, [x, MARQUEE.y + 0.85, z], [0.16, 0.22, 0.16]);
      b.post([x, 0, z], 0.4, MARQUEE.y);
    }
    b.part(BOX, M.green, [0, MARQUEE.y + bh / 2 + 0.2, z], [bw + 0.8, 0.12, 0.12]);
    b.part(BOX, M.iron, [0, MARQUEE.y, z], [bw + 0.3, bh + 0.2, 0.12]);

    // The kiosk: a stone base with steps, columns, a railing between them, the roof.
    b.within([0, 0, -0.6], 0, () => {
      b.part(OCTA, STONE.base, [0, 0.7, 0], [2 * r + 0.8, 1.4, 2 * r + 0.8]);
      b.part(OCTA, STONE.trim, [0, 1.45, 0], [2 * r + 1.0, 0.12, 2 * r + 1.0]);
      for (let i = 0; i < 4; i++)
        b.part(BOX, STONE.trim, [0, 0.175 + i * 0.35, r + 1.5 - i * 0.35], [2.6, 0.35, 0.6]);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + Math.PI / 8;
        const cx = Math.sin(a) * r;
        const cz = Math.cos(a) * r;
        b.part(CYL, M.green, [cx, 3.3, cz], [0.18, 3.7, 0.18]);
        b.part(BOX, M.green, [cx, 5.0, cz], [0.4, 0.25, 0.4]);
        b.part(BLOB, M.lamp, [cx * 0.94, 4.55, cz * 0.94], [0.16, 0.2, 0.16]);
        // A railing on every side but the front, where the steps come up.
        const side = (k * Math.PI) / 4 + Math.PI / 4;
        if (k === 7) continue;
        b.within([Math.sin(side) * r * 0.924, 0, Math.cos(side) * r * 0.924], side, () => {
          b.part(BOX, M.green, [0, 2.45, 0], [3.4, 0.08, 0.08]);
          b.part(BOX, M.green, [0, 1.75, 0], [3.4, 0.06, 0.06]);
          b.part(BOX, F.ironwork, [0, 2.1, 0], [3.4, 0.66, 0.03]);
        });
      }
      // Music stands on the platform.
      for (const [x, zz] of [
        [-1.6, 0.6],
        [0, -1.2],
        [1.6, 0.6],
      ] as const) {
        b.part(BOX, M.iron, [x, 2.05, zz], [0.04, 1.1, 0.04]);
        b.part(BOX, M.iron, [x, 2.65, zz + 0.05], [0.5, 0.36, 0.03], [-0.4, 0, 0]);
      }
      b.part(OCTA, M.green, [0, 5.3, 0], [2 * r + 0.6, 0.5, 2 * r + 0.6]);
      b.part(OCTA, M.gold, [0, 5.03, 0], [2 * r + 0.62, 0.06, 2 * r + 0.62]);
      b.part(SKIRT, F.roof, [0, 6.1, 0], [2 * r + 2.2, 1.1, 2 * r + 2.2]);
      b.part(SPIRE, F.roofDark, [0, 7.8, 0], [2 * r * 0.66, 2.4, 2 * r * 0.66]);
      b.part(CYL, M.green, [0, 9.2, 0], [0.5, 0.5, 0.5]);
      lyre(b, [0, 9.45, 0], 1.3);
    });
  });
}

/**
 * A repo's concert hall, after the storyboards' "Repo Hall" and the opera house of the plaza
 * reference: a pavilion of cut stone on a rougher ground floor. Its middle bay stands
 * forward between fluted columns, with a lit, recessed doorway under an iron and glass
 * marquee that carries the repo's name at eye level, a tall arched window over it, and a
 * carved pediment with a treble clef in gold. Velvet banners, balconies with flowers and
 * concert posters either side, a red carpet down the steps, a balustrade along the roof.
 * Bigger repos stand taller, and some get a dome. A classified hall keeps its gates shut
 * and its glass frosted.
 */
function concertHall(b: Batch, lot: Lot, n: number) {
  const h = venueHeight(lot.storeys);
  const w = VENUE.w;
  const d = VENUE.d;
  const front = d / 2;
  const deep = 0.8;
  const bay = front + deep;
  const ground = 5.2;
  const hidden = lot.classified;
  // No two halls alike: stone, banners, pediment and columns each vary with the hall.
  const s = pick(STONES, rand(n, 1));
  const cloth = pick(CLOTHS, rand(n, 5));
  const round = rand(n, 6) < 0.55;
  const paired = rand(n, 7) < 0.6;
  const domed = lot.storeys >= 5 && rand(n, 2) < 0.7;
  const glass = hidden ? F.frost : F.glass;
  // On a bridge street the street itself is the forecourt.
  const onStreet = acrossCanal(lot.x, lot.z);

  b.within([lot.x, 0, lot.z], lot.rotY, () => {
    smallSquare(b, n, onStreet);

    // Plinth, body, ground floor, and the mouldings that divide them.
    b.part(BOX, s.trim, [0, 0.25, 0], [w + 0.5, 0.5, d + 0.5]);
    b.part(BOX, s.wall, [0, h / 2, 0], [w, h, d]);
    b.part(BOX, s.base, [0, (ground + 0.5) / 2, 0], [w + 0.2, ground - 0.5, d + 0.2]);
    b.part(BOX, s.trim, [0, ground + 0.1, 0], [w + 0.4, 0.3, d + 0.4]);
    b.part(BOX, s.trim, [0, h + 0.2, 0], [w + 1, 0.3, d + 1]);
    cornice(b, s.trim, [0, ground - 0.2, front + 0.1], w, 0.45, 0.32);
    cornice(b, s.trim, [0, h - 0.55, front], w, 0.9, 0.55);
    for (const side of [-1, 1]) {
      b.within([side * (w / 2), 0, 0], (side * Math.PI) / 2, () =>
        cornice(b, s.trim, [0, h - 0.55, 0], d, 0.9, 0.55),
      );
      // A pilaster up each corner, with a carved head.
      const x = side * (w / 2 - 0.27);
      b.part(BOX, s.trim, [x, (h + ground) / 2 - 0.2, front + 0.08], [0.5, h - ground - 0.6, 0.18]);
      b.part(BOX, s.trim, [x, h - 0.85, front + 0.12], [0.66, 0.3, 0.3]);
      b.part(BOX, s.trim, [x, ground + 0.4, front + 0.12], [0.66, 0.3, 0.3]);
    }

    // The middle bay: the doorway below, and over the marquee a tall window.
    const tall = Math.min(3.4, h - 7.3);
    const sill = ground + 0.7;
    pierced(b, s.base, [0, 0, front], 6.4, ground, deep, [{ x: 0, y: 0.5, w: 2.6, h: 2 }]);
    b.within([0, ground, 0], 0, () =>
      pierced(b, s.wall, [0, 0, front], 6.4, h - ground + 0.2, deep, [
        { x: 0, y: sill - ground, w: 2.2, h: tall },
      ]),
    );
    doorway(b, [0, 0.5, front + 0.12], 2.6, 2, deep - 0.12, s, hidden);
    archedWindow(b, [0, sill, bay], 2.2, tall, {
      stone: s,
      glass,
      across: 4,
      down: Math.max(2, Math.round(tall / 0.8)),
      recess: 0.55,
      flowers: !hidden,
    });
    // On a tall front there is room for a round window over it.
    const spare = h - 0.75 - (sill + tall + 1.1 + 0.3);
    if (spare > 1.2) medallion(b, [0, sill + tall + 1.4 + spare / 2, bay + 0.05], 0.62);

    // Giant columns either side, carrying the moulding under the pediment.
    for (const x of paired ? [-2.85, -2.1, 2.1, 2.85] : [-2.45, 2.45]) {
      b.part(BOX, s.trim, [x, 0.75, bay + 0.32], [0.8, 0.5, 0.8]);
      flutedColumn(b, [x, 1, bay + 0.32], h - 0.95, paired ? 0.26 : 0.32, s);
    }
    b.part(BOX, s.trim, [0, h + 0.2, bay + 0.2], [6.5, 0.32, 0.9]);
    cornice(b, s.trim, [0, h + 0.3, bay + 0.3], 6.4, 0.55, 0.4);
    pediment(b, [0, h + 0.8, front + 0.35], 7.2, round ? 2.6 : 2.2, round, s);

    // The marquee: an iron frame with amber glass, a fringe of ironwork and two globes. The
    // name's painted lettering is drawn by NameBoards.
    const [bw, bh] = boardSize(lot.label);
    b.part(BOX, F.iron, [0, 4.05, bay + 1.15], [4.4, 0.1, 2.3]);
    b.part(BOX, hidden ? F.frost : F.glassHigh, [0, 3.98, bay + 1.15], [4.2, 0.05, 2.1]);
    for (let x = -1.8; x <= 1.81; x += 0.6)
      b.part(BOX, F.iron, [x, 3.95, bay + 1.15], [0.05, 0.05, 2.2]);
    b.part(BOX, F.iron, [0, MARQUEE.y, bay + 2.3], [bw + 0.3, bh + 0.2, 0.12]);
    for (const k of [-1, 1]) {
      b.part(BOX, F.ironwork, [k * 2.2, 3.82, bay + 1.15], [0.03, 0.4, 2.3]);
      b.part(BOX, F.iron, [k * 2, 4.8, bay + 1.2], [0.06, 1.4, 0.06], [0.9, 0, 0]);
      b.part(BALL_GLOW, hidden ? F.frost : F.lamp, [k * 2.2, 3.72, bay + 2.25], [0.3, 0.36, 0.3]);
      b.part(BLOB, F.gold, [k * 2.2, 4.2, bay + 2.3], [0.13, 0.2, 0.13]);
    }

    // The wings. Below: an arched window and a concert poster. Above: a banner, and a
    // window with a balcony of ironwork and flowers.
    const room = h - ground - 1.5;
    for (const k of [-1, 1]) {
      archedWindow(b, [k * 5.55, 1.1, front + 0.1], 1.6, 1.9, { stone: s, glass, across: 3 });
      if (hidden) b.part(BOX, F.frost, [k * 3.9, 2.4, front + 0.13], [0.95, 1.5, 0.06]);
      else {
        poster(b, [k * 3.9, 2.4, front + 0.1], 1, 1.6, cloth === CLOTHS[0] ? "#345198" : "#84233b");
        const drop = Math.min(4.2, room + 0.3);
        clefBanner(
          b,
          [k * 4.12, ground + 0.75 + (room + drop) / 2, front + 0.06],
          1.15,
          drop,
          cloth,
        );
      }
      const high = Math.min(2.4, room - 1.35);
      archedWindow(b, [k * 5.6, ground + 0.75, front], 1.2, high, {
        stone: s,
        glass,
        sill: false,
        down: Math.max(2, Math.round(high / 0.7)),
      });
      b.part(BOX, s.trim, [k * 5.6, ground + 0.58, front + 0.42], [1.9, 0.16, 0.8]);
      b.part(BOX, F.ironwork, [k * 5.6, ground + 0.98, front + 0.8], [1.86, 0.66, 0.03]);
      for (const e of [-1, 1])
        b.part(
          BOX,
          F.ironwork,
          [k * 5.6 + e * 0.93, ground + 0.98, front + 0.42],
          [0.03, 0.66, 0.76],
        );
      if (!hidden) flowerBox(b, [k * 5.6, ground + 0.86, front + 0.98], 1.7);
    }

    // Tall windows down both sides.
    for (const side of [-1, 1])
      b.within([side * (w / 2), 0, 0], (side * Math.PI) / 2, () => {
        for (const z of [-3.6, 0, 3.6]) {
          archedWindow(b, [z, 1.1, 0.1], 1.6, 1.9, { stone: s, glass, across: 3 });
          archedWindow(b, [z, ground + 0.75, 0], 1.2, Math.min(2.4, room - 1.35), {
            stone: s,
            glass,
          });
        }
      });

    // Along the roof: a balustrade with gold vases at its ends, a mansard of slate with
    // round-headed dormers, and a crest of ironwork.
    for (const k of [-1, 1]) {
      balustrade(b, s.trim, [k * 5.1, h + 0.35, front + 0.25], 3.6);
      vase(b, [k * (w / 2 + 0.05), h + 1.25, front + 0.25], 0.95);
      b.within([k * (w / 2 + 0.25), h + 0.35, 0], (k * Math.PI) / 2, () =>
        balustrade(b, s.trim, [0, 0, 0], d),
      );
      b.within([k * 4.7, h + 0.7, front - 0.9], 0, () => {
        b.part(BOX, s.trim, [0, 0.8, -0.5], [1.3, 1.6, 1.2]);
        archedWindow(b, [0, 0.35, 0.1], 0.7, 0.75, { stone: s, glass, down: 2, sill: false });
        b.part(DISC, F.roof, [0, 1.55, -0.5], [1.4, 0.7, 1.3]);
      });
    }
    b.part(ROOF, F.roof, [0, h + 1.85, 0], [w * 0.98, 3, d * 0.98]);
    const [rw, rd] = [w * 0.69, d * 0.69];
    b.part(BOX, F.iron, [0, h + 3.38, 0], [rw + 0.1, 0.08, rd + 0.1]);
    for (const k of [-1, 1]) {
      b.part(BOX, F.ironwork, [0, h + 3.7, (k * rd) / 2], [rw, 0.6, 0.03]);
      b.part(BOX, F.ironwork, [(k * rw) / 2, h + 3.7, 0], [0.03, 0.6, rd]);
    }
    if (domed) dome(b, [0, h + 3.2, -0.6], 2.7, s, glass);

    // Steps up to the doors, with a red carpet edged in gold that runs out to the square,
    // and a clipped tree in an urn on either side.
    [0.17, 0.34, 0.5].forEach((top, i) => {
      const z = bay + 1.75 - i * 0.6;
      b.part(BOX, s.trim, [0, top / 2, z], [7.8 - i * 0.4, top, 0.62]);
      if (hidden) return;
      b.part(BOX, F.carpetEdge, [0, top / 2 + 0.012, z + 0.006], [2, top, 0.62]);
      b.part(BOX, F.carpet, [0, top / 2 + 0.024, z + 0.012], [1.8, top, 0.62]);
    });
    if (!hidden) {
      const out = onStreet ? 0.8 : 3.4;
      b.part(BOX, F.carpetEdge, [0, 0.05, bay + 2.06 + out / 2], [2, 0.03, out]);
      b.part(BOX, F.carpet, [0, 0.055, bay + 2.06 + out / 2 - 0.05], [1.8, 0.035, out]);
      if (!onStreet) for (const k of [-1, 1]) topiary(b, [k * 4.6, 0.04, bay + 1.5], s, 1.7);
    }

    weather(b, lot.weather, h + (domed ? 11 : 7));
  });
}

/** The stone of the public works: bridges, the bandstand, the Conservatoire. */
const STONE = STONES[0] as Stone;

/** One of a list, by a number from 0 to 1. */
const pick = <T,>(list: readonly [T, ...T[]] | readonly T[], r: number): T =>
  list[Math.floor(r * list.length)] as T;

function hall(b: Batch) {
  // The concert hall at the end of the boulevard, facing the square, and the brightest
  // thing in the scene. Inspired by Paris opera houses, not a replica.
  const [hx, hz] = onBoulevard(HALL_DISTANCE, 0);
  const s = STONE;
  b.within([hx, 0, hz], Math.atan2(-hx, -hz), () => {
    // Wings: a stone arcade below, tall windows above, a cornice with statues, a mansard.
    b.part(BOX, s.wall, [0, 11, 0], [52, 22, 22]);
    b.part(BOX, s.base, [0, 3.75, 0], [52.4, 7.5, 22.4]);
    b.part(BOX, s.trim, [0, 7.6, 0], [53, 0.5, 23]);
    b.part(BOX, s.trim, [0, 22.4, 0], [53, 0.8, 23]);
    b.part(ROOF, F.roof, [0, 25.3, 0], [52.6, 5, 22.6]);
    for (const k of [-1, 1]) {
      cornice(b, s.trim, [k * 19, 20.9, 11], 14, 1.3, 0.9);
      balustrade(b, s.trim, [k * 19, 22.8, 11.1], 14);
      for (const x of [17.5, 21, 24.5]) {
        archedWindow(b, [k * x, 1.2, 11.2], 2, 3.6, { stone: s, across: 2, down: 3 });
        archedWindow(b, [k * x, 9, 11], 2, 6, { stone: s, across: 2, down: 5, flowers: true });
        b.part(BOX, F.ironwork, [k * x, 9.3, 11.8], [2.8, 0.9, 0.04]);
        b.part(BOX, s.trim, [k * x, 8.75, 11.4], [3, 0.24, 0.9]);
        medallion(b, [k * x, 18.7, 11.05], 0.85);
      }
      for (const x of [15.75, 19.25, 22.75, 25.6]) {
        b.part(BOX, s.trim, [k * x, 14.4, 11.1], [0.7, 13, 0.3]);
        b.part(BOX, s.trim, [k * x, 23.5, 10.9], [1, 1.6, 1]);
        vase(b, [k * x, 24.3, 10.9], 1.9);
      }
      // Treble-clef banners on the wings, either side of the pavilion.
      clefBanner(b, [k * 14, 19.8, 11.3], 2.3, 9.6);
    }

    // The central pavilion: five lit entrances, three tall arched windows between paired
    // columns, and a round pediment with a clef on it.
    b.part(BOX, s.wall, [0, 14, 9], [24, 28, 8]);
    b.part(BOX, s.base, [0, 4, 9], [24.3, 7.5, 8.3]);
    b.part(BOX, s.trim, [0, 7.8, 9], [25, 0.5, 9.4]);
    b.part(BOX, s.trim, [0, 28.4, 9], [25, 0.8, 8.6]);
    for (const x of [-8, -4, 0, 4, 8])
      archedWindow(b, [x, 2, 13.2], 2.4, 3.3, {
        stone: s,
        glass: F.foyer,
        across: 2,
        down: 3,
        sill: false,
      });
    for (const x of [-6, 0, 6]) {
      archedWindow(b, [x, 9, 13], 3.4, 9, { stone: s, across: 4, down: 7, flowers: true });
      b.part(BOX, F.ironwork, [x, 9.2, 14], [4, 1, 0.04]);
    }
    for (const x of [-10.2, -9, -3.6, -2.4, 2.4, 3.6, 9, 10.2]) {
      b.part(BOX, s.trim, [x, 8.35, 13.7], [1.15, 0.7, 1.15]);
      flutedColumn(b, [x, 8.7, 13.7], 13.6, 0.5, s);
    }
    b.part(BOX, s.trim, [0, 22.8, 13.3], [24, 1, 1.6]);
    cornice(b, s.trim, [0, 23.3, 13.7], 24, 1.3, 0.8);
    pediment(b, [0, 24.6, 12.9], 14, 5.4, true, s);
    for (const k of [-1, 1]) {
      balustrade(b, s.trim, [k * 9.7, 24.6, 13.8], 4.6);
      vase(b, [k * 11.6, 25.5, 13.8], 2.4);
    }

    // A drum with a ring of windows, the ribbed dome, and a gilded lantern.
    b.part(CYL, s.wall, [0, 30.5, 0], [22, 6, 22]);
    for (let deg = -60; deg <= 60; deg += 20)
      b.within([0, 0, 0], (deg * Math.PI) / 180, () =>
        archedWindow(b, [0, 29, 11.02], 1.6, 2.2, { stone: s, down: 4 }),
      );
    b.part(DOME, F.roof, [0, 33.5, 0], [11, 11, 11]);
    for (let i = 0; i < 8; i++)
      b.within([0, 33.5, 0], ((i + 0.5) / 8) * Math.PI * 2, () => {
        // Three straight pieces follow the curve; each is tilted to lie along it.
        for (const deg of [12.5, 38, 64]) {
          const t = (deg * Math.PI) / 180;
          b.part(
            BOX,
            F.gold,
            [0, 11.1 * Math.sin(t), 11.1 * Math.cos(t)],
            [0.5, 5.2, 0.35],
            [-t, 0, 0],
          );
        }
      });
    b.part(CYL, s.wall, [0, 45.5, 0], [3, 3, 3]);
    b.part(DOME, M.gold, [0, 47, 0], [1.6, 1.8, 1.6]);
    b.part(CYL, M.gold, [0, 49.5, 0], [0.4, 2.6, 0.4]);
    b.part(CYL, s.trim, [0, 33.6, 0], [23.2, 0.7, 23.2]);

    // Wide steps with the red carpet up the middle, and two lamps.
    for (let i = 0; i < 4; i++) {
      const depth = 1.6 * (4 - i);
      b.part(BOX, s.trim, [0, 0.25 + i * 0.5, 13 + depth / 2], [32 - i * 3, 0.5, depth]);
      b.part(BOX, F.carpetEdge, [0, 0.27 + i * 0.5, 13.01 + depth / 2], [3.7, 0.5, depth]);
      b.part(BOX, F.carpet, [0, 0.29 + i * 0.5, 13.03 + depth / 2], [3.3, 0.5, depth]);
    }
    b.part(BOX, F.carpet, [0, 0.05, 21], [3.4, 0.02, 3.2]);
    lamp(b, [-16, 0, 18]);
    lamp(b, [16, 0, 18]);
  });
}

/** The boulevard's heading as a turn: a part's local +z runs along it. */
const ALONG = Math.atan2(BOULEVARD_DIR[0], BOULEVARD_DIR[1]);

function boulevard(b: Batch) {
  const from = SQUARE_RADIUS - 2;
  const length = BOULEVARD_END - from;
  const [cx, cz] = onBoulevard(from + length / 2, 0);
  b.part(
    BOX,
    M.paving,
    [cx, 0.02, cz],
    [BOULEVARD_HALF_WIDTH * 2 + 6, 0.04, length],
    [0, ALONG, 0],
  );
  road(b, onBoulevard(RING_ROAD[1] - 0.5, 0), onBoulevard(BOULEVARD_END - 1, 0), 8);
  for (let i = 0, along = SQUARE_RADIUS + 9; along < BOULEVARD_END - 3; i++, along += 7) {
    for (const side of [-1, 1]) {
      const [x, z] = onBoulevard(along, side * (BOULEVARD_HALF_WIDTH + (i % 2 ? 1.6 : 0.2)));
      // Blossom trees line the boulevard, as in the references.
      if (i % 2 === 0) lamp(b, [x, 0, z]);
      else tree(b, [x, 0, z], 1, true);
    }
  }
  for (const side of [-1, 1]) {
    // People on both pavements; the cars are in lanes.ts.
    for (let k = 0; k < 3; k++)
      b.walkers.push(
        walk(
          onBoulevard(RING_ROAD[1] + 2, side * 6.2),
          onBoulevard(BOULEVARD_END - 2, side * 6.2),
          side * 10 + k,
        ),
      );
  }
}

/** A person on a route, walking at about a metre a second, from a seed. */
function walk(from: XZ, to: XZ, seed: number): Route {
  return {
    from,
    to,
    speed: 0.9 + rand(seed, 30) * 0.5,
    start: rand(seed, 31) * 2,
    colour: Math.floor(rand(seed, 32) * 64),
  };
}

/** A straight piece between two points on the ground, `width` wide, turned to run along them. */
function strip(
  b: Batch,
  mat: Material,
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number],
  width: number,
  y: number,
  height: number,
) {
  const length = Math.hypot(bx - ax, bz - az);
  b.part(
    BOX,
    mat,
    [(ax + bx) / 2, y, (az + bz) / 2],
    [width, height, length],
    [0, Math.atan2(bx - ax, bz - az), 0],
  );
}

/**
 * A lamp's reflection on the water: three dashes running from the far quay toward the
 * camera, so they read as one broken vertical streak on screen.
 */
function reflection(b: Batch, [x, z]: readonly [number, number]) {
  const dx = CAMERA.position[0] - x;
  const dz = CAMERA.position[2] - z;
  const d = Math.hypot(dx, dz);
  const heading = Math.atan2(dx, dz);
  [
    [1.2, 1.6],
    [3.4, 1.2],
    [5.2, 0.8],
  ].forEach(([at, length], i) =>
    b.part(
      BOX,
      M.reflection,
      [x + (dx / d) * (at ?? 0), 0.08, z + (dz / d) * (at ?? 0)],
      [0.8 - i * 0.2, 0.02, length ?? 1],
      [0, heading, 0],
    ),
  );
}

function canal(b: Batch) {
  for (let i = 0; i + 1 < CANAL.length; i++) {
    const a = CANAL[i] as [number, number];
    const c = CANAL[i + 1] as [number, number];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    // Unit normal to the segment, for the two quay walls and the row of trees.
    const nx = (c[1] - a[1]) / len;
    const nz = -(c[0] - a[0]) / len;
    strip(b, M.water, a, c, CANAL_HALF_WIDTH * 2, 0.03, 0.06);
    for (const side of [-1, 1]) {
      const off = side * (CANAL_HALF_WIDTH + 0.3);
      const shift = (p: [number, number]) => [p[0] + nx * off, p[1] + nz * off] as const;
      strip(b, STONE.base, shift(a), shift(c), 0.6, 0.36, 0.72);
      strip(b, STONE.trim, shift(a), shift(c), 0.76, 0.76, 0.1);
      // An iron railing along the top of each quay wall.
      strip(b, F.ironwork, shift(a), shift(c), 0.04, 1.02, 0.42);
    }
    // Water fills the joint between two pieces, so a bend shows no gap.
    if (i > 0)
      b.part(CYL, M.water, [a[0], 0.03, a[1]], [CANAL_HALF_WIDTH * 2, 0.06, CANAL_HALF_WIDTH * 2]);
    quays(b, i);
  }
  for (const br of BRIDGES) {
    const [x, z] = canalPoint(br.segment, br.t);
    const a = CANAL[br.segment] as [number, number];
    const c = CANAL[br.segment + 1] as [number, number];
    // The deck runs across the water, so it turns a quarter from the canal's heading.
    b.within([x, 0, z], Math.atan2(c[0] - a[0], c[1] - a[1]) + Math.PI / 2, () => {
      // A stone arch: the deck over the water, ramps down to both quays, piers on the
      // banks, a dark opening above the water, and a balustrade with a lamp at each end.
      const span = CANAL_HALF_WIDTH * 2 + 3;
      b.part(BOX, STONE.base, [0, 2, 0], [7, 0.7, span]);
      b.part(BOX, M.paving, [0, 2.4, 0], [6.6, 0.15, span + 0.2]);
      for (const end of [-1, 1]) {
        b.part(BOX, M.paving, [0, 1.1, end * (span / 2 + 2)], [7, 0.5, 4.6], [end * 0.42, 0, 0]);
        b.part(BOX, STONE.base, [0, 0.9, end * (CANAL_HALF_WIDTH + 0.6)], [7.2, 1.8, 1.6]);
        for (const x of [-3.3, 3.3]) lamp(b, [x, 2.35, end * (span / 2 - 0.4)]);
      }
      b.part(ARCH, M.arch, [0, -1.8, 0], [3.9, 7.1, 3.9], [0, Math.PI / 2, Math.PI / 2]);
      for (const x of [-3.3, 3.3]) {
        b.part(BOX, STONE.trim, [x, 2.45, 0], [0.5, 0.24, span]);
        b.within([x, 2.52, 0], Math.PI / 2, () => balustrade(b, STONE.trim, [0, 0, 0], span));
      }
    });
  }
  // A paved path from the first bridge to the square, and on toward the camera.
  const [bx, bz] = canalPoint(BRIDGES[0]?.segment ?? 1, BRIDGES[0]?.t ?? 0.5);
  const d = Math.hypot(bx, bz);
  const ux = bx / d;
  const uz = bz / d;
  strip(
    b,
    M.paving,
    [ux * (SQUARE_RADIUS - 1), uz * (SQUARE_RADIUS - 1)],
    [ux * (d - 6), uz * (d - 6)],
    5,
    0.02,
    0.04,
  );
  boat(b, besideCanal(2, 11, -2.3), canalFrame(2).along);
}

/**
 * Both banks of canal segment `i`. On the square's side, trees and lamps. On the near side,
 * where the walk begins (D38): a promenade by the railing with lamps, benches facing the
 * water and booksellers' boxes on the wall; a row of tall trees; the quay road with its
 * traffic; and the pavement in front of the cafes. A street leaves the quay at each bridge,
 * over a zebra crossing.
 */
function quays(b: Batch, i: number) {
  const { along, near, length } = canalFrame(i);
  const at = (s: number, out: number): XZ => besideCanal(i, s, out);
  const clearOfBridge = (s: number, gap: number) =>
    !BRIDGES.some((br) => br.segment === i && Math.abs(br.t * length - s) < gap);
  const facingWater = Math.atan2(-near[0], -near[1]);
  const [pf, pt] = QUAY.promenade;

  // The square's side.
  for (let s = 4; s < length - 2; s += 12) {
    if (!clearOfBridge(s, 7)) continue;
    const [lx, lz] = at(s, -7.5);
    lamp(b, [lx, 0, lz]);
    reflection(b, at(s, -2.6));
    const [tx, tz] = at(s + 6, -7.8);
    if (clearOfBridge(s + 6, 7)) tree(b, [tx, 0, tz], 0.95);
  }
  strip(b, M.paving, at(-3, -(pf + pt) / 2), at(length + 3, -(pf + pt) / 2), pt - pf, 0.02, 0.04);

  // The near side: the promenade, the road, the pavement.
  strip(b, M.paving, at(-3, (pf + pt) / 2), at(length + 3, (pf + pt) / 2), pt - pf, 0.02, 0.04);
  const [rf, rt] = QUAY.road;
  road(b, at(-3, (rf + rt) / 2), at(length + 3, (rf + rt) / 2), rt - rf);
  strip(
    b,
    M.paving,
    at(-3, (rt + QUAY.front) / 2),
    at(length + 3, (rt + QUAY.front) / 2),
    QUAY.front - rt,
    0.02,
    0.04,
  );
  for (let s = 3; s < length - 1; s += 12) {
    if (clearOfBridge(s, 6)) {
      const [lx, lz] = at(s, pf + 0.9);
      lamp(b, [lx, 0, lz]);
      reflection(b, at(s, 2.6));
    }
    if (clearOfBridge(s + 4, 6)) {
      const [x, z] = at(s + 4, pf + 1.6);
      bench(b, [x, 0, z], facingWater);
    }
    if (clearOfBridge(s + 8, 6) && (i + Math.round(s)) % 3 !== 0) {
      const [x, z] = at(s + 8, CANAL_HALF_WIDTH + 0.3);
      bookstall(b, [x, 0.8, z], facingWater + Math.PI);
    }
    if (clearOfBridge(s + 6, 7)) {
      const [x, z] = at(s + 6, pt - 0.6);
      tree(b, [x, 0, z], 1, (i + Math.round(s / 12)) % 2 === 0);
    }
  }
  if (i % 2 === 1) {
    const [x, z] = at(length * 0.75, rt + 1);
    column(b, [x, 0, z]);
  }

  // Streets away from the quay at the bridges, over zebra crossings.
  for (const br of BRIDGES.filter((br) => br.segment === i)) {
    const s = br.t * length;
    zebra(b, at(s, (rf + rt) / 2), along, rt - rf);
    road(b, at(s, rt + 0.2), at(s, QUAY.front + 60), 6);
    const [kx, kz] = at(s + 6.5, rt + 2);
    kiosk(b, [kx, 0, kz], facingWater);
  }

  // People strolling both banks and the pavement; the cars on the quay road are in lanes.ts.
  // Promenade lanes by the railing and under the trees, leaving the middle, where the
  // visitor stands, clear.
  [1.1, 2, 4.8].forEach((lane, k) =>
    // On the segment with the Metro entrance, the lane under the trees starts past it.
    b.walkers.push(
      walk(at(i === 1 && k === 2 ? 7 : 1, pf + lane), at(length - 1, pf + lane), i * 20 + k),
    ),
  );
  for (let k = 0; k < 2; k++) {
    b.walkers.push(walk(at(1, rt + 1.3 + k), at(length - 1, rt + 1.3 + k), i * 20 + 5 + k));
    b.walkers.push(walk(at(1, -(pf + 2 + k)), at(length - 1, -(pf + 2 + k)), i * 20 + 8 + k));
  }
  // Street furniture: drains in both gutters, manholes in the lanes, a bin by each bench,
  // bollards guarding the crossings; bike parking and a Metro entrance near the start.
  for (let s0 = 6; s0 < length - 2; s0 += 14) {
    if (!clearOfBridge(s0, 5)) continue;
    const [ax, az] = at(s0, rf + 0.35);
    drain(b, [ax, 0.17, az], facingWater);
    const [cx, cz] = at(s0 + 3, rt - 0.35);
    drain(b, [cx, 0.17, cz], facingWater);
  }
  for (let s0 = 12; s0 < length - 2; s0 += 23) {
    const [mx, mz] = at(s0, (rf + rt) / 2 + (s0 % 2 ? 1.8 : -1.8));
    manhole(b, [mx, 0.17, mz]);
  }
  for (let s0 = 3; s0 < length - 1; s0 += 12)
    if (clearOfBridge(s0 + 4, 6)) {
      const [x, z] = at(s0 + 5.4, pf + 1.1);
      bin(b, [x, 0, z]);
    }
  for (const br of BRIDGES.filter((br) => br.segment === i))
    for (const d of [-3.6, -2.4, 2.4, 3.6]) {
      const [x, z] = at(br.t * length + d, rt + 0.35);
      bollard(b, [x, 0.16, z]);
    }
  if (i === 0 && length > 16) {
    const [x, z] = at(13, pt - 0.9);
    bikeStand(b, [x, 0, z], facingWater + Math.PI / 2, i);
  }
  if (i === 1) {
    const [x, z] = at(4, pt - 1.4);
    metroEntrance(b, [x, 0, z], Math.atan2(-along[0], -along[1]));
  }
  // A couple hand in hand under the trees, and a cyclist by the kerb.
  {
    const lane = pf + 3.4;
    const start = rand(i, 40) * 2;
    for (const [who, side, hand] of [
      ["partner-him", -0.28, "L"],
      ["partner-her", 0.28, "R"],
    ] as const)
      b.strolls.push({
        who,
        from: at(2, lane),
        to: at(length - 2, lane),
        speed: 0.95,
        start,
        side,
        hand,
      });
    b.strolls.push({
      who: "cyclist",
      from: at(-3, rt - 0.55),
      to: at(length + 3, rt - 0.55),
      speed: 3.6,
      start: rand(i, 41) * 2,
    });
  }
  // Street life on the promenade: someone on a bench, the accordionist, two people talking,
  // and someone waiting to cross at each zebra.
  if (i <= 3) {
    const sits = [7, 31].filter((s0) => s0 < length - 1 && clearOfBridge(s0, 6));
    for (const s0 of sits) {
      const [x, z] = at(s0, pf + 1.6);
      b.person("bench-sitter", [x - near[0] * 0.05, 0.08, z - near[1] * 0.05], facingWater, i + s0);
    }
    const play = 19;
    if (play < length - 1 && clearOfBridge(play, 7)) {
      const [x, z] = at(play, pf + 5.6);
      b.person("accordionist", [x, 0, z], facingWater + Math.PI, i);
      // The open case for coins at the musician's feet.
      const [cx, cz] = at(play + 0.6, pf + 4.9);
      b.part(BOX, M.awning, [cx, 0.08, cz], [0.7, 0.12, 0.35], [0, facingWater, 0]);
      b.part(BOX, hex("#ffe08a"), [cx, 0.15, cz], [0.5, 0.02, 0.2], [0, facingWater, 0]);
    }
    const chat = 25;
    if (chat < length - 1 && clearOfBridge(chat, 7)) {
      const [x, z] = at(chat, rt + 2.4);
      b.person(
        "talker",
        [x - along[0] * 0.45, 0, z - along[1] * 0.45],
        Math.atan2(along[0], along[1]),
        3,
      );
      b.person(
        "listener",
        [x + along[0] * 0.45, 0, z + along[1] * 0.45],
        Math.atan2(-along[0], -along[1]),
        1,
      );
    }
  }
  for (const br of BRIDGES.filter((br) => br.segment === i)) {
    const [x, z] = at(br.t * length + 2.2, rt + 0.7);
    b.person("waiting", [x, 0, z], facingWater, 2);
  }
}

/** A barge moored by the far quay, lit for the evening, lying along the water. */
function boat(b: Batch, [x, z]: XZ, along: XZ) {
  b.within([x, 0, z], Math.atan2(along[0], along[1]), () => {
    b.part(BOX, M.hull, [0, 0.45, 0], [3, 1, 15]);
    b.part(BOX, M.awning, [0, 0.98, 0], [3.05, 0.12, 15.05]);
    b.part(BOX, M.cream, [0, 1.75, 1], [2.4, 1.4, 8]);
    b.part(BOX, M.slate, [0, 2.5, 1], [2.7, 0.15, 8.4]);
    for (const zz of [-2, 0, 2, 4])
      for (const side of [-1, 1]) b.part(BOX, M.window, [side * 1.22, 1.8, zz], [0.06, 0.6, 0.9]);
    b.part(BOX, M.cream, [0, 1.9, -5], [2, 1.8, 2]);
    b.part(BOX, M.window, [0, 2.2, -3.98], [1.4, 0.6, 0.06]);
    for (const zz of [5.5, 6.4]) b.part(CLUMP, M.blossomTree, [0.6, 1.35, zz], [0.45, 0.4, 0.45]);
  });
}

/**
 * An iron tower on the far skyline, in the spirit of the owner's sunset reference but an
 * invented one (PLAN 8: no real landmarks): three braced stages, the lowest on four legs
 * with an arch under each face, two lamplit galleries, and a glass lantern under a small
 * onion dome with a gold orb and a needle on top.
 */
function tower(b: Batch, at: V3) {
  b.within(at, 0, () => {
    b.part(TAPER, M.towerBase, [0, 18, 0], [58, 36, 58]);
    b.part(BOX, M.tower, [0, 37, 0], [33, 2.6, 33]);
    b.part(TAPER, M.tower, [0, 59, 0], [30, 42, 30]);
    b.part(BOX, M.tower, [0, 81, 0], [17, 2.2, 17]);
    b.part(TAPER, M.tower, [0, 99, 0], [15, 34, 15]);
    // Lamps along both galleries.
    for (const [y, w] of [
      [38.6, 15.5],
      [82.3, 7.8],
    ] as const)
      for (let i = -3; i <= 3; i++)
        for (const [x, z] of [
          [i * (w / 3.5), w],
          [i * (w / 3.5), -w],
          [w, i * (w / 3.5)],
          [-w, i * (w / 3.5)],
        ] as const)
          b.part(BOX, M.lamp, [x, y, z], [0.9, 0.9, 0.9]);
    // The lantern, its dome, the orb and the needle.
    b.part(OCTA, M.lamp, [0, 118.5, 0], [4.4, 4, 4.4]);
    b.part(OCTA, M.tower, [0, 116.2, 0], [5.6, 0.8, 5.6]);
    b.part(DOME, M.tower, [0, 120.4, 0], [2.6, 3.4, 2.6]);
    b.part(BALL_GLOW, M.lamp, [0, 124.2, 0], [1.6, 1.6, 1.6]);
    b.part(SPIRE, M.tower, [0, 129, 0], [0.9, 8, 0.9]);
  });
}

function skyline(b: Batch) {
  // Invented silhouettes only (PLAN 8: real landmarks are an open decision), in three
  // layers on far arcs behind everything the camera sees: near rooftops, a middle band of
  // domes and spires, and a low hazy band that the fog fades into the sky.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layers = [
    {
      radius: 175,
      step: 3.2,
      height: 12,
      rise: 20,
      dome: 0.12,
      spire: 0,
      mats: [M.farDark, M.far],
    },
    { radius: 212, step: 2.4, height: 4, rise: 8, dome: 0.2, spire: 0.15, mats: [M.far, M.haze] },
    { radius: 240, step: 2, height: 2, rise: 5, dome: 0.1, spire: 0.05, mats: [M.haze] },
  ];
  for (const layer of layers) {
    for (let deg = -175, i = 0; deg <= 15; deg += layer.step, i++) {
      const a = (deg * Math.PI) / 180;
      const r = layer.radius + rand() * 25;
      const x = r * Math.cos(a);
      const z = r * Math.sin(a);
      const h = layer.height + rand() * layer.rise;
      const mat = layer.mats[i % 3 === 0 ? 0 : layer.mats.length - 1] ?? M.haze;
      b.part(BOX, mat, [x, h / 2, z], [9 + rand() * 4, h, 8], [0, Math.atan2(-x, -z), 0]);
      const roll = rand();
      if (roll < layer.dome) b.part(DOME, mat, [x, h, z], [4, 5, 4]);
      else if (roll < layer.dome + layer.spire) b.part(CYL, mat, [x, h + 5, z], [0.8, 10, 0.8]);
    }
  }
}

/** A finger post's green iron pole and gold finial; its boards are drawn by FingerBoards. */
function fingerPost(b: Batch, post: FingerPost) {
  b.within([post.x, 0, post.z], 0, () => {
    b.post([0, 0, 0], 0.5, 3.6);
    b.part(CYL, M.green, [0, 0.15, 0], [0.42, 0.3, 0.42]);
    b.part(CYL, M.green, [0, 1.75, 0], [0.16, 3.5, 0.16]);
    b.part(CYL, M.green, [0, 3.45, 0], [0.26, 0.1, 0.26]);
    b.part(BLOB, M.gold, [0, 3.62, 0], [0.2, 0.3, 0.2]);
  });
}

/** The height of a finger post's top board; the others hang below it. */
const FINGER_TOP = 3.05;
const FINGER_STEP = 0.6;
/** Metres per lettering pixel on a finger board, and the longest a board may be. */
const FINGER_PIXEL = 0.034;
const FINGER_MAX = 2.4;

/**
 * Every finger board in the city as one mesh: an enamel plaque, navy with cream capitals
 * like a Paris street sign, pointing at its hall with a notched tip, readable from both
 * sides. The names come from one atlas texture, so all boards draw at once.
 */
function FingerBoards({ lots }: { lots: readonly Lot[] }) {
  const { geometry, map } = useMemo(() => {
    // The atlas: each hall's name board, one under another, top row first.
    const arts = lots.map((l) => nameBoard(l.label, l.classified ? "skylight" : "lamp", "water"));
    const width = Math.max(...arts.map((a) => a.width));
    const height = arts.reduce((n, a) => n + a.height, 0);
    const data = new Uint8Array(width * height * 4);
    const rowOf = new Map<string, { y: number; w: number; h: number }>();
    let y = 0;
    arts.forEach((art, i) => {
      for (let r = 0; r < art.height; r++)
        data.set(
          art.data.subarray(r * art.width * 4, (r + 1) * art.width * 4),
          // Textures count rows from the bottom.
          (height - 1 - (y + r)) * width * 4,
        );
      rowOf.set(lots[i]?.key ?? "", { y, w: art.width, h: art.height });
      y += art.height;
    });
    const tex = new DataTexture(data, width, height, RGBAFormat);
    tex.magFilter = NearestFilter;
    tex.minFilter = NearestFilter;
    tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;

    const pos: number[] = [];
    const uv: number[] = [];
    const vert = (x: number, yy: number, z: number, u: number, v: number) => {
      pos.push(x, yy, z);
      uv.push(u, v);
    };
    for (const post of fingerPosts(lots))
      post.boards.forEach((board, k) => {
        const row = rowOf.get(board.lot.key);
        if (!row) return;
        const px = Math.min(FINGER_PIXEL, FINGER_MAX / row.w);
        const len = row.w * px;
        const tall = row.h * px;
        const [dx, dz] = board.dir;
        // The face whose reader sees the board run left to right along its direction.
        const [nx, nz] = [-dz, dx];
        const mid = FINGER_TOP - k * FINGER_STEP;
        const [y0, y1] = [mid - tall / 2, mid + tall / 2];
        const at = (s: number, side: number): [number, number] => [
          post.x + dx * s + nx * 0.02 * side,
          post.z + dz * s + nz * 0.02 * side,
        ];
        const s0 = 0.1;
        const s1 = s0 + len;
        const u1 = row.w / width;
        const vTop = 1 - row.y / height;
        const vBottom = 1 - (row.y + row.h) / height;
        // A pixel of the plaque's ground, for the tip.
        const tipU = 2.5 / width;
        const tipV = 1 - (row.y + row.h / 2) / height;
        for (const side of [1, -1]) {
          const [a, b] = side > 0 ? [s0, s1] : [s1, s0];
          const [ax, az] = at(a, side);
          const [bx, bz] = at(b, side);
          vert(ax, y0, az, 0, vBottom);
          vert(bx, y0, bz, u1, vBottom);
          vert(bx, y1, bz, u1, vTop);
          vert(ax, y0, az, 0, vBottom);
          vert(bx, y1, bz, u1, vTop);
          vert(ax, y1, az, 0, vTop);
          // The pointed tip beyond the far end, its corners in the reader's turning order.
          const [ex, ez] = at(s1, side);
          const [tx, tz] = at(s1 + tall * 0.6, side);
          const tip: [number, number, number][] = [
            [ex, y0, ez],
            [tx, mid, tz],
            [ex, y1, ez],
          ];
          for (const [x, yy, z] of side > 0 ? tip : tip.reverse()) vert(x, yy, z, tipU, tipV);
        }
      });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    return { geometry: geo, map: tex };
  }, [lots]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial map={map} blending={NoBlending} opacity={0.15} />
    </mesh>
  );
}

// ------------------------------------------------------------------ street life
//
// The city's life, placed systematically rather than round one view (checklist section 9):
// every background block gets a ground-floor use and its lane a scene, every lane its
// walkers, every hall's forecourt its visitors, and the square, the boulevard and the
// bridge streets their own. Everything is chosen from each place's grid number, so the
// city is the same every time it loads.

/** A table with a chair either side; some chairs taken, by seed. */
function tableSet(b: Batch, x: number, z: number, seed: number, cloth = false) {
  b.thing("small", [x, 0, z], 0.4, 0.8, () => {
    bistroTable(b, x, z);
    if (cloth) {
      b.part(CYL, hex("#fffffe"), [x, 0.77, z], [0.78, 0.04, 0.78]);
      b.part(BALL_GLOW, hex("#ffe08a", 0.5), [x, 0.88, z], [0.06, 0.08, 0.06]);
    } else {
      b.part(CYL, hex("#fffffe"), [x - 0.18, 0.8, z + 0.1], [0.08, 0.08, 0.08]);
      b.part(CYL, hex("#fce3ba"), [x + 0.15, 0.79, z - 0.12], [0.07, 0.1, 0.07]);
    }
  });
  for (const side of [-1, 1]) {
    bistroChair(b, x + side * 0.62, z, (-side * Math.PI) / 2, (seed + side) % 2 === 0);
    const k = seed * 2 + (side > 0 ? 1 : 0);
    if (rand(k, 77) < 0.75) {
      const activity =
        (["sip", "talk", "read", "sip", "nod"] as const)[Math.floor(rand(k, 78) * 5)] ?? "sip";
      b.person(
        sceneName(activity, k * 7 + 3),
        [x + side * 0.58, 0.05, z],
        (-side * Math.PI) / 2,
        k * 1.3,
      );
    }
  }
}

type Goods = "fruit" | "flowers" | "bread" | "cheese";

/**
 * A market stall: a striped canopy on four poles over a counter of produce, its seller
 * behind and a customer in front. The front faces local +z.
 */
function marketStall(b: Batch, at: V3, rotY: number, goods: Goods, seed: number) {
  const stripe = hex(
    (["#ae3b41", "#2f3271", "#34502e", "#e69b41"] as const)[seed % 4] ?? "#ae3b41",
  );
  const cream = hex("#fce3ba");
  b.thing("stall", at, 1.3, 2.4, () =>
    b.within(at, rotY, () => {
      b.post([0, 0, 0.2], 2.4, 2.4);
      for (const x of [-1.1, 1.1])
        for (const z of [-0.6, 0.9]) b.part(CYL, M.iron, [x, 1.15, z], [0.06, 2.3, 0.06]);
      for (let i = 0; i < 6; i++) {
        const x = -1.15 + 0.46 * (i + 0.5);
        const mat = i % 2 ? cream : stripe;
        b.part(BOX, mat, [x, 2.36, 0.15], [0.46, 0.06, 1.9], [0.2, 0, 0]);
        b.part(BOX, mat, [x, 2.06, 1.1], [0.46, 0.3, 0.04]);
      }
      b.part(BOX, hex("#934e30"), [0, 0.42, 0.45], [2.2, 0.84, 0.6]);
      b.part(BOX, hex("#6e3c2f"), [0, 0.88, 0.45], [2.3, 0.06, 0.72]);
      for (let c = 0; c < 4; c++) {
        const x = -0.8 + c * 0.53;
        b.part(BOX, hex("#a47926"), [x, 0.98, 0.5], [0.46, 0.14, 0.5], [0.25, 0, 0]);
        for (let k = 0; k < 6; k++) {
          const px = x - 0.14 + (k % 3) * 0.14;
          const pz = 0.4 + Math.floor(k / 3) * 0.2;
          const py = 1.06 + Math.floor(k / 3) * 0.05;
          if (goods === "fruit")
            b.part(
              BALL_GLOW,
              hex((["#ae3b41", "#e69b41", "#8aa84a", "#ffe08a"] as const)[c] ?? "#ae3b41"),
              [px, py, pz],
              [0.12, 0.12, 0.12],
            );
          else if (goods === "flowers")
            b.part(
              BLOB,
              hex((["#f2a6c4", "#ffe08a", "#ee628e", "#fffffe"] as const)[c] ?? "#f2a6c4"),
              [px, py + 0.08, pz],
              [0.09, 0.09, 0.09],
            );
          else if (goods === "bread")
            b.part(BLOB, hex(k % 2 ? "#c88843" : "#e69b41"), [px, py, pz], [0.11, 0.07, 0.08]);
          else b.part(CYL, hex(k % 2 ? "#fce3ba" : "#ffe08a"), [px, py, pz], [0.13, 0.07, 0.13]);
        }
      }
      if (goods === "flowers")
        for (const x of [-1.4, 1.4]) bucket(b, x, 0, 1.0, x < 0 ? "#f2a6c4" : "#ffe08a");
      b.person(
        seed % 3 === 0 ? "vendor" : sceneName("stand", seed * 5 + 1),
        [0, 0, -0.25],
        0,
        seed,
      );
      if (rand(seed, 61) < 0.8)
        b.person(
          sceneName("browse", seed * 3 + 2),
          [rand(seed, 62) - 0.5, 0, 1.55],
          Math.PI,
          seed + 1,
        );
    }),
  );
}

/** A florist's barrow: two wheels, a handle, buckets of flowers, and its seller. */
function flowerCart(b: Batch, at: V3, rotY: number, seed: number) {
  b.thing("stall", at, 1, 1.2, () =>
    b.within(at, rotY, () => {
      b.post([0, 0, 0], 1.8, 1.2);
      b.part(BOX, hex("#934e30"), [0, 0.65, 0], [1.6, 0.12, 0.8]);
      b.part(BOX, hex("#6e3c2f"), [0, 0.8, 0.4], [1.6, 0.25, 0.04]);
      b.part(BOX, hex("#6e3c2f"), [0, 0.8, -0.4], [1.6, 0.25, 0.04]);
      for (const z of [-0.45, 0.45]) {
        b.part(DISC, hex("#39302d"), [0.3, 0.4, z], [0.75, 0.75, 0.06]);
        b.part(DISC, hex("#a47926"), [0.3, 0.4, z], [0.55, 0.55, 0.065]);
      }
      limb(b, hex("#6e3c2f"), [-0.8, 0.7, 0.3], [-1.4, 0.85, 0.3], 0.05);
      limb(b, hex("#6e3c2f"), [-0.8, 0.7, -0.3], [-1.4, 0.85, -0.3], 0.05);
      const colours = ["#f2a6c4", "#ffe08a", "#ee628e", "#fffffe", "#ae3b41", "#c4729a"] as const;
      for (let k = 0; k < 6; k++)
        bucket(
          b,
          -0.55 + (k % 3) * 0.55,
          0.7,
          k < 3 ? -0.2 : 0.2,
          colours[(k + seed) % 6] ?? "#f2a6c4",
        );
      b.person(seed % 2 ? "florist" : sceneName("stand", seed * 11), [0.2, 0, -0.9], 0, seed);
    }),
  );
}

/**
 * A café pavilion on the square: an eight-sided kiosk with a lit counter and a pointed
 * roof with a striped valance, its name over the counter, and its terrace of tables in an
 * arc in front, with a waiter. The counter faces local +z.
 */
function cafePavilion(b: Batch, at: V3, rotY: number, name: string, seed: number) {
  const stripe = hex(seed % 2 ? "#2f3271" : "#84233b");
  b.within(at, rotY, () => {
    b.post([0, 0, 0], 3.4, 3);
    b.part(OCTA, hex("#fce3ba"), [0, 1.3, 0], [3.2, 2.6, 3.2]);
    b.part(OCTA, hex("#c88843"), [0, 0.15, 0], [3.4, 0.3, 3.4]);
    b.part(BOX, hex("#f5b669", 0.4), [0, 1.55, 1.42], [1.9, 1.0, 0.08]);
    b.part(BOX, hex("#934e30"), [0, 1.0, 1.55], [2.1, 0.12, 0.4]);
    for (const x of [-0.5, 0.2, 0.7]) b.part(CYL, hex("#fffffe"), [x, 1.12, 1.55], [0.1, 0.1, 0.1]);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      b.part(
        BOX,
        k % 2 ? hex("#fce3ba") : stripe,
        [Math.sin(a) * 1.75, 2.72, Math.cos(a) * 1.75],
        [1.36, 0.36, 0.05],
        [0, a, 0],
      );
    }
    b.part(SPIRE, stripe, [0, 3.5, 0], [4.0, 1.5, 4.0]);
    b.part(BALL_GLOW, hex("#e69b41"), [0, 4.35, 0], [0.18, 0.18, 0.18]);
    b.sign(name, "gold", "awning", [0, 2.25, 1.62], 0.5);
    [-0.95, -0.32, 0.32, 0.95].forEach((a, i) =>
      tableSet(b, Math.sin(a) * 4.1, Math.cos(a) * 4.1, seed * 8 + i),
    );
    b.person("waiter", [1.4, 0, 2.2], 0.6, seed);
    chalkboard(b, -2.1, 2.0, 0.4);
    flowerPot(b, 2.3, 1.3, 0.9, true);
  });
}

type Use = Shop | "home";
/** Ground-floor uses round the grid: neighbours along a lane and across it never match. */
const USES: readonly Use[] = [
  "cafe",
  "bakery",
  "boutique",
  "florist",
  "home",
  "restaurant",
  "books",
  "cafe",
  "home",
  "boutique",
  "bakery",
  "restaurant",
];

const mod = (a: number, m: number) => ((a % m) + m) % m;

/** A background block's place on the street grid, as whole steps along and across. */
function gridIndex(f: { x: number; z: number }): [number, number] {
  const [along, across] = boulevardCoords(f.x, f.z);
  return [Math.round(along / 14), Math.round(across / 14)];
}

function blockUse(f: { x: number; z: number }): { use: Use; name: string } {
  const [ia, ic] = gridIndex(f);
  const use = USES[mod(ia * 5 + ic * 7, USES.length)] ?? "home";
  if (use === "home") return { use, name: "" };
  // The first name of each kind belongs to the quay's own shop, so the back streets use the rest.
  const names = SHOP_NAMES[use].slice(1);
  return { use, name: names[mod(ia * 3 + ic * 2, names.length)] ?? SHOP_NAMES[use][0] ?? "" };
}

/**
 * The lane in front of a background block, in the block's frame (its front at local z =
 * BLOCK_D / 2, the lane beyond): a lamp on one corner and a scene on the other, chosen by
 * the block's grid number; homes get a bench, a bicycle and neighbours at the door.
 */
function laneLife(b: Batch, f: Filler, use: Use) {
  const [ia, ic] = gridIndex(f);
  const seed = mod(ia * 13 + ic * 7, 997);
  const front = BLOCK_D / 2;
  const side = mod(ia + ic, 2) ? 1 : -1;
  b.within([f.x, 0, f.z], f.rotY, () => {
    lamp(b, [side * 5.5, 0, front + 0.5]);
    if (use === "home") {
      bench(b, [-2.6, 0, front + 0.45], 0);
      b.person(
        sceneName(rand(seed, 1) < 0.5 ? "sit" : "read", seed),
        [-2.6, 0.08, front + 0.5],
        0,
        seed,
      );
      parkedBike(
        b,
        [2.6, 0, front + 0.45],
        Math.PI / 2,
        (["#2f3271", "#ae3b41", "#5a7a3a"] as const)[seed % 3] ?? "#2f3271",
      );
      b.post([2.6, 0, front + 0.45], 1.3, 1);
      flowerPot(b, 0.9, front + 0.4, 0.8, true);
      flowerPot(b, -0.9, front + 0.4, 0.8, false);
    }
    // The scene on the far corner, where the lane meets the side street.
    const cx = -side * 6.4;
    const cz = front + 1.3;
    switch (mod(ia + 2 * ic, 6)) {
      case 0: {
        // A street musician by the corner, the case open for coins, a listener.
        b.person(sceneName("play", seed), [cx, 0, cz], (Math.PI / 2) * side, seed);
        b.part(BOX, M.awning, [cx + side * 0.7, 0.06, cz + 0.4], [0.6, 0.1, 0.3]);
        b.part(BOX, hex("#ffe08a"), [cx + side * 0.7, 0.12, cz + 0.4], [0.45, 0.02, 0.18]);
        b.person(
          sceneName("nod", seed + 4),
          [cx + side * 1.8, 0, cz + 0.6],
          (-Math.PI / 2) * side,
          seed + 1,
        );
        break;
      }
      case 1: {
        // Two neighbours talking.
        b.person(sceneName("talk", seed + 1), [cx - 0.4, 0, cz], Math.PI / 2, seed);
        b.person(sceneName("nod", seed + 2), [cx + 0.4, 0, cz], -Math.PI / 2, seed + 2);
        break;
      }
      case 2:
        flowerCart(b, [cx, 0, cz + 0.4], (Math.PI / 2) * side, seed);
        break;
      case 3: {
        const goods = (["fruit", "bread", "cheese", "flowers"] as const)[seed % 4] ?? "fruit";
        marketStall(b, [-side * 6.9, 0, 0.6], (-side * Math.PI) / 2 + Math.PI, goods, seed);
        break;
      }
      case 4: {
        // Someone with their dog, stopped to chat.
        b.person("dog-walker", [cx, 0, cz], (Math.PI / 2) * side, seed, "talk");
        b.person(
          sceneName("nod", seed + 3),
          [cx + side * 1.0, 0, cz + 0.3],
          (-Math.PI / 2) * side,
          seed,
        );
        break;
      }
      default: {
        bikeStand(b, [-side * 5.7, 0, 0], Math.PI / 2, seed);
        b.person(sceneName("wait", seed + 5), [cx, 0, cz], Math.PI, seed);
      }
    }
  });
}

/**
 * A walk along a lane: the stretch in front of a block, carried on past the next blocks
 * while the way stays clear, so people walk whole streets, not one shopfront.
 */
function laneWalk(
  b: Batch,
  f: Filler,
  solids: readonly Solid[],
  dir: "front" | "side",
  seed: number,
) {
  const at = (u: number): XZ =>
    dir === "front" ? fromLocal(f, u, BLOCK_D / 2 + 2.6) : fromLocal(f, BLOCK_W / 2 + 2, u);
  const clear = (u0: number, u1: number) => {
    for (let u = u0; u <= u1; u += 1) {
      const [x, z] = at(u);
      if (!canStand(x, z, solids) || Math.hypot(x, z) > 135) return false;
    }
    return true;
  };
  let lo = -7;
  let hi = 7;
  if (!clear(lo, hi)) return;
  for (let k = 0; k < 2 && clear(lo - 14, lo); k++) lo -= 14;
  for (let k = 0; k < 2 && clear(hi, hi + 14); k++) hi += 14;
  const from = at(lo);
  const to = at(hi);
  const start = rand(seed, 50) * 2;
  const pick = mod(seed, 7);
  if (pick === 1)
    for (const [who, side, hand] of [
      ["partner-him", -0.28, "L"],
      ["partner-her", 0.28, "R"],
    ] as const)
      b.strolls.push({ who, from, to, speed: 0.95, start, side, hand });
  else if (pick === 3)
    for (const [who, side, hand] of [
      ["parent", -0.3, "L"],
      ["child", 0.2, "R"],
    ] as const)
      b.strolls.push({ who, from, to, speed: 0.8, start, side, hand });
  else if (pick === 5) b.strolls.push({ who: "cyclist", from, to, speed: 3.2, start });
  else
    b.strolls.push({
      who:
        pick === 6 ? "dog-walker" : (PASSERS_BY[mod(seed * 7, PASSERS_BY.length)] ?? "gentleman"),
      from,
      to,
      speed: 0.9 + rand(seed, 51) * 0.4,
      start,
    });
}

/** The square: sitters, a musician, people talking, cherries, two café pavilions, a market. */
function squareLife(b: Batch) {
  const polar = (deg: number, r: number): XZ => [
    r * Math.cos((deg * Math.PI) / 180),
    r * Math.sin((deg * Math.PI) / 180),
  ];
  // Sitters on the benches: a couple on some, one person on others.
  for (let i = 1, k = 0; i < 10; i += 2, k++) {
    const m = (i / 10) * Math.PI * 2 + Math.PI / 10 + Math.PI / 10;
    const rotY = Math.atan2(-Math.cos(m), -Math.sin(m));
    b.within([10.5 * Math.cos(m), 0, 10.5 * Math.sin(m)], rotY, () => {
      if (k % 2 === 0) {
        b.person(sceneName("sit", k * 3), [-0.4, 0.08, 0.05], 0, k);
        b.person(sceneName("talk", k * 3 + 1), [0.4, 0.08, 0.05], 0, k + 2, "sit");
      } else b.person(sceneName(k === 1 ? "read" : "sit", k * 5), [0.2, 0.08, 0.05], 0, k);
    });
  }
  // Four cherries between the benches and the beds, off the paths.
  for (const deg of [20, 108, 180, 252]) {
    const [x, z] = polar(deg, 9.4);
    tree(b, [x, 0, z], 0.75, true);
  }
  // The musician by a lamp, facing the fountain, and two people stopped to listen.
  {
    const [x, z] = polar(144, 11.6);
    const face = Math.atan2(-x, -z);
    b.person(sceneName("play", 7), [x, 0, z], face, 0);
    const [cx, cz] = polar(150, 10.8);
    b.part(BOX, M.awning, [cx, 0.24, cz], [0.6, 0.1, 0.3], [0, face, 0]);
    const [lx, lz] = polar(132, 9.6);
    b.person(sceneName("nod", 9), [lx, 0, lz], Math.atan2(x - lx, z - lz), 2);
    const [mx, mz] = polar(158, 9.3);
    b.person(sceneName("wave", 12), [mx, 0, mz], Math.atan2(x - mx, z - mz), 4);
  }
  // Two people talking by the fountain, and a child looking at the water.
  {
    const [x, z] = polar(300, 5.4);
    b.person(sceneName("talk", 4), [x, 0, z], (300 * Math.PI) / 180, 0);
    const [y, w] = polar(290, 6.2);
    b.person(sceneName("nod", 15), [y, 0, w], Math.atan2(x - y, z - w), 1);
    const [cx, cz] = polar(40, 4.6);
    b.person("child", [cx, 0, cz], Math.atan2(-cx, -cz), 2, "browse");
  }
  // People walking through and round the square.
  const chord = (a: number, c: number, r: number, who: string, seed: number) =>
    b.strolls.push({
      who,
      from: polar(a, r),
      to: polar(c, r),
      speed: 0.9 + rand(seed, 3) * 0.3,
      start: rand(seed, 4) * 2,
    });
  chord(18, 78, 12, "flower-woman", 1);
  chord(122, 186, 12, "dog-walker", 2);
  chord(200, 262, 12, "student", 3);
  chord(292, 352, 12, "elder", 4);
  chord(188, 222, 20.6, "shopper", 5);
  chord(240, 280, 20.6, "artist", 6);
  for (const [who, side, hand] of [
    ["partner-him", -0.28, "L"],
    ["partner-her", 0.28, "R"],
  ] as const)
    b.strolls.push({
      who,
      from: polar(330, 20.6),
      to: polar(8, 20.6),
      speed: 0.9,
      start: 0.4,
      side,
      hand,
    });
  // Café pavilions at two corners, and a market on the side away from the canal.
  for (const [deg, name, seed] of [
    [182, "Cafe du Square", 1],
    [344, "La Fontaine", 2],
  ] as const) {
    const [x, z] = polar(deg, 26.5);
    b.part(CYL, M.paving, [x, 0.03, z], [13, 0.06, 13]);
    cafePavilion(
      b,
      [x - Math.cos((deg * Math.PI) / 180) * 1.6, 0, z - Math.sin((deg * Math.PI) / 180) * 1.6],
      Math.atan2(-x, -z),
      name,
      seed,
    );
  }
  (
    [
      [252, "fruit"],
      [264, "flowers"],
      [276, "cheese"],
      [288, "bread"],
    ] as const
  ).forEach(([deg, goods], i) => {
    const [x, z] = polar(deg, 24.6);
    b.part(BOX, M.paving, [x, 0.03, z], [4.2, 0.06, 4.6], [0, Math.atan2(-x, -z), 0]);
    marketStall(b, [x, 0, z], Math.atan2(-x, -z), goods, i + 3);
  });
}

/** Each hall's forecourt: someone on a bench, someone looking up at it, someone passing. */
function hallLife(b: Batch, lot: Lot, n: number) {
  const front = VENUE.d / 2;
  const onStreet = acrossCanal(lot.x, lot.z);
  b.within([lot.x, 0, lot.z], lot.rotY, () => {
    if (!onStreet) {
      b.person(sceneName("sit", n * 3), [-5.2, 0.08, front + 7.25], Math.PI, n);
      if (n % 2 === 0) {
        b.person(sceneName("sit", n * 3 + 1), [5.0, 0.08, front + 7.25], Math.PI, n + 1);
        b.person(sceneName("read", n * 3 + 2), [5.5, 0.08, front + 7.25], Math.PI, n + 2, "sit");
      }
    }
    b.person(sceneName("browse", n * 5 + 1), [3.4, 0, front + 5.2], Math.PI - 0.3, n);
    if (n % 3 === 0)
      b.person(sceneName("wave", n * 5 + 2), [-3.6, 0, front + 4.6], Math.PI + 0.4, n);
  });
  const reach = onStreet ? front + 2.5 : front + 9.5;
  b.strolls.push({
    who: PASSERS_BY[mod(n * 5, PASSERS_BY.length)] ?? "reader",
    from: fromLocal(lot, -9, reach),
    to: fromLocal(lot, 9, reach),
    speed: 0.85 + rand(n, 21) * 0.3,
    start: rand(n, 22) * 2,
  });
}

/** The boulevard's pavements: a flower stall, people talking, a busker, a cyclist on the road. */
function boulevardLife(b: Batch) {
  for (const side of [-1, 1]) {
    const face = Math.atan2(-BOULEVARD_DIR[1] * side, BOULEVARD_DIR[0] * side);
    const [fx, fz] = onBoulevard(34, side * 7.6);
    flowerCart(b, [fx, 0, fz], face + Math.PI / 2, side > 0 ? 3 : 4);
    const [tx, tz] = onBoulevard(45, side * 7.4);
    b.person(sceneName("talk", side > 0 ? 21 : 22), [tx, 0, tz], face + 2.2, 0);
    const [ux, uz] = onBoulevard(45.8, side * 7.3);
    b.person(sceneName("nod", side > 0 ? 23 : 24), [ux, 0, uz], face - 1.0, 1);
    const [mx, mz] = onBoulevard(52, side * 7.5);
    if (side > 0) b.person(sceneName("play", 31), [mx, 0, mz], face + Math.PI, 2);
    b.strolls.push({
      who: "cyclist",
      from: onBoulevard(RING_ROAD[1], side * 3.4),
      // Short of where the cars turn round.
      to: onBoulevard(BOULEVARD_END - 15, side * 3.4),
      speed: 3.4,
      start: side > 0 ? 0.3 : 1.2,
    });
    b.strolls.push({
      who: side > 0 ? "grandmother" : "student",
      from: onBoulevard(RING_ROAD[1] + 2, side * 7.0),
      to: onBoulevard(BOULEVARD_END - 2, side * 7.0),
      speed: 0.85,
      start: side > 0 ? 0.8 : 1.6,
    });
  }
}

/** The streets that leave the bridges: walkers both sides, a stall, a busker, a café table. */
function bridgeStreetLife(b: Batch) {
  bridgeStreets().forEach((st, k) => {
    const at = (u: number, v: number): XZ => [
      st.from[0] + st.along[0] * u + st.across[0] * v,
      st.from[1] + st.along[1] * u + st.across[1] * v,
    ];
    const face = (v: number) =>
      Math.atan2(-st.across[0] * Math.sign(v), -st.across[1] * Math.sign(v));
    for (const v of [-4.3, 4.3]) {
      b.strolls.push({
        who: PASSERS_BY[mod(k * 4 + (v > 0 ? 1 : 0), PASSERS_BY.length)] ?? "reader",
        from: at(4, v),
        to: at(56, v),
        speed: 1.0,
        start: rand(k, v > 0 ? 7 : 8) * 2,
      });
    }
    const [sx, sz] = at(24, k % 2 ? 5.2 : -5.2);
    marketStall(b, [sx, 0, sz], face(k % 2 ? 5.2 : -5.2), k % 2 ? "fruit" : "flowers", 10 + k);
    const [mx, mz] = at(40, k % 2 ? -5 : 5);
    b.person(sceneName("play", 40 + k), [mx, 0, mz], face(k % 2 ? -5 : 5), k);
    const [dx, dz] = at(10, k % 2 ? -5.2 : 5.2);
    tableSet(b, dx, dz, 90 + k);
    for (const [who, side, hand] of [
      ["partner-him", -0.28, "L"],
      ["partner-her", 0.28, "R"],
    ] as const)
      b.strolls.push({
        who,
        from: at(6, 0.9),
        to: at(54, 0.9),
        speed: 0.9,
        start: 1.1 + k * 0.4,
        side,
        hand,
      });
  });
}

export function buildPlaza(lots: readonly Lot[], fillers: readonly Filler[]): Batch {
  const b = new Batch();
  b.part(BOX, M.ground, [0, -0.05, 0], [520, 0.1, 520]);
  square(b);
  boulevard(b);
  hall(b);
  lots.forEach((lot, i) =>
    lot.kind === "conservatoire"
      ? conservatoire(b, lot, i)
      : lot.kind === "bandstand"
        ? bandstand(b, lot, i)
        : concertHall(b, lot, i),
  );
  for (const post of fingerPosts(lots)) fingerPost(b, post);
  // Every background block: its ground floor's use, and the life of the lane in front.
  fillers.forEach((f, i) => {
    const { use, name } = blockUse(f);
    const shop = use === "home" ? undefined : use;
    block(b, { ...f, repo: null, shop, shopName: name, lane: true }, lots.length + i);
    laneLife(b, f, use);
  });
  const solids = cityBlocks(lots);
  fillers.forEach((f) => {
    const [ia, ic] = gridIndex(f);
    laneWalk(b, f, solids, mod(ia + ic, 2) ? "side" : "front", mod(ia * 31 + ic * 17, 1000));
  });
  squareLife(b);
  boulevardLife(b);
  bridgeStreetLife(b);
  lots.forEach((lot, i) => {
    if (lot.kind === "hall") hallLife(b, lot, i);
  });
  // On the quay facing the visitor's first view: a bookshop, a bakery, the café and a florist.
  const shops: Record<number, Shop> = { 0: "books", 1: "bakery", 2: "cafe", 3: "florist" };
  quayRow().forEach((q, i) => {
    const shop = shops[i];
    block(
      b,
      { ...q, repo: null, cafe: i % 3 !== 1, ...(shop ? { shop } : {}) },
      lots.length + fillers.length + i,
    );
  });
  // Side streets round every background block, on the grid that runs with the boulevard.
  for (const f of fillers)
    for (const [dx, dz] of [BOULEVARD_DIR, [BOULEVARD_DIR[1], -BOULEVARD_DIR[0]]] as const)
      for (const side of [-1, 1]) {
        const cx = f.x + side * dx * 7;
        const cz = f.z + side * dz * 7;
        if (distanceToCanal(cx, cz) < CANAL_HALF_WIDTH + 9 || onHall(cx, cz)) continue;
        // Cobbled lanes for people on foot, as in the old quarters.
        strip(
          b,
          M.paving,
          [cx - dz * 7.5, cz + dx * 7.5],
          [cx + dz * 7.5, cz - dx * 7.5],
          4.6,
          0.02,
          0.04,
        );
      }
  // A few big trees on the open ground between the square and the canal.
  tree(b, [12, 0, 21], 1.2, true);
  // Off to the side of La Diva's memorial (diva/stage.ts), which stands in the open.
  tree(b, [-14.5, 0, 24.6], 1.1);
  tree(b, [25, 0, 12], 1.2, true);
  canal(b);
  skyline(b);
  tower(b, TOWER);
  return b;
}

/** Where the far tower stands: beyond the city, left of the hall from the opening view. */
const TOWER: V3 = [30, 0, -200];

/** The fountain's spray: drops placed by their shader (motion.ts). */
function Spray() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: SPRAY_VERTEX,
        fragmentShader: SPRAY_FRAGMENT,
        uniforms: {
          uTime: clock,
          uCentre: { value: new Vector3(0, 0, 0) },
          uPale: { value: new Color("#f5e9ec") },
          uShade: { value: new Color("#96a4cf") },
          uGold: { value: new Color("#ffe08a") },
        },
      }),
    [],
  );
  return <instancedMesh args={[DROP, material, 1200]} frustumCulled={false} />;
}

/** Petals falling from every blossom tree: each one's tree and timing are its seed. */
function Petals({ trees }: { trees: readonly V3[] }) {
  const { geometry, material, count } = useMemo(() => {
    const perTree = 14;
    const seeds = new Float32Array(trees.length * perTree * 4);
    trees.forEach((t, i) => {
      for (let k = 0; k < perTree; k++) {
        const j = (i * perTree + k) * 4;
        seeds.set([t[0], t[1], t[2], ((i * 7919 + k * 104729) % 1000) / 1000], j);
      }
    });
    const geo = PETAL.clone();
    geo.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
    const mat = new ShaderMaterial({
      vertexShader: PETAL_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      side: DoubleSide,
      uniforms: {
        uTime: clock,
        uColour: { value: new Color(PALETTE.blossom) },
        uBloom: { value: 0 },
      },
    });
    return { geometry: geo, material: mat, count: trees.length * perTree };
  }, [trees]);
  return <instancedMesh args={[geometry, material, count]} frustumCulled={false} />;
}

/**
 * One car as a single shape: parts merged, every vertex tagged with its part
 * (CAR_VERTEX) so one draw call colours them all.
 */
function figure(parts: readonly [part: number, geo: BufferGeometry][]): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const tag: number[] = [];
  for (const [part, shape] of parts) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    for (let k = 0; k < g.getAttribute("position").count; k++) tag.push(part);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geo.setAttribute("aPart", new Float32BufferAttribute(tag, 1));
  return geo;
}

const box = (size: V3, at: V3, rx = 0) => new BoxGeometry(...size).rotateX(rx).translate(...at);
/** A wheel, a fender or a lamp: a round piece; `axis` x for across the car, z for along. */
const round = (r: number, depth: number, at: V3, axis: "x" | "z", half = false) => {
  const g = new CylinderGeometry(r, r, depth, 12, 1, false, 0, half ? Math.PI : Math.PI * 2);
  if (axis === "x") g.rotateZ(Math.PI / 2).rotateX(half ? Math.PI / 2 : 0);
  else g.rotateX(Math.PI / 2).rotateZ(half ? -Math.PI / 2 : 0);
  return g.translate(...at);
};

/**
 * Two cars of the 1960s, as in the references (references/street): a small rounded one
 * with a domed roof and round lamps, and a sedan with a chrome grille. Parts: 0 tyres,
 * 1 body in the car's colour, 2 chrome, 3 windows, 4 headlamps, 5 tail lamps.
 */
const wheels = (track: number, base: number): [number, BufferGeometry][] =>
  [-1, 1].flatMap((sx) =>
    [-1, 1].flatMap((sz): [number, BufferGeometry][] => [
      [0, round(0.32, 0.22, [sx * track, 0.32, sz * base], "x")],
      [2, round(0.13, 0.24, [sx * track, 0.32, sz * base], "x")],
      [1, round(0.44, 0.34, [sx * (track - 0.04), 0.4, sz * base], "x", true)],
    ]),
  );

const SMALL_CAR = figure([
  [1, box([1.45, 0.5, 3.5], [0, 0.6, 0])],
  [1, box([1.25, 0.32, 1.1], [0, 0.9, 1.2], -0.22)],
  [1, round(0.72, 1.9, [0, 0.82, -0.25], "z", true)],
  [3, box([1.5, 0.32, 1.5], [0, 1.08, -0.25])],
  [3, box([1.15, 0.34, 0.06], [0, 1.12, 0.75], -0.35)],
  ...wheels(0.62, 1.15),
  [4, round(0.13, 0.12, [-0.5, 0.95, 1.72], "z")],
  [4, round(0.13, 0.12, [0.5, 0.95, 1.72], "z")],
  [5, box([0.18, 0.14, 0.05], [-0.55, 0.75, -1.77])],
  [5, box([0.18, 0.14, 0.05], [0.55, 0.75, -1.77])],
  [2, box([1.5, 0.1, 0.12], [0, 0.42, 1.82])],
  [2, box([1.5, 0.1, 0.12], [0, 0.42, -1.82])],
]);

const SEDAN = figure([
  [1, box([1.65, 0.6, 4.2], [0, 0.65, 0])],
  [1, box([1.45, 0.5, 2], [0, 1.18, -0.3])],
  [1, round(0.72, 2, [0, 1.3, -0.3], "z", true).scale(1, 0.35, 1)],
  [3, box([1.5, 0.36, 1.7], [0, 1.2, -0.3])],
  [3, box([1.3, 0.36, 0.06], [0, 1.2, 0.72], -0.4)],
  ...wheels(0.72, 1.35),
  [2, box([0.7, 0.36, 0.05], [0, 0.72, 2.11])],
  [4, round(0.14, 0.12, [-0.58, 0.8, 2.08], "z")],
  [4, round(0.14, 0.12, [0.58, 0.8, 2.08], "z")],
  [5, box([0.2, 0.16, 0.05], [-0.62, 0.8, -2.11])],
  [5, box([0.2, 0.16, 0.05], [0.62, 0.8, -2.11])],
  [2, box([1.7, 0.12, 0.14], [0, 0.4, 2.15])],
  [2, box([1.7, 0.12, 0.14], [0, 0.4, -2.15])],
]);

const colours = (names: readonly PaletteName[]) => names.map((n) => new Color(PALETTE[n]));

/**
 * Each hall's name, painted in pixel capitals on its marquee board (lettering.ts), from the
 * repo's name in the GitHub data. A classified hall's board says only that.
 */
/** Pixel lettering as a texture, rows flipped for the GPU. */
/** The painted names over the shops, in the same pixel lettering as the halls' boards. */
function ShopSigns({ signs }: { signs: Batch["signs"] }) {
  const boards = useMemo(
    () =>
      signs.map((s) => {
        const [w, h] = boardSize(s.text);
        return {
          ...s,
          map: boardTexture(s.text, s.ink, s.ground),
          size: [w * s.scale, h * s.scale] as const,
        };
      }),
    [signs],
  );
  return (
    <>
      {boards.map((b, k) => (
        <mesh key={k} position={b.at} rotation={[0, b.rotY, 0]}>
          <planeGeometry args={b.size} />
          <meshBasicMaterial map={b.map} blending={NoBlending} opacity={0.15} />
        </mesh>
      ))}
    </>
  );
}

function NameBoards({ lots }: { lots: readonly Lot[] }) {
  const boards = useMemo(
    () =>
      lots.map((lot) => {
        const art = nameBoard(lot.label, lot.classified ? "skylight" : "gold");
        // Textures count rows from the bottom; the board is drawn top row first.
        const rows = new Uint8Array(art.data.length);
        const stride = art.width * 4;
        for (let y = 0; y < art.height; y++)
          rows.set(art.data.subarray(y * stride, (y + 1) * stride), (art.height - 1 - y) * stride);
        const map = new DataTexture(rows, art.width, art.height, RGBAFormat);
        map.magFilter = NearestFilter;
        map.minFilter = NearestFilter;
        map.colorSpace = SRGBColorSpace;
        map.needsUpdate = true;
        const [bw, bh] = boardSize(lot.label);
        const [x, z] = fromLocal(lot, 0, VENUE.d / 2 + 0.8 + 2.37);
        return {
          key: lot.key,
          map,
          size: [bw, bh] as const,
          at: [x, MARQUEE.y, z] as const,
          rotY: lot.rotY,
        };
      }),
    [lots],
  );
  return (
    <>
      {boards.map((b) => (
        <mesh key={b.key} position={b.at} rotation={[0, b.rotY, 0]}>
          <planeGeometry args={b.size} />
          <meshBasicMaterial map={b.map} fog={false} blending={NoBlending} opacity={0.25} />
        </mesh>
      ))}
    </>
  );
}

/**
 * The Conservatoire's and the bandstand's directories: a brass plate per room, lettered
 * from the GitHub data (lettering.ts), on the green board directoryStand builds.
 */
function Directories({ lots }: { lots: readonly Lot[] }) {
  const boards = useMemo(
    () =>
      lots
        .filter((lot) => lot.kind !== "hall")
        .map((lot) => {
          const art = directoryBoard(directoryTitle(lot), lot.rooms, DIRECTORY.max);
          const rows = new Uint8Array(art.data.length);
          const stride = art.width * 4;
          for (let y = 0; y < art.height; y++)
            rows.set(
              art.data.subarray(y * stride, (y + 1) * stride),
              (art.height - 1 - y) * stride,
            );
          const map = new DataTexture(rows, art.width, art.height, RGBAFormat);
          map.magFilter = NearestFilter;
          map.minFilter = NearestFilter;
          map.colorSpace = SRGBColorSpace;
          map.needsUpdate = true;
          const bw = art.width * DIRECTORY.pixel;
          const bh = art.height * DIRECTORY.pixel;
          const [x, z] = fromLocal(lot, DIRECTORY.x, DIRECTORY.z);
          return {
            key: lot.key,
            map,
            size: [bw, bh] as const,
            at: [x, DIRECTORY.bottom + bh / 2, z] as const,
            rotY: lot.rotY + DIRECTORY.turn,
          };
        }),
    [lots],
  );
  return (
    <>
      {boards.map((b) => (
        <mesh key={b.key} position={b.at} rotation={[0, b.rotY, 0]}>
          <planeGeometry args={b.size} />
          <meshBasicMaterial map={b.map} fog={false} blending={NoBlending} opacity={0.2} />
        </mesh>
      ))}
    </>
  );
}

/** Trunks and posts the visitor walks round; Plaza fills it once built (CityView reads it). */
export const obstacles: Solid[] = [];

/** Where the street musicians stand and what each plays, for the sounds of the street. */
export const musicians: Musician[] = [];

/** Where the cars are now, as solid as buildings: nobody walks or rides through one. */
export const carsNow: Solid[] = [];

/** How far from the visitor a car starts to mind them. */
const MINDS = 60;

/** The cars, each driven along its lane (ride.ts, lanes.ts) and round the visitor. */
function Traffic() {
  const meshes = useMemo(
    () =>
      [SMALL_CAR, SEDAN].map((shape) => ({
        shape,
        mat: new ShaderMaterial({
          vertexShader: CAR_VERTEX,
          fragmentShader: CAR_FRAGMENT,
          uniforms: {
            uTime: clock,
            uCoats: {
              value: colours([
                "cream",
                "waterLight",
                "awning",
                "slateDark",
                "leafDark",
                "sand",
                "skylight",
                "violet",
              ]),
            },
            uParts: { value: colours(["iron", "iron", "skylight", "dark", "lamp", "rose"]) },
          },
        }),
      })),
    [],
  );
  const { fleet, geos } = useMemo(() => {
    const fleet = LANES.flatMap(({ lane, cars }, l) =>
      Array.from({ length: cars }, (_, k) => {
        const seed = l * 40 + k;
        const s = ((k + rand(seed, 34) * 0.5) / cars) * lane.length;
        const car: Car = { aside: 0, speed: 6.5, braking: 0 };
        return {
          lane,
          s,
          car,
          usual: 6 + rand(seed, 33),
          seed,
          steer: 0,
          kind: seed % 2,
          trodden: -1,
        };
      }),
    );
    const geos = meshes.map(({ shape }, kind) => {
      const mine = fleet.filter((c) => c.kind === kind);
      const geo = shape.clone();
      const place = new InstancedBufferAttribute(new Float32Array(mine.length * 4), 4);
      const state = new InstancedBufferAttribute(new Float32Array(mine.length * 3), 3);
      for (const a of [place, state]) a.setUsage(DynamicDrawUsage);
      geo.setAttribute("aPlace", place);
      geo.setAttribute("aState", state);
      return { geo, mine, place, state };
    });
    return { fleet, geos };
  }, [meshes]);
  // With ?perf, cityCars() tells where each car is and how it drives.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("perf")) return;
    Object.assign(window, {
      cityCars: () =>
        fleet.map(({ lane, s, car, usual }) => {
          const p = onLane(lane, s);
          const [x, z] = [p.x - p.fz * car.aside, p.z + p.fx * car.aside];
          return { x, z, heading: Math.atan2(p.fx, p.fz), usual, s, limit: p.limit, ...car };
        }),
    });
    return () => void Reflect.deleteProperty(window, "cityCars");
  }, [fleet]);
  useEffect(() => () => void carsNow.splice(0), []);
  const last = useRef<{ x: number; z: number } | null>(null);
  const time = useRef(clock.value);
  useFrame(({ camera }) => {
    // With reduced motion the clock stands still, and so do the cars.
    const dt = Math.min(clock.value - time.current, 0.1);
    time.current = clock.value;
    const { x: ex, z: ez } = camera.position;
    const { x, z } = visitor;
    const from = last.current ?? visitor;
    const [vx, vz] = dt > 0 ? [(x - from.x) / dt, (z - from.z) / dt] : [0, 0];
    last.current = { x, z };
    // A jump to a hall's gates is not a speed.
    const jumped = Math.hypot(vx, vz) > 30;
    const places = fleet.map((c) => onLane(c.lane, c.s));
    if (dt > 0)
      fleet.forEach((c, i) => {
        const p = places[i];
        if (!p) return;
        const { lane, car } = c;
        let [next, behind, oncoming] = [Infinity, Infinity, Infinity];
        fleet.forEach((o, k) => {
          const q = places[k];
          if (o === c || o.lane !== lane || !q) return;
          const gap = gapBetween(lane, c.s, o.s);
          next = Math.min(next, gap > 0 ? gap : gap + lane.length);
          behind = Math.min(behind, gap < 0 ? -gap : lane.length - gap);
          if (q.fx * p.fx + q.fz * p.fz > -0.5) return;
          const [dx, dz] = [q.x - p.x, q.z - p.z];
          const [ahead, side] = [dx * p.fx + dz * p.fz, dz * p.fx - dx * p.fz];
          if (ahead > -4 && Math.abs(side) < 6) oncoming = Math.min(oncoming, ahead);
        });
        // La Diva: everybody brakes for her shoes, and whoever is too late is under one.
        for (const [sx, sy, sz] of drama.soles) {
          const [dx, dz] = [sx - p.x, sz - p.z];
          const [ahead, side] = [dx * p.fx + dz * p.fz, dz * p.fx - dx * p.fz];
          if (ahead > -2 && ahead < 26 && Math.abs(side) < 7) next = Math.min(next, ahead);
          if (sy < 0.5 && Math.abs(ahead) < 3 && Math.abs(side) < 2 && c.trodden < 0) c.trodden = drama.t; // prettier-ignore
        }
        const near = Math.hypot(x - p.x, z - p.z) < MINDS;
        const seen = near ? seenFrom(lane, c.s, x, z) : null;
        const sight = near
          ? Array.from({ length: 9 }, (_, k) =>
              seenFrom(lane, c.s, ex + ((x - ex) * k) / 8, ez + ((z - ez) * k) / 8),
            )
          : [];
        const was = car.aside;
        const visitorSpeed = seen && !jumped ? vx * seen.fx + vz * seen.fz : 0;
        const road = { visitor: seen, sight, visitorSpeed, next, oncoming, limit: p.limit };
        driveOn(car, evenPace(c.usual, next, behind), road, dt);
        if (c.trodden >= 0) car.speed = 0;
        c.s = (c.s + car.speed * dt) % lane.length;
        c.steer = Math.max(-0.45, Math.min(0.45, (car.aside - was) / dt / Math.max(3, car.speed)));
      });
    fleet.forEach(({ lane, s, car }, i) => {
      const { x: cx, z: cz, fx, fz } = onLane(lane, s);
      const body = (carsNow[i] ??= { x: 0, z: 0, rotY: 0, w: 1.6, d: 3.7, h: 1.5 });
      body.x = cx - fz * car.aside;
      body.z = cz + fx * car.aside;
      body.rotY = Math.atan2(fx, fz);
    });
    for (const { mine, place, state } of geos) {
      mine.forEach((c, i) => {
        const { lane, s, car, seed, steer } = c;
        const p = onLane(lane, s);
        // Good as new once the build is fixed, or when the evening is wound back.
        const { p: order, t } = drama;
        const mends = order ? t - order.from.mending - 1 - 3 * rand(seed, 36) : 1;
        if (c.trodden >= 0 && (!order || mends >= 0.5 || t < c.trodden)) c.trodden = -1;
        const flat = c.trodden < 0 ? 0 : Math.min(1, (t - c.trodden) * 12) * (1 - Math.max(0, mends * 2)); // prettier-ignore
        const [fx, fz] = [p.fx - p.fz * steer, p.fz + p.fx * steer];
        const long = Math.hypot(fx, fz);
        place.setXYZW(i, p.x - p.fz * car.aside, p.z + p.fx * car.aside, fx / long, fz / long);
        state.setXYZ(
          i,
          flat > 0 ? -flat : car.braking,
          Math.floor(rand(seed, 35) * 8),
          rand(seed, 34),
        );
      });
      place.needsUpdate = true;
      state.needsUpdate = true;
    }
  });
  return (
    <>
      {geos.map(({ geo, mine }, kind) => (
        <instancedMesh
          key={geo.uuid}
          args={[geo, meshes[kind]?.mat, mine.length]}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

/** How much of the snow stays where people walk and cars drive; everywhere else, all of it. */
const HOLDS = new Map<Material, number>([
  [M.square, 0.42],
  [M.paving, 0.46],
  [M.ground, 0.5],
  [M.kerb, 0.55],
  [M.road, 0.27],
  [M.line, 0.27],
]);
/** What a shower wets. */
const GROUND = new Set<Material>([M.square, M.paving, M.ground, M.kerb, M.road]);

/** Advances the shared clock, unless the visitor asked for reduced motion. */
export function Plaza({ lots, still = false }: { lots: Lot[]; still?: boolean }) {
  const { batches, blossoms, strolls, scenes, posts, signs, built } = useMemo(() => {
    const b = buildPlaza(lots, fillerLayout(lots));
    for (const byMat of b.parts.values())
      for (const mat of byMat.keys())
        if (mat instanceof MeshLambertMaterial && mat !== M.cloud)
          wintry(mat, HOLDS.get(mat), GROUND.has(mat));
    return {
      batches: [...b.parts].flatMap(([geo, byMat]) =>
        [...byMat].map(([mat, matrices]) => ({ geo, mat, matrices })),
      ),
      blossoms: b.blossoms,
      // Passers-by on the footpaths, picked by each route's seed, and the placed scenes.
      strolls: [
        ...b.walkers.map((r): Stroll => ({
          who: PASSERS_BY[r.colour % PASSERS_BY.length] ?? "beret-girl",
          from: r.from,
          to: r.to,
          speed: r.speed,
          start: r.start,
        })),
        ...b.strolls,
      ],
      // Neighbours at a table or a shop window are always different people.
      scenes: distinctNeighbours(b.scenes),
      posts: b.posts,
      signs: b.signs,
      built: b.things,
    };
  }, [lots]);
  useLayoutEffect(() => {
    obstacles.splice(0, obstacles.length, ...posts);
    things.splice(0, things.length, ...built);
    let known: Sight | null = null;
    scenery.sight = () => {
      if (known) return known;
      known = new Sight();
      for (const { geo, matrices } of batches) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (geo.boundingBox) for (const m of matrices) known.put(geo.boundingBox, m);
      }
      return known;
    };
    const playing = scenes.flatMap(({ who, at: [x, , z] }): Musician[] => {
      const { held } = cast(who).spec;
      return held === "accordion" || held === "guitar" ? [{ x, z, plays: held }] : [];
    });
    musicians.splice(0, musicians.length, ...playing);
  }, [posts, scenes, batches, built]);
  // With ?perf, cityLineup(x, z, heading, names?) stands the cast in a row there, facing
  // `heading`, to compare each person with the reference pictures; cityLineup() clears it.
  const [lineup, setLineup] = useState<Scene[]>([]);
  const crowdScenes = useMemo(
    () => (lineup.length ? [...scenes, ...lineup] : scenes),
    [scenes, lineup],
  );
  // With ?perf, cityCensus() lists where the people and shop signs are, for checking that
  // no street is left empty.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("perf")) return;
    Object.assign(window, {
      cityLineup: (
        x?: number,
        z?: number,
        heading = 0,
        names?: string[],
        activity: Activity = "stand",
      ) => {
        if (x === undefined || z === undefined) return setLineup([]);
        const who = names ?? CAST.filter((c) => c.activity === "walk").map((c) => c.name);
        const across = [Math.cos(heading), -Math.sin(heading)] as const;
        setLineup(
          who.map((name, i) => {
            const off = (i - (who.length - 1) / 2) * 0.75;
            return {
              who: name,
              at: [x + across[0] * off, 0, z + across[1] * off],
              heading,
              activity,
              offset: i,
            };
          }),
        );
      },
      cityCensus: () => ({
        walkers: strolls.map((s) => [s.from, s.to]),
        scenes: scenes.map((s) => [s.at[0], s.at[2], s.who]),
        signs: signs.map((s) => [s.at[0], s.at[2], s.text]),
        lots: lots.map((l) => [l.x, l.z, l.label]),
      }),
    });
    return () => {
      Reflect.deleteProperty(window, "cityCensus");
      Reflect.deleteProperty(window, "cityLineup");
    };
  }, [strolls, scenes, signs, lots]);
  return (
    <>
      <Clock still={still} />
      <Falling still={still} />
      <Spray />
      <Petals trees={blossoms} />
      <Traffic />
      <Crowd strolls={strolls} scenes={crowdScenes} />
      <ShopSigns signs={signs} />
      <NameBoards lots={lots} />
      <Directories lots={lots} />
      <FingerBoards lots={lots} />
      <fog attach="fog" args={[PALETTE.far, 150, 330]} />
      {/* Pink from the sky above, violet in the shade, a peach-gold sun and a magenta rim,
          as in the references at dusk. */}
      <hemisphereLight args={["#f2b6bd", "#4d3d9c", 2.1]} />
      <directionalLight position={[-30, 40, 60]} intensity={2.0} color="#f5b669" />
      <directionalLight position={[40, 20, -80]} intensity={1.1} color="#ca54a6" />
      {batches.map(({ geo, mat, matrices }) => (
        <Instances
          key={`${geo.uuid}:${mat.uuid}:${String(matrices.length)}`}
          geo={geo}
          mat={mat}
          matrices={matrices}
        />
      ))}
    </>
  );
}
