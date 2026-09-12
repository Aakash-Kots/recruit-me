import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_REPO_PATH,
  WORKBENCH_WORKTREE_STATUS_INTERVAL_MS,
  WORKBENCH_WORKTREES_DIR,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchErrorCode,
} from "@/lib/enums/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type { AgentSessionSupervisor } from "../agent/agent-session-supervisor.ts";
import type { FsChannel } from "../fs/fs-channel.ts";
import { runGit, succeedsGit } from "../git/run-git.ts";
import type { TerminalChannel } from "../pty/terminal-channel.ts";
import type { TelemetryForwarder } from "../telemetry/telemetry-forwarder.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";
import {
  computeWorktreeGitStatus,
  readWorktreeGitStatuses,
} from "../git/git-worktree-status.ts";
import { readWorktreeSafeties } from "../git/git-worktree-safety.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateWorktreeManagerInput = {
  broadcaster: Broadcaster;
  forwarder: TelemetryForwarder;
  terminals: TerminalChannel;
  supervisor: AgentSessionSupervisor;
  fs: FsChannel;
};

/** A driver's request to build one worktree on disk, already parsed off the wire. */
export type WorktreeMaterializeInput = {
  socket: WorkbenchSocket;
  requestId: string;
  worktreeId: string;
  slug: string;
  branchName: string;
  baseRef: string;
};

/** A driver's request to tear one worktree down, guarded unless `force`. */
export type WorktreeRemoveInput = {
  socket: WorkbenchSocket;
  requestId: string;
  worktreeId: string;
  force: boolean;
};

/** The Control attach the manager watches for the page-driver claim. */
export type WorktreeControlAttachInput = {
  socket: WorkbenchSocket;
  claimDriver: boolean;
};

