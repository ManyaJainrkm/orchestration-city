/**
 * The gallery's room (docs/gallery-design.md): eight walls of deep blue over cream panelling,
 * an iron and glass roof open to the sunset, a parquet floor with a carpet from the doors,
 * round velvet sofas, ropes on brass posts, and a gold frame with its own lamp for every
 * picture. The room is the same whatever hangs in it. Parts go through the shared Batch.
 */
import { useFrame } from "@react-three/fiber";
import { type RefObject, useMemo } from "react";
import { Color, type Group, type Material, NoBlending, type Texture } from "three";
import { distinctNeighbours, sceneName } from "../city/cast.ts";
import type { Activity } from "../city/characters.ts";
import { Crowd, type Scene } from "../city/Crowd.tsx";
import {
  BALL_GLOW,
  Batch,
  BOX,
  Clock,
  CYL,
  hex,
  Instances,
  listed,
  ROOF,
  type V3,
} from "../city/kit.tsx";
import {
  chandelier,
  GLOBE,
  M,
  ONE,
  roses,
  sconce,
  scroll,
  soft,
  TORUS,
  urn,
} from "../hall/furnish.ts";
import { type Arch, band, panel, wall } from "../hall/shapes.ts";
import { DOORS, onWall, ROPE, SALON, SOFA_R, SOFAS, type Spot, WALLS, type Wall } from "./plan.ts";
import type { Moving } from "./screens.ts";

const G = {
  blue: soft("#2d3c75", 0.3),
  blueLight: soft("#505487", 0.2),
  cream: soft("#e3b3a4", 0.2),
  creamLight: soft("#fcc8a3", 0.16),
  iron: hex("#505487"),
  ironDark: hex("#2f3271"),
  rope: hex("#ae3b41"),
  plaque: hex("#f7cd83"),
};

const { wall: H, roof: RISE } = SALON;
/** Where the panelling stops and the blue begins. */
const DADO = 1.15;

/** A straight bar between two points. */
function beam(b: Batch, from: V3, to: V3, thick: number, mat: Material) {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const flat = Math.hypot(dx, dz);
  b.within(
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
    Math.atan2(dx, dz),
    () =>
      b.part(
        BOX,
        mat,
        [0, 0, 0],
        [thick, thick, Math.hypot(flat, dy) + thick * 0.5],
        [-Math.atan2(dy, flat), 0, 0],
      ),
  );
}

// ------------------------------------------------------------------ the room

function oneWall(b: Batch, w: Wall, doors: boolean) {
  b.within(w.at, w.rotY, () => {
    const opening: Arch = { x: 0, half: 1.6, y0: 0, spring: 2.7, rise: 1.2 };
    const ends: readonly (readonly [number, number])[] = doors
      ? [
          [-w.w / 2, -DOORS],
          [DOORS, w.w / 2],
        ]
      : [[-w.w / 2, w.w / 2]];
    if (doors) {
      b.part(wall(-w.w / 2, w.w / 2, 0, H, 0.3, [opening]), G.blue, [0, 0, -0.3], ONE);
      entrance(b, opening);
    } else b.part(BOX, G.blue, [0, H / 2, -0.15], [w.w + 0.3, H, 0.3]);
    for (const [x0, x1] of ends) {
      const len = x1 - x0;
      const mid = (x0 + x1) / 2;
      // Panelling: a base, a rail, and raised panels between them.
      b.part(BOX, G.cream, [mid, DADO / 2, 0.03], [len, DADO, 0.06]);
      b.part(BOX, M.stoneLight, [mid, 0.11, 0.07], [len, 0.22, 0.14]);
      b.part(BOX, M.gold, [mid, DADO, 0.08], [len, 0.08, 0.16]);
      const n = Math.max(1, Math.round(len / 1.3));
      for (let k = 0; k < n; k++) {
        const x = x0 + (len * (k + 0.5)) / n;
        b.part(BOX, M.stoneLight, [x, 0.67, 0.07], [len / n - 0.24, 0.64, 0.02]);
        b.part(BOX, G.creamLight, [x, 0.67, 0.085], [len / n - 0.34, 0.54, 0.02]);
      }
    }
    // The picture rail, a frieze of gold bosses, and the cornice the roof stands on.
    b.part(BOX, M.goldDark, [0, H - 0.95, 0.05], [w.w, 0.07, 0.1]);
    b.part(BOX, G.blueLight, [0, H - 0.6, 0.03], [w.w, 0.62, 0.06]);
    const n = Math.round(w.w / 0.95);
    for (let k = 0; k < n; k++) {
      const x = -w.w / 2 + (w.w * (k + 0.5)) / n;
      b.part(GLOBE, M.gold, [x, H - 0.6, 0.07], [0.26, 0.26, 0.08]);
      b.part(BOX, M.goldDark, [x + w.w / n / 2, H - 0.6, 0.07], [0.05, 0.42, 0.04]);
    }
    b.part(BOX, G.cream, [0, H - 0.14, 0.14], [w.w + 0.2, 0.3, 0.4]);
    b.part(BOX, M.gold, [0, H + 0.04, 0.2], [w.w + 0.3, 0.1, 0.54]);
  });
}

