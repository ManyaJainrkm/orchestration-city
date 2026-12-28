/**
 * What the concert halls and the gallery are furnished with: velvet, gilding and wood in the
 * palette's colours, and the pieces made of them, gold scrolls, wall lights, urns of roses
 * and chandeliers. Every piece goes through the shared Batch (kit.tsx).
 */
import { DoubleSide, MeshLambertMaterial, SphereGeometry, TorusGeometry } from "three";
import {
  alpha,
  BALL_GLOW,
  type Batch,
  BOX,
  BUSHES,
  CYL,
  DOME,
  foliage,
  glow,
  hex,
  type V3,
} from "../city/kit.tsx";
import { animate } from "../city/motion.ts";
import type { SWATCHES } from "../city/palette.ts";

export type Swatch = (typeof SWATCHES)[number];

/** Cloth and curved stone: shaded smoothly, so folds turn into soft bands of the palette. */
export const soft = (colour: Swatch, lift = 0.16) =>
  new MeshLambertMaterial({
    color: colour,
    emissive: colour,
    emissiveIntensity: lift,
    side: DoubleSide,
    ...alpha(0),
  });
/** Gilding: lit like the rest, with a warm glint of its own. */
export const gilt = (colour: Swatch, lift: number) =>
  new MeshLambertMaterial({
    color: colour,
    emissive: colour,
    emissiveIntensity: lift,
    side: DoubleSide,
    flatShading: true,
    ...alpha(0),
  });

export const M = {
  stone: soft("#916e7d", 0.1),
  stoneLight: soft("#c98d87", 0.12),
  stoneDark: soft("#644754", 0.12),
  cream: soft("#e3b3a4", 0.16),
  gold: gilt("#e69b41", 0.42),
  goldDark: gilt("#a47926", 0.3),
  goldLight: gilt("#f7cd83", 0.5),
  copper: gilt("#ca6f2f", 0.2),
  velvet: soft("#ae3b41", 0.04),
  velvetDeep: soft("#84233b", 0.12),
  velvetDark: soft("#572626", 0.14),
  seat: soft("#8c3b3e", 0.14),
  seatDark: soft("#572626", 0.14),
  plum: soft("#43234a", 0.2),
  vault: soft("#5e2c56", 0.22),
  night: hex("#331b27"),
  wood: hex("#6e3c2f"),
  woodDark: hex("#572626"),
  stage: animate(hex("#d49374"), "planks"),
  riser: animate(hex("#c2816d"), "planks"),
  floor: animate(hex("#956051"), "planks"),
  carpet: hex("#ae3b41"),
  carpetDark: hex("#84233b"),
  black: hex("#17132a"),
  sheen: hex("#4b3a4f"),
  paper: glow("lamp", 0.12),
  lamp: animate(glow("sun", 0.5), "flicker"),
  candle: animate(glow("lamp", 0.6), "flicker"),
  crystal: glow("sun", 0.3),
  bead: glow("sun", 0.22),
  glass: glow("window", 0.35),
  mullion: hex("#43234a"),
  roses: foliage(
    ["#34502e", "#34502e", "#5a7a3a", "#5a7a3a", "#8aa84a"],
    "#e1798d",
    "#f2a6c4",
    0.34,
    0.15,
  ),
  far: hex("#505487"),
  farDark: hex("#2d3c75"),
  farWarm: hex("#876e91"),
  ground: hex("#665a76"),
};

export const ONE: V3 = [1, 1, 1];
export const TORUS = new TorusGeometry(1, 0.045, 5, 28).rotateX(Math.PI / 2);
export const GLOBE = new SphereGeometry(0.5, 10, 8);

/** Gold scrollwork: two curls and a drop, `s` across half. */
export function scroll(b: Batch, at: V3, s: number) {
  b.within(at, 0, () => {
    b.part(GLOBE, M.goldLight, [0, 0, 0], [s * 0.3, s * 0.3, 0.06]);
    for (const k of [-1, 1]) {
      b.part(TORUS, M.gold, [k * s * 0.42, 0.02, 0], [s * 0.22, 1, s * 0.22], [Math.PI / 2, 0, 0]);
      b.part(TORUS, M.gold, [k * s * 0.85, -0.02, 0], [s * 0.15, 1, s * 0.15], [Math.PI / 2, 0, 0]);
      b.part(GLOBE, M.gold, [k * s * 1.12, 0.0, 0], [s * 0.14, s * 0.14, 0.05]);
    }
  });
}

