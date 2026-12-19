/**
 * The plaza (PLAN 4.10): fountain square, boulevard to the concert hall, one Haussmann-style
 * block per repo, background blocks, a canal with a bridge, lamps, trees and an invented
 * skyline. Low-poly on purpose: every part is a shared box, cylinder, dome or blob, scaled.
 *
 * Parts are not separate meshes. The builders below add each part's transform to a Batch,
 * and every (shape, colour) pair is drawn once as an instanced mesh: about 25 draw calls
 * for the whole scene, which is what makes the phone frame rate possible.
 * Text never lives in the scene; CityView puts the signs in the DOM.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  IcosahedronGeometry,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NoBlending,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import {
  BOULEVARD_DIR,
  CAMERA,
  BOULEVARD_END,
  BOULEVARD_HALF_WIDTH,
  BRIDGES,
  CANAL,
  CANAL_HALF_WIDTH,
  canalPoint,
  type Filler,
  fillerLayout,
  HALL_DISTANCE,
  type Lot,
  onBoulevard,
  SQUARE_RADIUS,
  type Weather,
} from "./layout.ts";
import { PALETTE, type PaletteName } from "./palette.ts";

type V3 = [number, number, number];

// Shared geometry: one of each, scaled per part.
const BOX = new BoxGeometry(1, 1, 1);
const CYL = new CylinderGeometry(0.5, 0.5, 1, 12);
/** A mansard roof: a square frustum with its sides along the axes, 1 by 1 at the base. */
const ROOF = new CylinderGeometry(0.5, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
const DOME = new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const BLOB = new IcosahedronGeometry(1, 0);
/** A flat round disc facing +z: the top of an arched window or door. */
const DISC = new CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2);
/** Half a tube, for the arch under the bridge. */
const ARCH = new CylinderGeometry(1, 1, 1, 10, 1, true, 0, Math.PI);

// The alpha channel tells PixelPass what blooms: lit surfaces write zero, glowing ones their
// bloom strength. With NoBlending, three writes the material's opacity as alpha (an opaque
// material would write one) and draws it exactly as an opaque one otherwise.
const alpha = (bloom: number) => ({ blending: NoBlending, opacity: bloom });
// Lit surfaces take the sunset light; glowing ones ignore it.
const lit = (c: PaletteName) =>
  new MeshLambertMaterial({ color: PALETTE[c], flatShading: true, ...alpha(0) });
// Glowing surfaces shine through the haze, so fog leaves them alone.
const glow = (c: PaletteName, bloom = 0) =>
  new MeshBasicMaterial({ color: PALETTE[c], fog: false, ...alpha(bloom) });
const M = {
  ground: lit("cobble"),
  square: lit("square"),
  paving: lit("paving"),
  stone: lit("stone"),
  cream: lit("cream"),
  sand: lit("sand"),
  pot: lit("pot"),
  bronze: lit("bronze"),
  blossom: lit("blossom"),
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
  lamp: glow("lamp", 1),
  sun: glow("sun", 0.6),
  water: glow("water"),
  waterLight: glow("waterLight"),
  gold: glow("gold", 0.8),
  rib: glow("gold", 0.3),
  hallWindow: glow("sun", 0.9),
  // Lamp light on the cobbles, and its broken reflection on the canal.
  pool: new MeshBasicMaterial({ color: PALETTE.pool, ...alpha(0) }),
  reflection: glow("sun", 0.5),
};

/** Collects part transforms, grouped by shape and material. */
class Batch {
  readonly parts = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
  private base = new Matrix4();

  /** Parts added inside `fn` are placed relative to `at` and turned by `rotY`. */
  within(at: V3, rotY: number, fn: () => void) {
    const saved = this.base;
    this.base = saved.clone().multiply(transform(at, [0, rotY, 0], [1, 1, 1]));
    fn();
    this.base = saved;
  }

  part(geo: BufferGeometry, mat: Material, at: V3, size: V3, rot: V3 = [0, 0, 0]) {
    const byMat = this.parts.get(geo) ?? new Map<Material, Matrix4[]>();
    this.parts.set(geo, byMat);
    const list = byMat.get(mat) ?? [];
    byMat.set(mat, list);
    list.push(this.base.clone().multiply(transform(at, rot, size)));
  }
}