/** The doors back to the city, warm light behind the glass. */
function entrance(b: Batch, a: Arch) {
  b.part(band(a, 0.24, 0.18), M.gold, [0, 0, 0], ONE);
  b.part(panel(a), M.glass, [0, 0, -0.26], ONE);
  for (const s of [-1, 1]) {
    b.part(BOX, M.wood, [s * 0.8, 0.55, -0.12], [1.5, 1.1, 0.1]);
    b.part(BOX, M.gold, [s * 0.8, 0.55, -0.06], [1.05, 0.7, 0.03]);
    b.part(BOX, M.woodDark, [s * 0.8, 0.55, -0.04], [0.95, 0.6, 0.03]);
    for (const x of [0.06, 0.8, 1.54]) b.part(BOX, M.wood, [s * x, 1.9, -0.12], [0.1, 1.8, 0.1]);
    for (const y of [1.7, 2.25]) b.part(BOX, M.wood, [s * 0.8, y, -0.12], [1.5, 0.07, 0.08]);
    b.part(CYL, M.goldLight, [s * 0.2, 1.25, 0], [0.06, 0.5, 0.06]);
  }
  b.part(BOX, M.wood, [0, 2.72, -0.12], [3.2, 0.14, 0.12]);
  scroll(b, [0, 4.35, 0.12], 0.8);
}

/** Where two walls meet: the eight corners, going round. */
const CORNERS: readonly V3[] = (
  ["back", "backRight", "right", "frontRight", "front", "frontLeft", "left", "backLeft"] as const
).map((k) => onWall(WALLS[k], -WALLS[k].w / 2, 0, 0));

const MIDDLE: V3 = [0, 0, (SALON.back + SALON.front) / 2];

function pillars(b: Batch) {
  for (const [x, , z] of CORNERS) {
    // A little into the room, so the column stands before the corner.
    const len = Math.hypot(MIDDLE[0] - x, MIDDLE[2] - z);
    const px = x + ((MIDDLE[0] - x) / len) * 0.22;
    const pz = z + ((MIDDLE[2] - z) / len) * 0.22;
    b.part(CYL, G.cream, [px, 0.4, pz], [0.74, 0.8, 0.74]);
    b.part(CYL, M.gold, [px, 0.84, pz], [0.68, 0.1, 0.68]);
    b.part(CYL, G.creamLight, [px, H / 2 + 0.3, pz], [0.48, H - 1.5, 0.48]);
    b.part(CYL, M.gold, [px, H - 0.78, pz], [0.64, 0.12, 0.64]);
    b.part(ROOF, M.gold, [px, H - 0.53, pz], [0.56, 0.4, 0.56], [Math.PI, 0, 0]);
  }
}

/** The roof: iron ribs curving up from the cornice to a ring, bars between, sky beyond. */
function roof(b: Batch) {
  const RING = 1.7;
  const STEPS = 5;
  const feet = CORNERS.flatMap((c, i): V3[] => {
    const d = CORNERS[(i + 1) % CORNERS.length] ?? c;
    const parts = Math.hypot(d[0] - c[0], d[2] - c[2]) > 10 ? 4 : 2;
    return Array.from({ length: parts }, (_, k) => [
      c[0] + ((d[0] - c[0]) * k) / parts,
      0,
      c[2] + ((d[2] - c[2]) * k) / parts,
    ]);
  });
  const at = (foot: V3, u: number): V3 => {
    const [dx, dz] = [foot[0] - MIDDLE[0], foot[2] - MIDDLE[2]];
    const len = Math.hypot(dx, dz);
    const a = (u * Math.PI) / 2;
    const r = RING + (len - RING) * Math.cos(a);
    return [MIDDLE[0] + (dx / len) * r, H + 0.05 + RISE * Math.sin(a), MIDDLE[2] + (dz / len) * r];
  };
  feet.forEach((foot, i) => {
    const next = feet[(i + 1) % feet.length] ?? foot;
    const main = CORNERS.some((c) => Math.hypot(c[0] - foot[0], c[2] - foot[2]) < 0.01);
    for (let k = 0; k < STEPS; k++) {
      const [u, v] = [k / STEPS, (k + 1) / STEPS];
      beam(b, at(foot, u), at(foot, v), main ? 0.17 : 0.09, main ? G.ironDark : G.iron);
      beam(b, at(foot, v), at(next, v), k === STEPS - 1 ? 0.16 : 0.07, G.iron);
    }
  });
}

