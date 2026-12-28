/** Fetches many files at once, a few at a time, and carries on when some do not arrive. */

/** Together this many downloads run. GitHub's raw host answers them over one connection. */
const AT_ONCE = 16;
/** After this many refusals in a row the host has had enough, and the rest is left unread. */
const GIVE_UP = 6;

export async function download(
  urls: readonly string[],
  options: {
    fetch?: typeof fetch;
    onArrive?: (count: number) => void;
    atOnce?: number;
    wait?: (ms: number) => Promise<void>;
  } = {},
): Promise<(Uint8Array | null)[]> {
  const get = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const wait = options.wait ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const out: (Uint8Array | null)[] = urls.map(() => null);
  let next = 0;
  let arrived = 0;
  let refused = 0;

  const one = async (url: string): Promise<Uint8Array | null> => {
    for (let attempt = 0; attempt < 3 && refused < GIVE_UP; attempt++) {
      if (attempt > 0) await wait(600 * attempt * attempt);
      try {
        const res = await get(url, { cache: "force-cache" });
        if (res.ok) {
          refused = 0;
          return new Uint8Array(await res.arrayBuffer());
        }
        if (res.status === 404 || res.status === 451) return null;
        refused++;
      } catch {
        refused++;
      }
    }
    return null;
  };
  const worker = async () => {
    for (let i = next++; i < urls.length && refused < GIVE_UP; i = next++) {
      out[i] = await one(urls[i] as string);
      options.onArrive?.(++arrived);
    }
  };
  await Promise.all(Array.from({ length: options.atOnce ?? AT_ONCE }, worker));
  return out;
}
