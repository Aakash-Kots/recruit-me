"use client";

import { useEffect, useState } from "react";
import { useTelemetry } from "@/hooks/use-telemetry";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import type { WorkbenchFsHandle } from "@/lib/types/workbench";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shadcn-components/command";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type QuickOpenDialogProps = {
  worktreeId: string;
  fs: WorkbenchFsHandle;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One stable identity for the not-yet-listed case: a fresh `[]` in the selector
// changes the snapshot every render and spins useSyncExternalStore into a loop.
const EMPTY_PATHS: readonly string[] = [];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The external system is the workbench-wide Cmd/Ctrl+P shortcut: the dialog owns
// the keydown listener because nothing else should, and re-lists on every open.
/** A fuzzy file finder over the active worktree's index, opened by Cmd/Ctrl+P. */
export function QuickOpenDialog({ worktreeId, fs }: QuickOpenDialogProps) {
  const track = useTelemetry();
  const [isOpen, setIsOpen] = useState(false);

  const paths = useWorkbenchStore(
    (state) => state.diff.paths[worktreeId] ?? EMPTY_PATHS,
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "p") {
        return;
      }
      event.preventDefault();
      setIsOpen((previous) => !previous);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Refreshed on each open rather than only on files_changed, so a file created
  // in the terminal a moment ago is findable without waiting for the watcher.
  useEffect(() => {
    if (isOpen) fs.listFiles(worktreeId);
  }, [fs, isOpen, worktreeId]);

  function handleSelect(path: string): void {
    setIsOpen(false);
    track({
      kind: AssessmentSessionEventKind.FileOpened,
      worktreeId,
      agentSessionId: null,
      payload: { path },
    });
    fs.openFile({ worktreeId, path });
  }

  return (
    <CommandDialog open={isOpen} onOpenChange={setIsOpen}>
      <CommandInput placeholder="Search files by name…" />
      <CommandList>
        <CommandEmpty>No files match.</CommandEmpty>
        <CommandGroup>
          {paths.map((path) => (
            <CommandItem
              key={path}
              value={path}
              className="cursor-pointer"
              onSelect={() => handleSelect(path)}
            >
              {path}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
