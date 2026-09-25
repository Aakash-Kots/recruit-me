import { eq, sql } from "drizzle-orm";
import { HARNESS_DETACHED_BRANCH_NAME } from "@/lib/constants/harness";
import { WorktreeBindingKind } from "@/lib/enums/harness";
import { WorkbenchBootstrapError } from "@/lib/errors/workbench";
import { resolveWorktreeBinding } from "@/lib/helpers/harness/resolve-worktree-binding";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { HarnessGitContext } from "@/lib/schemas";
import { type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository, assessmentWorktree } from "@/server/db/schema";
import type { AssessmentWorktree } from "@/server/db/types";
import { ensureDefaultWorktree } from "@/server/services/workbench/ensure-default-worktree";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureHarnessWorktreeInput = {
  assessmentId: string;
  gitContext: HarnessGitContext;
  /** The session's working directory, stored as the row's path when one is created. */
  worktreePath?: string;
  database: DbOrTransaction;
};

type GitLineage = {
  branchName: string;
  headSha: string | null;
  baseBranchName: string | null;
  mergeBaseSha: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A branch name is free text the candidate chose, so it is scrubbed like any
// other captured string before it is stored.
function toGitLineage(gitContext: HarnessGitContext): GitLineage {
  return {
    branchName: gitContext.branchName
      ? redactSecrets(gitContext.branchName)
      : HARNESS_DETACHED_BRANCH_NAME,
    headSha: gitContext.headSha ?? null,
    baseBranchName: gitContext.baseBranchName
      ? redactSecrets(gitContext.baseBranchName)
      : null,
    mergeBaseSha: gitContext.mergeBaseSha ?? null,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every call refreshes the branch and head, since the candidate can switch
// branches mid-session; the commit a worktree started from is set once, on bind.
/** The assessment worktree row for the real git worktree a snapshot came from. */
export async function ensureHarnessWorktree({
  assessmentId,
  gitContext,
  worktreePath,
  database,
}: EnsureHarnessWorktreeInput): Promise<AssessmentWorktree> {
  await database.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`${assessmentId}:worktrees`}))`,
  );

  const worktrees = await database
    .select({
      id: assessmentWorktree.id,
      slug: assessmentWorktree.slug,
      gitWorktreeKey: assessmentWorktree.gitWorktreeKey,
    })
    .from(assessmentWorktree)
    .where(eq(assessmentWorktree.assessmentId, assessmentId));
  const binding = resolveWorktreeBinding({
    worktreeKey: gitContext.worktreeKey,
    worktrees,
  });
  const lineage = toGitLineage(gitContext);

  switch (binding.kind) {
    case WorktreeBindingKind.Keyed: {
      const [row] = await database
        .update(assessmentWorktree)
        .set(lineage)
        .where(eq(assessmentWorktree.id, binding.worktreeId))
        .returning();
      if (!row) throw new WorkbenchBootstrapError();
      return row;
    }
    case WorktreeBindingKind.AdoptDefault: {
      // Upserting first means a default row an earlier hook made and one made
      // here converge on the same adopt, whichever came first.
      const defaultRow = await ensureDefaultWorktree({
        assessmentId,
        path: worktreePath,
        database,
      });
      const [row] = await database
        .update(assessmentWorktree)
        .set({
          ...lineage,
          gitWorktreeKey: gitContext.worktreeKey,
          createdFromSha: lineage.mergeBaseSha ?? defaultRow.createdFromSha,
        })
        .where(eq(assessmentWorktree.id, defaultRow.id))
        .returning();
      if (!row) throw new WorkbenchBootstrapError();
      return row;
    }
    case WorktreeBindingKind.InsertKeyed: {
      const [repository] = await database
        .select({ baselineSha: assessmentRepository.baselineSha })
        .from(assessmentRepository)
        .where(eq(assessmentRepository.assessmentId, assessmentId))
        .limit(1);
      const [row] = await database
        .insert(assessmentWorktree)
        .values({
          ...lineage,
          assessmentId,
          name: redactSecrets(gitContext.worktreeRootName),
          slug: binding.slug,
          path: worktreePath ?? gitContext.worktreeRootName,
          gitWorktreeKey: gitContext.worktreeKey,
          createdFromSha:
            lineage.mergeBaseSha ?? repository?.baselineSha ?? null,
        })
        .returning();
      if (!row) throw new WorkbenchBootstrapError();
      return row;
    }
  }
}
