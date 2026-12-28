/**
 * What the city does about its incidents (docs/la-diva.md): whether La Diva has yet to arrive,
 * is already here, or may go home. The incidents are GitHub's and come with the site data;
 * what this visitor has already watched is remembered in their browser, so a refresh never
 * brings her twice. Flashbacks and test replays never write anything here. Pure, but for
 * reading and writing that memory.
 */
import type { Incident, Incidents } from "@orchestration-city/schema";

/** What this browser has seen of each incident: her coming, and then her going. */
export type Seen = Readonly<Record<string, "came" | "left">>;

export type Act =
  | { kind: "calm" }
  /** She comes, for the first time for this incident. */
  | { kind: "arrival"; incident: Incident }
  /** She came before, and the build still fails: the memorial lies broken, she is at the hall. */
  | { kind: "stay"; incident: Incident }
  /** She came before, and it is fixed: the bow, the river, the memorial whole again. */
  | { kind: "recovery"; incident: Incident };

/** One thing at a time: first her leaving, then what is still broken, the oldest first. */
export function nextAct({ record, summons }: Incidents, seen: Seen): Act {
  const oldest = [...record].reverse();
  const fixed = oldest.find((i) => seen[i.id] === "came" && i.resolvedAt !== null);
  if (fixed) return { kind: "recovery", incident: fixed };
  const wanted = summons.flatMap((id) => record.find((i) => i.id === id) ?? []);
  const here = wanted.find((i) => seen[i.id] === "came");
  if (here) return { kind: "stay", incident: here };
  const next = wanted.find((i) => seen[i.id] === undefined);
  return next ? { kind: "arrival", incident: next } : { kind: "calm" };
}

/** The last time anything failed, for the memorial: null only if GitHub knows of nothing. */
export const latest = ({ record }: Pick<Incidents, "record">): Incident | null => record[0] ?? null;

const SAVED = "la-diva-seen";

export function readSeen(store: Pick<Storage, "getItem"> | null): Seen {
  try {
    const value: unknown = JSON.parse(store?.getItem(SAVED) ?? "{}");
    if (typeof value !== "object" || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([, v]) => v === "came" || v === "left"),
    ) as Seen;
  } catch {
    return {};
  }
}

export function writeSeen(store: Pick<Storage, "setItem"> | null, seen: Seen) {
  try {
    store?.setItem(SAVED, JSON.stringify(seen));
  } catch {
    // Storage is full or switched off: she will come again next time.
  }
}
