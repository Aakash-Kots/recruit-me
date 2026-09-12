import { readFile } from "node:fs/promises";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  ControlServerFrameKind,
  FileChangeReason,
  FsClientFrameKind,
  FsServerFrameKind,
  WorkbenchChannel,
  WorkbenchErrorCode,
} from "@/lib/enums/workbench";
import { AppError } from "@/lib/errors/common";
import type { WorkbenchClientFrame, WorkbenchWorktree } from "@/lib/schemas";
import type { WorkbenchChannelRef } from "@/lib/types/workbench";
import type { AgentSessionSupervisor } from "../agent/agent-session-supervisor.ts";
import type { TelemetryForwarder } from "../telemetry/telemetry-forwarder.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";
import { sha256Hex } from "./content-hash.ts";
import { summarizeDiff } from "./diff-summary.ts";
import { createFileWatcher, type FileWatcher } from "./file-watcher.ts";
import { toSafeWorktreePath } from "./git-safety.ts";
import { listWorktreeFiles } from "./list-files.ts";
import { readFileAtRef } from "./read-file-at-ref.ts";
import { readWorktreeFile } from "./read-file.ts";
import { writeWorktreeFile } from "./write-file.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FsClientFrame = Extract<
  WorkbenchClientFrame,
  { channel: WorkbenchChannel.Fs }
>;

type HandleClientFrameInput = {
  socket: WorkbenchSocket;
  frame: FsClientFrame;
};

type CreateFsChannelInput = {
  broadcaster: Broadcaster;
  forwarder: TelemetryForwarder;
  supervisor: AgentSessionSupervisor;
  /** The repository baseline every diff is taken against, known once bootstrap settles. */
  readBaselineSha: () => string | null;
  /** Whether a socket holds the page-driver seat, since only the driver may write. */
  isDriver: (socket: WorkbenchSocket) => boolean;
};

