/**
 * Which player the visitor chose, the girl or the boy: remembered on this device, and
 * read by the figure and the picker through a tiny store.
 */
import { useSyncExternalStore } from "react";
import { VISITOR_LOOKS, type VisitorLook } from "./visitorFigure.ts";

const KEY = "orchestration-city.visitor-look";
const listeners = new Set<() => void>();

function stored(): VisitorLook {
  try {
    const v = localStorage.getItem(KEY);
    return VISITOR_LOOKS.find((l) => l === v) ?? "girl";
  } catch {
    return "girl";
  }
}

let current: VisitorLook | null = null;

export function getLook(): VisitorLook {
  current ??= stored();
  return current;
}

export function setLook(look: VisitorLook): void {
  current = look;
  try {
    localStorage.setItem(KEY, look);
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLook(): VisitorLook {
  return useSyncExternalStore(subscribe, getLook, () => "girl");
}
