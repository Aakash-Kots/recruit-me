import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import {
  checkoutFollowUp,
  cloneRepository,
  configureGlobalGit,
  configureRepository,
} from "../git/bootstrap-clone.ts";
import type { HonoClient } from "../hono-client/hono-client.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunBootstrapInput = {
  client: HonoClient;
  broadcaster: Broadcaster;
};

// Only a ready outcome carries worktrees: a failed bootstrap may have learned
// paths that were never checked out, and nothing should be spawned into them.
/** Where bootstrap ended and, once ready, the checkout it settled on. */
export type BootstrapOutcome =
  | {
      stage: WorkbenchBootstrapStage.Ready;
      worktrees: readonly WorkbenchWorktree[];
      /** The submitted commit the box is pinned to. */
      checkoutSha: string;
    }
  | { stage: WorkbenchBootstrapStage.Failed };

type PublishStageInput = {
  broadcaster: Broadcaster;
  stage: WorkbenchBootstrapStage;
  detail: string | null;
};

type PublishStatusInput = {
  broadcaster: Broadcaster;
  stage: WorkbenchBootstrapStage;
  worktrees: readonly WorkbenchWorktree[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Bootstrap failed";
}

/** Announce the stage the daemon has just entered. */
function publishStage({ broadcaster, stage, detail }: PublishStageInput): void {
  broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Control,
    seq,
    kind: ControlServerFrameKind.BootstrapProgress,
    payload: { stage, detail },
  }));
}

// The last frame of every run, successful or not, so a browser that attached
// after the progress frames were evicted still learns where bootstrap ended.
/** Announce the settled state of the sandbox. */
function publishStatus({
  broadcaster,
  stage,
  worktrees,
}: PublishStatusInput): void {
  broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Control,
    seq,
    kind: ControlServerFrameKind.Status,
    payload: { stage, worktrees: [...worktrees] },
  }));
}

// /////////////////////////////////////////////
/* Bootstrap */
// /////////////////////////////////////////////

// Idempotent at every stage: E2B resume restores the process, but a daemon that
// restarted must re-run this without touching work the candidate has done.
/** Turn an empty sandbox into a clone at the submitted commit, narrating each stage. */
export async function runBootstrap({
  client,
  broadcaster,
}: RunBootstrapInput): Promise<BootstrapOutcome> {
  let worktrees: readonly WorkbenchWorktree[] = [];

  try {
    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.Cloning,
      detail: "Reading the assessment repository",
    });

    const bootstrap = await client.readBootstrap();
    worktrees = bootstrap.worktrees;

    await configureGlobalGit();
    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.Cloning,
      detail: bootstrap.repository.fullName,
    });
    await cloneRepository(bootstrap);

    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.ConfiguringGit,
      detail: bootstrap.identity.email,
    });
    await configureRepository(bootstrap);

    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.CreatingWorktrees,
      detail: bootstrap.checkoutSha,
    });
    await checkoutFollowUp(bootstrap.checkoutSha);

    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.Ready,
      detail: null,
    });
    publishStatus({
      broadcaster,
      stage: WorkbenchBootstrapStage.Ready,
      worktrees,
    });

    return {
      stage: WorkbenchBootstrapStage.Ready,
      worktrees,
      checkoutSha: bootstrap.checkoutSha,
    };
  } catch (error) {
    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.Failed,
      detail: toMessage(error),
    });
    publishStatus({
      broadcaster,
      stage: WorkbenchBootstrapStage.Failed,
      worktrees,
    });

    return { stage: WorkbenchBootstrapStage.Failed };
  }
}
