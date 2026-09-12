import { and, eq, isNull } from "drizzle-orm";
import { WorktreeNotFoundError } from "@/lib/errors/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentWorktree } from "@/server/db/schema";
import {
  findWorktreeForCandidate,
  toWorkbenchWorktree,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConfirmWorktreeMaterializedInput = {
  userId: string;
  worktreeId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The starting commit only exists in the sandbox, so the browser relays it once
// the daemon materializes the worktree. Guarded to a null->value write: the
// baseline is stamped once and a replay is inert.
/** Stamp a worktree's resolved starting commit, only when it has none yet. */
export async function confirmWorktreeMaterialized({
  userId,
  worktreeId,
  headSha,
  database = db,
}: ConfirmWorktreeMaterializedInput): Promise<WorkbenchWorktree> {
  const worktree = await findWorktreeForCandidate({
    userId,
    worktreeId,
    database,
  });
  if (!worktree) throw new WorktreeNotFoundError();

  await database
    .update(assessmentWorktree)
    .set({ createdFromSha: headSha })
    .where(
      and(
        eq(assessmentWorktree.id, worktreeId),
        isNull(assessmentWorktree.createdFromSha),
      ),
    );

  return toWorkbenchWorktree({
    ...worktree,
    createdFromSha: worktree.createdFromSha ?? headSha,
  });
}
