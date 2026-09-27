"use client";

import {
  ArrowsClockwise,
  CircleNotch,
  PauseCircle,
  Warning,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutStorage, useDefaultLayout } from "react-resizable-panels";
import { openAssessmentWorkbench } from "@/app/dashboard/actions";
import { useAgentSessions } from "@/hooks/use-agent-sessions";
import { useWorkbenchFs } from "@/hooks/use-workbench-fs";
import { useWorkbenchSocket } from "@/hooks/use-workbench-socket";
import { useWorktreeCommands } from "@/hooks/use-worktree-commands";
import { WORKBENCH_OPEN_POLL_INTERVAL_MS } from "@/lib/constants/workbench";
import {
  AgentCredentialStatus,
  AgentProviderKind,
  AgentSessionDispatchKind,
  ControlServerFrameKind,
  TelemetrySurface,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
  WorkbenchPane,
  WorkbenchSandboxStatus,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
  WorkbenchTerminalDrawerStatus,
} from "@/lib/enums/workbench";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import type {
  AgentCredentialView,
  AgentSessionView,
  InitialAgentTranscript,
  WorkbenchChannelRef,
  WorkbenchTerminalSession,
} from "@/lib/types/workbench";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/shadcn-components/resizable";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { ClaudeConnectPanel } from "./claude-connect-panel";
import { DiffPanel } from "./diff-panel";
import { QuickOpenDialog } from "./quick-open-dialog";
import { TerminalDrawer } from "./terminal-drawer";
import { WorkbenchBootstrapProgress } from "./workbench-bootstrap-progress";
import { WorkbenchTabStrip } from "./workbench-tab-strip";
import { WorktreeRail } from "./worktree-rail";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchShellProps = {
  assessmentId: string;
  /** Null before the repo is linked; the rail reads it for the compare-and-PR link. */
  repository: AssessmentRepositoryView | null;
  /** The candidate's Claude credential at page load; live changes arrive by frame. */
  initialCredential: AgentCredentialView | null;
  /** Every non-closed session at page load; later ones arrive as the candidate makes them. */
  initialAgentSessions: readonly AgentSessionView[];
  /** The newest page of the one session hydration leaves active. */
  initialTranscript: InitialAgentTranscript | null;
};

