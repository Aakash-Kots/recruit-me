"use client";

import { useRef, useState, useTransition } from "react";
import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  Trash,
} from "@phosphor-icons/react";
import Link from "next/link";
import { toast } from "sonner";
import {
  listCopilotThreadsAction,
  setCopilotThreadDeletedAction,
} from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { COPILOT_DELETED_THREAD_RETENTION_DAYS } from "@/lib/constants/copilot";
import { CopilotHistoryBucket, CopilotHistoryScope } from "@/lib/enums/copilot";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { cn } from "@/lib/helpers/common/cn";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { daysUntilCopilotThreadPurge } from "@/lib/helpers/copilot/days-until-copilot-thread-purge";
import { groupCopilotThreadsByRecency } from "@/lib/helpers/copilot/group-copilot-threads-by-recency";
import { buildCopilotThreadRoute } from "@/lib/helpers/routes/build-org-route";
import type { CopilotThreadCursor } from "@/lib/schemas";
import type {
  CopilotThreadGroup,
  CopilotThreadPage,
  CopilotThreadSummary,
} from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/shadcn-components/popover";
import { Skeleton } from "@/shadcn-components/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotHistoryPopoverProps = {
  organizationId: string;
  orgSlug: string;
  /** The open thread, highlighted in the list; null on a new chat. */
  currentThreadId: string | null;
  /** Managers may switch the list to every member's threads. */
  canReadAllThreads: boolean;
  /** Only the viewer's own threads offer Delete. */
  viewerUserId: string;
  /** Switches to a listed thread, showing it as open before its page lands. */
  onOpenThread: (threadId: string) => void;
  /** Leaves the open thread for a new chat once the viewer deletes it. */
  onCurrentThreadDeleted: () => void;
};

/** The pages loaded so far, the scope they list, and the instant ages are measured from. */
type LoadedHistory = CopilotThreadPage & {
  scope: CopilotHistoryScope;
  fetchedAt: Date;
};

type WithoutThreadInput = {
  history: LoadedHistory | null;
  threadId: string;
};

type WithThreadRestoredInput = {
  history: LoadedHistory | null;
  thread: CopilotThreadSummary;
};

type LoadHistoryPageInput = {
  scope: CopilotHistoryScope;
  cursor: CopilotThreadCursor | null;
};

type HistoryScopeToggleProps = {
  scopes: CopilotHistoryScope[];
  scope: CopilotHistoryScope;
  onScopeChange: (scope: CopilotHistoryScope) => void;
};

type HistoryGroupProps = {
  group: CopilotThreadGroup;
  orgSlug: string;
  currentThreadId: string | null;
  viewerUserId: string;
  fetchedAt: Date;
  showsAuthor: boolean;
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (thread: CopilotThreadSummary) => void;
};

type HistoryRowProps = {
  thread: CopilotThreadSummary;
  orgSlug: string;
  isCurrent: boolean;
  canDelete: boolean;
  fetchedAt: Date;
  showsAuthor: boolean;
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (thread: CopilotThreadSummary) => void;
};

type DeletedGroupProps = {
  threads: CopilotThreadSummary[];
  fetchedAt: Date;
  onRestoreThread: (thread: CopilotThreadSummary) => void;
};

type DeletedRowProps = {
  thread: CopilotThreadSummary;
  deletedAt: Date;
  fetchedAt: Date;
  onRestoreThread: (thread: CopilotThreadSummary) => void;
};

