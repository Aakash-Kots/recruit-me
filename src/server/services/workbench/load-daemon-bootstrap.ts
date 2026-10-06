import { eq } from "drizzle-orm";
import { AssessmentGithubNotLinkedError } from "@/lib/errors/assessments";
import { GithubAccountNotLinkedError } from "@/lib/errors/github";
import { WorkbenchBootstrapError } from "@/lib/errors/workbench";
import { buildFollowUpWorktree } from "@/lib/helpers/workbench/build-follow-up-worktree";
import { toGitCommitIdentity } from "@/lib/helpers/workbench/to-git-commit-identity";
import type { DaemonBootstrap } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentRepository,
  githubAccount,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadDaemonBootstrapInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One round trip for everything the daemon needs before it clones: a second
// call would be a second way for bootstrap to fail halfway. The box gets the
// submitted commit and the one worktree built from it.
/** What a daemon reads to turn an empty sandbox into a configured clone. */
export async function loadDaemonBootstrap({
  assessmentId,
  database = db,
}: LoadDaemonBootstrapInput): Promise<DaemonBootstrap> {
  const [repository] = await database
    .select({
      fullName: assessmentRepository.fullName,
      defaultBranch: assessmentRepository.defaultBranch,
      baselineSha: assessmentRepository.baselineSha,
    })
    .from(assessmentRepository)
    .where(eq(assessmentRepository.assessmentId, assessmentId))
    .limit(1);

  if (!repository) throw new AssessmentGithubNotLinkedError();

  // The candidate's own GitHub identity, so commits made in the sandbox are
  // authored by them even though the App's token is what pushes.
  const [account] = await database
    .select({
      login: githubAccount.login,
      githubUserDatabaseId: githubAccount.githubUserDatabaseId,
      submissionHeadSha: assessment.submissionHeadSha,
    })
    .from(assessment)
    .innerJoin(
      githubAccount,
      eq(githubAccount.candidateProfileId, assessment.candidateProfileId),
    )
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (!account) throw new GithubAccountNotLinkedError();

  if (account.submissionHeadSha === null) {
    throw new WorkbenchBootstrapError(
      "The follow-up has no submitted commit to check out",
    );
  }

  return {
    checkoutSha: account.submissionHeadSha,
    repository,
    identity: toGitCommitIdentity(account),
    worktrees: [buildFollowUpWorktree(account.submissionHeadSha)],
  };
}
