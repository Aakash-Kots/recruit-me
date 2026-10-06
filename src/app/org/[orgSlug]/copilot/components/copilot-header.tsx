"use client";

import { Eye, Plus } from "@phosphor-icons/react";
import Link from "next/link";
import { CopilotHistoryPopover } from "@/app/org/[orgSlug]/copilot/components/copilot-history-popover";
import { COPILOT_DEFAULT_THREAD_TITLE } from "@/lib/constants/copilot";
import { CopilotTabKind } from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import { buildCopilotThreadRoute } from "@/lib/helpers/routes/build-org-route";
import type { CopilotTab, CopilotThreadTab } from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";
import { Separator } from "@/shadcn-components/separator";
import { SidebarTrigger } from "@/shadcn-components/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotHeaderProps = {
  organizationId: string;
  orgSlug: string;
  /** The open session and the most recently active threads, in display order. */
  tabs: CopilotTab[];
  currentThreadId: string | null;
  canReadAllThreads: boolean;
  viewerUserId: string;
  canStartNewChat: boolean;
  onNewChat: () => void;
  /** Switches to another thread, showing it as open before its page lands. */
  onOpenThread: (threadId: string) => void;
};

type CopilotTabPillProps = {
  tab: CopilotTab;
  orgSlug: string;
  onOpenThread: (threadId: string) => void;
};

type ThreadPillLabelProps = {
  tab: CopilotThreadTab;
};

type NewChatButtonProps = {
  onNewChat: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PILL_CLASS_NAME =
  "flex h-7 max-w-48 min-w-20 shrink items-center gap-1.5 rounded-full px-3 text-sm transition-colors";

const ACTIVE_PILL_CLASS_NAME =
  "bg-accent font-medium text-accent-foreground ring-1 ring-border";

const INACTIVE_PILL_CLASS_NAME =
  "cursor-pointer text-muted-foreground hover:bg-accent/60 hover:text-foreground";

// Titles are truncated, so a hover names the whole thread, but only after a
// pause: skimming across the strip should not flash a tooltip per pill.
const PILL_TOOLTIP_DELAY_MS = 500;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A thread pill's title, marked with an eye when a manager is reading a colleague's thread. */
function ThreadPillLabel({ tab }: ThreadPillLabelProps) {
  return (
    <>
      {tab.isReader && (
        <Eye aria-label="Reading" className="size-3.5 shrink-0" />
      )}
      <span className="truncate">{tab.title}</span>
    </>
  );
}

// The open tab is plain text: re-navigating to the thread already on screen
// would only refetch it. Other tabs stay real links, so a modified click still
// opens a browser tab, but a plain click hands the navigation to the session.
/** One pill in the tab strip: a link to a thread, or the open session. */
function CopilotTabPill({ tab, orgSlug, onOpenThread }: CopilotTabPillProps) {
  if (tab.kind === CopilotTabKind.Draft) {
    return (
      <span
        aria-current="page"
        className={cn(PILL_CLASS_NAME, ACTIVE_PILL_CLASS_NAME)}
      >
        <span className="truncate">
          {tab.title ?? COPILOT_DEFAULT_THREAD_TITLE}
        </span>
      </span>
    );
  }

  return (
    <Tooltip delayDuration={PILL_TOOLTIP_DELAY_MS}>
      <TooltipTrigger asChild>
        {tab.isActive ? (
          <span
            aria-current="page"
            className={cn(PILL_CLASS_NAME, ACTIVE_PILL_CLASS_NAME)}
          >
            <ThreadPillLabel tab={tab} />
          </span>
        ) : (
          <Link
            href={buildCopilotThreadRoute({
              slug: orgSlug,
              threadId: tab.threadId,
            })}
            onNavigate={(event) => {
              event.preventDefault();
              onOpenThread(tab.threadId);
            }}
            className={cn(PILL_CLASS_NAME, INACTIVE_PILL_CLASS_NAME)}
          >
            <ThreadPillLabel tab={tab} />
          </Link>
        )}
      </TooltipTrigger>
      <TooltipContent>{tab.title}</TooltipContent>
    </Tooltip>
  );
}

/** The icon button that starts a fresh chat. */
function NewChatButton({ onNewChat }: NewChatButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="New chat"
          className="cursor-pointer"
          onClick={onNewChat}
        >
          <Plus />
        </Button>
      </TooltipTrigger>
      <TooltipContent>New chat</TooltipContent>
    </Tooltip>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// It replaces the shell's breadcrumb bar, so it carries that bar's sidebar toggle.
/** The copilot's top bar: the sidebar toggle, a pill per recent chat, then New chat and History. */
export function CopilotHeader({
  organizationId,
  orgSlug,
  tabs,
  currentThreadId,
  canReadAllThreads,
  viewerUserId,
  canStartNewChat,
  onNewChat,
  onOpenThread,
}: CopilotHeaderProps) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border pr-4 pl-3">
      <SidebarTrigger className="cursor-pointer" />
      <Separator
        orientation="vertical"
        className="-ml-1.5 data-[orientation=vertical]:h-4"
      />
      <nav
        aria-label="Recent chats"
        className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden"
      >
        {tabs.map((tab) => (
          <CopilotTabPill
            key={tab.kind === CopilotTabKind.Draft ? tab.kind : tab.threadId}
            tab={tab}
            orgSlug={orgSlug}
            onOpenThread={onOpenThread}
          />
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1">
        {canStartNewChat && <NewChatButton onNewChat={onNewChat} />}
        <CopilotHistoryPopover
          organizationId={organizationId}
          orgSlug={orgSlug}
          currentThreadId={currentThreadId}
          canReadAllThreads={canReadAllThreads}
          viewerUserId={viewerUserId}
          onOpenThread={onOpenThread}
          onCurrentThreadDeleted={onNewChat}
        />
      </div>
    </header>
  );
}
