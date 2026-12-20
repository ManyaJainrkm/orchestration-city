import type { RepoCard } from "@orchestration-city/schema";
import { ciText, runUrl } from "./lib.ts";

const MARK = { good: "✓", bad: "✗", neutral: "•" } as const;

/** CI state as text with a mark, so it never depends on colour alone. */
export function Ci({
  repo,
  detail = false,
}: {
  repo: Pick<RepoCard, "owner" | "name" | "ci">;
  detail?: boolean;
}) {
  const t = ciText(repo.ci);
  const run = "lastRunId" in repo.ci ? runUrl(repo, repo.ci.lastRunId) : null;
  return (
    <span className={`ci ${t.tone}`}>
      <span aria-hidden="true">{MARK[t.tone]} </span>
      {run ? <a href={run}>{t.label}</a> : t.label}
      {detail && <span className="ci-detail">. {t.detail}</span>}
    </span>
  );
}
