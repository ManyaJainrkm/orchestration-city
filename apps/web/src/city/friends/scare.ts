/** When La Diva's next step falls near a friend, how they get out of its way. */
import { escape } from "../Crowd.tsx";
import type { Flight } from "../diva/havoc.ts";
import { drama } from "../diva/drama.ts";
import type { Programme } from "../diva/show.ts";
import { MEMORIAL } from "../diva/stage.ts";
import type { XZ } from "./paths.ts";

/** Metres: how near a step has to fall, and the stomp that breaks her memorial. */
const NEAR = 17;
const HEARD = 34;

/**
 * Whether somebody at a place has to run now, and until when: null when there is no need. A
 * step is seen coming, the stomp is not. Unlike the rest of the street, who stay away until
 * she is gone, a friend is back as soon as she has passed: she may stand at a failing hall for
 * days.
 */
export function alarm(p: Pick<Programme, "treads" | "breaks">, [x, z]: XZ, t: number) {
  const times = p.treads
    .filter(({ to }) => Math.hypot(to[0] - x, to[1] - z) < NEAR)
    .map((s) => s.land - 1.2);
  if (Math.hypot(MEMORIAL.x - x, MEMORIAL.z - z) < HEARD) times.push(p.breaks + 0.15);
  const ahead = times.filter((at) => at > t - 1);
  return ahead.length > 0 && Math.min(...ahead) <= t ? Math.max(...ahead) + 4.2 : null;
}

export function scare(at: XZ, seed: number): Flight | null {
  const { p, t } = drama;
  const until = p && alarm(p, at, t);
  if (!p || !until) return null;
  // Away from where she is now, not from where she first came by.
  const now: Programme = {
    ...p,
    treads: p.treads.filter((s) => s.land > t - 1),
    breaks: p.breaks > t - 1 ? p.breaks : Infinity,
  };
  const flight = escape(now, at[0], at[1], until, seed);
  return flight && { ...flight, at: Math.min(Math.max(flight.at, t), t + 0.3) };
}
