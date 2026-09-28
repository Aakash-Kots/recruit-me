"use client";

import { useMemo } from "react";
import { CodeFileEditor } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/code-file-editor";
import { DiffFileView } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-file-view";
import { DiffTabTrigger } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-tab-trigger";
import { FileTabTrigger } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/file-tab-trigger";
import {
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchFsHandle, WorkbenchTab } from "@/lib/types/workbench";
import {
  Tabs,
  TabsContent,
  TabsList,
} from "@/shadcn-components/tabs";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpTabStripProps = {
  worktreeId: string;
  fs: WorkbenchFsHandle;
};

/** The tabs a follow-up can hold: it has no agent, so never a session. */
type FollowUpTab = Exclude<WorkbenchTab, { kind: WorkbenchTabKind.AgentSession }>;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EmptyEditorArea() {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <p className="text-muted-foreground max-w-xs text-center text-sm text-pretty">
        Open a file from the Explorer, or press ⌘P to find one.
      </p>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The follow-up's editor area: open files and diffs against the submission, as tabs. */
export function FollowUpTabStrip({ worktreeId, fs }: FollowUpTabStripProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const tabs = useWorkbenchStore((state) => state.tabs.tabsByWorktreeId[worktreeId]);
  const activeTabId = useWorkbenchStore(
    (state) => state.tabs.activeTabIdByWorktreeId[worktreeId] ?? null,
  );
  const diff = useWorkbenchStore((state) => state.diff.byWorktreeId[worktreeId]);

  const followUpTabs = useMemo(
    () =>
      (tabs ?? []).filter(
        (tab): tab is FollowUpTab => tab.kind !== WorkbenchTabKind.AgentSession,
      ),
    [tabs],
  );

  if (followUpTabs.length === 0) return <EmptyEditorArea />;

  const baselineSha = diff?.baselineSha ?? null;

  return (
    <Tabs
      value={activeTabId ?? followUpTabs[0]?.id}
      onValueChange={(tabId) =>
        dispatch({
          kind: WorkbenchDispatchKind.Tabs,
          action: { kind: WorkbenchTabsDispatchKind.Activated, worktreeId, tabId },
        })
      }
      className="flex h-full min-h-0 flex-col gap-0"
    >
      <div className="border-border flex shrink-0 items-center border-b px-2 py-1">
        <TabsList variant="line" className="h-8 overflow-x-auto">
          {followUpTabs.map((tab) =>
            tab.kind === WorkbenchTabKind.Diff ? (
              <DiffTabTrigger key={tab.id} tab={tab} worktreeId={worktreeId} />
            ) : (
              <FileTabTrigger key={tab.id} tab={tab} worktreeId={worktreeId} />
            ),
          )}
        </TabsList>
      </div>

      {followUpTabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id} className="flex min-h-0 flex-1 flex-col">
          {tab.kind === WorkbenchTabKind.Diff ? (
            <DiffFileView
              worktreeId={worktreeId}
              path={tab.path}
              baselineSha={baselineSha}
              fs={fs}
              onOpenInEditor={(path) => fs.openFile({ worktreeId, path })}
            />
          ) : (
            <CodeFileEditor worktreeId={worktreeId} path={tab.path} fs={fs} />
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
