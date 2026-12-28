/**
 * Which of an account's public repos nobody has touched for a long time, for the Classified
 * house (docs/classified-house.md). One rule for the site's own city and for a visitor's, and
 * only from what GitHub's list of repos says. Pure.
 *
 * Old is not broken: a repo is here because it has been quiet, or because its owner archived
 * it, and for no other reason.
 */
import { ForgottenRepo } from "@orchestration-city/schema";

/** Nothing happened in it for this long. */
export const QUIET_DAYS = 180;
/** As many as the house has room for. */
export const MOST_FORGOTTEN = 24;

const DAY_MS = 86_400_000;

/** A repo as GitHub's list gives it. */
export interface OldRepo {
  owner: string;
  name: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  /** Kilobytes. 0 for an empty repo. */
  size: number;
  description: string | null;
  language: string | null;
  createdAt: string;
  pushedAt: string;
}

/**
 * The last time the account did something with it. The last push to a copy that was never
 * changed is the original's, from before the copy was made: copying it was the last thing.
 */
export const lastTouched = (r: Pick<OldRepo, "createdAt" | "pushedAt">): number =>
  Math.max(Date.parse(r.createdAt), Date.parse(r.pushedAt));

/** The forgotten ones, the oldest first. `playing`: "owner/name" of every repo with a hall. */
export function forgottenIn(
  repos: readonly OldRepo[],
  playing: readonly string[],
  now: Date,
): ForgottenRepo[] {
  const halls = new Set(playing.map((k) => k.toLowerCase()));
  return repos
    .filter((r) => !r.private && r.size > 0 && !halls.has(`${r.owner}/${r.name}`.toLowerCase()))
    .filter((r) => r.archived || now.getTime() - lastTouched(r) > QUIET_DAYS * DAY_MS)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.name < b.name ? -1 : 1))
    .slice(0, MOST_FORGOTTEN)
    .map((r) =>
      ForgottenRepo.parse({
        owner: r.owner,
        name: r.name,
        description: shortened(r.description),
        language: r.language,
        fork: r.fork,
        archived: r.archived,
        createdAt: new Date(r.createdAt).toISOString(),
        pushedAt: new Date(r.pushedAt).toISOString(),
      }),
    );
}

function shortened(text: string | null): string | null {
  const t = text?.trim() ?? "";
  if (t === "") return null;
  return t.length > 350 ? `${t.slice(0, 347).trimEnd()}...` : t;
}
