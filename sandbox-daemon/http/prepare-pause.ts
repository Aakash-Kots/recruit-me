import { verifyWorkbenchAccessToken } from "@/lib/helpers/workbench/workbench-access-token";
import type { DaemonEnv } from "../daemon-env.ts";
import { pushWorktreeBranches } from "../git/push-worktree-branches.ts";
import type { WorktreeManager } from "../worktree/worktree-manager.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HandlePreparePauseInput = {
  request: Request;
  env: DaemonEnv;
  worktrees: WorktreeManager;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BEARER_PREFIX = "Bearer ";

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
}: HandlePreparePauseInput): Promise<Response> {
  const header = request.headers.get("Authorization");
  const token =
    header !== null && header.startsWith(BEARER_PREFIX)
      ? header.slice(BEARER_PREFIX.length)
      : null;
  if (token === null) {
    return Response.json(
      { error: { message: "Missing access token" } },
      { status: 401 },
    );
  }

  const payload = await verifyWorkbenchAccessToken({
    token,
    accessSecret: env.accessSecret,
  });
  if (
    payload === null ||
    payload.sandboxId !== env.sandboxId ||
    payload.assessmentId !== env.assessmentId
  ) {
    return Response.json(
      { error: { message: "Invalid or expired access token" } },
      { status: 401 },
    );
  }

  const pushed = await pushWorktreeBranches(worktrees.readWorktrees());
  return Response.json({ data: { pushed } });
}
