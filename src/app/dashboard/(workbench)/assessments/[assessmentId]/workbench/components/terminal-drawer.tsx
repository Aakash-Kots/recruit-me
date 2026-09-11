"use client";

import { useEffect, type RefObject } from "react";
import { Broom, CircleNotch, TerminalWindow, X } from "@phosphor-icons/react";
import {
  TerminalClosedReason,
  WorkbenchDispatchKind,
  WorkbenchPane,
  WorkbenchPtyStatus,
  WorkbenchTerminalDrawerStatus,
} from "@/lib/enums/workbench";
import type {
  WorkbenchSocketHandle,
  WorkbenchTerminalSession,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { WorkbenchTerminal } from "./workbench-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A drawer with no repository behind it and a drawer hosting a live shell are
// different components sharing a slot, not one component with optional props.
type TerminalDrawerProps =
  | { status: WorkbenchTerminalDrawerStatus.Preparing }
  | {
      status: WorkbenchTerminalDrawerStatus.Ready;
      worktreeId: string;
      worktreeName: string;
      sessionsRef: RefObject<Map<string, WorkbenchTerminalSession>>;
      socket: WorkbenchSocketHandle;
      isReconnecting: boolean;
    };

type TerminalDrawerHeaderProps = {
  worktreeName: string;
  onClear: () => void;
};

type TerminalExitBannerProps = {
  status: WorkbenchPtyStatus;
  exitCode: number | null;
  signal: string | null;
  closedReason: TerminalClosedReason | null;
  onRestart: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Why the terminal has no shell behind it, in the candidate's words. */
function toClosedMessage(reason: TerminalClosedReason | null): string {
  switch (reason) {
    case TerminalClosedReason.NotReady:
      return "Your repository is still being prepared.";
    case TerminalClosedReason.WorktreeUnknown:
      return "This worktree no longer exists in your sandbox.";
    case TerminalClosedReason.SpawnFailed:
      return "The shell could not be started.";
    case null:
      return "The shell is no longer available.";
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TerminalDrawerHeader({
  worktreeName,
  onClear,
}: TerminalDrawerHeaderProps) {
  const setPaneOpen = useWorkbenchStore((state) => state.setPaneOpen);

  return (
    <div className="border-border/60 flex h-8 shrink-0 items-center justify-between border-b px-2">
      <div className="flex items-center gap-1.5">
        <TerminalWindow
          aria-hidden
          className="text-muted-foreground size-3.5"
        />
        <span className="text-muted-foreground font-mono text-xs">
          {worktreeName}
        </span>
      </div>
      <div className="flex items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Clear the terminal"
          className="size-6 cursor-pointer"
          onClick={onClear}
        >
          <Broom aria-hidden className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close the terminal"
          className="size-6 cursor-pointer"
          onClick={() =>
            setPaneOpen({ pane: WorkbenchPane.Terminal, isOpen: false })
          }
        >
          <X aria-hidden className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

// The buffer underneath is deliberately left intact, so whatever killed the
// shell is still on screen to read.
function TerminalExitBanner({
  status,
  exitCode,
  signal,
  closedReason,
  onRestart,
}: TerminalExitBannerProps) {
  const isExited = status === WorkbenchPtyStatus.Exited;
  const exitMessage =
    signal !== null
      ? `Shell killed (${signal})`
      : `Shell exited (code ${exitCode ?? 0})`;

  return (
    <div className="border-border/60 flex shrink-0 items-center justify-between gap-2 border-b px-2 py-1">
      <span className="text-muted-foreground text-xs">
        {isExited ? exitMessage : toClosedMessage(closedReason)}
      </span>
      {isExited ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 cursor-pointer text-xs"
          onClick={onRestart}
        >
          Restart
        </Button>
      ) : null}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The terminal pane: a spinner until the repository exists, then a live shell. */
export function TerminalDrawer(props: TerminalDrawerProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const worktreeId =
    props.status === WorkbenchTerminalDrawerStatus.Ready
      ? props.worktreeId
      : null;
  const pty = useWorkbenchStore((state) =>
    worktreeId === null ? undefined : state.terminal.ptys[worktreeId],
  );

  // The drawer only mounts while the pane is open, so mounting is the moment the
  // candidate has actually seen whatever the dot was announcing.
  useEffect(() => {
    if (worktreeId === null) return;

    dispatch({ kind: WorkbenchDispatchKind.TerminalViewed, worktreeId });
  }, [dispatch, worktreeId]);

  if (props.status === WorkbenchTerminalDrawerStatus.Preparing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4">
        <CircleNotch
          aria-hidden
          className="text-muted-foreground size-4 animate-spin"
        />
        <span className="text-muted-foreground text-xs text-pretty">
          Your terminal opens once the repository is ready.
        </span>
      </div>
    );
  }

  const isDead =
    pty?.status === WorkbenchPtyStatus.Exited ||
    pty?.status === WorkbenchPtyStatus.Closed;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TerminalDrawerHeader
        worktreeName={props.worktreeName}
        onClear={() =>
          props.sessionsRef.current.get(props.worktreeId)?.terminal?.clear()
        }
      />
      {isDead && pty !== undefined ? (
        <TerminalExitBanner
          status={pty.status}
          exitCode={pty.exitCode}
          signal={pty.signal}
          closedReason={pty.closedReason}
          onRestart={() =>
            dispatch({
              kind: WorkbenchDispatchKind.TerminalRestartRequested,
              worktreeId: props.worktreeId,
            })
          }
        />
      ) : null}
      <div className="min-h-0 flex-1">
        <WorkbenchTerminal
          worktreeId={props.worktreeId}
          sessionsRef={props.sessionsRef}
          socket={props.socket}
          isReconnecting={props.isReconnecting}
        />
      </div>
    </div>
  );
}
