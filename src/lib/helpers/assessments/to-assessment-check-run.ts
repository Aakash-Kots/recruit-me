import {
  toCheckRunConclusion,
  toCheckRunStatus,
} from "@/lib/helpers/assessments/to-check-run-state";
import { toNullableDate } from "@/lib/helpers/common/to-nullable-date";
import type { GithubCheckRunObject } from "@/lib/schemas";
import type { IngestedAssessmentCheckRun } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One mapper for the `check_run` delivery and the suite backfill, which return
// the same object from the payload and the REST list respectively.
/** Map one GitHub check run to a row, with its status and conclusion narrowed. */
export function toAssessmentCheckRun(
  checkRun: GithubCheckRunObject,
): IngestedAssessmentCheckRun {
  return {
    githubCheckRunId: String(checkRun.id),
    headSha: checkRun.head_sha,
    name: checkRun.name,
    status: toCheckRunStatus(checkRun.status),
    conclusion: toCheckRunConclusion(checkRun.conclusion ?? null),
    startedAt: toNullableDate(checkRun.started_at),
    completedAt: toNullableDate(checkRun.completed_at),
    htmlUrl: checkRun.html_url ?? null,
  };
}
