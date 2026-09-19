import { eq } from "drizzle-orm";
import {
  WORKBENCH_BRANCH_PREFIX,
  WORKBENCH_DEFAULT_WORKTREE_NAME,
  WORKBENCH_DEFAULT_WORKTREE_SLUG,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import { WorkbenchBootstrapError } from "@/lib/errors/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository, assessmentWorktree } from "@/server/db/schema";
import type { AssessmentWorktree } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureDefaultWorktreeInput = {
  assessmentId: string;
  /** The on-disk path of the checkout; defaults to the sandbox repo path. */
  path?: string;
  /** The branch the worktree tracks; defaults to the workbench default branch. */
  branchName?: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent on (assessmentId, slug) because every open calls it: the default
// worktree is created once and re-materialized by the daemon thereafter.
/** The `main` worktree every workbench assessment starts with. */
export async function ensureDefaultWorktree({
  assessmentId,
  path = WORKBENCH_REPO_PATH,
  branchName = `${WORKBENCH_BRANCH_PREFIX}${WORKBENCH_DEFAULT_WORKTREE_SLUG}`,
  database = db,
}: EnsureDefaultWorktreeInput): Promise<AssessmentWorktree> {
  // The baseline is the head of the default branch before the candidate could
  // push, which is exactly the point their branch should be cut from.
  const [repository] = await database
    .select({ baselineSha: assessmentRepository.baselineSha })
    .from(assessmentRepository)
    .where(eq(assessmentRepository.assessmentId, assessmentId))
    .limit(1);

  const [row] = await database
    .insert(assessmentWorktree)
    .values({
      assessmentId,
      name: WORKBENCH_DEFAULT_WORKTREE_NAME,
      slug: WORKBENCH_DEFAULT_WORKTREE_SLUG,
      branchName,
      path,
      isDefault: true,
      createdFromSha: repository?.baselineSha ?? null,
    })
    .onConflictDoUpdate({
      target: [assessmentWorktree.assessmentId, assessmentWorktree.slug],
      set: { updatedAt: new Date() },
    })
    .returning();

  if (!row) throw new WorkbenchBootstrapError();

  return row;
}
