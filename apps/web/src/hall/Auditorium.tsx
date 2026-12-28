/**
 * The inside of a concert hall (docs/hall-design.md), after the owner's hall reference and
 * storyboards: a gold arch hung with crimson velvet, a tall window behind the stage with the
 * sunset city in it, balconies with an audience, chandeliers, rows of velvet seats and a red
 * carpet to the stage. The repo's name is painted over the arch.
 *
 * Everything here is the same for every repo except the name, the sections of the orchestra
 * and the light, which follows the repo's CI. Parts go through the shared Batch (kit.tsx).
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  type BufferGeometry,
  Color,
  type HemisphereLight,
  NoBlending,
  type PointLight,
} from "three";
import { distinctNeighbours, sceneName } from "../city/cast.ts";
import { Crowd, type Scene } from "../city/Crowd.tsx";
import {
  Batch,
  boardTexture,
  BOX,
  Clock,
  CYL,
  DOME,
  Instances,
  listed,
  ROOF,
  type V3,
} from "../city/kit.tsx";
import type { Weather } from "../city/layout.ts";
import { boardSize } from "../city/lettering.ts";
import {
  centreOf,
  chanceOf,
  isTaken,
  PODIUM,
  ROOM,
  ROWS,
  type Seat,
  SEATS,
  seatPlan,
  STAGE,
  STEPS,
} from "./room.ts";
import {
  chandelier,
  GLOBE,
  M,
  ONE,
  roses,
  sconce,
  scroll,
  type Swatch,
  TORUS,
  urn,
} from "./furnish.ts";
import { orchestra } from "./orchestra.ts";
import {
  along,
  type Arch,
  archAt,
  archTop,
  band,
  banner,
  bulge,
  curtain,
  curtainHem,
  front,
  hanging,
  ledge,
  panel,
  pianoCase,
  rib,
  seatBack,
  swag,
  swagHem,
  vault,
  wall,
} from "./shapes.ts";

/** The great arch the stage opens through. */
const OPENING: Arch = {
  x: 0,
  half: STAGE.half,
  y0: STAGE.h,
  spring: STAGE.spring,
  rise: STAGE.rise,
};

// ------------------------------------------------------------------ the stage

/** The window behind the stage: a wide middle light and one either side. */
const WINDOWS: readonly Arch[] = [
  { x: 0, half: 2.7, y0: 2.7, spring: 6.3, rise: 2.5 },
  { x: -4.75, half: 1.6, y0: 2.7, spring: 6, rise: 1.6 },
  { x: 4.75, half: 1.6, y0: 2.7, spring: 6, rise: 1.6 },
];

function stage(b: Batch) {
  const deep = STAGE.front - STAGE.back;
  const mid = (STAGE.front + STAGE.back) / 2;
  b.part(BOX, M.stage, [0, STAGE.h - 0.05, mid], [ROOM.half * 2, 0.1, deep]);
  // The front: dark panelling, a gold rail, and a carved panel in the middle.
  b.part(
    BOX,
    M.woodDark,
    [0, STAGE.h / 2 - 0.05, STAGE.front - 0.1],
    [ROOM.half * 2, STAGE.h, 0.2],
  );
  b.part(BOX, M.gold, [0, STAGE.h - 0.04, STAGE.front + 0.05], [ROOM.half * 2, 0.12, 0.12]);
  b.part(BOX, M.goldDark, [0, 0.1, STAGE.front + 0.03], [ROOM.half * 2, 0.1, 0.08]);
  for (let k = -4; k <= 4; k++) {
    if (Math.abs(k) === 4) continue;
    const x = k * 1.85;
    b.part(BOX, M.goldDark, [x, 0.55, STAGE.front + 0.01], [1.55, 0.62, 0.04]);
    b.part(BOX, k === 0 ? M.velvetDeep : M.wood, [x, 0.55, STAGE.front + 0.03], [1.45, 0.52, 0.04]);
    if (k === 0) scroll(b, [0, 0.55, STAGE.front + 0.07], 0.5);
  }
  // Footlights: small lanterns along the edge.
  for (let k = -3; k <= 3; k++) {
    const x = k * 1.85 + (k < 0 ? -0.92 : k > 0 ? 0.92 : 0);
    if (k === 0) continue;
    b.part(BOX, M.goldDark, [x, STAGE.h + 0.04, STAGE.front - 0.05], [0.2, 0.1, 0.2]);
    b.part(BOX, M.lamp, [x, STAGE.h + 0.2, STAGE.front - 0.05], [0.15, 0.22, 0.15]);
    b.part(ROOF, M.gold, [x, STAGE.h + 0.35, STAGE.front - 0.05], [0.16, 0.1, 0.16]);
  }
  // Steps up at both sides.
  for (const s of [-1, 1])
    for (let k = 0; k < 4; k++) {
      const h = (STAGE.h * (4 - k)) / 5;
      const z = STAGE.front + 0.2 + k * 0.42;
      const x = (s * (STEPS.from + STEPS.to)) / 2;
      b.part(BOX, M.carpet, [x, h / 2, z], [STEPS.to - STEPS.from, h, 0.42]);
      b.part(BOX, M.gold, [x, h, z + 0.2], [STEPS.to - STEPS.from, 0.05, 0.04]);
    }

  // Risers in half circles, so the back desks see over the front ones.
  for (const [i, row] of ROWS.entries()) {
    if (row.h === 0) continue;
    const back = i === ROWS.length - 1 ? 1.4 : 1.35;
    b.part(
      halfOval(row.rx - 0.62, row.rz - 0.7, back, row.h),
      M.riser,
      [PODIUM.x, STAGE.h, PODIUM.z],
      ONE,
    );
  }
  // The conductor's box and rail.
  b.part(CYL, M.velvetDeep, [PODIUM.x, STAGE.h + PODIUM.h / 2, PODIUM.z], [1.5, PODIUM.h, 1.5]);
  b.part(CYL, M.gold, [PODIUM.x, STAGE.h + PODIUM.h - 0.03, PODIUM.z], [1.56, 0.06, 1.56]);
  b.part(CYL, M.goldDark, [PODIUM.x, STAGE.h + 0.04, PODIUM.z], [1.6, 0.08, 1.6]);

  back(b);
  velvet(b);
  piano(b, [-4.6, STAGE.h, -7]);
}

