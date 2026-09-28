"use client";

import { ArrowsClockwise, CircleNotch } from "@phosphor-icons/react";
import { useMemo } from "react";
import { DiffFileList } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-file-list";
import { DiffFileView } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-file-view";
import { useDwellTelemetry } from "@/hooks/use-dwell-telemetry";
import { useTelemetry } from "@/hooks/use-telemetry";
import {
  AssessmentSessionEventKind,
  DiffLoadStatus,
  DiffRefreshReason,
  TelemetrySurface,
  WorkbenchDiffDispatchKind,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchFsHandle } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiffPanelProps = {
  worktreeId: string;
  worktreeName: string;
  fs: WorkbenchFsHandle;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The one always-on view of what the worktree has changed against its baseline:
// the summary refreshes itself on turns and saves, and a button forces it by hand.
/** The right-pane diff: a header, the changed-file list, and the selected file's diff. */
export function DiffPanel({ worktreeId, worktreeName, fs }: DiffPanelProps) {
  const track = useTelemetry();
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const diff = useWorkbenchStore((state) => state.diff.byWorktreeId[worktreeId] ?? null);

  const status = diff?.status ?? DiffLoadStatus.Idle;
  // Memoized so the fallback empty array keeps one identity, since `totals`
  // depends on it and would otherwise recompute every render.
  const files = useMemo(() => diff?.files ?? [], [diff]);
  const selectedPath = diff?.selectedPath ?? null;
  const baselineSha = diff?.baselineSha ?? null;
  const isRefreshPending = diff?.isRefreshPending ?? false;
  const lastRefresh = diff?.lastRefresh ?? null;

  // Two segments over the same surface: how long the panel is looked at overall,
  // and how long the currently selected file's diff holds the candidate's attention.
  useDwellTelemetry({
    surface: TelemetrySurface.DiffPanel,
    worktreeId,
    isOpen: true,
    lastRefresh,
    path: null,
  });
  useDwellTelemetry({
    surface: TelemetrySurface.DiffPanel,
    worktreeId,
    isOpen: selectedPath !== null,
    lastRefresh: null,
    path: selectedPath,
  });

  const totals = useMemo(() => {
    return files.reduce(
      (accumulator, file) => ({
        additions: accumulator.additions + (file.additions ?? 0),
        deletions: accumulator.deletions + (file.deletions ?? 0),
      }),
      { additions: 0, deletions: 0 },
    );
  }, [files]);

  function handleSelect(path: string): void {
    dispatch({
      kind: WorkbenchDispatchKind.Diff,
      action: { kind: WorkbenchDiffDispatchKind.FileSelected, worktreeId, path },
    });
  }

  function handleOpenInEditor(path: string): void {
    track({
      kind: AssessmentSessionEventKind.FileOpened,
      worktreeId,
      agentSessionId: null,
      payload: { path },
    });
    fs.openFile({ worktreeId, path });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-border flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-xs font-medium">{worktreeName}</span>
          <span className="text-muted-foreground text-xs tabular-nums">
            <span className="text-primary">+{totals.additions}</span>{" "}
            <span className="text-destructive">−{totals.deletions}</span>
          </span>
        </div>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Refresh diff"
          className="size-7 shrink-0 cursor-pointer"
          disabled={isRefreshPending}
          onClick={() =>
            fs.refreshDiff({ worktreeId, reason: DiffRefreshReason.Manual })
          }
        >
          <ArrowsClockwise
            aria-hidden
            className={isRefreshPending ? "size-4 motion-safe:animate-spin" : "size-4"}
          />
        </Button>
      </div>

      {status === DiffLoadStatus.Loading && files.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <CircleNotch
            aria-label="Loading changes"
            className="text-muted-foreground size-5 motion-safe:animate-spin"
          />
        </div>
      ) : files.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <p className="text-muted-foreground max-w-xs text-center text-sm text-pretty">
            No changes yet. Edits you and Claude make against the baseline show up
            here.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-border max-h-1/3 shrink-0 border-b">
            <DiffFileList
              files={files}
              selectedPath={selectedPath}
              onSelect={handleSelect}
            />
          </div>

          {selectedPath === null ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <p className="text-muted-foreground text-sm">
                Select a file to see its diff.
              </p>
            </div>
          ) : (
            <DiffFileView
              key={selectedPath}
              worktreeId={worktreeId}
              path={selectedPath}
              baselineSha={baselineSha}
              fs={fs}
              onOpenInEditor={handleOpenInEditor}
            />
          )}
        </div>
      )}
    </div>
  );
}