function floor(b: Batch) {
  const [z0, z1] = [SALON.back, SALON.front];
  const mid = (z0 + z1) / 2;
  b.part(BOX, M.floor, [0, -0.05, mid], [SALON.half * 2, 0.1, z1 - z0]);
  // A darker border under the ropes, and the carpet from the doors to the far wall.
  for (const w of Object.values(WALLS))
    b.within(w.at, w.rotY, () =>
      b.part(BOX, M.woodDark, [0, 0.006, ROPE + 0.2], [w.w - 0.7, 0.012, 0.12]),
    );
  const [from, to] = [z0 + 1.7, z1 - 0.1];
  const len = to - from;
  const cz = (from + to) / 2;
  b.part(BOX, M.goldDark, [0, 0.012, cz], [2.5, 0.02, len]);
  b.part(BOX, M.carpet, [0, 0.018, cz], [2.3, 0.02, len - 0.16]);
  for (const s of [-1, 1]) b.part(BOX, M.gold, [s * 0.9, 0.024, cz], [0.06, 0.02, len - 0.5]);
  for (let z = from + 0.8; z < to - 0.5; z += 1.3) {
    b.part(BOX, M.gold, [0, 0.026, z], [0.5, 0.02, 0.5], [0, Math.PI / 4, 0]);
    b.part(BOX, M.carpetDark, [0, 0.03, z], [0.36, 0.02, 0.36], [0, Math.PI / 4, 0]);
  }
}

/** A round velvet sofa with an urn of roses rising from its middle. */
function sofa(b: Batch, x: number, z: number) {
  b.within([x, 0, z], 0, () => {
    b.part(CYL, M.goldDark, [0, 0.03, 0], [SOFA_R * 2.35, 0.02, SOFA_R * 2.35]);
    b.part(CYL, M.velvetDeep, [0, 0.036, 0], [SOFA_R * 2.25, 0.02, SOFA_R * 2.25]);
    b.part(CYL, M.gold, [0, 0.14, 0], [SOFA_R * 1.9, 0.1, SOFA_R * 1.9]);
    b.part(CYL, M.velvet, [0, 0.32, 0], [SOFA_R * 1.96, 0.26, SOFA_R * 1.96]);
    b.part(CYL, M.velvetDeep, [0, 0.66, 0], [SOFA_R * 0.95, 0.46, SOFA_R * 0.95]);
    b.part(CYL, M.gold, [0, 0.9, 0], [SOFA_R * 1.02, 0.06, SOFA_R * 1.02]);
    b.part(CYL, M.gold, [0, 1.02, 0], [0.24, 0.2, 0.24]);
    b.part(GLOBE, M.gold, [0, 1.22, 0], [0.62, 0.4, 0.62]);
    roses(b, [0, 1.36, 0], 0.36, 5);
  });
}

/** Brass posts and a sagging velvet rope in front of a wall, open where the doors are. */
function ropes(b: Batch, w: Wall, doors: boolean) {
  b.within(w.at, w.rotY, () => {
    // Shorter than the wall, since the ropes of two walls meet at the corner between them.
    const reach = w.w / 2 - ROPE * Math.tan(Math.PI / 8);
    const runs = doors
      ? ([
          [-reach, -DOORS - 0.1],
          [DOORS + 0.1, reach],
        ] as const)
      : ([[-reach, reach]] as const);
    for (const [x0, x1] of runs) {
      const n = Math.max(1, Math.round((x1 - x0) / 1.9));
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n;
        b.part(CYL, M.goldDark, [x, 0.03, ROPE], [0.3, 0.06, 0.3]);
        b.part(CYL, M.gold, [x, 0.42, ROPE], [0.07, 0.8, 0.07]);
        b.part(GLOBE, M.goldLight, [x, 0.86, ROPE], [0.15, 0.15, 0.15]);
        if (k === n) continue;
        const step = (x1 - x0) / n;
        const at = (u: number): V3 => [x + u * step, 0.76 - 0.8 * u * (1 - u), ROPE];
        for (let j = 0; j < 6; j++) beam(b, at(j / 6), at((j + 1) / 6), 0.055, G.rope);
      }
    }
  });
}

