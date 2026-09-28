import { SandboxPurpose } from "@/lib/enums/workbench";
import type { DaemonEnv } from "../daemon-env.ts";
import { pushWorktreeBranches } from "../git/push-worktree-branches.ts";
import type { WorktreeManager } from "../worktree/worktree-manager.ts";
import { refuseUnauthorizedRequest } from "./refuse-unauthorized-request.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HandlePreparePauseInput = {
  request: Request;
  env: DaemonEnv;
  worktrees: WorktreeManager;
  readMode: () => SandboxPurpose;
};

// /////////////////////////////////////////////
/* Handler */
// /////////////////////////////////////////////

// The last chance to get a candidate's commits off the box before E2B snapshots
// it: the cron calls this, and pushing is idempotent against the idle backstop.
/** Push every worktree branch so a pause cannot strand unpushed work. */
export async function handlePreparePause({
  request,
  env,
  worktrees,
  readMode,
}: HandlePreparePauseInput): Promise<Response> {
  const refusal = await refuseUnauthorizedRequest({ request, env });
  if (refusal !== null) return refusal;

  // A follow-up box can never push; its edits leave as the final diff instead.
  if (readMode() === SandboxPurpose.FollowUp) {
    return Response.json({ data: { pushed: [] } });
  }

  const pushed = await pushWorktreeBranches(worktrees.readWorktrees());
  return Response.json({ data: { pushed } });
}
