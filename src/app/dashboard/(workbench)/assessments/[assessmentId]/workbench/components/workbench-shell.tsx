"use client";

import {
  ArrowsClockwise,
  CircleNotch,
  PauseCircle,
  Warning,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useDefaultLayout } from "react-resizable-panels";
import { QuickOpenDialog } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/quick-open-dialog";
import { TerminalDrawer } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/terminal-drawer";
import { WorkbenchBootstrapProgress } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/workbench-bootstrap-progress";
import { WorkbenchStatusScreen } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/workbench-status-screen";
import { useAgentSessions } from "@/hooks/use-agent-sessions";
import { useWorkbenchSandbox } from "@/hooks/use-workbench-sandbox";
import { useWorktreeCommands } from "@/hooks/use-worktree-commands";
import { WORKBENCH_LAYOUT_STORAGE } from "@/lib/constants/workbench";
import {
  AgentCredentialStatus,
  AgentProviderKind,
  AgentSessionDispatchKind,
  ControlServerFrameKind,
  SandboxPurpose,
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
} from "@/lib/types/workbench";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/shadcn-components/resizable";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { ClaudeConnectPanel } from "./claude-connect-panel";
import { DiffPanel } from "./diff-panel";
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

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
  const paneLayout = useWorkbenchStore((state) => state.paneLayout);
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

  const [credential, setCredential] = useState<AgentCredentialView | null>(
    initialCredential,
  );

  const {
    socket,
    fs,
    activeWorktree,
    terminalSessionsRef,
    errorMessage,
    isOpening,
    openSandbox,
  } = useWorkbenchSandbox({ assessmentId, purpose: SandboxPurpose.Work });

  const loadEarlierMessages = useAgentSessions({
    socket,
    activeAgentSessionId,
  });

  // Worktree mutations resolve on the control channel, which the shell already
  // owns the one listener for, so their frame handler lives here beside it.
  const worktreeCommands = useWorktreeCommands({ assessmentId, socket });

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

  if (errorMessage !== null) {
    return (
      <WorkbenchStatusScreen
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
      <WorkbenchStatusScreen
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
      <WorkbenchStatusScreen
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
      <WorkbenchStatusScreen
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
            purpose={SandboxPurpose.Work}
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
