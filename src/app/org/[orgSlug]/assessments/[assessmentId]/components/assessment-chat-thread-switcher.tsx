"use client";

import { useState } from "react";
import { ClockCounterClockwise, Plus } from "@phosphor-icons/react";
import { cn } from "@/lib/helpers/common/cn";
import type { AssessmentChatThreadSummary } from "@/lib/types/recruiter-chat";
import { Button } from "@/shadcn-components/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/shadcn-components/popover";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentChatThreadSwitcherProps = {
  threads: AssessmentChatThreadSummary[];
  currentThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A thread's last-activity timestamp in the viewer's own locale and zone. */
function toLastActivityLabel(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A Popover over the assessment's chat threads, newest first, plus "New chat". */
export function AssessmentChatThreadSwitcher({
  threads,
  currentThreadId,
  onSelectThread,
  onNewChat,
}: AssessmentChatThreadSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);

  function handleSelect(threadId: string): void {
    setIsOpen(false);
    onSelectThread(threadId);
  }

  function handleNewChat(): void {
    setIsOpen(false);
    onNewChat();
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Chat history">
          <ClockCounterClockwise />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <PopoverHeader className="flex flex-row items-center justify-between border-b border-border p-2">
          <PopoverTitle className="text-sm">Chats</PopoverTitle>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1"
            onClick={handleNewChat}
          >
            <Plus />
            New chat
          </Button>
        </PopoverHeader>
        <div className="flex max-h-80 flex-col overflow-y-auto p-1">
          {threads.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              No chats yet.
            </p>
          ) : (
            threads.map((thread) => (
              <button
                key={thread.id}
                type="button"
                onClick={() => handleSelect(thread.id)}
                className={cn(
                  "flex cursor-pointer flex-col gap-0.5 rounded-md px-3 py-2 text-left hover:bg-accent",
                  thread.id === currentThreadId && "bg-accent",
                )}
              >
                <span className="truncate text-sm text-foreground">
                  {thread.title}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {thread.createdByName ?? "Unknown"} ·{" "}
                  {toLastActivityLabel(thread.lastMessageAt)}
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