type StatusScreenProps = {
  icon: React.ReactNode;
  title: string;
  description: string;
  onRetry: (() => void) | null;
  isRetrying: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CENTER_PANEL_ID = "workbench-center";
const RIGHT_PANEL_ID = "workbench-right";

// The credential status rides the control channel, which the socket hook already
// attaches; subscribing here only registers a listener for its frames.
const CONTROL_CHANNEL_REF: WorkbenchChannelRef = {
  channel: WorkbenchChannel.Control,
  channelId: null,
};

// `useDefaultLayout` reads `localStorage` eagerly, which does not exist while
// the shell is server-rendered; this defers every access to the browser.
const WORKBENCH_LAYOUT_STORAGE: LayoutStorage = {
  getItem: (key) =>
    typeof window === "undefined" ? null : window.localStorage.getItem(key),
  setItem: (key, value) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, value);
  },
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StatusScreen({
  icon,
  title,
  description,
  onRetry,
  isRetrying,
}: StatusScreenProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8">
      {icon}
      <span className="text-sm font-medium">{title}</span>
      <span className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
        {description}
      </span>
      {onRetry === null ? null : (
        <PrimaryCtaButton
          type="button"
          size="sm"
          className="cursor-pointer"
          disabled={isRetrying}
          onClick={onRetry}
        >
          {isRetrying ? "Starting…" : "Try again"}
        </PrimaryCtaButton>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Opening is idempotent, so a reload, a second tab, and a retry all land on the
// same sandbox: the shell asks for one and reports whatever it gets back.
/** The three panes, and the screens shown while the sandbox is not yet ready. */
export function WorkbenchShell({
  assessmentId,
  repository,
  initialCredential,
  initialAgentSessions,
  initialTranscript,
}: WorkbenchShellProps) {
  const connection = useWorkbenchStore((state) => state.connection);
  const bootstrap = useWorkbenchStore((state) => state.bootstrap);
  const setSandbox = useWorkbenchStore((state) => state.setSandbox);
  const paneLayout = useWorkbenchStore((state) => state.paneLayout);
  const worktrees = useWorkbenchStore((state) => state.worktrees);
  const setPaneOpen = useWorkbenchStore((state) => state.setPaneOpen);
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const agentDispatch = useAgentSessionsStore((state) => state.dispatch);

  // A primitive, not the session: the tab strip and this hook must not re-render
  // the whole shell every time a token lands in the transcript.
  const activeAgentSessionId = useWorkbenchStore((state) => {
    const worktreeId = state.worktrees.activeWorktreeId;
    if (worktreeId === null) return null;

    const activeTabId = state.tabs.activeTabIdByWorktreeId[worktreeId] ?? null;
    const activeTab = state.tabs.tabsByWorktreeId[worktreeId]?.find(
      (tab) => tab.id === activeTabId,
    );

    return activeTab?.kind === WorkbenchTabKind.AgentSession
      ? activeTab.agentSessionId
      : null;
  });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [credential, setCredential] = useState<AgentCredentialView | null>(
    initialCredential,
  );

  const socket = useWorkbenchSocket({
    assessmentId,
    daemonUrl: connection.daemonUrl,
    accessToken,
  });

  const loadEarlierMessages = useAgentSessions({
    socket,
    activeAgentSessionId,
  });

  // Worktree mutations resolve on the control channel, which the shell already
  // owns the one listener for, so their frame handler lives here beside it.
  const worktreeCommands = useWorktreeCommands({ assessmentId, socket });

  // Owns the fs channel for the worktree on screen: file reads and writes, the
  // diff summary, and the reloads a files_changed frame drives. Its error frames
  // ride the control channel, so the shell forwards them beside worktreeCommands.
  const fs = useWorkbenchFs({
    socket,
    activeWorktreeId: worktrees.activeWorktreeId,
  });

  // The external system is the server payload this page was rendered from: the
  // stores are module singletons, so they learn about it exactly once.
  useEffect(() => {
    agentDispatch({
      kind: AgentSessionDispatchKind.SessionsHydrated,
      sessions: initialAgentSessions,
    });
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Hydrated,
        sessions: initialAgentSessions,
      },
    });

    if (initialTranscript === null) return;

    agentDispatch({
      kind: AgentSessionDispatchKind.HistoryLoaded,
      agentSessionId: initialTranscript.agentSessionId,
      page: initialTranscript.page,
    });
  }, [agentDispatch, dispatch, initialAgentSessions, initialTranscript]);

  // The external system is the control channel: the daemon announces a completed
  // connect (or an invalidated token) here, and the panel follows without a reload.
  // Claiming the driver seat on the control channel: this tab is the one allowed
  // to mutate worktrees, and the daemon rejects a materialize or remove from any
  // socket that has not claimed it.
  const handleWorktreeControlFrame = worktreeCommands.handleControlFrame;
  const handleFsControlFrame = fs.handleControlFrame;
  useEffect(() => {
    return socket.subscribeChannel({
      channelRef: CONTROL_CHANNEL_REF,
      claimDriver: true,
      onFrame: (frame) => {
        handleWorktreeControlFrame(frame);
        handleFsControlFrame(frame);

        if (
          frame.channel !== WorkbenchChannel.Control ||
          frame.kind !== ControlServerFrameKind.AgentCredentialChanged
        ) {
          return;
        }

        const { status, tokenHint } = frame.payload;
        const now = new Date();
        const isActive = status === AgentCredentialStatus.Active;
        setCredential((previous) => ({
          provider: AgentProviderKind.ClaudeCode,
          status,
          tokenHint,
          connectedAt: isActive ? now : (previous?.connectedAt ?? now),
          lastVerifiedAt: isActive ? now : (previous?.lastVerifiedAt ?? null),
        }));
      },
    });
  }, [socket, handleWorktreeControlFrame, handleFsControlFrame]);

  // One live xterm per worktree, held here because this component is mounted for
  // the whole session while the pane it renders into is not.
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

  // Each combination of open panes remembers its own drag positions, so
  // reopening the terminal restores the split it had last time.
  const isRightColumnOpen =
    paneLayout.isDiffPanelOpen || paneLayout.isTerminalOpen;
  const outerPanelIds = useMemo(
    () => [
      ...(paneLayout.isWorktreeRailOpen ? [WorkbenchPane.WorktreeRail] : []),
      CENTER_PANEL_ID,
      ...(isRightColumnOpen ? [RIGHT_PANEL_ID] : []),
    ],
    [paneLayout.isWorktreeRailOpen, isRightColumnOpen],
  );
  const rightPanelIds = useMemo(
    () => [
      ...(paneLayout.isDiffPanelOpen ? [WorkbenchPane.DiffPanel] : []),
      ...(paneLayout.isTerminalOpen ? [WorkbenchPane.Terminal] : []),
    ],
    [paneLayout.isDiffPanelOpen, paneLayout.isTerminalOpen],
  );

  const outerLayout = useDefaultLayout({
    id: "workbench-panes",
    panelIds: outerPanelIds,
    storage: WORKBENCH_LAYOUT_STORAGE,
  });
  const rightLayout = useDefaultLayout({
    id: "workbench-right-panes",
    panelIds: rightPanelIds,
    storage: WORKBENCH_LAYOUT_STORAGE,
  });

  const openSandbox = useCallback(async () => {
    setIsOpening(true);
    setErrorMessage(null);

    const result = await openAssessmentWorkbench({ assessmentId });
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
  }, [assessmentId, setSandbox]);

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

  if (errorMessage !== null) {
    return (
      <StatusScreen
        icon={<Warning aria-hidden className="text-destructive size-6" />}
        title="The workbench could not start"
        description={errorMessage}
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  if (
    connection.sandboxStatus === null ||
    connection.sandboxStatus === WorkbenchSandboxStatus.Creating
  ) {
    return (
      <StatusScreen
        icon={
          <CircleNotch
            aria-hidden
            className="text-muted-foreground size-6 animate-spin"
          />
        }
        title="Starting your workbench"
        description="Your sandbox is coming up. This takes a few seconds the first time."
        onRetry={null}
        isRetrying={isOpening}
      />
    );
  }

  if (connection.sandboxStatus === WorkbenchSandboxStatus.Paused) {
    return (
      <StatusScreen
        icon={
          <PauseCircle aria-hidden className="text-muted-foreground size-6" />
        }
        title="Your workbench is paused"
        description="It was paused while you were away. Everything you had open is still there."
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  if (connection.sandboxStatus !== WorkbenchSandboxStatus.Running) {
    return (
      <StatusScreen
        icon={
          <ArrowsClockwise aria-hidden className="text-muted-foreground size-6" />
        }
        title="This workbench has closed"
        description="Its sandbox was shut down. Starting again gives you a fresh one."
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  return (
    <>
      {activeWorktree !== undefined ? (
        <QuickOpenDialog worktreeId={activeWorktree.id} fs={fs} />
      ) : null}

      <ResizablePanelGroup
        orientation="horizontal"
        defaultLayout={outerLayout.defaultLayout}
        onLayoutChanged={outerLayout.onLayoutChanged}
      >
      {paneLayout.isWorktreeRailOpen ? (
        <>
          <ResizablePanel
            id={WorkbenchPane.WorktreeRail}
            defaultSize="18"
            minSize="12"
          >
            <WorktreeRail
              assessmentId={assessmentId}
              socket={socket}
              repository={repository}
              commands={worktreeCommands}
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
        </>
      ) : null}

      <ResizablePanel
        id={CENTER_PANEL_ID}
        minSize="30"
        data-telemetry-surface={TelemetrySurface.Agent}
      >
        {bootstrap.stage !== WorkbenchBootstrapStage.Ready ? (
          <WorkbenchBootstrapProgress
            bootstrap={bootstrap}
            onRetry={() => void openSandbox()}
            isRetrying={isOpening}
          />
        ) : credential?.status === AgentCredentialStatus.Active &&
          activeWorktree !== undefined ? (
          <WorkbenchTabStrip
            assessmentId={assessmentId}
            worktreeId={activeWorktree.id}
            socket={socket}
            fs={fs}
            onLoadEarlier={loadEarlierMessages}
          />
        ) : (
          // Without a live credential there is nothing for a session to run
          // on, so connecting one is the whole pane rather than a banner.
          <ClaudeConnectPanel
            credential={credential}
            socket={socket}
            onDisconnected={() => setCredential(null)}
          />
        )}
      </ResizablePanel>

      {isRightColumnOpen ? (
        <>
          <ResizableHandle withHandle />
          <ResizablePanel id={RIGHT_PANEL_ID} defaultSize="30" minSize="18">
            <ResizablePanelGroup
              orientation="vertical"
              defaultLayout={rightLayout.defaultLayout}
              onLayoutChanged={rightLayout.onLayoutChanged}
            >
              {paneLayout.isDiffPanelOpen ? (
                <ResizablePanel
                  id={WorkbenchPane.DiffPanel}
                  minSize="18"
                  data-telemetry-surface={TelemetrySurface.DiffPanel}
                >
                  {bootstrap.stage === WorkbenchBootstrapStage.Ready &&
                  activeWorktree !== undefined ? (
                    <DiffPanel
                      worktreeId={activeWorktree.id}
                      worktreeName={activeWorktree.name}
                      fs={fs}
                    />
                  ) : null}
                </ResizablePanel>
              ) : null}

              {paneLayout.isDiffPanelOpen && paneLayout.isTerminalOpen ? (
                <ResizableHandle withHandle />
              ) : null}

              {paneLayout.isTerminalOpen ? (
                <ResizablePanel
                  id={WorkbenchPane.Terminal}
                  defaultSize="35"
                  minSize="15"
                  data-telemetry-surface={TelemetrySurface.Terminal}
                >
                  {bootstrap.stage === WorkbenchBootstrapStage.Ready &&
                  activeWorktree !== undefined ? (
                    <TerminalDrawer
                      status={WorkbenchTerminalDrawerStatus.Ready}
                      worktreeId={activeWorktree.id}
                      worktreeName={activeWorktree.name}
                      sessionsRef={terminalSessionsRef}
                      socket={socket}
                      isReconnecting={
                        connection.socketStatus !==
                        WorkbenchConnectionStatus.Connected
                      }
                    />
                  ) : (
                    <TerminalDrawer
                      status={WorkbenchTerminalDrawerStatus.Preparing}
                    />
                  )}
                </ResizablePanel>
              ) : null}
            </ResizablePanelGroup>
          </ResizablePanel>
        </>
      ) : null}
      </ResizablePanelGroup>
    </>
  );
}
