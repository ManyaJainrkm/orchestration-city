/**
 * The fixed palette every frame is snapped to (PLAN 4.10, step 3; docs/plaza-design.md).
 * 56 colours were sampled from the two plaza references and the stroll storyboard by
 * k-means clustering. 8 accents were added by hand (two greens, a leaf highlight, blossom,
 * lamp light, sun and two waters), because small areas are lost in sampling. 26 more were
 * sampled the same way from the owner's sunset-over-the-city reference (D44): its pastel
 * sky, from lilac overhead through pink and peach to cream, and its blue-violet skyline.
 */
// prettier-ignore
export const SWATCHES = [
  // Sampled: browns, rusts and warm stone.
  "#39302d", "#572626", "#6e3c2f", "#934e30", "#7d514a", "#b05b35", "#956051", "#ca6f2f",
  "#ad6e4f", "#ac7472", "#c96b61", "#c2816d", "#e38056", "#d49374", "#e3a775", "#f79a7a",
  // Sampled: golds, creams and white.
  "#524026", "#6a5124", "#866324", "#a47926", "#c88843", "#e69b41", "#f5b669", "#f7cd83",
  "#fce3ba", "#fffffe",
  // Sampled: night blues and violets.
  "#345198", "#17132a", "#1e234a", "#2f3271", "#5e5379", "#4d3d9c", "#6b69c8", "#7445a8",
  // Sampled: plums, mauves, roses and crimsons.
  "#43234a", "#4b3a4f", "#5e2c56", "#743c6c", "#9d50af", "#331b27", "#84233b", "#644754",
  "#7e5b70", "#94496e", "#916e7d", "#c84a6e", "#ca54a6", "#a58c98", "#c4729a", "#ee628e",
  "#8c3b3e", "#ae3b41", "#ac5a6e", "#c0a6a8", "#ee828a", "#dbc2c5",
  // Added by hand.
  "#34502e", "#5a7a3a", "#8aa84a", "#f2a6c4", "#fff1b8", "#ffe08a", "#3a5a8a", "#7aa0c8",
  // Sampled from the sunset reference: the sky, lilac to cream, and its salmon streaks.
  "#ab5fe0", "#c863de", "#e874d7", "#ee85df", "#f8a3d8", "#fabbd1", "#f2b6bd", "#fcc8a3",
  "#fbd2a2", "#fcddaa", "#fce5a6", "#fce7b2", "#fcedc7", "#f5e9ec", "#f5ca9a", "#f4b98f",
  "#f9aca0", "#f98e7e", "#f5a377",
  // Sampled from the sunset reference: the skyline and the blossom below it.
  "#876e91", "#665a76", "#505487", "#2d3c75", "#18275d", "#973b7f", "#e1798d",
  // The references' paving, joint to sunlit slab. Close steps of one hue, so a slab's tone
  // or a faint reflection never jumps to another colour.
  "#915a6f", "#b9767f", "#c98d87", "#d7a096", "#e3b3a4",
  // Water with the sunset in it: from the pool's blue to pink, in close steps.
  "#96a4cf", "#b3a8d3", "#d2b0d4",
] as const;

/** The colours the scene's materials, lights and sky use, by role. Every one is a swatch. */
export const PALETTE = {
  night: "#17132a",
  white: "#fffffe",
  // Limestone walls, lit to shaded.
  cream: "#fce3ba",
  sand: "#f7cd83",
  stone: "#e3a775",
  // The ground: pale stone that the sunset light turns rose, as in the references.
  cobble: "#c0a6a8",
  paving: "#c0a6a8",
  square: "#dbc2c5",
  shade: "#6e3c2f",
  iron: "#39302d",
  pot: "#ca6f2f",
  bronze: "#866324",
  // Mansard roofs and unlit windows.
  slate: "#5e5379",
  slateDark: "#4b3a4f",
  dark: "#43234a",
  awning: "#ae3b41",
  leaf: "#5a7a3a",
  leafDark: "#34502e",
  leafLight: "#8aa84a",
  blossom: "#f2a6c4",
  water: "#2f3271",
  waterLight: "#7aa0c8",
  // Light.
  window: "#f5b669",
  lamp: "#fff1b8",
  sun: "#ffe08a",
  gold: "#e69b41",
  pool: "#f5b669",
  // The sky from the horizon up, and the haze over the far city.
  horizon: "#fce3ba",
  dusk: "#f79a7a",
  rose: "#ee828a",
  mauve: "#c4729a",
  violet: "#7e5b70",
  haze: "#a58c98",
  skylight: "#dbc2c5",
  far: "#916e7d",
  farDark: "#7e5b70",
  // The classified building's frosted windows.
  frost: "#7aa0c8",
} as const;

export type PaletteName = keyof typeof PALETTE;

export const PALETTE_RGB: readonly (readonly [number, number, number])[] = SWATCHES.map(hexToRgb);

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
