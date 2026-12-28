/**
 * Whose city a page is in, and so where its links go. The site's own city is at #/city; a
 * visitor's, built from a GitHub username, is at #/city/<username> with everything under it
 * (D48). The username stays in the part of the address the browser never sends.
 */
import type { City } from "@orchestration-city/schema";

/** The site is this person's portfolio; their username opens the city built each day. */
export const SITE_OWNER = "ManyaJainrkm";
/** What the people of that city call her (docs/friends.md). */
export const SITE_MAYOR = "Manya";

/** A visitor's city: a GitHub username, and the repos picked to be halls, if any. */
export interface Visit {
  login: string;
  picked: readonly string[];
}

type Repo = { owner: string; name: string };

/** A repo's name in the address of someone's city, with its owner when that is not them. */
export const slugOf = (login: string, { owner, name }: Repo) =>
  owner.toLowerCase() === login.toLowerCase() ? name : `${owner}/${name}`;

export interface Ways {
  /** null in the site's own city. There, pages may say who wrote the code. */
  login: string | null;
  plaza: string;
  list: string;
  gallery: string;
  bandstand: string;
  /** Where a visitor picks the repos. */
  choose: string | null;
  hall: (repo: Repo) => string;
  evidence: (repo: Repo) => string;
}

export const OWN: Ways = {
  login: null,
  plaza: "#/city",
  list: "#/",
  gallery: "#/conservatoire",
  bandstand: "#/bandstand",
  choose: null,
  hall: (r) => `#/hall/${r.owner}/${r.name}`,
  evidence: (r) => `#/repo/${r.owner}/${r.name}`,
};

export function waysTo({ login, picked }: Visit): Ways {
  const base = `#/city/${login}`;
  const query =
    picked.length > 0
      ? `?repos=${picked.map((p) => p.split("/").map(encodeURIComponent).join("/")).join(",")}`
      : "";
  return {
    login,
    plaza: base + query,
    list: `${base}/projects${query}`,
    gallery: `${base}/conservatoire${query}`,
    bandstand: `${base}/bandstand${query}`,
    choose: `${base}/choose${query}`,
    hall: (r) => `${base}/hall/${slugOf(login, r)}${query}`,
    evidence: (r) => `${base}/repo/${slugOf(login, r)}${query}`,
  };
}

export const waysOf = (city: City): Ways => (city.visitor ? waysTo(city.visitor) : OWN);
