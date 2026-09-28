"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  openAssessmentFollowUpWorkbench,
  openAssessmentWorkbench,
} from "@/app/dashboard/actions";
import { useWorkbenchFs } from "@/hooks/use-workbench-fs";
import { useWorkbenchSocket } from "@/hooks/use-workbench-socket";
import { WORKBENCH_OPEN_POLL_INTERVAL_MS } from "@/lib/constants/workbench";
import {
  SandboxPurpose,
  WorkbenchPane,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import type {
  WorkbenchSandboxHandle,
  WorkbenchTerminalSession,
} from "@/lib/types/workbench";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseWorkbenchSandboxInput = {
  assessmentId: string;
  purpose: SandboxPurpose;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Opening is idempotent, so a reload, a second tab, and a retry all land on the
// same sandbox: the hook asks for one and reports whatever it gets back.
/** Open one of the candidate's sandboxes and hold its socket, fs channel, and terminals. */
export function useWorkbenchSandbox({
  assessmentId,
  purpose,
}: UseWorkbenchSandboxInput): WorkbenchSandboxHandle {
  const connection = useWorkbenchStore((state) => state.connection);
  const worktrees = useWorkbenchStore((state) => state.worktrees);
  const setSandbox = useWorkbenchStore((state) => state.setSandbox);
  const setPaneOpen = useWorkbenchStore((state) => state.setPaneOpen);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const socket = useWorkbenchSocket({
    assessmentId,
    daemonUrl: connection.daemonUrl,
    accessToken,
    purpose,
  });

  // Owns the fs channel for the worktree on screen: file reads and writes, the
  // diff summary, and the reloads a files_changed frame drives. Its error frames
  // ride the control channel, so the shell forwards them from its one listener.
  const fs = useWorkbenchFs({
    socket,
    activeWorktreeId: worktrees.activeWorktreeId,
  });

  const terminalSessionsRef = useRef(
    new Map<string, WorkbenchTerminalSession>(),
  );

  const activeWorktree = useMemo(
    () =>
      worktrees.worktrees.find(
        (worktree) => worktree.id === worktrees.activeWorktreeId,
      ),
    [worktrees.activeWorktreeId, worktrees.worktrees],
  );

  // The external system is the set of live xterm instances, which deliberately
  // outlive every pane they are mounted into.
  useEffect(() => {
    const sessions = terminalSessionsRef.current;

    return () => {
      for (const session of sessions.values()) {
        session.unsubscribe?.();
        session.terminal?.dispose();
        session.hostElement.remove();
      }
      sessions.clear();
    };
  }, []);

  // On `window` rather than in the drawer, because the drawer is unmounted in
  // exactly the state the chord has to work from. `Ctrl` on every platform:
  // macOS consumes `Cmd+\`` before the page ever sees it.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.repeat ||
        event.code !== "Backquote"
      ) {
        return;
      }

      event.preventDefault();
      setPaneOpen({
        pane: WorkbenchPane.Terminal,
        isOpen: !useWorkbenchStore.getState().paneLayout.isTerminalOpen,
      });
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setPaneOpen]);

  const openSandbox = useCallback(async () => {
    setIsOpening(true);
    setErrorMessage(null);

    const result =
      purpose === SandboxPurpose.FollowUp
        ? await openAssessmentFollowUpWorkbench({ assessmentId })
        : await openAssessmentWorkbench({ assessmentId });
    setIsOpening(false);

    if (!result.ok) {
      setErrorMessage(result.error.message);
      setSandbox({
        sandboxStatus: WorkbenchSandboxStatus.Failed,
        daemonUrl: null,
        previewOriginTemplate: null,
      });
      return;
    }

    setAccessToken(result.data.accessToken);
    setSandbox({
      sandboxStatus: result.data.sandboxStatus,
      daemonUrl: result.data.daemonUrl,
      previewOriginTemplate: result.data.previewOriginTemplate,
    });
  }, [assessmentId, purpose, setSandbox]);

  useEffect(() => {
    void openSandbox();
  }, [openSandbox]);

  // Another tab may be mid-create, so this one waits it out rather than racing it.
  useEffect(() => {
    if (connection.sandboxStatus !== WorkbenchSandboxStatus.Creating) return;

    const timer = setTimeout(() => {
      void openSandbox();
    }, WORKBENCH_OPEN_POLL_INTERVAL_MS);

    return () => clearTimeout(timer);
  }, [connection.sandboxStatus, openSandbox]);

  return {
    socket,
    fs,
    activeWorktree,
    terminalSessionsRef,
    errorMessage,
    isOpening,
    openSandbox,
  };
}
