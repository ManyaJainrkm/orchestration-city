/** Looks for the pictures of a visitor's repos while their gallery or a hall opens (search.ts). */
import type { City } from "@orchestration-city/schema";
import { useEffect, useMemo, useState } from "react";
import { inOrder, type Picture } from "./pictures.ts";
import type { Look } from "./search.ts";

/** Found once, kept while the page is open, so walking out and in again is quick. */
const known = new Map<string, Look>();
const keyOf = (p: Picture) =>
  `${p.key}@${p.about.kind === "hall" ? p.about.repo.commit : "head"}`.toLowerCase();

/** The doors open after this long, whatever is still being looked for. */
const OPENS_AFTER = 8000;
/** From then on, what is still found is hung together, this often. */
const HANG_EVERY = 3000;

export interface Finds {
  /** In the order they hang; the order never changes once the doors are open. */
  pictures: Picture[];
  /** While the pictures are being hung: how many are up. Null once the doors are open. */
  hanging: { done: number; of: number } | null;
}

const withFinds = (pictures: readonly Picture[]): Picture[] =>
  pictures.map((p) => {
    const look = known.get(keyOf(p));
    return look ? { ...p, found: look.found, limited: look.limited } : p;
  });

/** The owner chooses what hangs in their own city; for anyone else's it is looked for. */
const isWanted = (city: City, p: Picture) => city.visitor !== null && !p.loop && !p.print;

/** Looks for these, a few at a time, and keeps what is found. `all`: the whole city's. */
async function seek(
  missing: readonly Picture[],
  all: readonly Picture[],
  onLook: () => void,
  stopped: () => boolean,
) {
  const [{ EYES }, { fetched, lookFor, lookForAll }, { gh }] = await Promise.all([
    import("./eyes.ts"),
    import("./search.ts"),
    import("../visit/store.ts"),
  ]);
  const get = fetched();
  // An address three repos share is their owner's own site, not a picture of any of them.
  const sharing = (live: string | null) => all.filter((p) => live && p.live === live).length;
  await lookForAll(
    missing.map((p) => ({
      owner: p.owner,
      name: p.name,
      commit: p.about.kind === "hall" ? p.about.repo.commit : null,
      live: sharing(p.live) > 2 ? null : p.live,
    })),
    (repo) => lookFor(repo, { gh, get, eyes: EYES }),
    (repo, look) => {
      const p = missing.find((m) => m.owner === repo.owner && m.name === repo.name);
      // What the limit cut short is looked for again next time.
      if (p) known.set(keyOf(p), look);
      onLook();
    },
    { stopped },
  );
}

/** Forgets what the hourly limit cut short, so that it is looked for again. */
function forgetLimited() {
  for (const [key, look] of known) if (look.limited && !look.found) known.delete(key);
}

/** One project's picture, for its hall: there at once, or as soon as it is found. */
export function useFind(city: City, all: readonly Picture[], key: string): Picture | null {
  const picture = all.find((p) => p.key.toLowerCase() === key.toLowerCase()) ?? null;
  const [, looked] = useState(0);
  useEffect(() => {
    if (!picture || !isWanted(city, picture) || known.has(keyOf(picture))) return;
    let gone = false;
    const done = () => {
      if (!gone) looked((n) => n + 1);
    };
    void seek([picture], all, done, () => gone);
    return () => {
      gone = true;
      forgetLimited();
    };
  }, [city, all, picture]);
  const look = picture && known.get(keyOf(picture));
  // The same picture for as long as nothing new is known, so it is hung once.
  return useMemo(() => (picture ? (withFinds([picture])[0] ?? picture) : null), [picture, look]);
}

export function useFinds(city: City, all: readonly Picture[]): Finds {
  const wanted = useMemo(() => all.filter((p) => isWanted(city, p)), [city, all]);
  const left = () => wanted.filter((p) => !known.has(keyOf(p)));
  const [done, setDone] = useState(() => wanted.length - left().length);
  const [order, setOrder] = useState<readonly string[] | null>(() =>
    left().length === 0 ? inOrder(withFinds(all)).map((p) => p.key) : null,
  );
  useEffect(() => {
    const missing = left();
    if (missing.length === 0) return;
    let gone = false;
    let opened = false;
    let hanging = 0;
    const open = () => {
      opened = true;
      if (!gone) setOrder((now) => now ?? inOrder(withFinds(all)).map((p) => p.key));
    };
    const count = () => {
      hanging = 0;
      if (!gone) setDone(wanted.length - left().length);
    };
    const doors = window.setTimeout(open, OPENS_AFTER);
    const onLook = () => {
      if (!opened) count();
      else hanging ||= window.setTimeout(count, HANG_EVERY);
    };
    // Leaving the gallery lets those under way finish, and starts no more.
    void seek(missing, all, onLook, () => gone).then(open);
    return () => {
      gone = true;
      clearTimeout(doors);
      clearTimeout(hanging);
      forgetLimited();
    };
    // `wanted` follows from `all`.
  }, [all]);

  const pictures = useMemo(() => {
    const found = withFinds(all);
    if (!order) return found;
    const place = new Map(order.map((key, i) => [key, i]));
    return found.sort((a, b) => (place.get(a.key) ?? 0) - (place.get(b.key) ?? 0));
    // `done` counts what has been found since.
  }, [all, order, done]);
  return { pictures, hanging: order ? null : { done, of: wanted.length } };
}
