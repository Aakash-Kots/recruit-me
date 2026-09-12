import { WorktreeStatus } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are. An unknown value
// defaults to active so an idempotency guard never reads a live row as deleted.
/** Read a stored worktree status back as the enum, defaulting to active. */
export function toWorktreeStatus(value: string): WorktreeStatus {
  return (
    Object.values(WorktreeStatus).find((entry) => entry === value) ??
    WorktreeStatus.Active
  );
}
