"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  WORKBENCH_DIFF_REFRESH_DEBOUNCE_MS,
  WORKBENCH_PROTOCOL_VERSION,
} from "@/lib/constants/workbench";
import {
  AgentSessionStatus,
  ControlServerFrameKind,
  DiffFileStatus,
  DiffRefreshReason,
  EditorBufferLoadStatus,
  EditorBuffersDispatchKind,
  FileChangeReason,
  FsClientFrameKind,
  FsServerFrameKind,
  WorkbenchChannel,
  WorkbenchDiffDispatchKind,
  WorkbenchDispatchKind,
  WorkbenchErrorCode,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import { detectLanguageByExtension } from "@/lib/helpers/workbench/detect-language-by-extension";
import { toEditorBufferKey } from "@/lib/helpers/workbench/to-editor-buffer-key";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  WorkbenchFsHandle,
  WorkbenchFsLoadFilePairInput,
  WorkbenchFsOpenFileInput,
  WorkbenchFsRefreshDiffInput,
  WorkbenchFsSaveFileInput,
  WorkbenchSocketHandle,
} from "@/lib/types/workbench";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseWorkbenchFsInput = {
  socket: WorkbenchSocketHandle;
  /** The worktree whose fs channel is attached; null leaves the hook idle. */
  activeWorktreeId: string | null;
};

// The reject side carries the daemon's own code so a write conflict can be told
// apart from a path error without parsing the message.
/** A failed fs request, as the control error frame reported it. */
type WorkbenchFsError = {
  code: string;
  message: string;
};