/** Half an oval ring lying flat, `wide` across, open toward the audience: a riser. */
const rings = new Map<string, BufferGeometry>();
function halfOval(rx: number, rz: number, wide: number, h: number): BufferGeometry {
  const key = `${String(rx)}:${String(rz)}`;
  let g = rings.get(key);
  if (!g) {
    // An arch lying on its back: its band is the riser.
    g = band({ x: 0, half: rx, y0: 0, spring: 0.001, rise: rz }, wide, h).rotateX(-Math.PI / 2);
    rings.set(key, g);
  }
  return g;
}

/** The wall behind the orchestra: three arched windows onto the sunset, gold round each. */
function back(b: Batch) {
  const z = STAGE.back;
  b.part(wall(-8.2, 8.2, STAGE.h, 10.4, 0.4, WINDOWS), M.stoneDark, [0, 0, z - 0.4], ONE);
  for (const a of WINDOWS) {
    b.part(band(a, 0.24, 0.14), M.gold, [0, 0, z], ONE);
    b.part(
      band({ ...a, half: a.half + 0.32, rise: a.rise + 0.32 }, 0.1, 0.08),
      M.stoneLight,
      [0, 0, z],
      ONE,
    );
    b.part(BOX, M.gold, [a.x, a.y0 - 0.08, z + 0.1], [a.half * 2 + 0.7, 0.16, 0.3]);
    // Glazing bars: uprights, crossbars up to where the arch starts, and a fan above.
    const n = a.half > 2 ? 6 : 4;
    for (let k = 1; k < n; k++) {
      const x = a.x - a.half + (2 * a.half * k) / n;
      const top = k === n / 2 ? archTop(a) : archAt(a, x);
      const h = top - a.y0;
      b.part(BOX, M.mullion, [x, a.y0 + h / 2, z - 0.2], [k === n / 2 ? 0.1 : 0.06, h, 0.06]);
    }
    for (let y = a.y0 + 1.05; y <= a.spring + 0.05; y += 1.07)
      b.part(BOX, M.mullion, [a.x, y, z - 0.2], [a.half * 2, 0.06, 0.06]);
    const inner: Arch = { ...a, half: a.half * 0.52, rise: a.rise * 0.52, y0: a.spring };
    b.part(band(inner, 0.07, 0.06), M.mullion, [0, 0, z - 0.23], ONE);
  }
  // Panelling below the windows.
  b.part(BOX, M.wood, [0, STAGE.h + 0.75, z + 0.06], [15, 1.5, 0.1]);
  for (let k = -6; k <= 6; k++) {
    b.part(BOX, M.woodDark, [k * 1.1, STAGE.h + 0.75, z + 0.12], [0.85, 1.05, 0.04]);
  }
  b.part(BOX, M.gold, [0, STAGE.h + 1.53, z + 0.12], [15, 0.08, 0.14]);
  // The dark over the stage, behind the swags.
  b.part(BOX, M.night, [0, 10.4, -4.2], [17, 0.1, 9.4]);
  for (const s of [-1, 1]) b.part(BOX, M.velvetDark, [s * 8.2, 5.5, -4.2], [0.1, 9.8, 9.4]);
}

