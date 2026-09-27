import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { NotFoundError } from "@/lib/errors/common";
import { listAssessmentEvalMilestones } from "@/lib/helpers/assessment-evals/list-assessment-eval-milestones";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import {
  toStoredCheckRunConclusion,
  toStoredCheckRunStatus,
} from "@/lib/helpers/assessments/to-check-run-state";
import { toStoredPullRequestState } from "@/lib/helpers/assessments/to-pull-request-state";
import type {
  EngineeringProcessCheckRun,
  EngineeringProcessInputs,
} from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  roleAssessment,
  assessmentCheckRun,
  assessmentCommit,
  assessmentPullRequest,
  assessmentRepository,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadEngineeringProcessInputsInput = {
  assessmentId: string;
  /** The submission's SHAs in compare order, capped to the most recent. */
  submissionShas: string[];
  totalCommitCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Loaded inside the judge step so commit messages and titles never cross a step
// boundary. Every commit on the repository is read, not just the submission's,
// so candidate work on branches that never reached the submission is counted.
/** Load the brief, milestones, submission commits, pull requests and checks the engineering-process judge reads. */
export async function loadEngineeringProcessInputs({
  assessmentId,
  submissionShas,
  totalCommitCount,
  database = db,
}: LoadEngineeringProcessInputsInput): Promise<EngineeringProcessInputs> {
  const [row] = await database
    .select({
      briefTitle: roleAssessment.title,
      briefBody: roleAssessment.body,
      invitedAt: assessment.invitedAt,
      acceptedAt: assessment.acceptedAt,
      startBy: assessment.startBy,
      startedAt: assessment.startedAt,
      dueAt: assessment.dueAt,
      submittedAt: assessment.submittedAt,
      repositoryId: assessmentRepository.id,
    })
    .from(assessment)
    .innerJoin(roleAssessment, eq(roleAssessment.id, assessment.roleAssessmentId))
    .leftJoin(
      assessmentRepository,
      eq(assessmentRepository.assessmentId, assessment.id),
    )
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (row === undefined) throw new AssessmentNotFoundError();
  const { repositoryId } = row;
  if (repositoryId === null) {
    throw new NotFoundError(`Assessment ${assessmentId} has no repository`);
  }

  const [commitRows, pullRequestRows, checkRunRows] = await Promise.all([
    database
      .select({
        sha: assessmentCommit.sha,
        message: assessmentCommit.message,
        authoredAt: assessmentCommit.authoredAt,
        committedAt: assessmentCommit.committedAt,
        additions: assessmentCommit.additions,
        deletions: assessmentCommit.deletions,
        changedFileCount: assessmentCommit.changedFileCount,
        isCandidateAuthored: assessmentCommit.isCandidateAuthored,
        isBaseline: assessmentCommit.isBaseline,
        isMergeCommit: assessmentCommit.isMergeCommit,
      })
      .from(assessmentCommit)
      .where(eq(assessmentCommit.assessmentRepositoryId, repositoryId)),
    database
      .select({
        number: assessmentPullRequest.number,
        title: assessmentPullRequest.title,
        state: assessmentPullRequest.state,
        isDraft: assessmentPullRequest.isDraft,
        headRef: assessmentPullRequest.headRef,
        commitCount: assessmentPullRequest.commitCount,
        additions: assessmentPullRequest.additions,
        deletions: assessmentPullRequest.deletions,
        changedFileCount: assessmentPullRequest.changedFileCount,
        openedAt: assessmentPullRequest.openedAt,
        mergedAt: assessmentPullRequest.mergedAt,
        closedAt: assessmentPullRequest.closedAt,
      })
      .from(assessmentPullRequest)
      .where(eq(assessmentPullRequest.assessmentRepositoryId, repositoryId))
      .orderBy(asc(assessmentPullRequest.number)),
    submissionShas.length === 0
      ? Promise.resolve([])
      : database
          .select({
            headSha: assessmentCheckRun.headSha,
            name: assessmentCheckRun.name,
            status: assessmentCheckRun.status,
            conclusion: assessmentCheckRun.conclusion,
          })
          .from(assessmentCheckRun)
          .where(
            and(
              eq(assessmentCheckRun.assessmentRepositoryId, repositoryId),
              inArray(assessmentCheckRun.headSha, submissionShas),
            ),
          )
          .orderBy(desc(assessmentCheckRun.startedAt), asc(assessmentCheckRun.name)),
  ]);

  // A re-run check keeps its older runs, so only the latest run of each name
  // on a commit stands.
  const checkRunsBySha = checkRunRows.reduce<Map<string, EngineeringProcessCheckRun[]>>(
    (grouped, run) => {
      const runs = grouped.get(run.headSha) ?? [];
      if (runs.some((existing) => existing.name === run.name)) return grouped;
      return new Map(grouped).set(run.headSha, [
        ...runs,
        {
          name: run.name,
          status: toStoredCheckRunStatus(run.status),
          conclusion: toStoredCheckRunConclusion(run.conclusion),
        },
      ]);
    },
    new Map(),
  );

  const commitsBySha = new Map(commitRows.map((commit) => [commit.sha, commit]));
  const submissionShaSet = new Set(submissionShas);
  const submissionCommits = submissionShas.flatMap((sha) => {
    const commit = commitsBySha.get(sha);
    return commit === undefined ? [] : [commit];
  });
  const omittedByCapCount = totalCommitCount - submissionShas.length;

  return {
    briefTitle: row.briefTitle,
    briefBody: row.briefBody,
    milestones: listAssessmentEvalMilestones(row),
    commits: submissionCommits.filter(isCountedCandidateCommit).map((commit) => ({
      sha: commit.sha,
      message: commit.message,
      authoredAt: commit.authoredAt,
      committedAt: commit.committedAt,
      additions: commit.additions,
      deletions: commit.deletions,
      changedFileCount: commit.changedFileCount,
      checkRuns: [...(checkRunsBySha.get(commit.sha) ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name),
      ),
    })),
    pullRequests: pullRequestRows.map((pullRequest) => ({
      ...pullRequest,
      state: toStoredPullRequestState(pullRequest.state),
    })),
    coverage: {
      totalCommitCount,
      omittedByCapCount,
      notIngestedCount: submissionShas.length - submissionCommits.length,
      baselineCommitCount: submissionCommits.filter((commit) => commit.isBaseline)
        .length,
      mergeCommitCount: submissionCommits.filter(
        (commit) => !commit.isBaseline && commit.isMergeCommit,
      ).length,
      otherAuthorCommitCount: submissionCommits.filter(
        (commit) =>
          !commit.isBaseline && !commit.isMergeCommit && !commit.isCandidateAuthored,
      ).length,
      // Commits left out by the cap are in the submission but not in the list,
      // so which stored commits lie outside it cannot be told apart.
      outsideSubmissionCount:
        omittedByCapCount > 0
          ? null
          : commitRows.filter(
              (commit) =>
                !submissionShaSet.has(commit.sha) && isCountedCandidateCommit(commit),
            ).length,
    },
  };
}
