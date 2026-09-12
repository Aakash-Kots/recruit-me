// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Postgres mints real worktree ids, so nothing the server returns can start with
// this: the prefix is what tells the rail a row has no branch or path yet.
const PENDING_WORKTREE_ID_PREFIX = "pending:";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The placeholder id a worktree carries between the create click and the create answer. */
export function toPendingWorktreeId(index: number): string {
  return `${PENDING_WORKTREE_ID_PREFIX}${index}`;
}

/** Whether a worktree id is still a local placeholder rather than a persisted row. */
export function isPendingWorktreeId(worktreeId: string): boolean {
  return worktreeId.startsWith(PENDING_WORKTREE_ID_PREFIX);
}
