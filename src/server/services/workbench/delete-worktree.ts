import { and, eq, ne } from "drizzle-orm";
import { AgentSessionStatus, WorktreeStatus } from "@/lib/enums/workbench";
import {
  WorktreeDefaultProtectedError,
  WorktreeNotFoundError,
} from "@/lib/errors/workbench";
import { toWorktreeStatus } from "@/lib/helpers/workbench/to-worktree-status";
import type { WorkbenchWorktree } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession, assessmentWorktree } from "@/server/db/schema";
import {
  findWorktreeForCandidate,
  toWorkbenchWorktree,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteWorktreeInput = {
  userId: string;
  assessmentId: string;
  worktreeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deleted is terminal, so a re-delete is idempotent: the row keeps its first
// deletedAt and the same view comes back rather than an error. The remote branch
// is never touched — it is the evidence that outlives the worktree.
/** Soft-delete a candidate's worktree, closing its still-open agent sessions. */
export async function deleteWorktree({
  userId,
  assessmentId,
  worktreeId,
  database = db,
}: DeleteWorktreeInput): Promise<WorkbenchWorktree> {
  const worktree = await findWorktreeForCandidate({
    userId,
    worktreeId,
    database,
  });
  if (!worktree || worktree.assessmentId !== assessmentId) {
    throw new WorktreeNotFoundError();
  }
  if (worktree.isDefault) throw new WorktreeDefaultProtectedError();

  if (toWorktreeStatus(worktree.status) === WorktreeStatus.Deleted) {
    return toWorkbenchWorktree(worktree);
  }

  const deleted = await database.transaction(async (transaction) => {
    const [row] = await transaction
      .update(assessmentWorktree)
      .set({ status: WorktreeStatus.Deleted, deletedAt: new Date() })
      .where(eq(assessmentWorktree.id, worktreeId))
      .returning();
    if (!row) throw new WorktreeNotFoundError();

    await transaction
      .update(assessmentAgentSession)
      .set({ status: AgentSessionStatus.Closed, closedAt: new Date() })
      .where(
        and(
          eq(assessmentAgentSession.worktreeId, worktreeId),
          ne(assessmentAgentSession.status, AgentSessionStatus.Closed),
        ),
      );

    return row;
  });

  return toWorkbenchWorktree(deleted);
}
