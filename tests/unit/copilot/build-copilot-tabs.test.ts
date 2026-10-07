import { describe, expect, test } from "vitest";
import { CopilotTabKind } from "@/lib/enums/copilot";
import { buildCopilotTabs } from "@/lib/helpers/copilot/build-copilot-tabs";
import type {
  CopilotCurrentThread,
  CopilotTab,
  CopilotThreadSummary,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LIMIT = 5;

// Most recent activity first, as the service returns them. Creation order is
// deliberately different: thread_c was created first but used most recently.
const RECENT_THREADS: CopilotThreadSummary[] = [
  summary("thread_c", 1),
  summary("thread_f", 6),
  summary("thread_e", 5),
  summary("thread_d", 4),
  summary("thread_b", 2),
  summary("thread_a", 0),
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function summary(id: string, createdDay: number): CopilotThreadSummary {
  return {
    id,
    title: `Title ${id}`,
    lastMessageAt: new Date(2026, 8, 20),
    createdAt: new Date(2026, 8, createdDay + 1),
    deletedAt: null,
    author: { userId: "usr_1", name: "Sam" },
  };
}

function currentThread(
  overrides: Partial<CopilotCurrentThread> & { threadId: string },
): CopilotCurrentThread {
  return {
    kind: CopilotTabKind.Thread,
    title: `Live ${overrides.threadId}`,
    createdAt: null,
    isReader: false,
    ...overrides,
  };
}

function ids(tabs: CopilotTab[]): string[] {
  return tabs.map((tab) =>
    tab.kind === CopilotTabKind.Draft ? "draft" : tab.threadId,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCopilotTabs", () => {
  test("keeps the most recently active threads, ordered newest-created first", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: currentThread({
        threadId: "thread_c",
        createdAt: new Date(2026, 8, 2),
      }),
      limit: LIMIT,
      switchingToThreadId: null,
    });

    expect(ids(tabs)).toEqual([
      "thread_f",
      "thread_e",
      "thread_d",
      "thread_b",
      "thread_c",
    ]);
  });

  test("marks only the open thread active and gives it the live title, once", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: currentThread({
        threadId: "thread_e",
        createdAt: new Date(2026, 8, 6),
      }),
      limit: LIMIT,
      switchingToThreadId: null,
    });

    const active = tabs.filter(
      (tab) => tab.kind === CopilotTabKind.Thread && tab.isActive,
    );
    expect(active).toEqual([
      {
        kind: CopilotTabKind.Thread,
        threadId: "thread_e",
        title: "Live thread_e",
        isActive: true,
        isReader: false,
      },
    ]);
    expect(ids(tabs).filter((id) => id === "thread_e")).toHaveLength(1);
  });

  test("an older thread opened from History takes the last recent thread's slot", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS.slice(0, LIMIT),
      current: currentThread({
        threadId: "thread_old",
        createdAt: new Date(2026, 7, 1),
      }),
      limit: LIMIT,
      switchingToThreadId: null,
    });

    expect(tabs).toHaveLength(LIMIT);
    expect(ids(tabs)).toEqual([
      "thread_f",
      "thread_e",
      "thread_d",
      "thread_c",
      "thread_old",
    ]);
  });

  test("an unsent new chat is the leftmost tab, beside the four most recent threads", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: { kind: CopilotTabKind.Draft, title: null },
      limit: LIMIT,
      switchingToThreadId: null,
    });

    expect(tabs[0]).toEqual({ kind: CopilotTabKind.Draft, title: null });
    expect(ids(tabs)).toEqual([
      "draft",
      "thread_f",
      "thread_e",
      "thread_d",
      "thread_c",
    ]);
  });

  test("a new chat whose first send just created its thread stays leftmost with its title", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: currentThread({ threadId: "thread_new", title: "Hire a PM" }),
      limit: LIMIT,
      switchingToThreadId: null,
    });

    expect(tabs[0]).toEqual({
      kind: CopilotTabKind.Thread,
      threadId: "thread_new",
      title: "Hire a PM",
      isActive: true,
      isReader: false,
    });
    expect(tabs).toHaveLength(LIMIT);
  });

  test("a colleague's thread a manager is reading is flagged as a reader tab", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: currentThread({
        threadId: "thread_colleague",
        createdAt: new Date(2026, 8, 3, 12),
        isReader: true,
      }),
      limit: LIMIT,
      switchingToThreadId: null,
    });

    const reader = tabs.find(
      (tab) =>
        tab.kind === CopilotTabKind.Thread && tab.threadId === "thread_colleague",
    );
    expect(reader).toMatchObject({ isActive: true, isReader: true });
    expect(
      tabs
        .filter((tab) => tab !== reader)
        .every(
          (tab) =>
            tab.kind === CopilotTabKind.Thread && !tab.isActive && !tab.isReader,
        ),
    ).toBe(true);
  });

  test("fewer threads than the limit shows them all", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS.slice(0, 2),
      current: { kind: CopilotTabKind.Draft, title: null },
      limit: LIMIT,
      switchingToThreadId: null,
    });

    expect(ids(tabs)).toEqual(["draft", "thread_f", "thread_c"]);
  });

  test("while a switch loads, the clicked tab reads active and the open one does not", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: currentThread({
        threadId: "thread_e",
        createdAt: new Date(2026, 8, 6),
      }),
      limit: LIMIT,
      switchingToThreadId: "thread_d",
    });

    expect(
      tabs.flatMap((tab) =>
        tab.kind === CopilotTabKind.Thread && tab.isActive ? [tab.threadId] : [],
      ),
    ).toEqual(["thread_d"]);
    expect(ids(tabs)).toContain("thread_e");
  });

  test("switching away from an unsent new chat drops its tab", () => {
    const tabs = buildCopilotTabs({
      recentThreads: RECENT_THREADS,
      current: { kind: CopilotTabKind.Draft, title: null },
      limit: LIMIT,
      switchingToThreadId: "thread_f",
    });

    expect(ids(tabs)).toEqual(["thread_f", "thread_e", "thread_d", "thread_c"]);
  });
});
