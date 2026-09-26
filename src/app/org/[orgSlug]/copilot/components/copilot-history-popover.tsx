"use client";

import { useRef, useState, useTransition } from "react";
import { ClockCounterClockwise } from "@phosphor-icons/react";
import Link from "next/link";
import { listCopilotThreadsAction } from "@/app/org/[orgSlug]/actions";
import {
  CopilotHistoryBucket,
  CopilotHistoryScope,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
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
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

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
  /** Switches to a listed thread, showing it as open before its page lands. */
  onOpenThread: (threadId: string) => void;
};

/** The pages loaded so far, and the instant ages are measured from. */
type LoadedHistory = CopilotThreadPage & {
  fetchedAt: Date;
};

type LoadHistoryPageInput = {
  scope: CopilotHistoryScope;
  cursor: CopilotThreadCursor | null;
};

type HistoryScopeToggleProps = {
  scope: CopilotHistoryScope;
  onScopeChange: (scope: CopilotHistoryScope) => void;
};

type HistoryGroupProps = {
  group: CopilotThreadGroup;
  orgSlug: string;
  currentThreadId: string | null;
  fetchedAt: Date;
  showsAuthor: boolean;
  onOpenThread: (threadId: string) => void;
};

type HistoryRowProps = {
  thread: CopilotThreadSummary;
  orgSlug: string;
  isCurrent: boolean;
  fetchedAt: Date;
  showsAuthor: boolean;
  onOpenThread: (threadId: string) => void;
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
};

const SKELETON_ROW_COUNT = 6;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Mine versus every member's threads, offered to managers only. */
function HistoryScopeToggle({ scope, onScopeChange }: HistoryScopeToggleProps) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={scope}
      onValueChange={(value) => {
        const nextScope = Object.values(CopilotHistoryScope).find(
          (entry) => entry === value,
        );
        if (nextScope !== undefined) onScopeChange(nextScope);
      }}
    >
      {Object.values(CopilotHistoryScope).map((entry) => (
        <ToggleGroupItem key={entry} value={entry} className="cursor-pointer">
          {SCOPE_LABELS[entry]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** One thread: its title and age, plus its author when listing every member's. */
function HistoryRow({
  thread,
  orgSlug,
  isCurrent,
  fetchedAt,
  showsAuthor,
  onOpenThread,
}: HistoryRowProps) {
  return (
    <Link
      href={buildCopilotThreadRoute({ slug: orgSlug, threadId: thread.id })}
      aria-current={isCurrent ? "page" : undefined}
      onNavigate={(event) => {
        event.preventDefault();
        onOpenThread(thread.id);
      }}
      className={cn(
        "flex cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent",
        isCurrent && "bg-accent",
      )}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate">{thread.title}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatTimeDistance({ from: thread.lastMessageAt, to: fetchedAt })}
        </span>
      </span>
      {showsAuthor && (
        <span className="truncate text-xs text-muted-foreground">
          {thread.author.name}
        </span>
      )}
    </Link>
  );
}

/** A recency bucket's heading over its threads. */
function HistoryGroup({
  group,
  orgSlug,
  currentThreadId,
  fetchedAt,
  showsAuthor,
  onOpenThread,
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
          fetchedAt={fetchedAt}
          showsAuthor={showsAuthor}
          onOpenThread={onOpenThread}
        />
      ))}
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
  onOpenThread,
}: CopilotHistoryPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [scope, setScope] = useState(CopilotHistoryScope.Mine);
  const [history, setHistory] = useState<LoadedHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // A reply to a request since superseded (a reopen, a scope switch) is dropped.
  const latestRequestRef = useRef(0);

  function loadHistoryPage({ scope: pageScope, cursor }: LoadHistoryPageInput): void {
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
          ? { ...result.data, fetchedAt: new Date() }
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
          {canReadAllThreads && (
            <HistoryScopeToggle scope={scope} onScopeChange={handleScopeChange} />
          )}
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
            <p className="px-2 text-sm text-muted-foreground">No chats yet.</p>
          )}
          {history !== null &&
            groups.map((group) => (
              <HistoryGroup
                key={group.bucket}
                group={group}
                orgSlug={orgSlug}
                currentThreadId={currentThreadId}
                fetchedAt={history.fetchedAt}
                showsAuthor={scope === CopilotHistoryScope.AllMembers}
                onOpenThread={handleOpenThread}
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
