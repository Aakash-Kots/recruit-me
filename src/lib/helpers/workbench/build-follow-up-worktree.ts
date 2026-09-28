import {
  WORKBENCH_FOLLOW_UP_BRANCH_NAME,
  WORKBENCH_FOLLOW_UP_WORKTREE_ID,
  WORKBENCH_FOLLOW_UP_WORKTREE_NAME,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Built, never stored: nothing that lists an assessment's worktrees should see
// the follow-up's, and the channels only need an id and a path to key on.
/** The single worktree a follow-up sandbox checks the submitted commit out into. */
export function buildFollowUpWorktree(checkoutSha: string): WorkbenchWorktree {
  return {
    id: WORKBENCH_FOLLOW_UP_WORKTREE_ID,
    name: WORKBENCH_FOLLOW_UP_WORKTREE_NAME,
    slug: WORKBENCH_FOLLOW_UP_WORKTREE_ID,
    branchName: WORKBENCH_FOLLOW_UP_BRANCH_NAME,
    path: WORKBENCH_REPO_PATH,
    isDefault: true,
    createdFromSha: checkoutSha,
  };
}
