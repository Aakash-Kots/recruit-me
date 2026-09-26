"use client";

import { Plus, Sparkle } from "@phosphor-icons/react";
import { CopilotHistorySheet } from "@/app/org/[orgSlug]/copilot/components/copilot-history-sheet";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotHeaderProps = {
  organizationId: string;
  orgSlug: string;
  /** The thread's name, or null before its first message. */
  title: string | null;
  currentThreadId: string | null;
  canReadAllThreads: boolean;
  canStartNewChat: boolean;
  onNewChat: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The copilot's top bar: its name and the thread's, then History and New chat. */
export function CopilotHeader({
  organizationId,
  orgSlug,
  title,
  currentThreadId,
  canReadAllThreads,
  canStartNewChat,
  onNewChat,
}: CopilotHeaderProps) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <Sparkle weight="fill" className="shrink-0 text-primary" />
        <h1 className="shrink-0 font-semibold">Copilot</h1>
        {title !== null && (
          <span className="truncate text-muted-foreground">{title}</span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <CopilotHistorySheet
          organizationId={organizationId}
          orgSlug={orgSlug}
          currentThreadId={currentThreadId}
          canReadAllThreads={canReadAllThreads}
        />
        {canStartNewChat && (
          <Button
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            onClick={onNewChat}
          >
            <Plus />
            New chat
          </Button>
        )}
      </div>
    </header>
  );
}
