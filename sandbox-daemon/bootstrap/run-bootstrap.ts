import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  SandboxPurpose,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import {
  checkoutFollowUp,
  cloneRepository,
  configureGlobalGit,
  configureRepository,
  materializeWorktrees,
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

// The stage is what the caller gates on: `worktrees` is populated before the
// clone runs, so a failed bootstrap hands back paths that do not exist on disk.
/** Where bootstrap ended and the worktrees it settled on. */
export type BootstrapOutcome = {
  stage: WorkbenchBootstrapStage;
  /** Work until `/bootstrap` answers, so a box that never learned it keeps every feature. */
  mode: SandboxPurpose;
  worktrees: readonly WorkbenchWorktree[];
  /** The repository's diff baseline, null until a first commit gives the fs one. */
  baselineSha: string | null;
  /** The submitted commit a follow-up box is pinned to; null for a work box. */
  checkoutSha: string | null;
};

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
/** Turn an empty sandbox into a checked-out clone, narrating each stage. */
export async function runBootstrap({
  client,
  broadcaster,
}: RunBootstrapInput): Promise<BootstrapOutcome> {
  let mode = SandboxPurpose.Work;
  let worktrees: readonly WorkbenchWorktree[] = [];
  let baselineSha: string | null = null;
  let checkoutSha: string | null = null;

  try {
    publishStage({
      broadcaster,
      stage: WorkbenchBootstrapStage.Cloning,
      detail: "Reading the assessment repository",
    });

    const bootstrap = await client.readBootstrap();
    mode = bootstrap.mode;
    worktrees = bootstrap.worktrees;
    checkoutSha = bootstrap.checkoutSha;
    // A follow-up's diff panel shows what changed since submission, not since the brief.
    baselineSha = bootstrap.checkoutSha ?? bootstrap.repository.baselineSha;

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

    if (bootstrap.mode === SandboxPurpose.FollowUp) {
      publishStage({
        broadcaster,
        stage: WorkbenchBootstrapStage.CreatingWorktrees,
        detail: bootstrap.checkoutSha,
      });
      await checkoutFollowUp(bootstrap.checkoutSha);
    } else {
      publishStage({
        broadcaster,
        stage: WorkbenchBootstrapStage.CreatingWorktrees,
        detail: null,
      });
      await materializeWorktrees(bootstrap);
    }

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
      mode,
      worktrees,
      baselineSha,
      checkoutSha,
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

    return {
      stage: WorkbenchBootstrapStage.Failed,
      mode,
      worktrees,
      baselineSha,
      checkoutSha,
    };
  }
}
