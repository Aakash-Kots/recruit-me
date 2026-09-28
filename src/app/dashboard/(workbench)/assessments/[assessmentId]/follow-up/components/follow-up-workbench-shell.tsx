"use client";

import {
  ArrowsClockwise,
  CircleNotch,
  PauseCircle,
  Warning,
} from "@phosphor-icons/react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useDefaultLayout } from "react-resizable-panels";
import { QuickOpenDialog } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/quick-open-dialog";
import { TerminalDrawer } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/terminal-drawer";
import { WorkbenchBootstrapProgress } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/workbench-bootstrap-progress";
import { WorkbenchStatusScreen } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/workbench-status-screen";
import { WorkbenchTelemetryContext } from "@/hooks/use-telemetry";
import { WORKBENCH_LAYOUT_STORAGE } from "@/lib/constants/workbench";
import { FollowUpSidebarView } from "@/lib/enums/assessment-follow-ups";
import {
  SandboxPurpose,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchPane,
  WorkbenchSandboxStatus,
  WorkbenchTerminalDrawerStatus,
} from "@/lib/enums/workbench";
import type {
  TrackWorkbenchEvent,
  WorkbenchChannelRef,
  WorkbenchSandboxHandle,
} from "@/lib/types/workbench";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/shadcn-components/resizable";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { FollowUpActivityBar } from "./follow-up-activity-bar";
import { FollowUpChangesView } from "./follow-up-changes-view";
import { FollowUpExplorer } from "./follow-up-explorer";
import { FollowUpTabStrip } from "./follow-up-tab-strip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpWorkbenchShellProps = {
  /** Opened by the session, whose pre-flight also waits on it. */
  sandbox: WorkbenchSandboxHandle;
  /** The questions sidebar, owned by the session so it can drive the recorder. */
  questionPanel: ReactNode;
};

type FollowUpSidebarProps = {
  view: FollowUpSidebarView;
  sandbox: WorkbenchSandboxHandle;
};

type FollowUpMainPaneProps = {
  sandbox: WorkbenchSandboxHandle;
};

type FollowUpEditorAreaProps = {
  worktreeId: string;
  worktreeName: string;
  sandbox: WorkbenchSandboxHandle;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SIDEBAR_PANEL_ID = "follow-up-sidebar";
const MAIN_PANEL_ID = "follow-up-main";
const QUESTIONS_PANEL_ID = "follow-up-questions";
const EDITOR_PANEL_ID = "follow-up-editor";

const CONTROL_CHANNEL_REF: WorkbenchChannelRef = {
  channel: WorkbenchChannel.Control,
  channelId: null,
};

// The server drops follow-up session events, and the recording is the record,
// so the panes that track get a sink instead of a queue.
const DISCARD_TELEMETRY: TrackWorkbenchEvent = () => undefined;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function FollowUpSidebar({ view, sandbox }: FollowUpSidebarProps) {
  const bootstrapStage = useWorkbenchStore((state) => state.bootstrap.stage);
  const worktree = sandbox.activeWorktree;

  if (bootstrapStage !== WorkbenchBootstrapStage.Ready || worktree === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <CircleNotch
          aria-label="Preparing files"
          className="text-muted-foreground size-5 motion-safe:animate-spin"
        />
      </div>
    );
  }

  return view === FollowUpSidebarView.Explorer ? (
    <FollowUpExplorer worktreeId={worktree.id} fs={sandbox.fs} />
  ) : (
    <FollowUpChangesView worktreeId={worktree.id} fs={sandbox.fs} />
  );
}

