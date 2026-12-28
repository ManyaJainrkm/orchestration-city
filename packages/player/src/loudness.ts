/** Every recording's loudness at full velocity, in decibels. */
export const LEVEL = -17;

/** Decibels over the first half second, weighed as ears do: less bass, more edge. */
export function loudness(channels: readonly Float32Array[], rate: number): number {
  let sum = 0;
  const length = Math.min(channels[0]?.length ?? 0, Math.round(rate / 2));
  const [edge, floor] = [1 - Math.exp(-9300 / rate), 1 - Math.exp(-354 / rate)];
  for (const channel of channels) {
    let low = 0;
    let deep = 0;
    for (let i = 0; i < length; i++) {
      const v = channel[i] ?? 0;
      low += edge * (v - low);
      deep += floor * (v - deep);
      sum += (v - deep + 0.58 * (v - low)) ** 2;
    }
  }
  return 10 * Math.log10(sum / Math.max(1, channels.length * length) + 1e-12);
}