/** The great curtain, tied back at both sides, and swags of velvet across the top. */
function velvet(b: Batch) {
  const args = [-STAGE.half - 0.5, -0.7, 8.2, 2.9, STAGE.h] as const;
  const left = curtain(...args);
  const hem = curtainHem(...args);
  for (const s of [1, -1]) {
    b.within([0, 0, -0.55], s > 0 ? 0 : Math.PI, () => {
      b.part(left, M.velvet, [0, 0, 0], ONE);
      b.part(hem, M.gold, [0, 0, 0], ONE);
      // The cord and its tassel.
      b.part(TORUS, M.gold, [-6.3, 3.02, 0], [0.62, 1.6, 0.34]);
      b.part(TORUS, M.goldLight, [-6.3, 2.92, 0], [0.62, 1.2, 0.34]);
      b.part(CYL, M.gold, [-5.72, 2.55, s * 0.3], [0.09, 0.6, 0.09]);
      b.part(CYL, M.goldLight, [-5.72, 2.2, s * 0.3], [0.2, 0.32, 0.2]);
    });
  }
  // Side legs further back, darker, so the stage reads deep.
  const leg = hanging(1.7, 8.6, 6);
  for (const s of [-1, 1]) {
    b.part(leg, M.velvetDeep, [s * 6.55, 9.7, -3.4], ONE);
    b.part(leg, M.velvetDark, [s * 6.9, 9.7, -6.2], ONE);
  }
  // Swags along the arch: five, the middle ones highest, each with a gold fringe.
  const at = (x: number): [number, number] => [x, archAt(OPENING, x) + 0.35];
  const xs = [-6.3, -4.1, -1.45, 1.45, 4.1, 6.3];
  xs.slice(1).forEach((x, i) => {
    const from = xs[i] ?? 0;
    const drop = i === 2 ? 1.25 : i === 0 || i === 4 ? 1.9 : 1.55;
    b.part(swag(at(from), at(x), drop), M.velvet, [0, 0, -0.28], ONE);
    b.part(swagHem(at(from), at(x), drop), M.gold, [0, 0, -0.26], ONE);
  });
  for (const x of xs.slice(1, -1)) {
    const y = at(x)[1];
    b.part(CYL, M.gold, [x, y - 0.75, 0.0], [0.11, 0.75, 0.11]);
    b.part(CYL, M.goldLight, [x, y - 1.2, 0.0], [0.24, 0.34, 0.24]);
    b.part(GLOBE, M.gold, [x, y - 0.4, 0.02], [0.32, 0.32, 0.32]);
  }
}

function piano(b: Batch, at: V3) {
  b.within(at, -0.5, () => {
    const box = pianoCase(0.32);
    b.part(box, M.black, [0, 0.62, 0.4], ONE);
    // The lid, propped open.
    b.part(pianoCase(0.04), M.sheen, [-0.75, 0.96, 0.4], ONE, [0, 0, 0.62]);
    b.part(BOX, M.gold, [0, 0.9, -0.15], [1.2, 0.03, 0.8]);
    b.part(BOX, M.paper, [0, 0.72, 0.5], [1.3, 0.05, 0.16]);
    b.part(BOX, M.black, [0, 0.68, 0.52], [1.5, 0.08, 0.3]);
    for (const [x, z] of [
      [-0.62, 0.3],
      [0.62, 0.3],
      [-0.4, -1.1],
    ] as const)
      b.part(CYL, M.black, [x, 0.31, z], [0.1, 0.62, 0.1]);
    b.part(BOX, M.velvetDeep, [0, 0.45, 1.05], [0.8, 0.1, 0.36]);
    b.part(BOX, M.black, [0, 0.2, 1.05], [0.66, 0.4, 0.26]);
  });
}

// ------------------------------------------------------------------ the arch

function arch(b: Batch) {
  const top = ROOM.spring + ROOM.vault + 0.3;
  b.part(
    wall(-ROOM.half - 0.4, ROOM.half + 0.4, 0, top, 0.7, [OPENING]),
    M.stone,
    [0, 0, -0.3],
    ONE,
  );
  // Three mouldings, gold, stone and gold, with a row of small lights between them.
  b.part(band(OPENING, 0.16, 0.3), M.gold, [0, 0, 0.36], ONE);
  b.part(
    band({ ...OPENING, half: OPENING.half + 0.16, rise: OPENING.rise + 0.16 }, 0.42, 0.14),
    M.plum,
    [0, 0, 0.38],
    ONE,
  );
  b.part(
    band({ ...OPENING, half: OPENING.half + 0.58, rise: OPENING.rise + 0.58 }, 0.2, 0.24),
    M.gold,
    [0, 0, 0.38],
    ONE,
  );
  b.part(
    band({ ...OPENING, half: OPENING.half + 0.78, rise: OPENING.rise + 0.78 }, 0.14, 0.12),
    M.cream,
    [0, 0, 0.38],
    ONE,
  );
  for (const [i, [x, y]] of along(OPENING, 0.37, 46).entries())
    b.part(GLOBE, i % 2 ? M.goldLight : M.bead, [x, y, 0.55], [0.15, 0.15, 0.12]);

  for (const s of [-1, 1]) {
    // A column with a gold capital, and a banner on the wall beyond it.
    const x = s * (STAGE.half + 1.12);
    b.part(BOX, M.cream, [x, STAGE.h + 0.3, 0.75], [0.8, 0.6, 0.7]);
    b.part(CYL, M.gold, [x, STAGE.h + 0.66, 0.75], [0.72, 0.14, 0.72]);
    b.part(CYL, M.stoneLight, [x, 3.7, 0.75], [0.56, 4.2, 0.56]);
    for (let k = -2; k <= 2; k++)
      b.part(BOX, M.cream, [x + k * 0.11, 3.7, 1.03 - Math.abs(k) * 0.035], [0.045, 4.1, 0.03]);
    b.part(CYL, M.gold, [x, 5.72, 0.75], [0.7, 0.12, 0.7]);
    b.part(ROOF, M.gold, [x, 5.98, 0.75], [0.62, 0.42, 0.62], [Math.PI, 0, 0]);
    b.part(BOX, M.cream, [x, 6.28, 0.75], [1.0, 0.2, 0.8]);
    // An urn of roses on top.
    b.part(CYL, M.gold, [x, 6.5, 0.75], [0.3, 0.3, 0.3]);
    b.part(DOME, M.gold, [x, 6.98, 0.75], [0.34, 0.36, 0.34], [Math.PI, 0, 0]);
    roses(b, [x, 7.12, 0.78], 0.46, 3);
  }
  // The painted name hangs here (NamePlate); its scrolls and crown.
  const y = NAME_Y;
  scroll(b, [0, y + 0.72, 0.66], 0.85);
}

