"use client";

import type { RefObject } from "react";
import { CircleNotch } from "@phosphor-icons/react";
import "@xterm/xterm/css/xterm.css";
import { useWorkbenchTerminalSession } from "@/hooks/use-workbench-terminal-session";
import type {
  WorkbenchSocketHandle,
  WorkbenchTerminalSession,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Not a discriminated union: reconnecting is an overlay on top of the one mode
// this component has, and unmounting the terminal under it would lose the buffer.
type WorkbenchTerminalProps = {
  worktreeId: string;
  sessionsRef: RefObject<Map<string, WorkbenchTerminalSession>>;
  socket: WorkbenchSocketHandle;
  isReconnecting: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TerminalReconnectOverlay() {
  return (
    <div className="bg-background/80 absolute inset-0 z-10 flex cursor-progress items-center justify-center gap-2 backdrop-blur-xs">
      <CircleNotch
        aria-hidden
        className="text-muted-foreground size-4 animate-spin"
      />
      <span className="text-muted-foreground text-xs">Reconnecting…</span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The mount point for this worktree's shell; the xterm itself lives in the registry. */
export function WorkbenchTerminal({
  worktreeId,
  sessionsRef,
  socket,
  isReconnecting,
}: WorkbenchTerminalProps) {
  const { mountRef, probeRef } = useWorkbenchTerminalSession({
    worktreeId,
    sessionsRef,
    socket,
  });

  return (
    <div className="relative h-full min-h-0">
      <span ref={probeRef} aria-hidden className="sr-only font-mono" />
      <div ref={mountRef} className="h-full w-full px-2 pt-1" />
      {isReconnecting ? <TerminalReconnectOverlay /> : null}
    </div>
  );
}