function FollowUpEditorArea({ worktreeId, worktreeName, sandbox }: FollowUpEditorAreaProps) {
  const isTerminalOpen = useWorkbenchStore((state) => state.paneLayout.isTerminalOpen);
  const socketStatus = useWorkbenchStore((state) => state.connection.socketStatus);

  const panelIds = useMemo(
    () => [EDITOR_PANEL_ID, ...(isTerminalOpen ? [WorkbenchPane.Terminal] : [])],
    [isTerminalOpen],
  );
  const layout = useDefaultLayout({
    id: "follow-up-main-panes",
    panelIds,
    storage: WORKBENCH_LAYOUT_STORAGE,
  });

  return (
    <>
      <QuickOpenDialog worktreeId={worktreeId} fs={sandbox.fs} />
      <ResizablePanelGroup
        orientation="vertical"
        defaultLayout={layout.defaultLayout}
        onLayoutChanged={layout.onLayoutChanged}
      >
        <ResizablePanel id={EDITOR_PANEL_ID} minSize="25">
          <FollowUpTabStrip worktreeId={worktreeId} fs={sandbox.fs} />
        </ResizablePanel>

        {isTerminalOpen ? (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel id={WorkbenchPane.Terminal} defaultSize="35" minSize="15">
              <TerminalDrawer
                status={WorkbenchTerminalDrawerStatus.Ready}
                worktreeId={worktreeId}
                worktreeName={worktreeName}
                sessionsRef={sandbox.terminalSessionsRef}
                socket={sandbox.socket}
                isReconnecting={socketStatus !== WorkbenchConnectionStatus.Connected}
              />
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
    </>
  );
}

// Only this pane waits on the sandbox: the questions and the camera stay up the
// whole time, so a slow boot never hides what the candidate is being asked.
function FollowUpMainPane({ sandbox }: FollowUpMainPaneProps) {
  const sandboxStatus = useWorkbenchStore((state) => state.connection.sandboxStatus);
  const bootstrap = useWorkbenchStore((state) => state.bootstrap);
  const { errorMessage, isOpening, openSandbox, activeWorktree } = sandbox;

  if (errorMessage !== null) {
    return (
      <WorkbenchStatusScreen
        icon={<Warning aria-hidden className="text-destructive size-6" />}
        title="Your workspace could not start"
        description={errorMessage}
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  if (sandboxStatus === null || sandboxStatus === WorkbenchSandboxStatus.Creating) {
    return (
      <WorkbenchStatusScreen
        icon={<CircleNotch aria-hidden className="text-muted-foreground size-6 animate-spin" />}
        title="Starting your workspace"
        description="A sandbox with your submitted code is coming up."
        onRetry={null}
        isRetrying={isOpening}
      />
    );
  }

  if (sandboxStatus === WorkbenchSandboxStatus.Paused) {
    return (
      <WorkbenchStatusScreen
        icon={<PauseCircle aria-hidden className="text-muted-foreground size-6" />}
        title="Your workspace is paused"
        description="It was paused while you were away. Your changes are still there."
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  if (sandboxStatus !== WorkbenchSandboxStatus.Running) {
    return (
      <WorkbenchStatusScreen
        icon={<ArrowsClockwise aria-hidden className="text-muted-foreground size-6" />}
        title="This workspace has closed"
        description="Its sandbox was shut down. Starting again checks out your submission afresh."
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  if (bootstrap.stage !== WorkbenchBootstrapStage.Ready || activeWorktree === undefined) {
    return (
      <WorkbenchBootstrapProgress
        bootstrap={bootstrap}
        purpose={SandboxPurpose.FollowUp}
        onRetry={() => void openSandbox()}
        isRetrying={isOpening}
      />
    );
  }

  return (
    <FollowUpEditorArea
      worktreeId={activeWorktree.id}
      worktreeName={activeWorktree.name}
      sandbox={sandbox}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The follow-up's panes: activity bar and sidebar, editor over terminal, and the questions. */
export function FollowUpWorkbenchShell({
  sandbox,
  questionPanel,
}: FollowUpWorkbenchShellProps) {
  const changeCount = useWorkbenchStore((state) => {
    const worktreeId = state.worktrees.activeWorktreeId;
    return worktreeId === null ? 0 : (state.diff.byWorktreeId[worktreeId]?.files.length ?? 0);
  });
  const [sidebarView, setSidebarView] = useState<FollowUpSidebarView | null>(
    FollowUpSidebarView.Explorer,
  );

  // The external system is the control channel. Claiming the driver seat lets
  // this tab write files, which the daemon refuses from a socket that has not.
  const { socket } = sandbox;
  const handleFsControlFrame = sandbox.fs.handleControlFrame;
  useEffect(() => {
    return socket.subscribeChannel({
      channelRef: CONTROL_CHANNEL_REF,
      claimDriver: true,
      onFrame: handleFsControlFrame,
    });
  }, [socket, handleFsControlFrame]);

  const panelIds = useMemo(
    () => [
      ...(sidebarView === null ? [] : [SIDEBAR_PANEL_ID]),
      MAIN_PANEL_ID,
      QUESTIONS_PANEL_ID,
    ],
    [sidebarView],
  );
  const layout = useDefaultLayout({
    id: "follow-up-panes",
    panelIds,
    storage: WORKBENCH_LAYOUT_STORAGE,
  });

  return (
    <WorkbenchTelemetryContext value={DISCARD_TELEMETRY}>
      <div className="flex min-h-0 flex-1">
        <FollowUpActivityBar
          activeView={sidebarView}
          changeCount={changeCount}
          onSelect={(view) => setSidebarView((current) => (current === view ? null : view))}
        />

        <ResizablePanelGroup
          orientation="horizontal"
          defaultLayout={layout.defaultLayout}
          onLayoutChanged={layout.onLayoutChanged}
        >
          {sidebarView === null ? null : (
            <>
              <ResizablePanel id={SIDEBAR_PANEL_ID} defaultSize="18" minSize="12">
                <FollowUpSidebar view={sidebarView} sandbox={sandbox} />
              </ResizablePanel>
              <ResizableHandle withHandle />
            </>
          )}

          <ResizablePanel id={MAIN_PANEL_ID} minSize="30">
            <FollowUpMainPane sandbox={sandbox} />
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel id={QUESTIONS_PANEL_ID} defaultSize="24" minSize="18">
            {questionPanel}
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </WorkbenchTelemetryContext>
  );
}