export function roses(b: Batch, at: V3, r: number, clumps: number) {
  for (let k = 0; k < clumps; k++) {
    const a = (k / clumps) * Math.PI * 2 + at[0];
    const d = clumps === 1 ? 0 : r * 0.55;
    const g = BUSHES[k % BUSHES.length] ?? BUSHES[0];
    if (g)
      b.part(
        g,
        M.roses,
        [at[0] + d * Math.cos(a), at[1] + 0.12 * (k % 2), at[2] + d * Math.sin(a)],
        [r * 0.72, r * 0.62, r * 0.72],
      );
  }
}

/** A gold wall light with three candles, facing +z of the frame it is placed in. */
export function sconce(b: Batch, at: V3) {
  b.within(at, 0, () => {
    b.part(GLOBE, M.gold, [0, 0, 0.05], [0.24, 0.4, 0.12]);
    for (const k of [-1, 0, 1]) {
      const x = k * 0.27;
      const y = k === 0 ? 0.2 : 0.06;
      b.part(BOX, M.gold, [x / 2, y - 0.1, 0.16], [Math.abs(x) + 0.08, 0.06, 0.06]);
      b.part(CYL, M.gold, [x, y - 0.02, 0.2], [0.16, 0.06, 0.16]);
      b.part(CYL, M.goldLight, [x, y + 0.09, 0.2], [0.08, 0.18, 0.08]);
      b.part(BALL_GLOW, M.lamp, [x, y + 0.27, 0.2], [0.17, 0.24, 0.17]);
    }
  });
}

/** A gold urn of roses on a pedestal. */
export function urn(b: Batch, at: V3) {
  b.within(at, 0, () => {
    b.part(BOX, M.cream, [0, 0.3, 0], [0.62, 0.6, 0.62]);
    b.part(CYL, M.gold, [0, 0.7, 0], [0.26, 0.22, 0.26]);
    b.part(DOME, M.gold, [0, 1.25, 0], [0.4, 0.5, 0.4], [Math.PI, 0, 0]);
    b.part(CYL, M.goldLight, [0, 1.26, 0], [0.86, 0.06, 0.86]);
    roses(b, [0, 1.45, 0], 0.52, 5);
  });
}

export function chandelier(b: Batch, at: V3, r: number) {
  b.within(at, 0, () => {
    b.part(CYL, M.goldDark, [0, r * 2.2, 0], [0.05, r * 3, 0.05]);
    b.part(GLOBE, M.gold, [0, r * 0.75, 0], [r * 0.34, r * 0.5, r * 0.34]);
    const tiers = [
      { r: r, y: 0, n: 14 },
      { r: r * 0.6, y: r * 0.42, n: 9 },
    ];
    for (const t of tiers) {
      b.part(TORUS, M.gold, [0, t.y, 0], [t.r, 1.4, t.r]);
      for (let k = 0; k < t.n; k++) {
        const a = (k / t.n) * Math.PI * 2;
        const [x, z] = [t.r * Math.cos(a), t.r * Math.sin(a)];
        b.part(CYL, M.goldLight, [x, t.y + 0.12, z], [0.07, 0.2, 0.07]);
        b.part(BALL_GLOW, M.candle, [x, t.y + 0.3, z], [0.14, 0.22, 0.14]);
        b.part(GLOBE, M.crystal, [x, t.y - 0.13, z], [0.07, 0.16, 0.07]);
      }
    }
    // Strings of crystal gathered to a point beneath.
    for (let j = 1; j <= 5; j++) {
      const u = j / 6;
      const q = r * Math.cos((u * Math.PI) / 2) * 0.94;
      const n = Math.max(5, Math.round(16 * (1 - u * 0.7)));
      for (let k = 0; k < n; k++) {
        const a = ((k + (j % 2) / 2) / n) * Math.PI * 2;
        b.part(
          GLOBE,
          k % 3 ? M.crystal : M.goldLight,
          [q * Math.cos(a), -r * 0.62 * Math.sin((u * Math.PI) / 2), q * Math.sin(a)],
          [0.1, 0.13, 0.1],
        );
      }
    }
    b.part(BALL_GLOW, M.lamp, [0, -r * 0.7, 0], [r * 0.26, r * 0.26, r * 0.26]);
  });
}