/** A picture's gold frame, carved at the corners, with its lamp above and plaque below. */
function frame(b: Batch, s: Spot) {
  b.within(s.at, s.rotY, () => {
    const wide = s.large ? 0.2 : 0.12;
    const side = (out: number, thick: number, deep: number, z: number, mat: Material) => {
      const [w, h] = [s.w + out * 2, s.h + out * 2];
      for (const k of [-1, 1]) {
        b.part(BOX, mat, [0, (k * (h - thick)) / 2, z], [w, thick, deep]);
        b.part(BOX, mat, [(k * (w - thick)) / 2, 0, z], [thick, h - thick * 2, deep]);
      }
    };
    b.part(BOX, M.woodDark, [0, 0, -0.06], [s.w + 0.1, s.h + 0.1, 0.06]);
    side(wide * 0.3, wide * 0.3, 0.09, 0.0, M.goldDark);
    side(wide, wide * 0.72, 0.16, 0.0, M.gold);
    side(wide + 0.05, 0.05, 0.1, -0.02, M.goldLight);
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const at: V3 = [x * (s.w / 2 + wide / 2), y * (s.h / 2 + wide / 2), 0.09];
        b.part(GLOBE, M.goldLight, at, [wide * 1.6, wide * 1.6, 0.1]);
        b.part(
          GLOBE,
          M.gold,
          [at[0] - x * wide * 1.1, at[1], 0.08],
          [wide * 1.3, wide * 0.8, 0.08],
        );
        b.part(
          GLOBE,
          M.gold,
          [at[0], at[1] - y * wide * 1.1, 0.08],
          [wide * 0.8, wide * 1.3, 0.08],
        );
      }
    const top = s.h / 2 + wide;
    if (s.large) scroll(b, [0, top + 0.1, 0.05], 0.34);
    // The lamp leans out over the picture on a brass arm.
    b.part(BOX, M.gold, [0, top + 0.16, 0.2], [0.05, 0.05, 0.4]);
    b.part(BOX, M.goldDark, [0, top + 0.18, 0.4], [s.w * 0.42, 0.09, 0.14]);
    b.part(BOX, M.paper, [0, top + 0.12, 0.4], [s.w * 0.38, 0.05, 0.1]);
    b.part(BOX, G.plaque, [0, -top - 0.17, 0.0], [s.large ? 0.9 : 0.6, 0.15, 0.05]);
  });
}

// ------------------------------------------------------------------ the public

/** Visitors in front of the pictures: beside each, never between it and the doors. */
function visitors(spots: readonly Spot[]): Scene[] {
  const out: Scene[] = [];
  const stand = (
    s: Spot | undefined,
    x: number,
    outBy: number,
    activity: Activity,
    seed: number,
    turn = 0,
  ) => {
    if (!s) return;
    const [px, , pz] = onWall(WALLS[s.wall], s.x + x, 0, outBy);
    out.push({
      who: sceneName(activity, seed),
      at: [px, 0.02, pz],
      heading: s.rotY + Math.PI + turn,
      offset: seed * 1.7,
    });
  };
  // A pair talking about one picture, others looking on their own.
  stand(spots[1], -0.5, 2.1, "talk", 3, 0.5);
  stand(spots[1], 0.45, 2.2, "nod", 8, -0.5);
  stand(spots[2], 0.6, 2.2, "stand", 12, -0.1);
  stand(spots[3], -1.1, 2.0, "browse", 5);
  stand(spots[4], 1.2, 2.1, "stand", 21, 0.15);
  stand(spots[5], 0.3, 2.0, "stand", 15);
  stand(spots[6], -0.4, 2.0, "talk", 27, 0.6);
  stand(spots[6], 0.6, 2.1, "nod", 30, -0.6);
  stand(spots[9], 0.2, 1.9, "read", 18);
  stand(spots[10], -0.2, 1.9, "stand", 24);
  // Resting on the sofas, looking outward.
  SOFAS.forEach((s, i) => {
    for (const a of i ? [2.5, 4.2] : [3.6, 1.2]) {
      const seed = 40 + i * 7 + Math.round(a * 3);
      out.push({
        who: sceneName(a > 3 ? "sit" : "read", seed),
        at: [s.x + Math.sin(a) * 0.72, 0.03, s.z + Math.cos(a) * 0.72],
        heading: a,
        offset: seed,
      });
    }
  });
  return distinctNeighbours(out, 4);
}