type HistoryErrorProps = {
  message: string;
  onRetry: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BUCKET_LABELS: Record<CopilotHistoryBucket, string> = {
  [CopilotHistoryBucket.Today]: "Today",
  [CopilotHistoryBucket.Yesterday]: "Yesterday",
  [CopilotHistoryBucket.PreviousSevenDays]: "Previous 7 days",
  [CopilotHistoryBucket.Older]: "Older",
};

const SCOPE_LABELS: Record<CopilotHistoryScope, string> = {
  [CopilotHistoryScope.Mine]: "Mine",
  [CopilotHistoryScope.AllMembers]: "All members",
  [CopilotHistoryScope.Deleted]: "Deleted",
};

const SKELETON_ROW_COUNT = 6;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The loaded history with one thread taken out of the list. */
function withoutThread({
  history,
  threadId,
}: WithoutThreadInput): LoadedHistory | null {
  if (history === null) return null;
  return {
    ...history,
    threads: history.threads.filter((thread) => thread.id !== threadId),
  };
}

// A restored thread older than the next page's start is left for that page to
// list, so Load more never repeats it.
/** The loaded history once a thread leaves Deleted: gone from that list, back in the others. */
function withThreadRestored({
  history,
  thread,
}: WithThreadRestoredInput): LoadedHistory | null {
  const remaining = withoutThread({ history, threadId: thread.id });
  if (remaining === null || remaining.scope === CopilotHistoryScope.Deleted) {
    return remaining;
  }
  const { nextCursor } = remaining;
  if (nextCursor !== null && thread.lastMessageAt < nextCursor.sortedAt) {
    return remaining;
  }
  return {
    ...remaining,
    threads: [...remaining.threads, { ...thread, deletedAt: null }].toSorted(
      (left, right) =>
        right.lastMessageAt.getTime() - left.lastMessageAt.getTime(),
    ),
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Mine, every member's threads (managers only), or the viewer's deleted ones. */
function HistoryScopeToggle({
  scopes,
  scope,
  onScopeChange,
}: HistoryScopeToggleProps) {
  return (
    <SegmentedControl
      selection={SegmentedControlSelection.Single}
      ariaLabel="Threads shown"
      value={scope}
      onValueChange={onScopeChange}
      options={scopes.map((entry) => ({
        value: entry,
        label: SCOPE_LABELS[entry],
      }))}
    />
  );
}

// The Delete button sits beside the link rather than inside it, since a button
// may not nest in an anchor; on hover it takes the age's place.
/** One thread: its title and age, its author when listing every member's, and Delete for its author. */
function HistoryRow({
  thread,
  orgSlug,
  isCurrent,
  canDelete,
  fetchedAt,
  showsAuthor,
  onOpenThread,
  onDeleteThread,
}: HistoryRowProps) {
  return (
    <div className="group relative">
      <Link
        href={buildCopilotThreadRoute({ slug: orgSlug, threadId: thread.id })}
        aria-current={isCurrent ? "page" : undefined}
        onNavigate={(event) => {
          event.preventDefault();
          onOpenThread(thread.id);
        }}
        className={cn(
          "flex cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-sm group-hover:bg-accent",
          isCurrent && "bg-accent",
        )}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate">{thread.title}</span>
          <span
            className={cn(
              "shrink-0 text-xs text-muted-foreground",
              canDelete && "group-focus-within:invisible group-hover:invisible",
            )}
          >
            {formatTimeDistance({ from: thread.lastMessageAt, to: fetchedAt })}
          </span>
        </span>
        {showsAuthor && (
          <span className="truncate text-xs text-muted-foreground">
            {thread.author.name}
          </span>
        )}
      </Link>
      {canDelete && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Delete chat"
          className="absolute top-1 right-1.5 cursor-pointer text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-destructive"
          onClick={() => onDeleteThread(thread)}
        >
          <Trash />
        </Button>
      )}
    </div>
  );
}

/** A deleted thread: its title, the days left before it is gone for good, and Restore. */
function DeletedRow({
  thread,
  deletedAt,
  fetchedAt,
  onRestoreThread,
}: DeletedRowProps) {
  const daysLeft = daysUntilCopilotThreadPurge({ deletedAt, now: fetchedAt });
  return (
    <div className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate">{thread.title}</span>
        <span className="text-xs text-muted-foreground">
          {daysLeft === 0
            ? "Deletes today"
            : `Deletes in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`}
        </span>
      </span>
      <Button
        variant="ghost"
        size="xs"
        className="shrink-0 cursor-pointer"
        onClick={() => onRestoreThread(thread)}
      >
        <ArrowCounterClockwise />
        Restore
      </Button>
    </div>
  );
}

/** A recency bucket's heading over its threads. */
function HistoryGroup({
  group,
  orgSlug,
  currentThreadId,
  viewerUserId,
  fetchedAt,
  showsAuthor,
  onOpenThread,
  onDeleteThread,
}: HistoryGroupProps) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="px-2 text-xs font-medium text-muted-foreground">
        {BUCKET_LABELS[group.bucket]}
      </h3>
      {group.threads.map((thread) => (
        <HistoryRow
          key={thread.id}
          thread={thread}
          orgSlug={orgSlug}
          isCurrent={thread.id === currentThreadId}
          canDelete={thread.author.userId === viewerUserId}
          fetchedAt={fetchedAt}
          showsAuthor={showsAuthor}
          onOpenThread={onOpenThread}
          onDeleteThread={onDeleteThread}
        />
      ))}
    </section>
  );
}

