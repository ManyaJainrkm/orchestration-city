/**
 * What La Diva's evening does to the city around her (docs/la-diva.md), as amounts from 0 to 1
 * at a moment of the programme: how far the light has gone, how badly things glitch, how much
 * of the city hangs from the sky. Everything rises to the last note and goes back to nothing
 * once the build is fixed. Pure; PixelPass and the sound read the result.
 */
import { ease } from "./figure.ts";
import type { Programme } from "./show.ts";
import { MEMORIAL, RISE } from "./stage.ts";

export interface Storm {
  /** The acid light, the clouds and the rain. */
  storm: number;
  /** Tears and neon steps over the whole city, and over the failing hall. */
  glitch: number;
  hall: number;
  /** The spiral in the sky, and the part of the city that hangs from it. */
  vortex: number;
  falling: number;
  /** The sunset going on and off before the storm. */
  flicker: number;
  /** A flash of lightning. */
  flash: number;
  /** Something large passing over the plaza: where it is, and how dark. */
  shadow: { x: number; z: number; dark: number };
  /** The ring running out from the broken memorial: metres from it, and how strong. */
  shock: { r: number; force: number };
  /** How far the city's own music has gone out of true. */
  warp: number;
}

export const CALM: Storm = {
  storm: 0,
  glitch: 0,
  hall: 0,
  vortex: 0,
  falling: 0,
  flicker: 0,
  flash: 0,
  shadow: { x: 0, z: 0, dark: 0 },
  shock: { r: 0, force: 0 },
  warp: 0,
};

const FORCE = { brief: 0.75, serious: 0.9, severe: 1 } as const;
/** Lightning never comes twice within this many seconds, so nothing here ever strobes. */
const BETWEEN = 4.7;

/**
 * The weather at a moment. `settled` is for how long she has been waiting: once she has sung
 * all she had to sing, the storm draws back to the hall and gives the city its sunset again,
 * though the build still fails.
 */
export function stormAt(p: Programme, t: number, settled = 0): Storm {
  const { from } = p;
  const force = FORCE[p.severity];
  const mended = 1 - ease(from.mending, from.mending + 4.5, t);
  const near = 1 - ease(0, 9, settled);
  const rises = (a: number, b: number) => ease(a, b, t);
  const swell = ease(from.serenade, from.holding + 1.5, t) * (1 - ease(from.staying, from.staying + 2, t)); // prettier-ignore
  const since = t - p.breaks;
  const hit = since > 0 ? Math.exp(-since * 0.9) : 0;

  const strike = Math.floor(t / BETWEEN);
  const luck = Math.abs(Math.sin(strike * 12.9898) * 43758.5453) % 1;
  const after = t - (strike + 0.15 + 0.6 * luck) * BETWEEN;
  const lightning = t > from.rising - 2 && luck > 0.3 && after > 0 ? Math.exp(-after * 5) : 0;

  const pass = ease(from.rising - 1.9, from.rising + 0.4, t);
  return {
    storm: rises(1.4, from.rising) * mended * near * (0.86 + 0.14 * swell),
    glitch: Math.min(1, 0.22 * rises(0.8, 3) + 0.2 * rises(from.singing, from.serenade) + 0.7 * hit + 0.45 * swell) * mended * near * force, // prettier-ignore
    hall: rises(0.2, 1.2) * mended * (0.35 + 0.65 * near),
    vortex: (0.35 * rises(2.4, 5) + 0.65 * rises(p.breaks, p.breaks + 4)) * mended * near,
    falling: rises(from.singing, from.serenade + 1) * mended * near * (p.severity === "brief" ? 0.85 : 1), // prettier-ignore
    // Slow enough never to strobe: about once in half a second, and never to black.
    flicker: Math.max(0, Math.sin(t * 11.5)) ** 2 * rises(0.3, 0.8) * (1 - rises(2, 2.8)) * 0.45,
    flash: Math.max(lightning * near * mended, since > 0 ? Math.exp(-since * 4) : 0) * 0.85,
    shadow: {
      x: 16 + (RISE[0] - 16) * pass,
      z: -26 + (RISE[1] + 26) * pass,
      dark: rises(from.rising - 1.9, from.rising - 1.2) * (1 - rises(from.rising + 0.3, from.rising + 1.2)), // prettier-ignore
    },
    shock: since > 0 && since < 3 ? { r: since * 30, force: (1 - since / 3) ** 1.5 } : { r: 0, force: 0 }, // prettier-ignore
    warp:
      Math.min(1, 0.6 * rises(0.5, 3) + 0.6 * hit + 0.4 * swell) * mended * (0.25 + 0.75 * near),
  };
}

/** The memorial at a moment: whole, or how long ago it broke, or began to mend. */
export function memorialAt(p: Programme, t: number): { broken?: number; mending?: number } {
  if (t < p.breaks) return {};
  return t < p.mends ? { broken: t - p.breaks } : { mending: t - p.mends };
}

/** Where the flowers and the dust are thrown from. */
export const CENTRE = MEMORIAL;
