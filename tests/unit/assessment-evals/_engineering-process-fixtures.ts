import { AssessmentEvalMilestone } from "@/lib/enums/assessment-evals";
import {
  CheckRunConclusion,
  CheckRunStatus,
  PullRequestState,
} from "@/lib/enums/assessments";
import type {
  EngineeringProcessCommit,
  EngineeringProcessInputs,
  EngineeringProcessPullRequest,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A forty-character SHA made of one repeated character. */
export function shaOf(character: string): string {
  return character.repeat(40);
}

/** A counted candidate commit made `minutes` after the first, with a passing test check. */
export function buildCommit(
  character: string,
  minutes: number,
): EngineeringProcessCommit {
  const at = new Date(Date.UTC(2026, 8, 26, 12, minutes));
  return {
    sha: shaOf(character),
    message: `feat: step ${character}`,
    authoredAt: at,
    committedAt: at,
    additions: 10,
    deletions: 2,
    changedFileCount: 3,
    checkRuns: [
      {
        name: "test",
        status: CheckRunStatus.Completed,
        conclusion: CheckRunConclusion.Success,
      },
    ],
  };
}

/** A merged pull request numbered `number`. */
export function buildPullRequest(number: number): EngineeringProcessPullRequest {
  return {
    number,
    title: "Add the parser",
    state: PullRequestState.Merged,
    isDraft: false,
    headRef: "feat/parser",
    commitCount: 2,
    additions: 20,
    deletions: 4,
    changedFileCount: 6,
    openedAt: new Date(Date.UTC(2026, 8, 26, 13)),
    mergedAt: new Date(Date.UTC(2026, 8, 26, 14)),
    closedAt: new Date(Date.UTC(2026, 8, 26, 14)),
  };
}

/** Two commits an hour apart, one pull request, and the untimed milestones. */
export function buildInputs(): EngineeringProcessInputs {
  return {
    briefTitle: "Build a parser",
    briefBody: "Parse the log format.",
    milestones: [
      {
        milestone: AssessmentEvalMilestone.Invited,
        at: new Date(Date.UTC(2026, 8, 25)),
      },
      {
        milestone: AssessmentEvalMilestone.Submitted,
        at: new Date(Date.UTC(2026, 8, 27)),
      },
    ],
    commits: [buildCommit("a", 0), buildCommit("b", 59)],
    pullRequests: [buildPullRequest(3)],
    coverage: {
      totalCommitCount: 2,
      omittedByCapCount: 0,
      notIngestedCount: 0,
      baselineCommitCount: 1,
      mergeCommitCount: 0,
      otherAuthorCommitCount: 0,
      outsideSubmissionCount: 1,
    },
  };
}