// The Deleted scope only lists threads with `deletedAt` set; the narrowing keeps the type honest.
/** The viewer's deleted threads under a note on how long they stay restorable. */
function DeletedGroup({
  threads,
  fetchedAt,
  onRestoreThread,
}: DeletedGroupProps) {
  return (
    <section className="flex flex-col gap-1">
      <p className="px-2 text-xs text-muted-foreground">
        {`Deleted chats are removed for good after ${COPILOT_DELETED_THREAD_RETENTION_DAYS} days.`}
      </p>
      {threads.flatMap((thread) =>
        thread.deletedAt === null
          ? []
          : [
              <DeletedRow
                key={thread.id}
                thread={thread}
                deletedAt={thread.deletedAt}
                fetchedAt={fetchedAt}
                onRestoreThread={onRestoreThread}
              />,
            ],
      )}
    </section>
  );
}

/** Placeholder rows while the first page loads. */
function HistorySkeleton() {
  return (
    <div className="flex flex-col gap-2 px-2">
      {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
        <Skeleton key={index} className="h-8 w-full" />
      ))}
    </div>
  );
}

/** Why the list failed to load, with a button that asks again. */
function HistoryError({ message, onRetry }: HistoryErrorProps) {
  return (
    <div className="flex flex-col items-start gap-2 px-2">
      <p className="text-xs text-destructive">{message}</p>
      <Button
        variant="outline"
        size="sm"
        className="cursor-pointer"
        onClick={onRetry}
      >
        Try again
      </Button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Fetched fresh on every open rather than kept live from the socket, so the list
// needs no state outside the popover. Ages are measured from the fetch, not a ticking clock.
/** The History icon button and the popover of past threads it opens, newest first. */
export function CopilotHistoryPopover({
  organizationId,
  orgSlug,
  currentThreadId,
  canReadAllThreads,
  viewerUserId,
  onOpenThread,
  onCurrentThreadDeleted,
}: CopilotHistoryPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [scope, setScope] = useState(CopilotHistoryScope.Mine);
  const [loadedHistory, setHistory] = useState<LoadedHistory | null>(null);
  const { state: history, commit } = useOptimisticAction(loadedHistory);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // A reply to a request since superseded (a reopen, a scope switch) is dropped.
  const latestRequestRef = useRef(0);

  function loadHistoryPage({
    scope: pageScope,
    cursor,
  }: LoadHistoryPageInput): void {
    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;
    setError(null);
    startTransition(async () => {
      const result = await listCopilotThreadsAction({
        organizationId,
        scope: pageScope,
        cursor,
      });
      if (requestId !== latestRequestRef.current) return;
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setHistory((loaded) =>
        cursor === null || loaded === null
          ? { ...result.data, scope: pageScope, fetchedAt: new Date() }
          : {
              ...loaded,
              threads: [...loaded.threads, ...result.data.threads],
              nextCursor: result.data.nextCursor,
            },
      );
    });
  }

  function handleOpenChange(nextIsOpen: boolean): void {
    setIsOpen(nextIsOpen);
    if (nextIsOpen) loadHistoryPage({ scope, cursor: null });
  }

  function handleOpenThread(threadId: string): void {
    setIsOpen(false);
    onOpenThread(threadId);
  }

  function handleScopeChange(nextScope: CopilotHistoryScope): void {
    setScope(nextScope);
    setHistory(null);
    loadHistoryPage({ scope: nextScope, cursor: null });
  }

  function handleRestoreThread(thread: CopilotThreadSummary): void {
    commit({
      apply: (current) => withThreadRestored({ history: current, thread }),
      action: () =>
        setCopilotThreadDeletedAction({
          organizationId,
          threadId: thread.id,
          isDeleted: false,
        }),
      onSuccess: () =>
        setHistory((current) =>
          withThreadRestored({ history: current, thread }),
        ),
    });
  }

  // Deleting the open thread leaves it first, so the action's route refresh renders
  // the new chat rather than a thread that now reads as missing.
  function handleDeleteThread(thread: CopilotThreadSummary): void {
    if (thread.id === currentThreadId) onCurrentThreadDeleted();
    commit({
      apply: (current) =>
        withoutThread({ history: current, threadId: thread.id }),
      action: () =>
        setCopilotThreadDeletedAction({
          organizationId,
          threadId: thread.id,
          isDeleted: true,
        }),
      onSuccess: () => {
        setHistory((current) =>
          withoutThread({ history: current, threadId: thread.id }),
        );
        toast("Chat deleted", {
          action: { label: "Undo", onClick: () => handleRestoreThread(thread) },
        });
      },
    });
  }

  const scopes = Object.values(CopilotHistoryScope).filter(
    (entry) => entry !== CopilotHistoryScope.AllMembers || canReadAllThreads,
  );
  const isDeletedScope = scope === CopilotHistoryScope.Deleted;
  const groups =
    history === null
      ? []
      : groupCopilotThreadsByRecency({
          threads: history.threads,
          now: history.fetchedAt,
        });
  const nextCursor = history?.nextCursor ?? null;

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="History"
              className="cursor-pointer"
            >
              <ClockCounterClockwise />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>History</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="flex w-80 flex-col p-0">
        <PopoverHeader className="gap-3 border-b px-4 py-3">
          <PopoverTitle>History</PopoverTitle>
          <HistoryScopeToggle
            scopes={scopes}
            scope={scope}
            onScopeChange={handleScopeChange}
          />
        </PopoverHeader>
        <div className="flex max-h-[min(28rem,70svh)] flex-col gap-4 overflow-y-auto px-2 py-3">
          {error !== null && (
            <HistoryError
              message={error}
              onRetry={() => loadHistoryPage({ scope, cursor: nextCursor })}
            />
          )}
          {history === null && error === null && <HistorySkeleton />}
          {history !== null && history.threads.length === 0 && (
            <p className="px-2 text-sm text-muted-foreground">
              {isDeletedScope ? "No deleted chats." : "No chats yet."}
            </p>
          )}
          {history !== null && isDeletedScope && history.threads.length > 0 && (
            <DeletedGroup
              threads={history.threads}
              fetchedAt={history.fetchedAt}
              onRestoreThread={handleRestoreThread}
            />
          )}
          {history !== null &&
            !isDeletedScope &&
            groups.map((group) => (
              <HistoryGroup
                key={group.bucket}
                group={group}
                orgSlug={orgSlug}
                currentThreadId={currentThreadId}
                viewerUserId={viewerUserId}
                fetchedAt={history.fetchedAt}
                showsAuthor={scope === CopilotHistoryScope.AllMembers}
                onOpenThread={handleOpenThread}
                onDeleteThread={handleDeleteThread}
              />
            ))}
          {nextCursor !== null && (
            <Button
              variant="ghost"
              size="sm"
              className="cursor-pointer self-center"
              disabled={isPending}
              onClick={() => loadHistoryPage({ scope, cursor: nextCursor })}
            >
              {isPending ? "Loading…" : "Load more"}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
