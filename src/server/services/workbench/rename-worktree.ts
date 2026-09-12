import { eq } from "drizzle-orm";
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

type RenameWorktreeInput = {
  userId: string;
  assessmentId: string;
  worktreeId: string;
  name: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Display name only: the slug, branch, and path are cut once and immutable for
// the worktree's life, so a rename never reaches the daemon.
/** Rename a candidate's worktree, leaving its slug and branch untouched. */
export async function renameWorktree({
  userId,
  assessmentId,
  worktreeId,
  name,
  database = db,
}: RenameWorktreeInput): Promise<WorkbenchWorktree> {
  const worktree = await findWorktreeForCandidate({
    userId,
    worktreeId,
    database,
  });
  if (!worktree || worktree.assessmentId !== assessmentId) {
    throw new WorktreeNotFoundError();
  }

  const [row] = await database
    .update(assessmentWorktree)
    .set({ name })
    .where(eq(assessmentWorktree.id, worktreeId))
    .returning();
  if (!row) throw new WorktreeNotFoundError();

  return toWorkbenchWorktree(row);
}
