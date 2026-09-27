import {
  ASSESSMENT_EVAL_PROCESS_COMPARE_PAGE_SIZE,
  ASSESSMENT_EVAL_PROCESS_MAX_COMMITS,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import { GithubResourceNotFoundError } from "@/lib/errors/github";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { SubmissionCommitList } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { settleEvalRun } from "@/server/services/assessment-evals/settle-eval-run";
import { findAssessmentGithubContext } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListSubmissionCommitsInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The stored commits hold every pushed ref and no ancestry, so only GitHub's
// compare can say which commits the submitted head contains, and in what order.
// Unrelated histories or a vanished baseline answer 404, which settles the run.
/** List the SHAs of a submission's commits in history order, settling the run when GitHub cannot compare. */
export async function listSubmissionCommits({
  runId,
  attempt,
  assessmentId,
  headSha,
  database = db,
}: ListSubmissionCommitsInput): Promise<SubmissionCommitList> {
  const context = await findAssessmentGithubContext({ assessmentId, database });
  if (context === null) {
    throw new NotFoundError(`Assessment ${assessmentId} has no repository`);
  }

  const { baselineSha, fullName } = context.repository;
  if (baselineSha === null) {
    throw new ValidationError(
      `Assessment ${assessmentId} has no recorded starting commit`,
    );
  }

  const { ownerLogin, repositoryName } = splitRepositoryFullName(fullName);
  const octokit = await createInstallationOctokit({
    installationId: context.installationId,
    repositoryNames: [repositoryName],
  });
  const fetchPage = (page: number) =>
    octokit.repos
      .compareCommitsWithBasehead({
        owner: ownerLogin,
        repo: repositoryName,
        basehead: `${baselineSha}...${headSha}`,
        per_page: ASSESSMENT_EVAL_PROCESS_COMPARE_PAGE_SIZE,
        page,
      })
      .then(({ data }) => data)
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });

  const firstPage = await fetchPage(1).catch((error: unknown) => {
    if (error instanceof GithubResourceNotFoundError) return null;
    throw error;
  });

  if (firstPage === null) {
    await settleEvalRun({
      runId,
      attempt,
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.CompareUnavailable,
      database,
    });
    return { isAvailable: false };
  }

  // Compare lists oldest first, so only the pages holding the most recent
  // commits up to the cap are fetched.
  const totalCommitCount = firstPage.total_commits;
  const lastPage = Math.ceil(totalCommitCount / ASSESSMENT_EVAL_PROCESS_COMPARE_PAGE_SIZE);
  const firstNeededPage = Math.max(
    2,
    Math.floor(
      Math.max(0, totalCommitCount - ASSESSMENT_EVAL_PROCESS_MAX_COMMITS) /
        ASSESSMENT_EVAL_PROCESS_COMPARE_PAGE_SIZE,
    ) + 1,
  );
  const laterPages = await Promise.all(
    Array.from(
      { length: Math.max(0, lastPage - firstNeededPage + 1) },
      (_, index) => fetchPage(firstNeededPage + index),
    ),
  );

  const shas = [firstPage, ...laterPages]
    .flatMap((page) => page.commits)
    .map((commit) => commit.sha);

  return {
    isAvailable: true,
    shas: shas.slice(-ASSESSMENT_EVAL_PROCESS_MAX_COMMITS),
    totalCommitCount,
  };
}