/** Where the repo's name is, over the top of the arch. */
const NAME_Y = archTop(OPENING) + 0.95;

/** The repo's name in gold capitals on a dark board, in a gold frame over the arch. */
function NamePlate({ name }: { name: string }) {
  const { map, w, h } = useMemo(() => {
    const [bw, bh] = boardSize(name);
    const k = Math.min(1.7, 6.6 / bw);
    return { map: boardTexture(name, "sun", "dark"), w: bw * k, h: bh * k };
  }, [name]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <group position={[0, NAME_Y, 0.62]}>
      <mesh position={[0, 0, -0.06]} material={M.gold}>
        <boxGeometry args={[w + 0.34, h + 0.34, 0.14]} />
      </mesh>
      <mesh position={[0, 0, -0.02]} material={M.velvetDark}>
        <boxGeometry args={[w + 0.16, h + 0.16, 0.14]} />
      </mesh>
      <mesh position={[0, 0, 0.06]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={map} blending={NoBlending} opacity={0.12} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ the house

/** One side of the house: bays of arches below, a balcony, and tall windows above. */
const BAYS = 4;
const BAY = (ROOM.back - 0.9) / BAYS;
const bayZ = (k: number) => 0.9 + BAY * (k + 0.5);

function side(b: Batch, s: 1 | -1, people: Scene[]) {
  // In this frame the wall is x across (stage at one end) and +z points into the room.
  const rot = s > 0 ? -Math.PI / 2 : Math.PI / 2;
  const mid = (0.9 + ROOM.back) / 2;
  const len = ROOM.back - 0.9;
  // Local x of a place at depth z: the frame is turned, so it runs one way or the other.
  const lx = (z: number) => (s > 0 ? z - mid : mid - z);
  b.within([s * ROOM.half, 0, mid], rot, () => {
    const low = Array.from({ length: BAYS }, (_, k): Arch => ({
      x: lx(bayZ(k)),
      half: BAY * 0.33,
      y0: 0,
      spring: 2.4,
      rise: 1.15,
    }));
    const high = low.map((a): Arch => ({ ...a, half: BAY * 0.3, y0: 5.6, spring: 7.5, rise: 1.0 }));
    b.part(
      wall(-len / 2, len / 2, 0, ROOM.spring + 0.4, 0.3, [...low, ...high]),
      M.stone,
      [0, 0, -0.3],
      ONE,
    );
    low.forEach((a, k) => {
      // Velvet in the lower arches, evening light in the upper ones.
      b.part(panel({ ...a, half: a.half + 0.5, rise: a.rise + 0.4 }), M.night, [0, 0, -0.6], ONE);
      b.part(hanging(a.half * 2, 3.5, 5), M.velvetDeep, [a.x, 3.5, -0.42], ONE);
      b.part(band(a, 0.18, 0.12), M.gold, [0, 0, 0], ONE);
      b.part(GLOBE, M.gold, [a.x, a.spring + a.rise + 0.2, 0.1], [0.42, 0.5, 0.2]);
      const h = high[k];
      if (!h) return;
      b.part(band(h, 0.16, 0.1), M.gold, [0, 0, 0], ONE);
      for (const q of [-0.5, 0, 0.5]) {
        const x = h.x + q * h.half;
        const t = archAt(h, x);
        b.part(BOX, M.mullion, [x, (h.y0 + t) / 2, -0.15], [0.06, t - h.y0, 0.05]);
      }
      for (const y of [6.3, 7, 7.7])
        b.part(BOX, M.mullion, [h.x, y, -0.15], [h.half * 2, 0.05, 0.05]);
      // A drape to one side of each window.
      b.part(hanging(0.6, 2.9, 3), M.velvet, [h.x - h.half + 0.2, 8.45, 0.08], ONE);
      b.part(hanging(0.6, 2.9, 3), M.velvet, [h.x + h.half - 0.2, 8.45, 0.08], ONE);
    });
    // Piers between the bays, with their lights.
    for (let k = 0; k <= BAYS; k++) {
      const x = lx(0.9 + BAY * k);
      b.part(BOX, M.stoneLight, [x, 2.3, 0.12], [0.62, 4.6, 0.3]);
      b.part(BOX, M.cream, [x, 0.25, 0.16], [0.78, 0.5, 0.4]);
      b.part(BOX, M.gold, [x, 4.32, 0.16], [0.76, 0.2, 0.4]);
      b.part(BOX, M.stoneLight, [x, 7.2, 0.08], [0.5, 3.6, 0.22]);
      b.part(BOX, M.gold, [x, 8.85, 0.12], [0.66, 0.2, 0.34]);
      if (k > 0 && k < BAYS) sconce(b, [x, 2.6, 0.3]);
      sconce(b, [x, 6.9, 0.22]);
    }
    b.part(BOX, M.gold, [0, ROOM.spring + 0.12, 0.1], [len, 0.24, 0.36]);
    // The balcony: one curved front to each bay.
    const w = BAY - 0.1;
    const d = ROOM.balconyDepth;
    const y = ROOM.balcony;
    low.forEach((a, k) => {
      b.within([a.x, y, 0.05], 0, () => {
        b.part(ledge(w, d, 0.16), M.stoneLight, [0, -0.16, 0], ONE);
        b.part(front(w, d * 0.94, -0.62, -0.1, 0), M.stone, [0, 0, 0], ONE);
        b.part(front(w, d + 0.06, -0.14, 0.02), M.gold, [0, 0, 0], ONE);
        b.part(front(w, d * 0.96, -0.72, -0.6), M.goldDark, [0, 0, 0], ONE);
        // Turned balusters under a gold rail.
        for (let j = 1; j < 22; j++) {
          const u = j / 22;
          const p: V3 = [(u - 0.5) * w, 0.34, bulge(u, d) - 0.03];
          b.part(CYL, M.cream, p, [0.07, 0.62, 0.07]);
          b.part(GLOBE, M.cream, [p[0], 0.24, p[2]], [0.13, 0.22, 0.13]);
        }
        b.part(front(w, d + 0.05, 0.62, 0.76), M.gold, [0, 0, 0], ONE);
        b.part(front(w, d - 0.1, 0.62, 0.76), M.goldDark, [0, 0, 0], ONE);
        b.part(ledge(w, d + 0.05, 0.04), M.goldLight, [0, 0.74, 0], ONE);
        b.part(GLOBE, M.gold, [0, -0.4, d * 0.95], [0.5, 0.42, 0.18]);
        // Roses spill over the rail.
        for (const u of k % 2 ? [0.2, 0.8] : [0.12, 0.5, 0.88]) {
          const q = bulge(u, d);
          roses(b, [(u - 0.5) * w, 0.72, q + 0.08], 0.36, 3);
          roses(b, [(u - 0.5) * w + 0.1, 0.32, q + 0.16], 0.26, 2);
        }
      });
      // The people in the box, leaning toward the stage.
      for (let j = 0; j < 4; j++) {
        const u = (j + 0.75) / 4.5;
        const seed = k * 7 + j * 3 + (s > 0 ? 5 : 0);
        if (seed % 5 === 0) continue;
        const z = bayZ(k) + (u - 0.5) * w;
        const x = s * (ROOM.half - bulge(u, d) + 0.5);
        people.push({
          who: sceneName("sit", seed),
          at: [x, y + 0.2, z],
          heading: Math.atan2(-x, -4 - z),
          offset: seed,
        });
      }
    });
  });
}

/** The end of the hall behind the audience: the doors back out to the city. */
function doors(b: Batch, people: Scene[]) {
  const a: Arch = { x: 0, half: 1.7, y0: 0, spring: 2.9, rise: 1.3 };
  b.within([0, 0, ROOM.back], Math.PI, () => {
    b.part(
      wall(-ROOM.half, ROOM.half, 0, ROOM.spring + ROOM.vault, 0.3, [a]),
      M.stone,
      [0, 0, -0.3],
      ONE,
    );
    b.part(band(a, 0.26, 0.18), M.gold, [0, 0, 0], ONE);
    b.part(panel(a), M.glass, [0, 0, -0.25], ONE);
    for (const s of [-1, 1]) {
      b.part(BOX, M.wood, [s * 0.85, 0.55, -0.12], [1.56, 1.1, 0.1]);
      b.part(BOX, M.gold, [s * 0.85, 0.55, -0.06], [1.1, 0.7, 0.03]);
      b.part(BOX, M.woodDark, [s * 0.85, 0.55, -0.04], [1.0, 0.6, 0.03]);
      for (const x of [0.06, 0.85, 1.6]) b.part(BOX, M.wood, [s * x, 1.95, -0.12], [0.1, 1.9, 0.1]);
      for (const y of [1.75, 2.35]) b.part(BOX, M.wood, [s * 0.85, y, -0.12], [1.56, 0.07, 0.08]);
      b.part(CYL, M.goldLight, [s * 0.2, 1.3, 0.0], [0.06, 0.5, 0.06]);
      sconce(b, [s * 2.7, 2.5, 0.05]);
      urn(b, [s * 3.2, 0, 0.7]);
    }
    b.part(BOX, M.wood, [0, 2.92, -0.12], [3.4, 0.14, 0.12]);
    b.part(GLOBE, M.gold, [0, 4.5, 0.15], [0.7, 0.6, 0.3]);
    scroll(b, [0, 4.5, 0.2], 0.9);
    // Piers across the wall, and velvet in the arches between them.
    for (const x of [-9, -4.6, 4.6, 9]) {
      b.part(BOX, M.stoneLight, [x, 4.5, 0.1], [0.7, 9, 0.24]);
      b.part(BOX, M.gold, [x, 4.6, 0.16], [0.86, 0.2, 0.36]);
      b.part(BOX, M.gold, [x, 9, 0.16], [0.86, 0.24, 0.36]);
    }
    for (const s of [-1, 1]) {
      const bay: Arch = { x: s * 6.8, half: 1.35, y0: 0, spring: 2.4, rise: 1.15 };
      b.part(band(bay, 0.18, 0.12), M.gold, [0, 0, 0], ONE);
      b.part(panel(bay), M.night, [0, 0, 0], ONE);
      b.part(hanging(2.6, 3.1, 5), M.velvetDeep, [bay.x, 3.1, 0.12], ONE);
    }
    // The gallery over the doors, its people, and a great rose window above them.
    const w = 8.6;
    b.within([0, ROOM.balcony + 0.35, 0.05], 0, () => {
      const d = 1.2;
      b.part(ledge(w, d, 0.16), M.stoneLight, [0, -0.16, 0], ONE);
      b.part(front(w, d, -0.5, -0.1), M.stoneLight, [0, 0, 0], ONE);
      b.part(front(w, d + 0.06, -0.14, 0.02), M.gold, [0, 0, 0], ONE);
      b.part(front(w, d + 0.02, -0.6, -0.48), M.goldDark, [0, 0, 0], ONE);
      for (let j = 1; j < 38; j++) {
        const u = j / 38;
        b.part(CYL, M.cream, [(u - 0.5) * w, 0.34, bulge(u, d) - 0.03], [0.08, 0.62, 0.08]);
      }
      b.part(front(w, d + 0.05, 0.62, 0.76), M.gold, [0, 0, 0], ONE);
      b.part(ledge(w, d + 0.05, 0.04), M.goldLight, [0, 0.74, 0], ONE);
      for (const u of [0.1, 0.36, 0.64, 0.9])
        roses(b, [(u - 0.5) * w, 0.72, bulge(u, d) + 0.08], 0.36, 3);
    });
    const rose: Arch = { x: 0, half: 1.7, y0: 9.5, spring: 9.5, rise: 1.7 };
    for (const turn of [0, Math.PI]) {
      b.part(panel(rose), M.glass, [0, turn ? 19 : 0, 0], ONE, [0, 0, turn]);
      b.part(band(rose, 0.26, 0.16), M.gold, [0, turn ? 19 : 0, 0], ONE, [0, 0, turn]);
    }
    for (let k = 0; k < 6; k++)
      b.part(BOX, M.mullion, [0, 9.5, 0.08], [3.4, 0.07, 0.05], [0, 0, (k * Math.PI) / 6]);
    b.part(TORUS, M.gold, [0, 9.5, 0.1], [0.7, 1.4, 0.7], [Math.PI / 2, 0, 0]);
  });
  for (let k = 0; k < 7; k++) {
    const x = (k - 3) * 1.1;
    people.push({
      who: sceneName("sit", k * 11 + 4),
      at: [x, ROOM.balcony + 0.55, ROOM.back - 0.6],
      heading: Math.PI,
      offset: k * 2.3,
    });
  }
}

function house(b: Batch, people: Scene[]) {
  b.part(BOX, M.floor, [0, -0.05, ROOM.back / 2 + 0.5], [ROOM.half * 2, 0.1, ROOM.back]);
  // The carpet up the aisle, bordered in gold, with a diamond every metre or so.
  const z0 = STAGE.front + 0.1;
  const len = ROOM.back - z0;
  b.part(BOX, M.goldDark, [0, 0.012, z0 + len / 2], [2.3, 0.02, len]);
  b.part(BOX, M.carpet, [0, 0.018, z0 + len / 2], [2.1, 0.02, len]);
  for (const s of [-1, 1]) {
    b.part(BOX, M.carpetDark, [s * 0.86, 0.024, z0 + len / 2], [0.16, 0.02, len]);
    b.part(BOX, M.gold, [s * 0.74, 0.026, z0 + len / 2], [0.05, 0.02, len]);
  }
  for (let z = z0 + 0.7; z < ROOM.back - 0.4; z += 1.25) {
    b.part(BOX, M.gold, [0, 0.026, z], [0.5, 0.02, 0.5], [0, Math.PI / 4, 0]);
    b.part(BOX, M.carpetDark, [0, 0.03, z], [0.38, 0.02, 0.38], [0, Math.PI / 4, 0]);
    b.part(BOX, M.gold, [0, 0.034, z], [0.14, 0.02, 0.14], [0, Math.PI / 4, 0]);
  }

  const backs = { rim: seatBack(0.035, 0.07), pad: seatBack(-0.02, 0.15) };
  for (const seat of seatPlan()) {
    b.within([seat.x, 0, seat.z], 0, () => {
      b.part(backs.rim, M.gold, [0, 0, 0.32], ONE);
      b.part(backs.pad, M.seat, [0, 0, 0.32], ONE);
      b.part(BOX, M.seatDark, [0, 0.36, 0], [0.6, 0.14, 0.52]);
      b.part(BOX, M.wood, [-0.37, 0.5, 0.05], [0.09, 0.08, 0.5]);
      b.part(BOX, M.woodDark, [-0.37, 0.24, 0.05], [0.07, 0.48, 0.4]);
      if (seat.k === SEATS.perRow - 1 || seat.k === -1) {
        b.part(BOX, M.wood, [0.37, 0.5, 0.05], [0.09, 0.08, 0.5]);
        b.part(BOX, M.woodDark, [0.37, 0.24, 0.05], [0.07, 0.48, 0.4]);
      }
    });
    const roll = chanceOf(seat);
    if (isTaken(seat))
      people.push({
        who: sceneName("sit", seat.row * 31 + seat.k * 17 + 101),
        at: [seat.x, 0.02, seat.z],
        heading: Math.PI + (roll - 0.3) * 0.3,
        offset: roll * 20,
      });
  }

  side(b, -1, people);
  side(b, 1, people);
  doors(b, people);

  // The vault: plum panels between gold ribs.
  b.part(vault(ROOM.half, ROOM.spring + 0.2, ROOM.vault, 0.3, ROOM.back), M.vault, [0, 0, 0], ONE);
  const ribs = rib(ROOM.half, ROOM.spring + 0.2, ROOM.vault, 0.12);
  for (let k = 0; k <= BAYS * 2; k++)
    b.part(ribs, k % 2 ? M.goldDark : M.gold, [0, 0, 0.9 + (BAY * k) / 2], ONE);
  for (const t of [0.25, 0.5, 0.75]) {
    const a = Math.PI * t;
    b.part(
      BOX,
      M.goldDark,
      [
        (ROOM.half - 0.08) * Math.cos(a),
        ROOM.spring + 0.2 + (ROOM.vault - 0.08) * Math.sin(a),
        ROOM.back / 2,
      ],
      [0.14, 0.14, ROOM.back - 1],
    );
  }

  chandelier(b, [-4.3, 7.1, 3.4], 0.95);
  chandelier(b, [4.3, 7.1, 3.4], 0.95);
  chandelier(b, [0, 9.6, 9], 1.7);

  // Banners beside the arch, a gold lyre on each.
  for (const s of [-1, 1]) {
    const x = s * (ROOM.half - 0.55);
    b.within([x, 4.35, 1.0], 0, () => {
      b.part(banner(0.46, 2.9, 0.03), M.gold, [0, 0, 0], ONE);
      b.part(banner(0.4, 2.76, 0.03), M.velvetDeep, [0, -0.04, 0.02], ONE);
      b.part(CYL, M.gold, [0, 0.02, 0.02], [0.07, 1.1, 0.07], [0, 0, Math.PI / 2]);
      b.part(TORUS, M.goldLight, [0, -1.15, 0.07], [0.17, 0.8, 0.22], [Math.PI / 2, 0, 0]);
      for (const k of [-1, 0, 1])
        b.part(BOX, M.goldLight, [k * 0.06, -1.15, 0.07], [0.02, 0.4, 0.02]);
      b.part(BOX, M.goldLight, [0, -1.42, 0.07], [0.26, 0.05, 0.03]);
    });
  }
}

/** The city outside the stage window: rooftops in the dusk, a dome, a spire, lit windows. */
function outside(b: Batch) {
  b.part(BOX, M.ground, [0, -0.6, -60], [200, 0.2, 100]);
  const rnd = (k: number) => Math.abs(Math.sin(k * 78.233) * 43758.5453) % 1;
  for (let k = 0; k < 44; k++) {
    const row = k % 2;
    const x = -46 + k * 2.15;
    const z = row ? -58 : -42;
    const h = (row ? 6 : 3.6) + rnd(k) * 1.8;
    const w = 3 + rnd(k + 9) * 1.6;
    b.part(BOX, row ? M.farWarm : M.far, [x, h / 2, z], [w, h, 4]);
    b.part(ROOF, M.farDark, [x, h + 0.7, z], [w, 1.4, 4]);
    b.part(BOX, M.farDark, [x + w * 0.25, h + 1.6, z], [0.5, 1.2, 0.5]);
    for (let j = 0; j < 7; j++) {
      if (rnd(k * 13 + j) < 0.45) continue;
      b.part(
        BOX,
        M.glass,
        [x + ((j % 3) - 1) * w * 0.28, h - 1 - Math.floor(j / 3) * 1.6, z + 2.02],
        [0.42, 0.7, 0.04],
      );
    }
  }
  // An invented domed hall, and a church spire.
  b.part(BOX, M.farDark, [7, 4, -74], [9, 8, 6]);
  b.part(CYL, M.far, [7, 9.4, -74], [6.6, 3, 6.6]);
  b.part(DOME, M.farDark, [7, 10.8, -74], [3.3, 4.1, 3.3]);
  b.part(CYL, M.far, [7, 15.2, -74], [0.9, 1.6, 0.9]);
  b.part(ROOF, M.farDark, [7, 17.2, -74], [0.6, 2.6, 0.6]);
  b.part(BOX, M.farDark, [-13, 6, -74], [2.6, 12, 2.6]);
  b.part(ROOF, M.farDark, [-13, 14, -74], [2, 5, 2]);
}

// ------------------------------------------------------------------ light

/**
 * The hall's light says how the repo is, quietly: warm and steady unless its CI is failing
 * or not known; then dimmer and cooler. No CI at all is the ordinary warm light: having none
 * is not a failure (docs/concert-halls-brief.md, 13).
 */
interface Mood {
  sky: Swatch;
  ground: Swatch;
  fill: number;
  key: Swatch;
  power: number;
}
const WARM: Mood = { sky: "#d2b0d4", ground: "#505487", fill: 1.5, key: "#f5b669", power: 1 };
const COOL: Mood = { sky: "#b3a8d3", ground: "#4d3d9c", fill: 1.05, key: "#d2b0d4", power: 0.62 };
export const moodFor = (w: Weather): Mood => (w === "rain" || w === "fog" ? COOL : WARM);

/** The lights, and a pool of light that moves to the section being looked at. */
function Lights({ weather, spot }: { weather: Weather; spot: V3 | null }) {
  const mood = moodFor(weather);
  const follow = useRef<PointLight>(null);
  const fill = useRef<HemisphereLight>(null);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 5);
    const l = follow.current;
    if (l) {
      if (spot) {
        l.position.x += (spot[0] - l.position.x) * k;
        l.position.z += (spot[2] + 1.4 - l.position.z) * k;
      }
      l.intensity += ((spot ? 13 : 0) - l.intensity) * k;
    }
    // The rest of the hall dims a little, and nobody disappears.
    if (fill.current)
      fill.current.intensity += (mood.fill * (spot ? 0.72 : 1) - fill.current.intensity) * k;
  });
  return (
    <>
      <hemisphereLight ref={fill} args={[mood.sky, mood.ground, mood.fill]} />
      <directionalLight position={[-5, 11, 14]} intensity={0.8 * mood.power} color={mood.key} />
      {/* The stage light, the two chandeliers before it, and the sunset through the window. */}
      <pointLight
        position={[0, 5.4, 0.6]}
        intensity={46 * mood.power}
        color="#ffe08a"
        decay={1.7}
      />
      <pointLight position={[-4.3, 6.4, 3.8]} intensity={24 * mood.power} color="#f5b669" />
      <pointLight position={[4.3, 6.4, 3.8]} intensity={24 * mood.power} color="#f5b669" />
      <directionalLight position={[-3, 5, -20]} intensity={0.3} color="#ee85df" />
      <pointLight ref={follow} position={[0, 5.2, -2]} intensity={0} color="#fff1b8" decay={1.6} />
    </>
  );
}

