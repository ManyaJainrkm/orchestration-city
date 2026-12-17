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
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import {
  BOULEVARD_HALF_WIDTH,
  CANAL_Z,
  type Filler,
  fillerLayout,
  HALL_Z,
  type Lot,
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
/** Half a tube, for the arch under the bridge. */
const ARCH = new CylinderGeometry(1, 1, 1, 10, 1, true, 0, Math.PI);

// Lit surfaces take the sunset light; glowing ones ignore it.
const lit = (c: PaletteName) => new MeshLambertMaterial({ color: PALETTE[c], flatShading: true });
// Glowing surfaces shine through the haze, so fog leaves them alone.
const glow = (c: PaletteName) => new MeshBasicMaterial({ color: PALETTE[c], fog: false });
const M = {
  ground: lit("cobble"),
  square: lit("peach"),
  paving: lit("cream"),
  stone: lit("stone"),
  cream: lit("cream"),
  shade: lit("shade"),
  slate: lit("slate"),
  iron: lit("night"),
  awning: lit("awning"),
  leaf: lit("leaf"),
  leafDark: lit("leafDark"),
  far: lit("mauve"),
  farDark: lit("purple"),
  frost: lit("frost"),
  cloud: lit("frost"),
  dark: lit("slateDark"),
  arch: new MeshLambertMaterial({ color: PALETTE.shade, flatShading: true, side: DoubleSide }),
  mist: glow("frost"),
  window: glow("gold"),
  lamp: glow("glow"),
  sun: glow("sun"),
  water: glow("water"),
  waterLight: glow("waterLight"),
  gold: glow("gold"),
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

function block(b: Batch, s: BlockSpec, n: number) {
  const top = GROUND_FLOOR + s.storeys * STOREY;
  const front = BLOCK_D / 2;
  const pane = (i: number) =>
    s.repo?.classified ? M.frost : s.repo || litWindow(n * 97 + i) ? M.window : M.dark;
  b.within([s.x, 0, s.z], s.rotY, () => {
    b.part(BOX, M.cream, [0, top / 2, 0], [BLOCK_W, top, BLOCK_D]);
    b.part(ROOF, M.slate, [0, top + 1.6, 0], [BLOCK_W * 1.02, 3.2, BLOCK_D * 1.02]);
    b.part(BOX, M.shade, [-2.5, top + 3.4, -1], [0.8, 1.6, 0.8]);
    b.part(BOX, M.shade, [2.8, top + 3.2, 1], [0.8, 1.4, 0.8]);
    // Upper storeys: windows on every side, and a balcony rail along the front.
    const side = BLOCK_W / 2;
    for (let f = 0; f < s.storeys; f++) {
      const y = GROUND_FLOOR + f * STOREY + 1.7;
      WINDOW_X.forEach((x, i) => {
        b.part(BOX, pane(f * 16 + i), [x, y, front + 0.05], [1.1, 1.8, 0.1]);
        b.part(BOX, pane(f * 16 + 4 + i), [x, y, -front - 0.05], [1.1, 1.8, 0.1]);
      });
      SIDE_Z.forEach((z, i) => {
        b.part(BOX, pane(f * 16 + 8 + i), [side + 0.05, y, z], [0.1, 1.8, 1.1]);
        b.part(BOX, pane(f * 16 + 12 + i), [-side - 0.05, y, z], [0.1, 1.8, 1.1]);
      });
      b.part(BOX, M.iron, [0, y - 1.15, front + 0.35], [BLOCK_W - 0.6, 0.3, 0.7]);
    }
    // Dormers, shop windows and a door.
    [-2.5, 2.5].forEach((x, i) =>
      b.part(BOX, pane(50 + i), [x, top + 1.3, front - 0.4], [1, 1.2, 0.2]),
    );
    [-3.3, 3.3].forEach((x, i) =>
      b.part(BOX, pane(60 + i), [x, 1.8, front + 0.05], [2.2, 2.6, 0.1]),
    );
    b.part(BOX, M.shade, [0, 1.5, front + 0.05], [1.6, 3, 0.1]);
    if (s.repo) {
      // The cafe awning that carries the repo's name (the sign itself is DOM).
      if (!s.repo.classified)
        b.part(BOX, M.awning, [0, 3.6, front + 1.1], [BLOCK_W - 0.4, 0.2, 2.4], [0.45, 0, 0]);
      weather(b, s.repo.weather, top + 7);
    }
  });
}

function hall(b: Batch) {
  // The concert hall at the end of the boulevard, facing the square. Invented, not a replica.
  b.within([0, 0, HALL_Z - 11], 0, () => {
    // Wings, cornice and the central pavilion with its dome.
    b.part(BOX, M.cream, [0, 12, 0], [52, 24, 22]);
    b.part(BOX, M.slate, [0, 25.5, 0], [52.6, 3, 22.6]);
    b.part(BOX, M.cream, [0, 17, 12], [22, 34, 2.4]);
    b.part(BOX, M.slate, [0, 34.8, 6], [22.6, 1.6, 15]);
    b.part(DOME, M.slate, [0, 35.5, 4], [12, 12, 12]);
    b.part(DOME, M.gold, [0, 47.2, 4], [1.6, 2, 1.6]);
    b.part(CYL, M.gold, [0, 49.5, 4], [0.5, 3, 0.5]);
    // Arched windows on the pavilion and the wings.
    [-7.5, -2.5, 2.5, 7.5].forEach((x) => {
      b.part(BOX, M.window, [x, 13, 13.25], [3, 11, 0.1]);
      b.part(CYL, M.window, [x, 18.5, 13.25], [3, 0.1, 3], [Math.PI / 2, 0, 0]);
    });
    [-22, -18, -14, 14, 18, 22].forEach((x) => {
      b.part(BOX, M.window, [x, 9, 11.05], [2, 6, 0.1]);
      b.part(BOX, M.window, [x, 18, 11.05], [2, 4, 0.1]);
    });
    // Treble-clef banners either side of the windows.
    [-10.2, 10.2].forEach((x) => {
      b.part(BOX, M.awning, [x, 17, 13.35], [2, 12, 0.15]);
      b.part(BOX, M.gold, [x, 18, 13.45], [0.6, 2.4, 0.1]);
    });
    // Steps, the red carpet and two lamps.
    for (let i = 0; i < 4; i++)
      b.part(BOX, M.stone, [0, 0.25 + i * 0.5, 17 - i], [26 - i * 2, 0.5, 2]);
    b.part(BOX, M.awning, [0, 1.05, 16], [3.4, 2.2, 5]);
    lamp(b, [-14, 0, 17]);
    lamp(b, [14, 0, 17]);
  });
}

function boulevard(b: Batch) {
  const z0 = -SQUARE_RADIUS + 2;
  const length = z0 - (HALL_Z + 2);
  b.part(BOX, M.paving, [0, 0.02, z0 - length / 2], [BOULEVARD_HALF_WIDTH * 2, 0.04, length]);
  for (let i = 0, z = z0 - 4; z > HALL_Z + 4; i++, z -= 8) {
    for (const side of [-1, 1]) {
      if (i % 2 === 0) lamp(b, [side * (BOULEVARD_HALF_WIDTH + 0.8), 0, z]);
      else tree(b, [side * (BOULEVARD_HALF_WIDTH + 2), 0, z]);
    }
  }
}

function canal(b: Batch) {
  const z = CANAL_Z;
  b.part(BOX, M.water, [0, -0.9, z], [240, 0.1, 8]);
  b.part(BOX, M.stone, [0, -0.4, z - 4.25], [240, 1, 0.5]);
  b.part(BOX, M.stone, [0, -0.4, z + 4.25], [240, 1, 0.5]);
  // The far bank, toward the camera.
  b.part(BOX, M.ground, [0, -0.05, z + 30], [240, 0.1, 52]);
  // A stone bridge on the boulevard's axis.
  b.part(BOX, M.stone, [0, 0.35, z], [8, 0.7, 11]);
  b.part(BOX, M.stone, [-3.8, 1, z], [0.4, 1, 11]);
  b.part(BOX, M.stone, [3.8, 1, z], [0.4, 1, 11]);
  // The arch: a half tube along the canal, its crown just under the deck.
  b.part(ARCH, M.arch, [0, -3.5, z], [3.6, 8, 3.6], [0, 0, Math.PI / 2]);
  // Lamps along the quay, and trees and lamps in the strip between the square and the canal.
  for (const x of [-46, -30, -14, 14, 30, 46]) lamp(b, [x, 0, z - 5.2]);
  for (const x of [-22, -9, 9, 22]) tree(b, [x, 0, 17], 1.1);
  for (const x of [-15.5, 15.5]) lamp(b, [x, 0, 16]);
}

function skyline(b: Batch) {
  // Invented silhouettes only (PLAN 8: real landmarks are an open decision).
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = -170, i = 0; x <= 170; x += 9, i++) {
    const h = 10 + rand() * 18;
    const z = -125 - rand() * 30;
    b.part(BOX, i % 3 === 0 ? M.farDark : M.far, [x, h / 2, z], [8 + rand() * 4, h, 8]);
    if (rand() < 0.12) b.part(DOME, M.far, [x, h, z], [4, 5, 4]);
  }
}

const GROUND_BACK = -170;

export function buildPlaza(lots: readonly Lot[], fillers: readonly Filler[]): Batch {
  const b = new Batch();
  b.part(
    BOX,
    M.ground,
    [0, -0.05, (GROUND_BACK + CANAL_Z - 4.5) / 2],
    [240, 0.1, CANAL_Z - 4.5 - GROUND_BACK],
  );
  square(b);
  boulevard(b);
  hall(b);
  lots.forEach((lot, i) => block(b, { ...lot, repo: lot }, i));
  fillers.forEach((f, i) => block(b, { ...f, repo: null }, lots.length + i));
  for (const at of [
    [-24, 0, 8],
    [24, 0, 6],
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
      <fog attach="fog" args={[PALETTE.mauve, 90, 240]} />
      <hemisphereLight args={[PALETTE.peach, PALETTE.purple, 3]} />
      <directionalLight position={[-30, 40, 60]} intensity={2.4} color={PALETTE.sun} />
      <directionalLight position={[40, 20, -80]} intensity={1.2} color={PALETTE.pink} />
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
