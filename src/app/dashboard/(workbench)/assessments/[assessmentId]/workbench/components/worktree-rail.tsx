"use client";

import { Plus } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { WORKBENCH_MAX_WORKTREES } from "@/lib/constants/workbench";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import type {
  WorkbenchSocketHandle,
  WorktreeCommands,
} from "@/lib/types/workbench";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { WorktreeCreateDialog } from "./worktree-create-dialog";
import { WorktreeListItem } from "./worktree-list-item";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorktreeRailProps = {
  assessmentId: string;
  socket: WorkbenchSocketHandle;
  /** Null before the repo is linked; the rail passes it down for the PR link. */
  repository: AssessmentRepositoryView | null;
  commands: WorktreeCommands;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// One sentence naming whatever the guard found, so a candidate deletes knowing
// exactly what is lost; the branch on the remote always survives.
/** How the delete guard describes the uncommitted and unpushed work at stake. */
function describeBlockedWork(
  dirtyFileCount: number,
  unpushedCommitCount: number,
): string {
  const parts: string[] = [];
  if (dirtyFileCount > 0) {
    parts.push(
      `${dirtyFileCount} uncommitted ${dirtyFileCount === 1 ? "file" : "files"}`,
    );
  }
  if (unpushedCommitCount > 0) {
    parts.push(
      `${unpushedCommitCount} unpushed ${
        unpushedCommitCount === 1 ? "commit" : "commits"
      }`,
    );
  }

  return `This worktree has ${parts.join(" and ")}. Deleting it discards that work, though the branch already on GitHub is kept.`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The default worktree is pinned first and never deletable; the rest follow in
// creation order, each its own real `git worktree` the daemon materialized.
/** The left rail: every worktree, a create button, and the delete guard dialog. */
export function WorktreeRail({
  assessmentId,
  socket,
  repository,
  commands,
}: WorktreeRailProps) {
  const worktrees = useWorkbenchStore((state) => state.worktrees.worktrees);
  const activeWorktreeId = useWorkbenchStore(
    (state) => state.worktrees.activeWorktreeId,
  );
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const orderedWorktrees = useMemo(
    () =>
      [...worktrees].sort((first, second) =>
        first.isDefault === second.isDefault ? 0 : first.isDefault ? -1 : 1,
      ),
    [worktrees],
  );

  const isAtCap = worktrees.length >= WORKBENCH_MAX_WORKTREES;
  const { blockedRemoval } = commands;

  return (
    <div className="flex h-full flex-col">
      <div className="border-border flex shrink-0 items-center justify-between border-b px-3 py-2">
        <span className="text-xs font-medium">Worktrees</span>
        {isAtCap ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="New worktree"
                  disabled
                  className="size-6"
                >
                  <Plus aria-hidden className="size-4" />
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {`You can have up to ${WORKBENCH_MAX_WORKTREES} worktrees`}
            </TooltipContent>
          </Tooltip>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="New worktree"
            className="size-6 cursor-pointer"
            onClick={() => setIsCreateOpen(true)}
          >
            <Plus aria-hidden className="size-4" />
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
        {orderedWorktrees.map((worktree) => (
          <WorktreeListItem
            key={worktree.id}
            worktree={worktree}
            isActive={worktree.id === activeWorktreeId}
            isRemoving={commands.removingWorktreeIds.has(worktree.id)}
            repository={repository}
            socket={socket}
            onRemove={commands.remove}
          />
        ))}
      </div>

      <div className="border-border text-muted-foreground shrink-0 border-t px-3 py-2 text-xs">
        {`${worktrees.length} / ${WORKBENCH_MAX_WORKTREES}`}
      </div>

      <WorktreeCreateDialog
        assessmentId={assessmentId}
        socket={socket}
        worktrees={worktrees}
        activeWorktreeId={activeWorktreeId}
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
      />

      <AlertDialog
        open={blockedRemoval !== null}
        onOpenChange={(open: boolean) => {
          if (!open) commands.dismissBlocked();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this worktree?</AlertDialogTitle>
            <AlertDialogDescription>
              {blockedRemoval === null
                ? ""
                : describeBlockedWork(
                    blockedRemoval.dirtyFileCount,
                    blockedRemoval.unpushedCommitCount,
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="cursor-pointer"
              onClick={commands.confirmForcedRemove}
            >
              Delete anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
