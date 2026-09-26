import { CopilotTabKind } from "@/lib/enums/copilot";
import type {
  CopilotCurrentTab,
  CopilotTab,
  CopilotThreadSummary,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCopilotTabsInput = {
  /** The viewer's own threads, most recent activity first. */
  recentThreads: CopilotThreadSummary[];
  current: CopilotCurrentTab;
  limit: number;
  /** A thread the viewer just clicked while its page is still loading; null when settled. */
  switchingToThreadId: string | null;
};

/** A tab paired with the creation time it is ordered by; null sorts as newest. */
type OrderedTab = {
  tab: CopilotTab;
  createdAt: Date | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The instant a tab sorts by, with a thread not created yet counting as newest. */
function toSortTime(createdAt: Date | null): number {
  return createdAt === null ? Number.POSITIVE_INFINITY : createdAt.getTime();
}

// While a switch is loading, the clicked thread already looks active and an unsent
// new chat is dropped, since leaving it discards it.
/** The tabs as they will read once the clicked thread's page lands. */
function toSwitchingTabs(tabs: CopilotTab[], threadId: string): CopilotTab[] {
  return tabs.flatMap<CopilotTab>((tab) =>
    tab.kind === CopilotTabKind.Draft
      ? []
      : [{ ...tab, isActive: tab.threadId === threadId }],
  );
}

/** The open session's tab and its ordering time, backfilled from the list when it is there. */
function toCurrentOrderedTab(
  current: CopilotCurrentTab,
  listed: CopilotThreadSummary | undefined,
): OrderedTab {
  if (current.kind === CopilotTabKind.Draft) {
    return { tab: current, createdAt: null };
  }
  return {
    tab: {
      kind: CopilotTabKind.Thread,
      threadId: current.threadId,
      title: current.title,
      isActive: true,
      isReader: current.isReader,
    },
    createdAt: current.createdAt ?? listed?.createdAt ?? null,
  };
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Membership follows recent activity, but order follows creation, so sending a
// message never makes a tab jump. The open session always holds a slot; when it
// is not among the most recent threads it takes the last one's place.
/** The header's tabs: the open session plus the most recently active threads, newest-created first. */
export function buildCopilotTabs({
  recentThreads,
  current,
  limit,
  switchingToThreadId,
}: BuildCopilotTabsInput): CopilotTab[] {
  const currentThreadId =
    current.kind === CopilotTabKind.Thread ? current.threadId : null;
  const listedCurrent = recentThreads.find(
    (thread) => thread.id === currentThreadId,
  );

  const others = recentThreads
    .filter((thread) => thread.id !== currentThreadId)
    .slice(0, Math.max(limit - 1, 0))
    .map<OrderedTab>((thread) => ({
      tab: {
        kind: CopilotTabKind.Thread,
        threadId: thread.id,
        title: thread.title,
        isActive: false,
        isReader: false,
      },
      createdAt: thread.createdAt,
    }));

  const tabs = [toCurrentOrderedTab(current, listedCurrent), ...others]
    .toSorted((left, right) => toSortTime(right.createdAt) - toSortTime(left.createdAt))
    .map((ordered) => ordered.tab);

  return switchingToThreadId === null
    ? tabs
    : toSwitchingTabs(tabs, switchingToThreadId);
}
