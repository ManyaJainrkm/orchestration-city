/**
 * Whose city this is, and who is walking through it (docs/friends.md). The site's own city is
 * its maker's, and the guides speak of her as the mayor. A city built from a username belongs to
 * that account; whether the visitor is that person only they know, so they are asked once, and
 * believed. It changes how they are greeted and nothing else. Pure.
 */
import type { City } from "@orchestration-city/schema";
import { SITE_MAYOR, SITE_OWNER } from "../../ways.ts";
import { type Memory, whose } from "./memory.ts";

export interface Owner {
  /** The account, and what the guides call the person. */
  login: string;
  name: string;
  /** The site's own city. In any other, nothing is known of its owner but the username. */
  site: boolean;
  /** Concert halls of repos that are the account's own. */
  halls: number;
}

export function ownerOf(city: City): Owner {
  const site = city.visitor === null;
  const login = city.visitor?.login ?? SITE_OWNER;
  const own = city.halls
    .flatMap((h) => h.repos)
    .filter((r) => r.owner.toLowerCase() === login.toLowerCase());
  return { login, name: site ? SITE_MAYOR : login, site, halls: own.length };
}

/**
 * Who the visitor is here: the mayor, a guest, or not known yet. In the site's own city
 * everybody is a guest unless they say otherwise.
 */
export type You = "mayor" | "guest" | "unknown";
export const youIn = (o: Owner, m: Memory): You =>
  whose(m, o.login) ?? (o.site ? "guest" : "unknown");