function transform(at: V3, rot: V3, size: V3): Matrix4 {
  return new Matrix4().compose(
    new Vector3(...at),
    new Quaternion().setFromEuler(new Euler(...rot)),
    new Vector3(...size),
  );
}

// ------------------------------------------------------------------ street furniture

function lamp(b: Batch, at: V3) {
  b.within(at, 0, () => {
    b.part(CYL, M.iron, [0, 2, 0], [0.25, 4, 0.25]);
    b.part(BOX, M.lamp, [0, 4.3, 0], [0.6, 0.7, 0.6]);
    b.part(CYL, M.pool, [0, 0.05, 0], [2.6, 0.01, 2.6]);
  });
}

function tree(b: Batch, at: V3, s = 1) {
  b.within(at, 0, () => {
    b.part(CYL, M.shade, [0, 1.2 * s, 0], [0.4, 2.4 * s, 0.4]);
    b.part(BLOB, M.leaf, [0, 3.4 * s, 0], [2.2 * s, 2 * s, 2.2 * s]);
  });
}

// ------------------------------------------------------------------ the square

function square(b: Batch) {
  b.part(CYL, M.square, [0, 0.01, 0], [SQUARE_RADIUS * 2, 0.04, SQUARE_RADIUS * 2]);
  // The fountain: basin, column, upper bowl and a spout.
  b.part(CYL, M.stone, [0, 0.4, 0], [8, 0.8, 8]);
  b.part(CYL, M.waterLight, [0, 0.82, 0], [7.2, 0.05, 7.2]);
  b.part(CYL, M.stone, [0, 1.8, 0], [1.1, 2.6, 1.1]);
  b.part(CYL, M.stone, [0, 3.1, 0], [3.6, 0.4, 3.6]);
  b.part(CYL, M.waterLight, [0, 3.32, 0], [3.1, 0.05, 3.1]);
  b.part(CYL, M.waterLight, [0, 3.9, 0], [0.3, 1.2, 0.3]);
  // Flower beds around it, leaving paths on the axes.
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 0 || i % 4 === 3) continue;
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    b.part(
      BLOB,
      i % 2 ? M.leaf : M.leafDark,
      [7 * Math.cos(a), 0.3, 7 * Math.sin(a)],
      [1.3, 0.6, 1.3],
    );
  }
  // A ring of lamps at the edge.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
    lamp(b, [(SQUARE_RADIUS + 1) * Math.cos(a), 0, (SQUARE_RADIUS + 1) * Math.sin(a)]);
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

