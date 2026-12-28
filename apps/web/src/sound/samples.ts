/**
 * The orchestra's sounds in the browser: recordings, fetched one by one when a piece needs
 * them (D42). Each is kept for as long as the page is open, so the next hall starts at once.
 */
import type { Orchestra } from "@orchestration-city/player";
import recordings from "./sounds.json";

export const orchestra: Orchestra = recordings;

const files = import.meta.glob<string>("./samples/*.m4a", {
  query: "?url",
  import: "default",
  eager: true,
});
/** Where a recording is. */
export const fileOf = (sample: string): string | undefined => files[`./samples/${sample}.m4a`];

const kept = new Map<string, Promise<AudioBuffer>>();

/** Quieter than this is the silence an encoder puts before a sound. */
const SILENT = 0.0015;
/** And it is never longer than this, in seconds. */
const LONGEST_SILENCE = 0.08;

/** Where the sound begins, in frames: the encoder's silence would make every note late. */
export function onset(channels: readonly Float32Array[], rate: number): number {
  const last = Math.floor(LONGEST_SILENCE * rate);
  for (let i = 0; i < last; i++)
    if (channels.some((c) => Math.abs(c[i] ?? 0) > SILENT)) return Math.max(0, i - 32);
  return 0;
}

async function recorded(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`a sound could not be loaded (${String(res.status)})`);
  const whole = await ctx.decodeAudioData(await res.arrayBuffer());
  const channels = Array.from({ length: whole.numberOfChannels }, (_, c) =>
    whole.getChannelData(c),
  );
  const from = onset(channels, whole.sampleRate);
  if (from === 0) return whole;
  const cut = ctx.createBuffer(channels.length, whole.length - from, whole.sampleRate);
  channels.forEach((c, i) => cut.copyToChannel(new Float32Array(c.subarray(from)), i));
  return cut;
}

/** The sound of a file, ready to play. A failed download is tried again the next time. */
export function soundIn(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  const have = kept.get(url);
  if (have) return have;
  const next = recorded(ctx, url);
  kept.set(url, next);
  next.catch(() => kept.delete(url));
  return next;
}

/** One of the orchestra's sounds. */
export async function sound(ctx: BaseAudioContext, sample: string): Promise<AudioBuffer> {
  const url = fileOf(sample);
  if (!url) throw new Error(`there is no recording ${sample}`);
  return soundIn(ctx, url);
}

/** At most this many at once: a browser opens six connections to a server. */
const TOGETHER = 6;

/** All the sounds a piece needs, telling how many are ready. */
export async function soundsFor(
  ctx: BaseAudioContext,
  samples: Iterable<string>,
  onReady: (ready: number, all: number) => void,
): Promise<Map<string, AudioBuffer>> {
  const wanted = [...new Set(samples)];
  const out = new Map<string, AudioBuffer>();
  let next = 0;
  onReady(0, wanted.length);
  const lane = async () => {
    for (let s = wanted[next++]; s !== undefined; s = wanted[next++]) {
      out.set(s, await sound(ctx, s));
      onReady(out.size, wanted.length);
    }
  };
  await Promise.all(Array.from({ length: TOGETHER }, lane));
  return out;
}
