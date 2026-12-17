/**
 * The fixed palette every frame is snapped to (PLAN 4.10, step 3). Picked by eye from the
 * sunset and dusk references. The scene's materials use these colours too, so most
 * surfaces land on a palette colour before quantizing and only lit and fogged shades move.
 */
export const PALETTE = {
  night: "#1f1a2e",
  indigo: "#2b2350",
  purple: "#5a3a78",
  mauve: "#9a5a8c",
  pink: "#e08a9a",
  peach: "#f4b183",
  sun: "#ffe08a",
  glow: "#fff1b8",
  gold: "#ffc45a",
  cream: "#f1d9b0",
  stone: "#c9a27a",
  shade: "#8a6a62",
  cobble: "#c79a8e",
  slate: "#4a4a6a",
  slateDark: "#33304f",
  awning: "#a8324a",
  leaf: "#5a7a3a",
  leafDark: "#34502e",
  water: "#3a5a8a",
  waterLight: "#7aa0c8",
  frost: "#b8c4d6",
} as const;

export type PaletteName = keyof typeof PALETTE;

export const PALETTE_RGB: readonly (readonly [number, number, number])[] =
  Object.values(PALETTE).map(hexToRgb);

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * The palette colour nearest to an RGB colour (0 to 1), by squared distance with the
 * usual luma weights. The pixel shader does the same sum; this copy is what the tests read.
 */
export function nearest(rgb: readonly [number, number, number]): readonly [number, number, number] {
  let best = PALETTE_RGB[0] ?? [0, 0, 0];
  let bestD = Infinity;
  for (const c of PALETTE_RGB) {
    const d =
      0.3 * (rgb[0] - c[0]) ** 2 + 0.59 * (rgb[1] - c[1]) ** 2 + 0.11 * (rgb[2] - c[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}
