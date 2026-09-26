import { ASSESSMENT_EVAL_COMPARE_FILE_CAP } from "@/lib/constants/assessment-evals";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import { toReviewDiffFileStatus } from "@/lib/helpers/assessment-evals/to-review-diff-file-status";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { FetchedReviewDiff } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findAssessmentGithubContext } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FetchReviewDiffInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The installation token is minted here on every call so it never crosses a
// step boundary. `per_page: 1` keeps the commit list small; the files, capped
// by GitHub, come back whole on the first page regardless.
/** Fetch the baseline-to-head compare of an assessment's repository as GitHub reports it. */
export async function fetchReviewDiff({
  assessmentId,
  headSha,
  database = db,
}: FetchReviewDiffInput): Promise<FetchedReviewDiff> {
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

  const { data } = await octokit.repos
    .compareCommitsWithBasehead({
      owner: ownerLogin,
      repo: repositoryName,
      basehead: `${baselineSha}...${headSha}`,
      per_page: 1,
    })
    .catch((error: unknown) => {
      throw toGithubRestError(error);
    });

  const files = data.files ?? [];

  return {
    baseSha: data.merge_base_commit.sha,
    files: files.map((file) => ({
      path: file.filename,
      previousPath: file.previous_filename ?? null,
      status: toReviewDiffFileStatus(file.status),
      patch: file.patch ?? null,
      additions: file.additions,
      deletions: file.deletions,
    })),
    isFileCapReached: files.length >= ASSESSMENT_EVAL_COMPARE_FILE_CAP,
  };
}
