"use client";

import { ArrowDown } from "@phosphor-icons/react";
import { memo, useCallback, useDeferredValue, useEffect, useRef, useState } from "react";
import { AgentToolCard } from "./agent-tool-card";
import {
  AgentHistoryStatus,
  AgentMessageKind,
  AgentSystemNoteViewKind,
  AgentTurnErrorKind,
} from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import type {
  AgentMessage,
  AgentSystemNoteView,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { ScrollArea } from "@/shadcn-components/scroll-area";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentMessageListProps = {
  messages: readonly AgentMessage[];
  /** Drives `aria-busy` and gates the end-of-turn announcement. */
  isRunning: boolean;
  historyStatus: AgentHistoryStatus;
  /** Null until a page has loaded, which is what says whether older rows exist. */
  oldestLoadedOrdinal: number | null;
  onLoadEarlier: () => void;
};

type AgentMessageItemProps = {
  message: AgentMessage;
};

type AgentTextBodyProps = {
  markdown: string;
  isStreaming: boolean;
};

type HistoryControlProps = {
  historyStatus: AgentHistoryStatus;
  oldestLoadedOrdinal: number | null;
  onLoadEarlier: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TURN_ENDED_ANNOUNCEMENT = "Claude finished responding.";

const TURN_FAILED_COPY: Record<AgentTurnErrorKind, string> = {
  [AgentTurnErrorKind.CredentialInvalid]:
    "Claude stopped: your Claude connection is no longer valid.",
  [AgentTurnErrorKind.RateLimited]:
    "Claude stopped: your Claude account hit its rate limit.",
  [AgentTurnErrorKind.TurnLimit]:
    "Claude stopped: this turn ran longer than the limit allows.",
  [AgentTurnErrorKind.ProviderCrashed]: "Claude stopped unexpectedly.",
  [AgentTurnErrorKind.ExecutionError]:
    "Claude stopped: something went wrong running this turn.",
  [AgentTurnErrorKind.Unknown]: "Claude stopped for an unknown reason.",
};

// The viewport counts as "at the bottom" a little before it truly is, so a
// message arriving mid-scroll does not strand the reader one pixel short.
const BOTTOM_SENTINEL_MARGIN = "0px 0px 96px 0px";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSystemNoteCopy(note: AgentSystemNoteView): string {
  switch (note.kind) {
    case AgentSystemNoteViewKind.TurnInterrupted:
      return "You stopped Claude.";
    case AgentSystemNoteViewKind.TurnFailed:
      return TURN_FAILED_COPY[note.errorKind];
    case AgentSystemNoteViewKind.SandboxRecreated:
      return "The sandbox was recreated, so Claude no longer remembers this conversation.";
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Only the streaming body is deferred: a finished message has nothing left to
// arrive, and deferring it would delay the frame that removes the caret.
function AgentTextBody({ markdown, isStreaming }: AgentTextBodyProps) {
  const deferredMarkdown = useDeferredValue(markdown);

  return <MarkdownContent content={isStreaming ? deferredMarkdown : markdown} />;
}

// Memoised on the message object, which the reducer keeps identity-stable for
// every message a frame did not touch — so a token repaints one bubble.
const AgentMessageItem = memo(function AgentMessageItem({
  message,
}: AgentMessageItemProps) {
  switch (message.kind) {
    // Never through MarkdownContent: what the candidate typed is shown back
    // exactly as typed, backticks and all.
    case AgentMessageKind.UserPrompt:
      return (
        <div className="flex justify-end">
          <p
            className={cn(
              "bg-muted max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap",
              message.isPending && "text-muted-foreground",
            )}
          >
            {message.text}
          </p>
        </div>
      );

    case AgentMessageKind.AgentText:
      return (
        <AgentTextBody
          markdown={message.markdown}
          isStreaming={message.isStreaming}
        />
      );

    case AgentMessageKind.ToolUse:
      return <AgentToolCard message={message} />;

    case AgentMessageKind.SystemNote:
      return (
        <p className="text-muted-foreground text-center text-xs text-pretty">
          {toSystemNoteCopy(message.note)}
        </p>
      );
  }
});

// An explicit button rather than infinite scroll: paging on scroll position
// fights the stick-to-bottom the live turn depends on.
function HistoryControl({
  historyStatus,
  oldestLoadedOrdinal,
  onLoadEarlier,
}: HistoryControlProps) {
  if (historyStatus === AgentHistoryStatus.Complete) return null;

  // A session whose first page has not landed has nothing to page back from,
  // and offering to load earlier messages would be offering nothing.
  if (oldestLoadedOrdinal === null && historyStatus !== AgentHistoryStatus.Failed) {
    return null;
  }

  return (
    <div className="flex justify-center pb-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="cursor-pointer"
        disabled={historyStatus === AgentHistoryStatus.Loading}
        onClick={onLoadEarlier}
      >
        {historyStatus === AgentHistoryStatus.Failed
          ? "Couldn't load earlier messages — try again"
          : "Load earlier messages"}
      </Button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The scrolling transcript of one agent session. */
export function AgentMessageList({
  messages,
  isRunning,
  historyStatus,
  oldestLoadedOrdinal,
  onLoadEarlier,
}: AgentMessageListProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);

  // Announced from a transition rather than from the current status, so a
  // transcript that loads already finished does not speak on mount.
  const [wasRunning, setWasRunning] = useState(isRunning);
  const [announcement, setAnnouncement] = useState("");
  if (wasRunning !== isRunning) {
    setWasRunning(isRunning);
    setAnnouncement(isRunning ? "" : TURN_ENDED_ANNOUNCEMENT);
  }

  const scrollToLatest = useCallback((): void => {
    const viewport = viewportRef.current;
    if (viewport === null) return;

    viewport.scrollTop = viewport.scrollHeight;
  }, []);

  // The external system is the viewport's scroll position, which nothing in
  // React knows the reader has moved away from the bottom of.
  useEffect(() => {
    const viewport = viewportRef.current;
    const sentinel = sentinelRef.current;
    if (viewport === null || sentinel === null) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsAtBottom(entry?.isIntersecting === true),
      { root: viewport, rootMargin: BOTTOM_SENTINEL_MARGIN },
    );
    observer.observe(sentinel);

    return () => observer.disconnect();
  }, []);

  // Following the tail is the external system here too: a token appended to the
  // last bubble grows the viewport without React ever touching scrollTop.
  useEffect(() => {
    if (!isAtBottom) return;

    scrollToLatest();
  }, [isAtBottom, messages, scrollToLatest]);

  return (
    <div className="relative min-h-0 flex-1">
      <ScrollArea viewportRef={viewportRef} className="h-full">
        <div className="flex flex-col gap-4 px-4 py-4">
          <HistoryControl
            historyStatus={historyStatus}
            oldestLoadedOrdinal={oldestLoadedOrdinal}
            onLoadEarlier={onLoadEarlier}
          />

          {/* Announced once per turn, rather than reading every token aloud. */}
          <div role="status" aria-live="polite" className="sr-only">
            {announcement}
          </div>

          {/* Safari drops list semantics from a list with no marker, so the
              role has to be restated even though the element is already an ol. */}
          <ol
            role="list"
            aria-busy={isRunning}
            className="flex list-none flex-col gap-4"
          >
            {messages.map((message) => (
              <li key={message.id}>
                <AgentMessageItem message={message} />
              </li>
            ))}
          </ol>

          <div ref={sentinelRef} aria-hidden className="h-px" />
        </div>
      </ScrollArea>

      {isAtBottom ? null : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="absolute inset-x-0 bottom-3 mx-auto w-fit cursor-pointer shadow-sm"
          onClick={scrollToLatest}
        >
          <ArrowDown aria-hidden className="size-3.5" />
          Jump to latest
        </Button>
      )}
    </div>
  );
}
