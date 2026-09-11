import { and, eq } from "drizzle-orm";
import { WorktreeStatus } from "@/lib/enums/workbench";
import { AssessmentGithubNotLinkedError } from "@/lib/errors/assessments";
import { GithubAccountNotLinkedError } from "@/lib/errors/github";
import { toGitCommitIdentity } from "@/lib/helpers/workbench/to-git-commit-identity";
import type { DaemonBootstrap } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentRepository,
  assessmentWorktree,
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
// call would be a second way for bootstrap to fail halfway.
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
    })
    .from(assessment)
    .innerJoin(
      githubAccount,
      eq(githubAccount.candidateProfileId, assessment.candidateProfileId),
    )
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (!account) throw new GithubAccountNotLinkedError();

  const worktrees = await database
    .select({
      id: assessmentWorktree.id,
      name: assessmentWorktree.name,
      slug: assessmentWorktree.slug,
      branchName: assessmentWorktree.branchName,
      path: assessmentWorktree.path,
      isDefault: assessmentWorktree.isDefault,
      createdFromSha: assessmentWorktree.createdFromSha,
    })
    .from(assessmentWorktree)
    .where(
      and(
        eq(assessmentWorktree.assessmentId, assessmentId),
        eq(assessmentWorktree.status, WorktreeStatus.Active),
      ),
    );

  return { repository, identity: toGitCommitIdentity(account), worktrees };
}
