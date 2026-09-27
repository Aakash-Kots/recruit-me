"use client";

import {
  ArrowClockwise,
  ArrowDown,
  ArrowSquareOut,
  ArrowUp,
  CircleNotch,
  Copy,
  DotsThree,
  GitBranch,
  Trash,
  Warning,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { useTelemetry } from "@/hooks/use-telemetry";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  AgentSessionStatus,
  AssessmentSessionEventKind,
  ControlClientFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorktreeLifecycle,
} from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import type { WorktreeView } from "@/lib/types/workbench";
import type { WorkbenchSocketHandle } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shadcn-components/context-menu";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorktreeListItemProps = {
  worktree: WorktreeView;
  isActive: boolean;
  /** A remove is in flight: the row dims and stops taking clicks until it lands or is refused. */
  isRemoving: boolean;
  /** Null before the repo is linked; without it there is no PR to open. */
  repository: AssessmentRepositoryView | null;
  socket: WorkbenchSocketHandle;
  /** Ask the daemon to remove this worktree, guarding dirty or unpushed work. */
  onRemove: (worktreeId: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Its own component so a running turn, which rewrites the session on every token,
// re-renders one row rather than the whole rail.
/** The spinner shown while any agent session on this worktree has a turn running. */
function RunningAgentIndicator({ worktreeId }: { worktreeId: string }) {
  const isRunning = useAgentSessionsStore((state) =>
    Object.values(state.sessions).some(
      (session) =>
        session.worktreeId === worktreeId &&
        session.status === AgentSessionStatus.Running,
    ),
  );

  if (!isRunning) return null;

  return (
    <CircleNotch
      aria-label="An agent is working here"
      className="text-muted-foreground size-3 shrink-0 motion-safe:animate-spin"
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The row is the activation target and the right-click menu its actions; the
// kebab opens the same menu so the actions are discoverable without a right-click.
/** One worktree in the rail: its git state, an activation click, and its actions. */
export function WorktreeListItem({
  worktree,
  isActive,
  isRemoving,
  repository,
  socket,
  onRemove,
}: WorktreeListItemProps) {
  const track = useTelemetry();
  const dispatch = useWorkbenchStore((state) => state.dispatch);

  const isReady =
    worktree.lifecycle === WorktreeLifecycle.Ready && !isRemoving;
  const isFailed = worktree.lifecycle === WorktreeLifecycle.Failed;
  const isMaterializing = worktree.lifecycle === WorktreeLifecycle.Materializing;
  const { git } = worktree;

  const prUrl =
    repository === null || worktree.isDefault
      ? null
      : `${repository.htmlUrl}/compare/${repository.defaultBranch}...${worktree.branchName}?expand=1`;

  function handleActivate(): void {
    if (!isReady || isActive) return;

    dispatch({
      kind: WorkbenchDispatchKind.WorktreeActivated,
      worktreeId: worktree.id,
    });
    track({
      kind: AssessmentSessionEventKind.WorktreeSwitched,
      worktreeId: worktree.id,
      agentSessionId: null,
      payload: {},
    });
  }

  function handleRetry(): void {
    if (repository === null) return;

    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      requestId: crypto.randomUUID(),
      kind: ControlClientFrameKind.WorktreeMaterialize,
      payload: {
        worktreeId: worktree.id,
        slug: worktree.slug,
        branchName: worktree.branchName,
        baseRef: `origin/${repository.defaultBranch}`,
      },
    });
    dispatch({
      kind: WorkbenchDispatchKind.WorktreeActivated,
      worktreeId: worktree.id,
    });
  }

  function handleCopyBranch(): void {
    void navigator.clipboard.writeText(worktree.branchName);
    toast.success("Branch name copied");
  }

  // Radix opens the context menu on a `contextmenu` event over the trigger, so
  // the kebab dispatches one on itself rather than owning a second menu.
  function openMenuFromKebab(event: React.MouseEvent<HTMLButtonElement>): void {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        clientX: rect.left,
        clientY: rect.bottom,
      }),
    );
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group flex items-center gap-1 rounded-md px-2 py-1.5",
            isActive ? "bg-accent" : "hover:bg-accent/50",
            (isMaterializing || isRemoving) && "opacity-60",
          )}
        >
          <button
            type="button"
            disabled={!isReady}
            onClick={handleActivate}
            className="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-0.5 text-left disabled:cursor-default"
          >
            <span className="flex w-full items-center gap-1.5">
              {isMaterializing || isRemoving ? (
                <CircleNotch
                  aria-hidden
                  className="text-muted-foreground size-3 shrink-0 motion-safe:animate-spin"
                />
              ) : null}
              {isFailed ? (
                <Warning
                  aria-hidden
                  className="text-destructive size-3 shrink-0"
                />
              ) : null}
              <span className="truncate text-sm font-medium">{worktree.name}</span>
              {isRemoving ? (
                <span className="text-muted-foreground shrink-0 text-xs">
                  Removing…
                </span>
              ) : null}
              <RunningAgentIndicator worktreeId={worktree.id} />
              {git !== null && git.unpushedCommitCount > 0 ? (
                <span className="bg-secondary text-secondary-foreground ml-auto shrink-0 rounded-full px-1.5 text-[10px] font-medium">
                  {git.unpushedCommitCount} unpushed
                </span>
              ) : null}
            </span>

            <span className="text-muted-foreground flex w-full items-center gap-1 font-mono text-xs">
              <GitBranch aria-hidden className="size-3 shrink-0" />
              <span className="truncate">{worktree.branchName}</span>
              {git !== null && git.ahead > 0 ? (
                <span className="flex shrink-0 items-center">
                  <ArrowUp aria-hidden className="size-3" />
                  {git.ahead}
                </span>
              ) : null}
              {git !== null && git.behind > 0 ? (
                <span className="flex shrink-0 items-center">
                  <ArrowDown aria-hidden className="size-3" />
                  {git.behind}
                </span>
              ) : null}
              {git !== null && git.isDirty ? (
                <span
                  aria-label="Uncommitted changes"
                  className="bg-primary size-1.5 shrink-0 rounded-full"
                />
              ) : null}
            </span>
          </button>

          {isFailed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Retry ${worktree.name}`}
              className="size-6 shrink-0 cursor-pointer"
              onClick={handleRetry}
            >
              <ArrowClockwise aria-hidden className="size-3.5" />
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${worktree.name}`}
            className="size-6 shrink-0 cursor-pointer opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            onClick={openMenuFromKebab}
          >
            <DotsThree aria-hidden className="size-4" weight="bold" />
          </Button>
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent>
        <ContextMenuItem onSelect={handleCopyBranch} className="cursor-pointer">
          <Copy aria-hidden className="size-4" />
          Copy branch name
        </ContextMenuItem>
        {prUrl === null ? null : (
          <ContextMenuItem asChild className="cursor-pointer">
            <a href={prUrl} target="_blank" rel="noreferrer">
              <ArrowSquareOut aria-hidden className="size-4" />
              Open pull request
            </a>
          </ContextMenuItem>
        )}
        {worktree.isDefault || isRemoving ? null : (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              variant="destructive"
              onSelect={() => onRemove(worktree.id)}
              className="cursor-pointer"
            >
              <Trash aria-hidden className="size-4" />
              Delete
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