/** The daemon's worktree lifecycle: materialize, remove, and the git-status feed. */
export type WorktreeManager = {
  adoptWorktrees: (worktrees: readonly WorkbenchWorktree[]) => void;
  /** The live set of worktrees, so a pause can push every branch it holds. */
  readWorktrees: () => readonly WorkbenchWorktree[];
  /** Whether this socket holds the page-driver seat, so the fs channel gates writes. */
  isDriver: (socket: WorkbenchSocket) => boolean;
  handleControlAttach: (input: WorktreeControlAttachInput) => void;
  /** Release the page-driver seat if this socket held it, so the next attach reclaims. */
  handleSocketClose: (socket: WorkbenchSocket) => void;
  materialize: (input: WorktreeMaterializeInput) => void;
  remove: (input: WorktreeRemoveInput) => void;
  requestStatus: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// /////////////////////////////////////////////
/* Manager */
// /////////////////////////////////////////////

// One page driver at a time gates every mutation, mirroring the per-session
// driver the agent channel already enforces; reads (status) are ungated.
/** Create the owner of every real git worktree in one sandbox. */
export function createWorktreeManager({
  broadcaster,
  forwarder,
  terminals,
  supervisor,
  fs,
}: CreateWorktreeManagerInput): WorktreeManager {
  const worktreesById = new Map<string, WorkbenchWorktree>();
  let pageDriverSocket: WorkbenchSocket | null = null;

  // /////////////////////////////////////////////
  /* Publishing */
  // /////////////////////////////////////////////

  function publishMaterialized(worktreeId: string, headSha: string): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.WorktreeMaterialized,
      payload: { worktreeId, headSha },
    }));
  }

  function publishMaterializeFailed(worktreeId: string, reason: string): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.WorktreeMaterializeFailed,
      payload: { worktreeId, reason },
    }));
  }

  function publishRemoved(worktreeId: string): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.WorktreeRemoved,
      payload: { worktreeId },
    }));
  }

  function publishRemoveBlocked(
    worktreeId: string,
    dirtyFileCount: number,
    unpushedCommitCount: number,
  ): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.WorktreeRemoveBlocked,
      payload: { worktreeId, dirtyFileCount, unpushedCommitCount },
    }));
  }

  function publishError(requestId: string, code: string, message: string): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Error,
      payload: { requestId, code, message },
    }));
  }

  // Replays the settled worktree set to a freshly attached client, since the one
  // bootstrap Status frame is eventually evicted from the control ring buffer.
  function publishReadyStatus(): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Status,
      payload: {
        stage: WorkbenchBootstrapStage.Ready,
        worktrees: [...worktreesById.values()],
      },
    }));
  }

  async function publishGitStatus(): Promise<void> {
    const statuses = await readWorktreeGitStatuses([...worktreesById.values()]);
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.WorktreeGitStatus,
      payload: { statuses },
    }));
  }

  // Beside the git status, never folded into it: the rail reads ahead/behind, the
  // header reads this warn-on-stale signal, and neither ever blocks an action.
  async function publishSafety(): Promise<void> {
    const safety = await readWorktreeSafeties([...worktreesById.values()]);
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.WorktreeSafety,
      payload: { safety },
    }));
  }

  // /////////////////////////////////////////////
  /* Git worktree operations */
  // /////////////////////////////////////////////

  // Prefer a branch that already exists, then its pushed remote (a sandbox
  // recreated after a push), and only then cut a fresh one from the base.
  async function addWorktree(
    worktree: WorkbenchWorktree,
    baseRef: string,
  ): Promise<void> {
    const branchExists = await succeedsGit({
      args: ["rev-parse", "--verify", `refs/heads/${worktree.branchName}`],
      cwd: WORKBENCH_REPO_PATH,
    });
    if (branchExists) {
      await runGit({
        args: ["worktree", "add", worktree.path, worktree.branchName],
        cwd: WORKBENCH_REPO_PATH,
      });
      return;
    }

    const remoteExists = await succeedsGit({
      args: [
        "rev-parse",
        "--verify",
        `refs/remotes/origin/${worktree.branchName}`,
      ],
      cwd: WORKBENCH_REPO_PATH,
    });
    await runGit({
      args: [
        "worktree",
        "add",
        "-b",
        worktree.branchName,
        worktree.path,
        remoteExists ? `origin/${worktree.branchName}` : baseRef,
      ],
      cwd: WORKBENCH_REPO_PATH,
    });
  }

  // /////////////////////////////////////////////
  /* Driver fence */
  // /////////////////////////////////////////////

  function requireDriver(socket: WorkbenchSocket, requestId: string): boolean {
    if (pageDriverSocket === socket) return true;
    publishError(
      requestId,
      WorkbenchErrorCode.WorkbenchNotDriver,
      "Only the driving connection can change worktrees",
    );
    return false;
  }

  // Off the interactive path and silent until bootstrap adopts the first
  // worktree, so an empty sandbox never publishes a status frame nobody reads.
  setInterval(() => {
    if (worktreesById.size === 0) return;
    void publishGitStatus().catch((error: unknown) => {
      console.error("[worktree] status broadcast failed", error);
    });
    void publishSafety().catch((error: unknown) => {
      console.error("[worktree] safety broadcast failed", error);
    });
  }, WORKBENCH_WORKTREE_STATUS_INTERVAL_MS);

  return {
    adoptWorktrees: (worktrees) => {
      for (const worktree of worktrees) {
        worktreesById.set(worktree.id, worktree);
      }
    },

    readWorktrees: () => [...worktreesById.values()],

    isDriver: (socket) => pageDriverSocket === socket,

    handleControlAttach: ({ socket, claimDriver }) => {
      if (claimDriver) pageDriverSocket = socket;
      // The worktree map is populated only once bootstrap is Ready, so a
      // non-empty map is exactly the settled state a re-attacher needs replayed.
      if (worktreesById.size > 0) publishReadyStatus();
    },

    handleSocketClose: (socket) => {
      if (pageDriverSocket === socket) pageDriverSocket = null;
    },

    materialize: ({ socket, requestId, worktreeId, slug, branchName, baseRef }) => {
      if (!requireDriver(socket, requestId)) return;

      const worktree: WorkbenchWorktree = {
        id: worktreeId,
        name: slug,
        slug,
        branchName,
        path: join(WORKBENCH_WORKTREES_DIR, slug),
        isDefault: false,
        createdFromSha: null,
      };

      void (async () => {
        try {
          // Best-effort: a fetch outage must not block building from the base.
          await runGit({
            args: ["fetch", "--prune", "origin"],
            cwd: WORKBENCH_REPO_PATH,
          }).catch(() => {});

          const onDisk = existsSync(join(worktree.path, ".git"));
          let created = false;
          if (onDisk) {
            const head = await runGit({
              args: ["rev-parse", "--abbrev-ref", "HEAD"],
              cwd: worktree.path,
            });
            // A directory left on the wrong branch is a partial materialize; drop
            // it and rebuild so the worktree lands on the branch its row names.
            if (head !== worktree.branchName) {
              await runGit({
                args: ["worktree", "remove", "--force", worktree.path],
                cwd: WORKBENCH_REPO_PATH,
              });
              await mkdir(worktree.path, { recursive: true });
              await addWorktree(worktree, baseRef);
              created = true;
            }
          } else {
            await mkdir(worktree.path, { recursive: true });
            await addWorktree(worktree, baseRef);
            created = true;
          }

          const headSha = await runGit({
            args: ["rev-parse", "HEAD"],
            cwd: worktree.path,
          });

          const adopted: WorkbenchWorktree = {
            id: worktree.id,
            name: worktree.name,
            slug: worktree.slug,
            branchName: worktree.branchName,
            path: worktree.path,
            isDefault: false,
            createdFromSha: headSha,
          };
          worktreesById.set(adopted.id, adopted);
          terminals.adoptWorktrees([adopted]);
          supervisor.adoptWorktrees([adopted]);
          fs.adoptWorktrees([adopted]);

          publishMaterialized(worktree.id, headSha);
          // Only a real `worktree add` is a creation; an idempotent re-materialize
          // of a worktree already on disk must not double-count the event.
          if (created) {
            forwarder.track({
              kind: AssessmentSessionEventKind.WorktreeCreated,
              worktreeId: worktree.id,
              agentSessionId: null,
              payload: {
                slug: worktree.slug,
                branchName: worktree.branchName,
                createdFromSha: headSha,
              },
            });
          }
        } catch (error) {
          console.error("[worktree] materialize failed", worktree.id, error);
          publishMaterializeFailed(worktree.id, describeError(error));
        }
      })();
    },

    remove: ({ socket, requestId, worktreeId, force }) => {
      if (!requireDriver(socket, requestId)) return;

      const worktree = worktreesById.get(worktreeId);
      // Nothing on disk to guard or tear down: the row is already gone here, so
      // the removal is acknowledged for the browser to finalize its own delete.
      if (worktree === undefined) {
        publishRemoved(worktreeId);
        return;
      }

      void (async () => {
        try {
          if (!force) {
            const status = await computeWorktreeGitStatus(worktree);
            if (status.isDirty || status.unpushedCommitCount > 0) {
              publishRemoveBlocked(
                worktreeId,
                status.dirtyFileCount,
                status.unpushedCommitCount,
              );
              return;
            }
          }

          supervisor.disposeWorktree(worktreeId);
          terminals.close(worktreeId);
          fs.close(worktreeId);
          // The remote branch is deliberately left behind: it outlives the
          // worktree as the evidence a later PR reads.
          await runGit({
            args: ["worktree", "remove", "--force", worktree.path],
            cwd: WORKBENCH_REPO_PATH,
          });
          worktreesById.delete(worktreeId);

          publishRemoved(worktreeId);
          forwarder.track({
            kind: AssessmentSessionEventKind.WorktreeDeleted,
            worktreeId,
            agentSessionId: null,
            payload: { slug: worktree.slug, branchName: worktree.branchName },
          });
        } catch (error) {
          console.error("[worktree] remove failed", worktreeId, error);
          publishError(
            requestId,
            WorkbenchErrorCode.WorktreeNotFound,
            describeError(error),
          );
        }
      })();
    },

    requestStatus: () => {
      void publishGitStatus().catch((error: unknown) => {
        console.error("[worktree] status broadcast failed", error);
      });
    },
  };
}
