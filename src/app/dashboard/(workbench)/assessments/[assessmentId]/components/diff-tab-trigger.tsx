"use client";

import { GitDiff, X } from "@phosphor-icons/react";
import {
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchTab } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { TabsTrigger } from "@/shadcn-components/tabs";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiffTab = Extract<WorkbenchTab, { kind: WorkbenchTabKind.Diff }>;

type DiffTabTriggerProps = {
  tab: DiffTab;
  worktreeId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Closing never touches the editor buffer: a diff tab is read-only, and the same
// path may still be open for editing in its own tab.
/** One diff tab trigger, marked apart from the file's own tab, with its close button. */
export function DiffTabTrigger({ tab, worktreeId }: DiffTabTriggerProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const name = tab.path.slice(tab.path.lastIndexOf("/") + 1);

  return (
    <div className="flex items-center">
      <TabsTrigger
        value={tab.id}
        title={tab.path}
        className="max-w-48 cursor-pointer gap-1.5"
      >
        <GitDiff aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
        <span className="truncate">{name}</span>
        <span className="sr-only">(diff)</span>
      </TabsTrigger>

      {/* Outside the trigger: a button nested in a button is invalid markup. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Close diff of ${name}`}
        className="size-6 cursor-pointer"
        onClick={() =>
          dispatch({
            kind: WorkbenchDispatchKind.Tabs,
            action: {
              kind: WorkbenchTabsDispatchKind.Closed,
              worktreeId,
              tabId: tab.id,
            },
          })
        }
      >
        <X aria-hidden className="size-3" />
      </Button>
    </div>
  );
}
