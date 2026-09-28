"use client";

import { ArrowsClockwise, CircleNotch } from "@phosphor-icons/react";
import { DiffFileList } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-file-list";
import {
  DiffLoadStatus,
  DiffRefreshReason,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchFsHandle } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { ScrollArea } from "@/shadcn-components/scroll-area";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpChangesViewProps = {
  worktreeId: string;
  fs: WorkbenchFsHandle;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The baseline is the submitted commit, so this is everything the candidate
// has touched while answering, each file opening as its own diff tab.
/** The follow-up's changed-file list against the submission, opening diffs as tabs. */
export function FollowUpChangesView({ worktreeId, fs }: FollowUpChangesViewProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const diff = useWorkbenchStore((state) => state.diff.byWorktreeId[worktreeId]);
  const activeDiffPath = useWorkbenchStore((state) => {
    const activeTabId = state.tabs.activeTabIdByWorktreeId[worktreeId] ?? null;
    const activeTab = state.tabs.tabsByWorktreeId[worktreeId]?.find(
      (tab) => tab.id === activeTabId,
    );
    return activeTab?.kind === WorkbenchTabKind.Diff ? activeTab.path : null;
  });

  const files = diff?.files ?? [];
  const isRefreshPending = diff?.isRefreshPending ?? false;

  function handleSelect(path: string): void {
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: { kind: WorkbenchTabsDispatchKind.DiffOpened, worktreeId, path },
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 py-1 pr-1 pl-3">
        <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
          Changes since submit
        </span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Refresh changes"
          className="size-7 shrink-0 cursor-pointer"
          disabled={isRefreshPending}
          onClick={() => fs.refreshDiff({ worktreeId, reason: DiffRefreshReason.Manual })}
        >
          <ArrowsClockwise
            aria-hidden
            className={isRefreshPending ? "size-4 motion-safe:animate-spin" : "size-4"}
          />
        </Button>
      </div>

      {diff?.status === DiffLoadStatus.Loading && files.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <CircleNotch
            aria-label="Loading changes"
            className="text-muted-foreground size-5 motion-safe:animate-spin"
          />
        </div>
      ) : files.length === 0 ? (
        <p className="text-muted-foreground px-3 py-2 text-xs text-pretty">
          Nothing has changed since you submitted. Edits you make now show up here.
        </p>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <DiffFileList
            files={files}
            selectedPath={activeDiffPath}
            onSelect={handleSelect}
          />
        </ScrollArea>
      )}
    </div>
  );
}