export interface AuditoriumProps {
  name: string;
  seats: readonly Seat[];
  /** The repo had commits lately, so the players of the beat are there. */
  beat: boolean;
  weather: Weather;
  /** The section being looked at, or null for the whole orchestra. */
  selected: number | null;
  still: boolean;
}

export function Auditorium({ name, seats, beat, weather, selected, still }: AuditoriumProps) {
  const { batches, scenes } = useMemo(() => {
    const b = new Batch();
    const audience: Scene[] = [];
    const players: Scene[] = [];
    stage(b);
    arch(b);
    house(b, audience);
    outside(b);
    orchestra(b, seats, beat, players);
    return {
      batches: listed(b),
      scenes: [...distinctNeighbours(audience, 1.6), ...players],
    };
  }, [seats, beat]);
  const spot = useMemo(
    () => (selected === null ? null : centreOf(seats, selected)),
    [seats, selected],
  );
  return (
    <>
      <Clock still={still} />
      <color attach="background" args={[new Color("#17132a")]} />
      <Lights weather={weather} spot={spot} />
      <NamePlate name={name} />
      <Crowd strolls={NOBODY} scenes={scenes} />
      {batches.map(([geo, mat, matrices]) => (
        <Instances key={`${geo.uuid}:${mat.uuid}`} geo={geo} mat={mat} matrices={matrices} />
      ))}
    </>
  );
}

const NOBODY: never[] = [];
