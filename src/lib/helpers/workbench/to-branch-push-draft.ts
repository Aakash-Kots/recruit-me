import { WORKBENCH_BRANCH_PUSH_MAX_SHAS } from "@/lib/constants/workbench";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import type {
  SessionEventDraft,
  ToBranchPushDraftInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Null for a branch no worktree owns: the event needs a worktree, and a branch
// the candidate pushed from outside the rail is not one the workbench tracks.
/** Turn a confirmed push into a `branch_pushed` draft for the worktree that owns it. */
export function toBranchPushDraft({
  branch,
  headSha,
  previousRemoteSha,
  pushedShas,
  worktrees,
}: ToBranchPushDraftInput): SessionEventDraft | null {
  const worktree = worktrees.find(
    (candidate) => candidate.branchName === branch,
  );
  if (!worktree) return null;

  return {
    kind: AssessmentSessionEventKind.BranchPushed,
    worktreeId: worktree.id,
    agentSessionId: null,
    payload: {
      branch,
      headSha,
      previousRemoteSha,
      pushedShas: pushedShas.slice(0, WORKBENCH_BRANCH_PUSH_MAX_SHAS),
      shasTruncated: pushedShas.length > WORKBENCH_BRANCH_PUSH_MAX_SHAS,
    },
  };
}