/** The `resolve`/`reject` pair one in-flight fs request is correlated by. */
type PendingFsRequest = {
  resolve: (frame: WorkbenchServerFrame) => void;
  reject: (error: WorkbenchFsError) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A working-tree change maps onto the diff reason that best names its origin, so
// a dwell segment that followed it is attributed the way the doc's table asks.
/** The diff-refresh reason a files_changed frame stands in for. */
function toDiffRefreshReason(changeReason: FileChangeReason): DiffRefreshReason {
  return changeReason === FileChangeReason.AgentEdit
    ? DiffRefreshReason.TurnCompleted
    : DiffRefreshReason.FileSaved;
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external system is the daemon's fs channel: one subscription per active
// worktree, whose replies this hook correlates by `requestId` and turns into the
// store dispatches the editor and diff panes render.
/** Own the active worktree's fs channel, exposing file I/O and diff as store dispatches. */
export function useWorkbenchFs({
  socket,
  activeWorktreeId,
}: UseWorkbenchFsInput): WorkbenchFsHandle {
  const dispatch = useWorkbenchStore((state) => state.dispatch);

  const pendingRef = useRef(new Map<string, PendingFsRequest>());
  const debounceTimersRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );

  // Registered before the frame is sent, so a reply that races back onto the
  // socket task still finds its pending entry waiting.
  const request = useCallback(
    (requestId: string): Promise<WorkbenchServerFrame> =>
      new Promise<WorkbenchServerFrame>((resolve, reject) => {
        pendingRef.current.set(requestId, { resolve, reject });
      }),
    [],
  );

  // Reads the file off disk and narrows the reply; a binary file is a rejection
  // here, which the callers translate rather than treat as an error.
  const readFile = useCallback(
    async (
      worktreeId: string,
      path: string,
    ): Promise<{ content: string; contentHash: string; mtimeMs: number }> => {
      const requestId = crypto.randomUUID();
      const promise = request(requestId);
      socket.send({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Fs,
        channelId: worktreeId,
        requestId,
        kind: FsClientFrameKind.ReadFile,
        payload: { path },
      });

      const frame = await promise;
      if (
        frame.channel === WorkbenchChannel.Fs &&
        frame.kind === FsServerFrameKind.FileRead
      ) {
        return frame.payload;
      }
      throw { code: WorkbenchErrorCode.FsFileNotFound, message: "Unexpected reply" };
    },
    [request, socket],
  );

  const openFile = useCallback(
    ({ worktreeId, path }: WorkbenchFsOpenFileInput): void => {
      dispatch({
        kind: WorkbenchDispatchKind.Tabs,
        action: { kind: WorkbenchTabsDispatchKind.FileOpened, worktreeId, path },
      });

      // A buffer already read stays as it is; only a new or previously failed
      // tab pays for the read again.
      const existing =
        useWorkbenchStore.getState().editorBuffers[
          toEditorBufferKey({ worktreeId, path })
        ];
      if (existing?.loadStatus === EditorBufferLoadStatus.Loaded) return;

      dispatch({
        kind: WorkbenchDispatchKind.EditorBuffers,
        action: { kind: EditorBuffersDispatchKind.Opened, worktreeId, path },
      });

      void (async () => {
        try {
          const { content, contentHash, mtimeMs } = await readFile(worktreeId, path);
          dispatch({
            kind: WorkbenchDispatchKind.EditorBuffers,
            action: {
              kind: EditorBuffersDispatchKind.Loaded,
              worktreeId,
              path,
              content,
              contentHash,
              mtimeMs,
              languageName: detectLanguageByExtension(path),
            },
          });
        } catch (error) {
          dispatch({
            kind: WorkbenchDispatchKind.EditorBuffers,
            action: {
              kind: EditorBuffersDispatchKind.LoadFailed,
              worktreeId,
              path,
              message: (error as WorkbenchFsError).message,
            },
          });
        }
      })();
    },
    [dispatch, readFile],
  );

  const saveFile = useCallback(
    ({ worktreeId, path }: WorkbenchFsSaveFileInput): void => {
      const buffer =
        useWorkbenchStore.getState().editorBuffers[
          toEditorBufferKey({ worktreeId, path })
        ];
      if (buffer === undefined || buffer.isSaving) return;

      dispatch({
        kind: WorkbenchDispatchKind.EditorBuffers,
        action: { kind: EditorBuffersDispatchKind.SaveStarted, worktreeId, path },
      });

      void (async () => {
        const requestId = crypto.randomUUID();
        const promise = request(requestId);
        socket.send({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          requestId,
          kind: FsClientFrameKind.WriteFile,
          payload: { path, content: buffer.content, baseHash: buffer.baseHash },
        });

        try {
          const frame = await promise;
          if (
            frame.channel === WorkbenchChannel.Fs &&
            frame.kind === FsServerFrameKind.FileWritten
          ) {
            dispatch({
              kind: WorkbenchDispatchKind.EditorBuffers,
              action: {
                kind: EditorBuffersDispatchKind.Saved,
                worktreeId,
                path,
                contentHash: frame.payload.contentHash,
                mtimeMs: frame.payload.mtimeMs,
              },
            });
          }
        } catch (error) {
          const { code, message } = error as WorkbenchFsError;
          // The control error cannot carry the disk copy, so the truth is read
          // back and raised as the conflict that also clears the saving flag.
          try {
            const disk = await readFile(worktreeId, path);
            dispatch({
              kind: WorkbenchDispatchKind.EditorBuffers,
              action: {
                kind: EditorBuffersDispatchKind.SaveConflicted,
                worktreeId,
                path,
                theirsContent: disk.content,
                theirsHash: disk.contentHash,
                theirsMtimeMs: disk.mtimeMs,
              },
            });
          } catch {
            // The re-read failed too; the message below is all we can offer.
          }
          if (code !== WorkbenchErrorCode.FsWriteConflict) {
            toast.error("That file could not be saved", { description: message });
          }
        }
      })();
    },
    [dispatch, readFile, request, socket],
  );

  const refreshDiff = useCallback(
    ({ worktreeId, reason }: WorkbenchFsRefreshDiffInput): void => {
      dispatch({
        kind: WorkbenchDispatchKind.Diff,
        action: {
          kind: WorkbenchDiffDispatchKind.RefreshRequested,
          worktreeId,
          reason,
          at: Date.now(),
        },
      });

      // The dispatch above dims the list at once; the network call it stands for
      // is coalesced, so a burst of saves recomputes the diff a single time.
      const timers = debounceTimersRef.current;
      const existing = timers.get(worktreeId);
      if (existing !== undefined) clearTimeout(existing);

      timers.set(
        worktreeId,
        setTimeout(() => {
          timers.delete(worktreeId);
          void (async () => {
            const requestId = crypto.randomUUID();
            const promise = request(requestId);
            socket.send({
              v: WORKBENCH_PROTOCOL_VERSION,
              channel: WorkbenchChannel.Fs,
              channelId: worktreeId,
              requestId,
              kind: FsClientFrameKind.DiffSummary,
              payload: {},
            });

            try {
              const frame = await promise;
              if (
                frame.channel === WorkbenchChannel.Fs &&
                frame.kind === FsServerFrameKind.DiffSummarized
              ) {
                dispatch({
                  kind: WorkbenchDispatchKind.Diff,
                  action: {
                    kind: WorkbenchDiffDispatchKind.SummaryLoaded,
                    worktreeId,
                    baselineSha: frame.payload.baselineSha,
                    files: frame.payload.files,
                  },
                });
              }
            } catch {
              dispatch({
                kind: WorkbenchDispatchKind.Diff,
                action: {
                  kind: WorkbenchDiffDispatchKind.SummaryFailed,
                  worktreeId,
                },
              });
            }
          })();
        }, WORKBENCH_DIFF_REFRESH_DEBOUNCE_MS),
      );
    },
    [dispatch, request, socket],
  );

  const loadFilePair = useCallback(
    ({ worktreeId, path, baselineSha }: WorkbenchFsLoadFilePairInput): void => {
      dispatch({
        kind: WorkbenchDispatchKind.Diff,
        action: { kind: WorkbenchDiffDispatchKind.FilePairLoading, worktreeId, path },
      });

      void (async () => {
        try {
          let baselineContent = "";
          let currentContent = "";
          let isBinary = false;

          // A rename's left side lives at its old path, and a deletion has no
          // right side to read at all.
          const summary = useWorkbenchStore
            .getState()
            .diff.byWorktreeId[worktreeId]?.files.find((file) => file.path === path);
          const baselinePath = summary?.oldPath ?? path;
          const isDeleted = summary?.status === DiffFileStatus.Deleted;

          // A null baseline means the file is new to the diff, so its left side
          // is an empty document rather than a ref that does not exist yet.
          if (baselineSha !== null) {
            const requestId = crypto.randomUUID();
            const promise = request(requestId);
            socket.send({
              v: WORKBENCH_PROTOCOL_VERSION,
              channel: WorkbenchChannel.Fs,
              channelId: worktreeId,
              requestId,
              kind: FsClientFrameKind.ReadFileAtRef,
              payload: { path: baselinePath, ref: baselineSha },
            });
            const frame = await promise;
            if (
              frame.channel === WorkbenchChannel.Fs &&
              frame.kind === FsServerFrameKind.FileAtRefRead
            ) {
              baselineContent = frame.payload.content;
              if (frame.payload.isBinary) isBinary = true;
            }
          }

          try {
            currentContent = isDeleted
              ? ""
              : (await readFile(worktreeId, path)).content;
          } catch (error) {
            if ((error as WorkbenchFsError).code === WorkbenchErrorCode.FsFileBinary) {
              isBinary = true;
            } else {
              throw error;
            }
          }

          dispatch({
            kind: WorkbenchDispatchKind.Diff,
            action: {
              kind: WorkbenchDiffDispatchKind.FilePairLoaded,
              worktreeId,
              path,
              baselineContent,
              currentContent,
              isBinary,
            },
          });
        } catch {
          dispatch({
            kind: WorkbenchDispatchKind.Diff,
            action: { kind: WorkbenchDiffDispatchKind.FilePairFailed, worktreeId, path },
          });
        }
      })();
    },
    [dispatch, readFile, request, socket],
  );

  const listFiles = useCallback(
    (worktreeId: string): void => {
      void (async () => {
        const requestId = crypto.randomUUID();
        const promise = request(requestId);
        socket.send({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Fs,
          channelId: worktreeId,
          requestId,
          kind: FsClientFrameKind.ListFiles,
          payload: {},
        });

        try {
          const frame = await promise;
          if (
            frame.channel === WorkbenchChannel.Fs &&
            frame.kind === FsServerFrameKind.FilesListed
          ) {
            dispatch({
              kind: WorkbenchDispatchKind.Diff,
              action: {
                kind: WorkbenchDiffDispatchKind.PathsListed,
                worktreeId,
                paths: frame.payload.files.map((file) => file.path),
              },
            });
          }
        } catch {
          // A dropped index is refetched on the next files_changed or switch.
        }
      })();
    },
    [dispatch, request, socket],
  );

  // A change to a file open in a clean buffer reloads it silently; a dirty one
  // raises a conflict, both of which the ExternalChanged reducer decides.
  const reloadExternally = useCallback(
    (worktreeId: string, path: string): void => {
      void (async () => {
        try {
          const disk = await readFile(worktreeId, path);
          dispatch({
            kind: WorkbenchDispatchKind.EditorBuffers,
            action: {
              kind: EditorBuffersDispatchKind.ExternalChanged,
              worktreeId,
              path,
              theirsContent: disk.content,
              theirsHash: disk.contentHash,
              theirsMtimeMs: disk.mtimeMs,
            },
          });
        } catch {
          // A deleted or now-binary file leaves the last-loaded buffer as it was.
        }
      })();
    },
    [dispatch, readFile],
  );

  const handleControlFrame = useCallback((frame: WorkbenchServerFrame): void => {
    if (
      frame.channel !== WorkbenchChannel.Control ||
      frame.kind !== ControlServerFrameKind.Error
    ) {
      return;
    }

    const { requestId, code, message } = frame.payload;
    if (requestId === null) return;

    const pending = pendingRef.current.get(requestId);
    if (pending === undefined) return;

    pendingRef.current.delete(requestId);
    pending.reject({ code, message });
  }, []);

  // The external system is the fs channel for the worktree on screen: its replies
  // resolve the pending map, and its unprompted files_changed drives the reloads.
  useEffect(() => {
    if (activeWorktreeId === null) return;

    return socket.subscribeChannel({
      channelRef: { channel: WorkbenchChannel.Fs, channelId: activeWorktreeId },
      claimDriver: false,
      onFrame: (frame) => {
        if (frame.channel !== WorkbenchChannel.Fs) return;

        if (frame.kind === FsServerFrameKind.FilesChanged) {
          const changed = new Set(frame.payload.paths);
          for (const buffer of Object.values(
            useWorkbenchStore.getState().editorBuffers,
          )) {
            if (buffer.worktreeId !== activeWorktreeId) continue;
            if (!changed.has(buffer.path)) continue;
            reloadExternally(buffer.worktreeId, buffer.path);
          }
          listFiles(activeWorktreeId);
          refreshDiff({
            worktreeId: activeWorktreeId,
            reason: toDiffRefreshReason(frame.payload.reason),
          });
          return;
        }

        const pending = pendingRef.current.get(frame.requestId);
        if (pending === undefined) return;

        pendingRef.current.delete(frame.requestId);
        pending.resolve(frame);
      },
    });
  }, [activeWorktreeId, listFiles, refreshDiff, reloadExternally, socket]);

  // Switching to a worktree indexes it for quick-open and diffs it fresh, so the
  // panel shows the new worktree rather than the one just left.
  useEffect(() => {
    if (activeWorktreeId === null) return;

    listFiles(activeWorktreeId);
    refreshDiff({
      worktreeId: activeWorktreeId,
      reason: DiffRefreshReason.WorktreeSwitched,
    });
  }, [activeWorktreeId, listFiles, refreshDiff]);

  // The external system is the agent store: a turn finishing is the one signal
  // the diff must follow, since the working tree only moved once it stopped.
  useEffect(() => {
    return useAgentSessionsStore.subscribe((state, previous) => {
      if (activeWorktreeId === null) return;

      for (const [sessionId, session] of Object.entries(state.sessions)) {
        const before = previous.sessions[sessionId];
        if (before === undefined || before.status === session.status) continue;
        if (before.status !== AgentSessionStatus.Running) continue;
        if (session.worktreeId !== activeWorktreeId) continue;

        refreshDiff({
          worktreeId: activeWorktreeId,
          reason: DiffRefreshReason.TurnCompleted,
        });
      }
    });
  }, [activeWorktreeId, refreshDiff]);

  // Rejecting rather than resolving on teardown: a promise left pending would
  // hold the buffer in a saving or loading state no later reply can clear.
  useEffect(() => {
    const pending = pendingRef.current;
    const timers = debounceTimersRef.current;

    return () => {
      for (const entry of pending.values()) {
        entry.reject({ code: WorkbenchErrorCode.FsFileNotFound, message: "Cancelled" });
      }
      pending.clear();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return { handleControlFrame, openFile, saveFile, refreshDiff, loadFilePair, listFiles };
}
