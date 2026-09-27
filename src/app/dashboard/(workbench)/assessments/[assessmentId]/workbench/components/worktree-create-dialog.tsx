"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { createAssessmentWorktree } from "@/app/dashboard/actions";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_WORKTREE_NAME_MAX_CHARS,
} from "@/lib/constants/workbench";
import {
  ControlClientFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorktreeLifecycle,
} from "@/lib/enums/workbench";
import { toPendingWorktreeId } from "@/lib/helpers/workbench/to-pending-worktree-id";
import type { WorktreeView } from "@/lib/types/workbench";
import type { WorkbenchSocketHandle } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorktreeCreateDialogProps = {
  assessmentId: string;
  socket: WorkbenchSocketHandle;
  /** Every worktree the rail knows, so the base picker can offer the active one. */
  worktrees: readonly WorktreeView[];
  activeWorktreeId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A worktree is a real `git worktree` the daemon materializes, so the dialog only
// collects intent: the name and where to branch from. The row is optimistic.
/** Collect a new worktree's name and base, then create and materialize it. */
export function WorktreeCreateDialog({
  assessmentId,
  socket,
  worktrees,
  activeWorktreeId,
  open,
  onOpenChange,
}: WorktreeCreateDialogProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const [name, setName] = useState("");
  // Null branches from the default; a worktree id branches from its tip.
  const [base, setBase] = useState<string | null>(null);

  // Only a materialized, non-default worktree is a base a branch can be cut from;
  // the default is always offered as `Main` regardless of what is active.
  const baseWorktree = useMemo(
    () =>
      worktrees.find(
        (worktree) =>
          worktree.id === activeWorktreeId &&
          !worktree.isDefault &&
          worktree.lifecycle === WorktreeLifecycle.Ready,
      ),
    [worktrees, activeWorktreeId],
  );

  async function handleCreate(): Promise<void> {
    const trimmedName = name.trim();
    if (trimmedName === "") return;

    // Read before the dispatch that consumes it, so the id here is the same one
    // the reducer stamps onto the pending row.
    const pendingId = toPendingWorktreeId(
      useWorkbenchStore.getState().worktrees.nextPendingWorktreeIndex,
    );
    const chosenBase = baseWorktree === undefined ? null : base;

    dispatch({
      kind: WorkbenchDispatchKind.WorktreeCreateRequested,
      name: trimmedName,
    });
    onOpenChange(false);
    setName("");
    setBase(null);

    const result = await createAssessmentWorktree({
      assessmentId,
      name: trimmedName,
      base: chosenBase,
    });

    if (!result.ok) {
      dispatch({
        kind: WorkbenchDispatchKind.WorktreeCreateFailed,
        pendingId,
      });
      toast.error("That worktree could not be created", {
        description: result.error.message,
      });
      return;
    }

    dispatch({
      kind: WorkbenchDispatchKind.WorktreeCreateSucceeded,
      pendingId,
      worktree: result.data.worktree,
    });
    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      requestId: crypto.randomUUID(),
      kind: ControlClientFrameKind.WorktreeMaterialize,
      payload: {
        worktreeId: result.data.worktree.id,
        slug: result.data.worktree.slug,
        branchName: result.data.worktree.branchName,
        baseRef: result.data.baseRef,
      },
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          <DialogHeader>
            <DialogTitle>New worktree</DialogTitle>
            <DialogDescription>
              A worktree is its own branch and working copy. Claude, the terminal,
              and the diff all scope to it.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="worktree-name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="worktree-name"
                value={name}
                autoFocus
                maxLength={WORKBENCH_WORKTREE_NAME_MAX_CHARS}
                placeholder="Fix the checkout bug"
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Branch from</span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={base === null ? "default" : "outline"}
                  className="cursor-pointer"
                  onClick={() => setBase(null)}
                >
                  Main
                </Button>
                {baseWorktree === undefined ? null : (
                  <Button
                    type="button"
                    size="sm"
                    variant={base === baseWorktree.id ? "default" : "outline"}
                    className="cursor-pointer"
                    onClick={() => setBase(baseWorktree.id)}
                  >
                    {baseWorktree.name}
                  </Button>
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="cursor-pointer"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <PrimaryCtaButton
              type="submit"
              className="cursor-pointer"
              disabled={name.trim() === ""}
            >
              Create
            </PrimaryCtaButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