/** The `fs` channel: the only place a worktree's files become protocol frames. */
export type FsChannel = {
  handleClientFrame: (input: HandleClientFrameInput) => void;
  adoptWorktrees: (worktrees: readonly WorkbenchWorktree[]) => void;
  /** Stop watching a removed worktree, whose path no longer exists on disk. */
  close: (worktreeId: string) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toChannelRef(worktreeId: string): WorkbenchChannelRef {
  return { channel: WorkbenchChannel.Fs, channelId: worktreeId };
}

// /////////////////////////////////////////////
/* Channel */
// /////////////////////////////////////////////

// Request/response on a per-worktree channel: replies carry the `requestId` a
// browser hook correlates on, and errors ride the control channel like every
// other daemon error. The watcher pushes the one unprompted frame, files_changed.
/** Wire one daemon's worktree filesystem to the socket fan-out that serves it. */
export function createFsChannel({
  broadcaster,
  forwarder,
  supervisor,
  readBaselineSha,
  isDriver,
}: CreateFsChannelInput): FsChannel {
  const worktreesById = new Map<string, WorkbenchWorktree>();
  const watchers = new Map<string, FileWatcher>();
  // Per worktree, the hash of each file the daemon last wrote, so the watcher can
  // drop its own echo rather than reload the editor onto the bytes it just saved.
  const writtenHashes = new Map<string, Map<string, string>>();

  function publishError(requestId: string, code: string, message: string): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Error,
      payload: { requestId, code, message },
    }));
  }

  function failRequest(requestId: string, error: unknown): void {
    if (error instanceof AppError) {
      publishError(requestId, error.code, error.message);
      return;
    }
    console.error("[fs] request failed", error);
    publishError(
      requestId,
      WorkbenchErrorCode.FsFileNotFound,
      error instanceof Error ? error.message : "The file request failed",
    );
  }

  function recordWrittenHash(
    worktreeId: string,
    path: string,
    hash: string,
  ): void {
    const map = writtenHashes.get(worktreeId) ?? new Map<string, string>();
    map.set(path, hash);
    writtenHashes.set(worktreeId, map);
  }

  // The watcher reports raw paths; a path whose disk hash still matches the last
  // daemon write is this daemon's own echo and is dropped before it is announced.
  async function handleWatchedPaths(
    worktree: WorkbenchWorktree,
    paths: string[],
  ): Promise<void> {
    const written = writtenHashes.get(worktree.id);
    const survivors: string[] = [];

    for (const path of paths) {
      const expected = written?.get(path);
      if (expected === undefined) {
        survivors.push(path);
        continue;
      }
      written?.delete(path);
      try {
        const bytes = await readFile(
          toSafeWorktreePath({ worktreePath: worktree.path, relativePath: path }),
        );
        if (sha256Hex(bytes) === expected) continue;
      } catch {
        // The file was removed since the write, so it did change after all.
      }
      survivors.push(path);
    }

    if (survivors.length === 0) return;

    const reason = supervisor.hasRunningTurnInWorktree(worktree.id)
      ? FileChangeReason.AgentEdit
      : FileChangeReason.TerminalOrOther;

    broadcaster.publish(toChannelRef(worktree.id), (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Fs,
      channelId: worktree.id,
      seq,
      kind: FsServerFrameKind.FilesChanged,
      payload: { paths: survivors, reason },
    }));
  }

  function startWatcher(worktree: WorkbenchWorktree): void {
    if (watchers.has(worktree.id)) return;
    watchers.set(
      worktree.id,
      createFileWatcher({
        worktreePath: worktree.path,
        onPaths: (paths) => {
          void handleWatchedPaths(worktree, paths).catch((error: unknown) => {
            console.error("[fs] change announce failed", error);
          });
        },
      }),
    );
  }

  async function handleFrame(
    socket: WorkbenchSocket,
    worktree: WorkbenchWorktree,
    frame: FsClientFrame,
  ): Promise<void> {
    const { id: worktreeId, path: worktreePath } = worktree;
    const { requestId } = frame;

    switch (frame.kind) {
      case FsClientFrameKind.ListFiles: {
        const { files, truncated } = await listWorktreeFiles({ worktreePath });
        broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          seq,
          requestId,
          kind: FsServerFrameKind.FilesListed,
          payload: { files, truncated },
        }));
        return;
      }

      case FsClientFrameKind.ReadFile: {
        const result = await readWorktreeFile({
          worktreePath,
          path: frame.payload.path,
        });
        broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          seq,
          requestId,
          kind: FsServerFrameKind.FileRead,
          payload: result,
        }));
        return;
      }

      case FsClientFrameKind.WriteFile: {
        if (!isDriver(socket)) {
          publishError(
            requestId,
            WorkbenchErrorCode.WorkbenchNotDriver,
            "Only the driving connection can save files",
          );
          return;
        }
        const { path } = frame.payload;
        const result = await writeWorktreeFile({
          worktreePath,
          path,
          content: frame.payload.content,
          baseHash: frame.payload.baseHash,
        });
        recordWrittenHash(worktreeId, path, result.contentHash);

        broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          seq,
          requestId,
          kind: FsServerFrameKind.FileWritten,
          payload: {
            contentHash: result.contentHash,
            mtimeMs: result.mtimeMs,
            linesAdded: result.linesAdded,
            linesRemoved: result.linesRemoved,
          },
        }));

        // The daemon's own write is the authoritative save event: the browser
        // never emits `file_saved`, so a conflict that never wrote leaves no row.
        forwarder.track({
          kind: AssessmentSessionEventKind.FileSaved,
          worktreeId,
          agentSessionId: null,
          payload: {
            path,
            linesAdded: result.linesAdded,
            linesRemoved: result.linesRemoved,
          },
        });
        return;
      }

      case FsClientFrameKind.DiffSummary: {
        const result = await summarizeDiff({
          worktreePath,
          baselineSha: readBaselineSha(),
        });
        broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          seq,
          requestId,
          kind: FsServerFrameKind.DiffSummarized,
          payload: {
            baselineSha: result.baselineSha,
            files: result.files,
            truncated: result.truncated,
          },
        }));
        return;
      }

      case FsClientFrameKind.ReadFileAtRef: {
        const result = await readFileAtRef({
          worktreePath,
          path: frame.payload.path,
          ref: frame.payload.ref,
        });
        broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          seq,
          requestId,
          kind: FsServerFrameKind.FileAtRefRead,
          payload: result,
        }));
        return;
      }
    }
  }

  return {
    adoptWorktrees: (worktrees) => {
      for (const worktree of worktrees) {
        worktreesById.set(worktree.id, worktree);
        startWatcher(worktree);
      }
    },

    close: (worktreeId) => {
      watchers.get(worktreeId)?.close();
      watchers.delete(worktreeId);
      worktreesById.delete(worktreeId);
      writtenHashes.delete(worktreeId);
    },

    handleClientFrame: ({ socket, frame }) => {
      const worktree = worktreesById.get(frame.channelId);
      if (worktree === undefined) {
        publishError(
          frame.requestId,
          WorkbenchErrorCode.WorktreeNotMaterialized,
          "This worktree is not ready yet",
        );
        return;
      }

      void handleFrame(socket, worktree, frame).catch((error: unknown) => {
        failRequest(frame.requestId, error);
      });
    },
  };
}
