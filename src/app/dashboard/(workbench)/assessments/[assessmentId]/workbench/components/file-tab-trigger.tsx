"use client";

import { X } from "@phosphor-icons/react";
import { useState } from "react";
import {
  EditorBuffersDispatchKind,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import { toEditorBufferKey } from "@/lib/helpers/workbench/to-editor-buffer-key";
import type { WorkbenchTab } from "@/lib/types/workbench";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import { TabsTrigger } from "@/shadcn-components/tabs";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FileTab = Extract<WorkbenchTab, { kind: WorkbenchTabKind.File }>;

type FileTabTriggerProps = {
  tab: FileTab;
  worktreeId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A file tab drops its buffer on close, so a dirty one confirms first: the two
// dispatches together let the reducers forget the tab and its unsaved content.
/** One open-file tab trigger, its unsaved dot, and the close-with-confirm guard. */
export function FileTabTrigger({ tab, worktreeId }: FileTabTriggerProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const isDirty = useWorkbenchStore(
    (state) =>
      state.editorBuffers[toEditorBufferKey({ worktreeId, path: tab.path })]
        ?.isDirty === true,
  );
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);

  const name = tab.path.slice(tab.path.lastIndexOf("/") + 1);

  function close(): void {
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId,
        tabId: tab.id,
      },
    });
    dispatch({
      kind: WorkbenchDispatchKind.EditorBuffers,
      action: {
        kind: EditorBuffersDispatchKind.Closed,
        worktreeId,
        path: tab.path,
      },
    });
  }

  function handleCloseClick(): void {
    if (isDirty) {
      setIsConfirmingClose(true);
      return;
    }
    close();
  }

  return (
    <div className="flex items-center">
      <TabsTrigger value={tab.id} className="max-w-48 cursor-pointer gap-2">
        <span className="truncate">{name}</span>
        {isDirty ? (
          <span
            aria-label="Unsaved changes"
            className="bg-primary size-1.5 shrink-0 rounded-full"
          />
        ) : null}
      </TabsTrigger>

      {/* Outside the trigger: a button nested in a button is invalid markup. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Close ${name}`}
        className="size-6 cursor-pointer"
        onClick={handleCloseClick}
      >
        <X aria-hidden className="size-3" />
      </Button>

      <AlertDialog open={isConfirmingClose} onOpenChange={setIsConfirmingClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              {name} has unsaved changes. Closing it now discards them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={close}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