interface BlockSpec {
  x: number;
  z: number;
  rotY: number;
  storeys: number;
  /** A repo's building: every window lit, a cafe awning, weather. */
  repo: Lot | null;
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
function block(b: Batch, s: BlockSpec, n: number) {
  const top = GROUND_FLOOR + s.storeys * STOREY;
  const eave = top + 0.4;
  const front = BLOCK_D / 2;
  const side = BLOCK_W / 2;
  const repo = s.repo;
  const pane = (i: number) =>
    repo?.classified ? M.frost : repo || litWindow(n * 97 + i) ? M.window : M.dark;
  const wall = rand(n, 1) < 0.65 ? M.cream : M.sand;
  const trim = wall === M.cream ? M.sand : M.stone;
  const roof = rand(n, 2) < 0.6 ? M.slate : M.slateDark;
  const awning = repo
    ? repo.classified
      ? null
      : M.awning
    : rand(n, 3) < 0.4
      ? rand(n, 4) < 0.7
        ? M.awning
        : M.slate
      : null;
  const flowers = rand(n, 5) < 0.7;
  const rotunda = !repo && rand(n, 6) < 0.12;
  const flower = (k: number) => (rand(n, k) < 0.5 ? M.blossom : M.leaf);

  b.within([s.x, 0, s.z], s.rotY, () => {
    // Body, the ground floor's stone base, and cornices over the shops and under the roof.
    b.part(BOX, wall, [0, top / 2, 0], [BLOCK_W, top, BLOCK_D]);
    b.part(BOX, trim, [0, GROUND_FLOOR / 2, 0], [BLOCK_W + 0.2, GROUND_FLOOR, BLOCK_D + 0.2]);
    b.part(BOX, trim, [0, GROUND_FLOOR + 0.15, 0], [BLOCK_W + 0.4, 0.3, BLOCK_D + 0.4]);
    b.part(BOX, trim, [0, top + 0.2, 0], [BLOCK_W + 0.5, 0.4, BLOCK_D + 0.5]);

    // Shop fronts: two arched windows and an arched door.
    const shop = front + 0.16;
    SHOP_X.forEach((x, i) => {
      const glass = repo?.classified ? M.frost : repo || rand(n, 10 + i) < 0.65 ? M.window : M.dark;
      arched(b, glass, x, 0.3, shop, 2.4, 2.4);
    });
    arched(b, M.shade, 0, 0, shop, 1.4, 2.8);
    if (awning) {
      // Six stripes sloping out over the pavement, each with a short flap at the front.
      const width = (BLOCK_W - 0.4) / 6;
      for (let i = 0; i < 6; i++) {
        const x = -(BLOCK_W - 0.4) / 2 + width * (i + 0.5);
        const mat = i % 2 ? M.cream : awning;
        b.part(BOX, mat, [x, 3.6, front + 1.1], [width, 0.2, 2.4], [0.45, 0, 0]);
        b.part(BOX, mat, [x, 2.85, front + 2.2], [width, 0.45, 0.06]);
      }
    }

    // Upper storeys: windows on every side; on the front, hoods, balconies and flowers.
    for (let f = 0; f < s.storeys; f++) {
      const base = GROUND_FLOOR + f * STOREY;
      const y = base + 1.6;
      const balcony = f === 0 || f === s.storeys - 1;
      WINDOW_X.forEach((x, i) => {
        b.part(BOX, pane(f * 16 + i), [x, y, front + 0.05], [1.1, 2, 0.1]);
        b.part(BOX, pane(f * 16 + 4 + i), [x, y, -front - 0.05], [1.1, 2, 0.1]);
        b.part(BOX, trim, [x, y + 1.2, front + 0.1], [1.5, 0.25, 0.2]);
        if (balcony) {
          if (flowers && rand(n, 20 + f * 4 + i) < 0.5)
            b.part(BOX, flower(40 + i), [x, base + 0.85, front + 0.75], [1.2, 0.4, 0.35]);
        } else {
          b.part(BOX, M.iron, [x, base + 0.75, front + 0.2], [1.3, 0.5, 0.06]);
          if (flowers && rand(n, 20 + f * 4 + i) < 0.45)
            b.part(BOX, flower(50 + f + i), [x, base + 0.5, front + 0.3], [1.2, 0.4, 0.4]);
        }
      });
      SIDE_Z.forEach((z, i) => {
        b.part(BOX, pane(f * 16 + 8 + i), [side + 0.05, y, z], [0.1, 2, 1.1]);
        b.part(BOX, pane(f * 16 + 12 + i), [-side - 0.05, y, z], [0.1, 2, 1.1]);
      });
      if (balcony) {
        b.part(BOX, trim, [0, base + 0.5, front + 0.45], [BLOCK_W, 0.2, 0.9]);
        b.part(BOX, M.iron, [0, base + 0.95, front + 0.88], [BLOCK_W, 0.7, 0.06]);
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

function hall(b: Batch) {
  // The concert hall at the end of the boulevard, facing the square, and the brightest
  // thing in the scene. Inspired by Paris opera houses, not a replica.
  const [hx, hz] = onBoulevard(HALL_DISTANCE, 0);
  b.within([hx, 0, hz], Math.atan2(-hx, -hz), () => {
    // Wings: a stone arcade below, tall windows above, a cornice with statues, a mansard.
    b.part(BOX, M.hallWall, [0, 11, 0], [52, 22, 22]);
    b.part(BOX, M.sand, [0, 3.75, 0], [52.4, 7.5, 22.4]);
    b.part(BOX, M.sand, [0, 22.4, 0], [53, 0.8, 23]);
    b.part(ROOF, M.slate, [0, 25.3, 0], [52.6, 5, 22.6]);
    for (const x of [-24.5, -21, -17.5, 17.5, 21, 24.5]) {
      arched(b, M.hallWindow, x, 1, 11.26, 2, 4);
      arched(b, M.window, x, 9, 11.06, 2, 6);
      b.part(BOX, M.window, [x, 19.5, 11.06], [1.4, 1.6, 0.1]);
    }
    for (const x of [-25.6, -22.75, -19.25, -15.75, 15.75, 19.25, 22.75, 25.6]) {
      b.part(BOX, M.sand, [x, 23.3, 10.9], [1, 1, 1]);
      b.part(CYL, M.bronze, [x, 24.8, 10.9], [0.7, 2, 0.7]);
      b.part(BLOB, M.bronze, [x, 26.1, 10.9], [0.4, 0.45, 0.4]);
    }
    // Treble-clef banners on the wings, either side of the pavilion.
    for (const x of [-14.2, 14.2]) {
      b.part(BOX, M.awning, [x, 15, 11.2], [2.2, 10, 0.15]);
      b.part(BOX, M.gold, [x, 16, 11.3], [0.35, 4, 0.08]);
      b.part(BLOB, M.gold, [x, 14.4, 11.3], [0.8, 0.8, 0.12]);
      b.part(BLOB, M.gold, [x, 17.6, 11.3], [0.5, 0.6, 0.1]);
    }

    // The central pavilion: five lit entrances, three tall arched windows between columns,
    // a gilded plaque and gilded groups on its corners.
    b.part(BOX, M.hallWall, [0, 14, 9], [24, 28, 8]);
    b.part(BOX, M.sand, [0, 28.4, 9], [25, 0.8, 8.6]);
    for (const x of [-8, -4, 0, 4, 8]) arched(b, M.hallWindow, x, 2, 13.06, 2.4, 4);
    for (const x of [-6, 0, 6]) arched(b, M.hallWindow, x, 9, 13.06, 3.6, 11);
    for (const x of [-9.5, -3, 3, 9.5]) {
      b.part(CYL, M.sand, [x, 14.5, 13.6], [1, 15, 1]);
      b.part(BOX, M.sand, [x, 22.3, 13.6], [1.6, 0.6, 1.6]);
    }
    b.part(BOX, M.sand, [0, 23.1, 13.3], [24, 1, 1.4]);
    b.part(BOX, M.gold, [0, 25.3, 13.1], [7, 1.4, 0.1]);
    for (const x of [-11, 11]) {
      b.part(BOX, M.sand, [x, 29.3, 11.5], [1.4, 1, 1.4]);
      b.part(BLOB, M.gold, [x, 30.9, 11.5], [1, 1.6, 0.9]);
    }

    // A drum with a ring of windows, the ribbed dome, and a gilded lantern.
    b.part(CYL, M.hallWall, [0, 30.5, 0], [22, 6, 22]);
    for (let deg = -60; deg <= 60; deg += 20)
      b.within([0, 0, 0], (deg * Math.PI) / 180, () =>
        b.part(BOX, M.window, [0, 30.5, 11.05], [1.4, 3, 0.1]),
      );
    b.part(DOME, M.slate, [0, 33.5, 0], [11, 11, 11]);
    for (let i = 0; i < 8; i++)
      b.within([0, 33.5, 0], ((i + 0.5) / 8) * Math.PI * 2, () => {
        // Three straight pieces follow the curve; each is tilted to lie along it.
        for (const deg of [12.5, 38, 64]) {
          const t = (deg * Math.PI) / 180;
          b.part(
            BOX,
            M.rib,
            [0, 11.1 * Math.sin(t), 11.1 * Math.cos(t)],
            [0.5, 5.2, 0.35],
            [-t, 0, 0],
          );
        }
      });
    b.part(CYL, M.hallWall, [0, 45.5, 0], [3, 3, 3]);
    b.part(DOME, M.gold, [0, 47, 0], [1.6, 1.8, 1.6]);
    b.part(CYL, M.gold, [0, 49.5, 0], [0.4, 2.6, 0.4]);

    // Wide steps with the red carpet up the middle, and two lamps.
    for (let i = 0; i < 4; i++) {
      const depth = 1.6 * (4 - i);
      b.part(BOX, M.stone, [0, 0.25 + i * 0.5, 13 + depth / 2], [32 - i * 3, 0.5, depth]);
      b.part(BOX, M.awning, [0, (i + 1) * 0.5 + 0.02, 13 + depth - 0.8], [3.4, 0.04, 1.6]);
    }
    b.part(BOX, M.awning, [0, 0.05, 21], [3.4, 0.02, 3.2]);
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
  b.part(BOX, M.paving, [cx, 0.02, cz], [BOULEVARD_HALF_WIDTH * 2, 0.04, length], [0, ALONG, 0]);
  for (let i = 0, along = SQUARE_RADIUS + 3; along < BOULEVARD_END - 3; i++, along += 7) {
    for (const side of [-1, 1]) {
      const [x, z] = onBoulevard(along, side * (BOULEVARD_HALF_WIDTH + (i % 2 ? 2 : 0.8)));
      if (i % 2 === 0) lamp(b, [x, 0, z]);
      else tree(b, [x, 0, z]);
    }
  }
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
      strip(b, M.stone, shift(a), shift(c), 0.6, 0.4, 0.8);
    }
    // Water fills the joint between two pieces, so a bend shows no gap.
    if (i > 0)
      b.part(CYL, M.water, [a[0], 0.03, a[1]], [CANAL_HALF_WIDTH * 2, 0.06, CANAL_HALF_WIDTH * 2]);
    // Trees and lamps along the quay on the square's side, clear of the bridges.
    const towardSquare = nx * -a[0] + nz * -a[1] > 0 ? 1 : -1;
    for (let t = 0.15; t < 1; t += 9 / len) {
      if (BRIDGES.some((br) => br.segment === i && Math.abs(br.t - t) * len < 7)) continue;
      const px = a[0] + (c[0] - a[0]) * t + nx * towardSquare * (CANAL_HALF_WIDTH + 3);
      const pz = a[1] + (c[1] - a[1]) * t + nz * towardSquare * (CANAL_HALF_WIDTH + 3);
      if (Math.round(t * len) % 2) tree(b, [px, 0, pz], 1.1);
      else {
        lamp(b, [px, 0, pz]);
        reflection(b, [px - nx * towardSquare * 3, pz - nz * towardSquare * 3]);
      }
    }
  }
  for (const br of BRIDGES) {
    const [x, z] = canalPoint(br.segment, br.t);
    const a = CANAL[br.segment] as [number, number];
    const c = CANAL[br.segment + 1] as [number, number];
    // The deck runs across the water, so it turns a quarter from the canal's heading.
    b.within([x, 0, z], Math.atan2(c[0] - a[0], c[1] - a[1]) + Math.PI / 2, () => {
      b.part(BOX, M.stone, [0, 1, 0], [7, 0.6, CANAL_HALF_WIDTH * 2 + 6]);
      b.part(BOX, M.stone, [-3.3, 1.7, 0], [0.4, 0.9, CANAL_HALF_WIDTH * 2 + 6]);
      b.part(BOX, M.stone, [3.3, 1.7, 0], [0.4, 0.9, CANAL_HALF_WIDTH * 2 + 6]);
      // The arch: a half tube along the water, its crown just under the deck.
      b.part(ARCH, M.arch, [0, -2.4, 0], [3.4, 7, 3.4], [0, Math.PI / 2, Math.PI / 2]);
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
  strip(b, M.paving, [ux * (d + 6), uz * (d + 6)], [ux * (d + 40), uz * (d + 40)], 5, 0.02, 0.04);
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

export function buildPlaza(lots: readonly Lot[], fillers: readonly Filler[]): Batch {
  const b = new Batch();
  b.part(BOX, M.ground, [0, -0.05, 0], [520, 0.1, 520]);
  square(b);
  boulevard(b);
  hall(b);
  lots.forEach((lot, i) => block(b, { ...lot, repo: lot }, i));
  fillers.forEach((f, i) => block(b, { ...f, repo: null }, lots.length + i));
  // A few big trees on the open ground between the square and the canal.
  for (const at of [
    [17, 0, 10],
    [6, 0, 24],
    [24, 0, -4],
  ] as V3[])
    tree(b, at, 1.3);
  canal(b);
  skyline(b);
  return b;
}

function Instances({
  geo,
  mat,
  matrices,
}: {
  geo: BufferGeometry;
  mat: Material;
  matrices: Matrix4[];
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geo, mat, matrices.length]} />;
}

export function Plaza({ lots }: { lots: Lot[] }) {
  const batches = useMemo(() => {
    const b = buildPlaza(lots, fillerLayout(lots));
    return [...b.parts].flatMap(([geo, byMat]) =>
      [...byMat].map(([mat, matrices]) => ({ geo, mat, matrices })),
    );
  }, [lots]);
  return (
    <>
      <fog attach="fog" args={[PALETTE.far, 150, 330]} />
      <hemisphereLight args={[PALETTE.skylight, PALETTE.violet, 2.2]} />
      <directionalLight position={[-30, 40, 60]} intensity={2.2} color={PALETTE.sun} />
      <directionalLight position={[40, 20, -80]} intensity={1} color={PALETTE.rose} />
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