/** Where people stand, so the visitor walks round them. */
export const publicPlaces = (spots: readonly Spot[]) =>
  visitors(spots).map((s) => ({ x: s.at[0], z: s.at[2] }));

// ------------------------------------------------------------------ putting it together

export interface SalonProps {
  spots: readonly Spot[];
  /** One texture for each spot, once they are made. */
  art: readonly (Texture | undefined)[];
  /** Those that move, in the places they hang. */
  screens: readonly (Moving | null)[];
  still: boolean;
  /** The people and the sofas, so they can step aside for a close look at a picture. */
  company: RefObject<Group | null>;
}

export function Salon({ spots, art, screens, still, company }: SalonProps) {
  const { room, sofas, scenes } = useMemo(() => {
    const b = new Batch();
    for (const [name, w] of Object.entries(WALLS)) {
      oneWall(b, w, name === "front");
      ropes(b, w, name === "front");
    }
    pillars(b);
    roof(b);
    floor(b);
    const seats = new Batch();
    for (const s of SOFAS) sofa(seats, s.x, s.z);
    for (const s of spots) frame(b, s);
    for (const s of [-1, 1]) {
      urn(b, [s * 2.6, 0, SALON.front - 0.6]);
      b.within([0, 0, SALON.front], Math.PI, () => sconce(b, [s * 2.3, 2.7, 0.05]));
    }
    chandelier(b, [0, 7.6, MIDDLE[2]], 1.15);
    b.part(CYL, M.goldDark, [0, 9.2, MIDDLE[2]], [0.05, 2, 0.05]);
    b.part(TORUS, M.goldDark, [0, H + RISE, MIDDLE[2]], [1.7, 1.4, 1.7]);
    b.part(BALL_GLOW, M.lamp, [0, 6.75, MIDDLE[2]], [0.3, 0.3, 0.3]);
    return { room: listed(b), sofas: listed(seats), scenes: visitors(spots) };
  }, [spots]);
  useFrame((_, dt) => {
    for (const s of screens) s?.update(Math.min(dt, 0.1));
  });
  return (
    <>
      <Clock still={still} />
      <color attach="background" args={[SKY]} />
      <hemisphereLight args={["#fce3ba", "#7e5b70", 1.75]} />
      {/* The evening sun through the roof, and the chandelier. */}
      <directionalLight position={[-9, 12, -3]} intensity={0.9} color="#f5b669" />
      <directionalLight position={[8, 9, 10]} intensity={0.7} color="#fcddaa" />
      <pointLight position={[0, 6.4, MIDDLE[2]]} intensity={30} color="#ffe08a" decay={1.6} />
      <group ref={company}>
        <Crowd strolls={NOBODY} scenes={scenes} />
        {sofas.map(([geo, mat, matrices]) => (
          <Instances key={`${geo.uuid}:${mat.uuid}`} geo={geo} mat={mat} matrices={matrices} />
        ))}
      </group>
      {spots.map((s, i) => (
        <Painted key={`${s.wall} ${String(s.x)} ${String(s.at[1])}`} spot={s} map={art[i]} />
      ))}
      {room.map(([geo, mat, matrices]) => (
        <Instances key={`${geo.uuid}:${mat.uuid}`} geo={geo} mat={mat} matrices={matrices} />
      ))}
    </>
  );
}

const NOBODY: never[] = [];
const SKY = new Color("#17132a");
/** The room's warm light on the pictures: white pages glow like lit paper, not like lamps. */
const VARNISH = new Color("#f3e4d8");

/** The picture itself, just in front of its frame's back. */
function Painted({ spot, map }: { spot: Spot; map: Texture | undefined }) {
  if (!map) return null;
  return (
    <group position={spot.at} rotation={[0, spot.rotY, 0]}>
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[spot.w, spot.h]} />
        <meshBasicMaterial map={map} color={VARNISH} blending={NoBlending} opacity={0} />
      </mesh>
    </group>
  );
}
