import {
  CHECK_RUN_CONCLUSION_LABELS,
  PULL_REQUEST_CI_VERDICT_LABELS,
} from "@/lib/constants/assessments";
import { PullRequestCiVerdict } from "@/lib/enums/assessments";
import type { AssessmentCheckRunView } from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PullRequestChecksProps = {
  verdict: PullRequestCiVerdict;
  checkRuns: readonly AssessmentCheckRunView[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VERDICT_BADGE_VARIANTS: Record<
  PullRequestCiVerdict,
  "default" | "destructive" | "secondary" | "outline"
> = {
  [PullRequestCiVerdict.Passing]: "default",
  [PullRequestCiVerdict.Failing]: "destructive",
  [PullRequestCiVerdict.Running]: "secondary",
  [PullRequestCiVerdict.NoRuns]: "outline",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The verdict is over the latest run per check name at the pull request's head,
// so a re-run replaces the run it re-ran rather than sitting beside it.
/** One pull request's CI verdict, with the runs that produced it. */
export function PullRequestChecks({
  verdict,
  checkRuns,
}: PullRequestChecksProps) {
  return (
    <div className="flex flex-col gap-1">
      <Badge variant={VERDICT_BADGE_VARIANTS[verdict]} className="w-fit">
        {PULL_REQUEST_CI_VERDICT_LABELS[verdict]}
      </Badge>

      {checkRuns.map((checkRun) => (
        <span
          key={checkRun.name}
          className="text-muted-foreground text-xs whitespace-nowrap"
        >
          {checkRun.htmlUrl === null ? (
            checkRun.name
          ) : (
            <a
              href={checkRun.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="cursor-pointer hover:underline"
            >
              {checkRun.name}
            </a>
          )}
          {checkRun.conclusion === null
            ? ""
            : ` · ${CHECK_RUN_CONCLUSION_LABELS[checkRun.conclusion]}`}
        </span>
      ))}
    </div>
  );
}
