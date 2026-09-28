import { and, eq, max, ne } from "drizzle-orm";
import {
  AgentSessionStatus,
  SandboxPurpose,
  WorktreeStatus,
} from "@/lib/enums/workbench";
import { AssessmentGithubNotLinkedError } from "@/lib/errors/assessments";
import { GithubAccountNotLinkedError } from "@/lib/errors/github";
import { WorkbenchBootstrapError } from "@/lib/errors/workbench";
import { buildFollowUpWorktree } from "@/lib/helpers/workbench/build-follow-up-worktree";
import { toGitCommitIdentity } from "@/lib/helpers/workbench/to-git-commit-identity";
import type { AgentSessionBootstrap, DaemonBootstrap } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentRepository,
  assessmentWorktree,
  githubAccount,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadDaemonBootstrapInput = {
  assessmentId: string;
  /** Read from the authenticated sandbox row, never from the daemon. */
  purpose: SandboxPurpose;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One round trip for everything the daemon needs before it clones: a second
// call would be a second way for bootstrap to fail halfway. A follow-up box gets
// the submitted commit and one built worktree, never the work's worktrees or sessions.
/** What a daemon reads to turn an empty sandbox into a configured clone. */
export async function loadDaemonBootstrap({
  assessmentId,
  purpose,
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
  const identity = toGitCommitIdentity(account);

  if (purpose === SandboxPurpose.FollowUp) {
    if (account.submissionHeadSha === null) {
      throw new WorkbenchBootstrapError(
        "The follow-up has no submitted commit to check out",
      );
    }
    return {
      mode: SandboxPurpose.FollowUp,
      checkoutSha: account.submissionHeadSha,
      repository,
      identity,
      worktrees: [buildFollowUpWorktree(account.submissionHeadSha)],
      agentSessions: [],
    };
  }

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

  // Non-closed sessions only: the daemon resumes what a candidate may still use,
  // and each `nextOrdinal` already counts any interrupt note so the daemon never
  // reuses an ordinal the browser has seen.
  const agentSessionRows = await database
    .select({
      id: assessmentAgentSession.id,
      worktreeId: assessmentAgentSession.worktreeId,
      providerSessionId: assessmentAgentSession.providerSessionId,
      maxOrdinal: max(assessmentAgentMessage.ordinal),
    })
    .from(assessmentAgentSession)
    .leftJoin(
      assessmentAgentMessage,
      eq(assessmentAgentMessage.agentSessionId, assessmentAgentSession.id),
    )
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        ne(assessmentAgentSession.status, AgentSessionStatus.Closed),
      ),
    )
    .groupBy(assessmentAgentSession.id);

  const agentSessions: AgentSessionBootstrap[] = agentSessionRows.map(
    (row) => ({
      id: row.id,
      worktreeId: row.worktreeId,
      providerSessionId: row.providerSessionId,
      nextOrdinal: (row.maxOrdinal ?? -1) + 1,
    }),
  );

  return {
    mode: SandboxPurpose.Work,
    checkoutSha: null,
    repository,
    identity,
    worktrees,
    agentSessions,
  };
}
