"use client";

import { CircleNotch, Plus, X } from "@phosphor-icons/react";
import { useMemo } from "react";
import { toast } from "sonner";
import { CodeFileEditor } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/code-file-editor";
import { DiffFileView } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-file-view";
import { DiffTabTrigger } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/diff-tab-trigger";
import { FileTabTrigger } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/file-tab-trigger";
import {
  closeAssessmentAgentSession,
  createAssessmentAgentSession,
} from "@/app/dashboard/actions";
import { useTelemetry } from "@/hooks/use-telemetry";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import {
  WORKBENCH_DEFAULT_SESSION_TITLE,
  WORKBENCH_PROTOCOL_VERSION,
} from "@/lib/constants/workbench";
import {
  AgentClientFrameKind,
  AgentSessionDispatchKind,
  AgentSessionStatus,
  AssessmentSessionEventKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import { toAgentSessionTabId } from "@/lib/helpers/workbench/to-agent-session-tab-id";
import {
  isPendingAgentSessionId,
  toPendingAgentSessionId,
} from "@/lib/helpers/workbench/to-agent-session-id";
import type {
  WorkbenchFsHandle,
  WorkbenchSocketHandle,
  WorkbenchTab,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shadcn-components/tabs";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { AgentChat } from "./agent-chat";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchTabStripProps = {
  assessmentId: string;
  worktreeId: string;
  socket: WorkbenchSocketHandle;
  /** Owns the fs channel; handed to each file tab's editor for its reads and writes. */
  fs: WorkbenchFsHandle;
  /** Pages one screen further back for a session; owned by the shell's hook. */
  onLoadEarlier: (agentSessionId: string) => void;
};

type AgentSessionTab = Extract<
  WorkbenchTab,
  { kind: WorkbenchTabKind.AgentSession }
>;

type AgentSessionTabTriggerProps = {
  tab: AgentSessionTab;
  onClose: (tab: AgentSessionTab) => void;
};

type EmptyTabStripProps = {
  onCreate: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Three primitive selectors rather than one session object: a running turn
// rewrites that object on every token, and none of those tokens is a title.
function AgentSessionTabTrigger({ tab, onClose }: AgentSessionTabTriggerProps) {
  const title = useAgentSessionsStore(
    (state) =>
      state.sessions[tab.agentSessionId]?.title ??
      WORKBENCH_DEFAULT_SESSION_TITLE,
  );
  const isRunning = useAgentSessionsStore(
    (state) =>
      state.sessions[tab.agentSessionId]?.status === AgentSessionStatus.Running,
  );
  const hasUnseenActivity = useAgentSessionsStore(
    (state) => state.sessions[tab.agentSessionId]?.hasUnseenActivity === true,
  );

  return (
    <div className="flex items-center">
      <TabsTrigger value={tab.id} className="max-w-48 cursor-pointer gap-2">
        {isRunning ? (
          <CircleNotch
            aria-hidden
            className="size-3 shrink-0 motion-safe:animate-spin"
          />
        ) : null}
        <span className="truncate">{title}</span>
        {hasUnseenActivity && !isRunning ? (
          <span
            aria-label="Finished while you were away"
            className="bg-primary size-1.5 shrink-0 rounded-full"
          />
        ) : null}
      </TabsTrigger>

      {/* Outside the trigger, never inside it: a button nested in a button is
          invalid, and screen readers stop reporting the tab at all. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Close ${title}`}
        className="size-6 cursor-pointer"
        onClick={() => onClose(tab)}
      >
        <X aria-hidden className="size-3" />
      </Button>
    </div>
  );
}

function EmptyTabStrip({ onCreate }: EmptyTabStripProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8">
      <p className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
        Claude works on this worktree beside you. Start a session to ask it for
        something.
      </p>
      <PrimaryCtaButton type="button" size="sm" className="cursor-pointer" onClick={onCreate}>
        <Plus aria-hidden className="size-4" />
        New session
      </PrimaryCtaButton>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Both stores move together here, and deliberately in this order: the tab is on
// screen before the create action answers, so the strip never blinks.
/** The active worktree's agent sessions, as a tab strip over one open chat. */
export function WorkbenchTabStrip({
  assessmentId,
  worktreeId,
  socket,
  fs,
  onLoadEarlier,
}: WorkbenchTabStripProps) {
  const track = useTelemetry();
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const agentDispatch = useAgentSessionsStore((state) => state.dispatch);
  const tabs = useWorkbenchStore((state) => state.tabs.tabsByWorktreeId[worktreeId]);
  const baselineSha = useWorkbenchStore(
    (state) => state.diff.byWorktreeId[worktreeId]?.baselineSha ?? null,
  );
  const activeTabId = useWorkbenchStore(
    (state) => state.tabs.activeTabIdByWorktreeId[worktreeId] ?? null,
  );

  const allTabs = useMemo(() => tabs ?? [], [tabs]);

  async function handleCreate(): Promise<void> {
    const pendingSessionId = toPendingAgentSessionId(
      useAgentSessionsStore.getState().nextPendingSessionIndex,
    );

    agentDispatch({
      kind: AgentSessionDispatchKind.SessionCreated,
      worktreeId,
    });
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Opened,
        worktreeId,
        agentSessionId: pendingSessionId,
      },
    });

    // A dropped connection rejects instead of returning a failed result; null
    // sends it down the same discard path.
    const result = await createAssessmentAgentSession({
      assessmentId,
      worktreeId,
    }).catch(() => null);

    if (result === null || !result.ok) {
      // Offered back rather than kept: the tab it was typed into is about to
      // stop existing, and the words are the candidate's.
      const draftText =
        useAgentSessionsStore.getState().sessions[pendingSessionId]?.draft.text ??
        "";

      agentDispatch({
        kind: AgentSessionDispatchKind.SessionDiscarded,
        agentSessionId: pendingSessionId,
      });
      dispatch({
        kind: WorkbenchDispatchKind.Tabs,
        action: {
          kind: WorkbenchTabsDispatchKind.Closed,
          worktreeId,
          tabId: toAgentSessionTabId(pendingSessionId),
        },
      });

      toast.error("Claude could not start a new session", {
        description:
          result === null ? ACTION_FALLBACK_ERROR_MESSAGE : result.error.message,
        action:
          draftText === ""
            ? undefined
            : {
                label: "Copy your message",
                onClick: () => void navigator.clipboard.writeText(draftText),
              },
      });
      return;
    }

    agentDispatch({
      kind: AgentSessionDispatchKind.SessionRekeyed,
      pendingSessionId,
      session: result.data,
    });
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Rekeyed,
        worktreeId,
        pendingSessionId,
        agentSessionId: result.data.id,
      },
    });
    socket.attachChannel({
      channelRef: {
        channel: WorkbenchChannel.Agent,
        channelId: result.data.id,
      },
      claimDriver: true,
    });
  }

  async function handleClose(tab: AgentSessionTab): Promise<void> {
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId,
        tabId: tab.id,
      },
    });

    // A session the server was never told about has nothing to close.
    if (isPendingAgentSessionId(tab.agentSessionId)) {
      agentDispatch({
        kind: AgentSessionDispatchKind.SessionDiscarded,
        agentSessionId: tab.agentSessionId,
      });
      return;
    }

    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: tab.agentSessionId,
      requestId: crypto.randomUUID(),
      kind: AgentClientFrameKind.Close,
      payload: {},
    });

    // A dropped connection rejects instead of returning a failed result; null
    // sends it down the same re-open path.
    const result = await closeAssessmentAgentSession({
      agentSessionId: tab.agentSessionId,
    }).catch(() => null);

    if (result === null || !result.ok) {
      dispatch({
        kind: WorkbenchDispatchKind.Tabs,
        action: {
          kind: WorkbenchTabsDispatchKind.Opened,
          worktreeId,
          agentSessionId: tab.agentSessionId,
        },
      });
      toast.error("That session could not be closed", {
        description:
          result === null ? ACTION_FALLBACK_ERROR_MESSAGE : result.error.message,
      });
      return;
    }

    agentDispatch({
      kind: AgentSessionDispatchKind.SessionDiscarded,
      agentSessionId: tab.agentSessionId,
    });
  }

  // The one place `tab_switched` is emitted: Radix calls this for a click and
  // for a keyboard activation, and for nothing the code did on its own.
  function handleValueChange(tabId: string): void {
    dispatch({
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Activated,
        worktreeId,
        tabId,
      },
    });

    const tab = allTabs.find((candidate) => candidate.id === tabId);
    track({
      kind: AssessmentSessionEventKind.TabSwitched,
      worktreeId,
      agentSessionId:
        tab?.kind === WorkbenchTabKind.AgentSession ? tab.agentSessionId : null,
      payload: {
        tabKind: tab?.kind ?? WorkbenchTabKind.AgentSession,
      },
    });
  }

  if (allTabs.length === 0) {
    return <EmptyTabStrip onCreate={() => void handleCreate()} />;
  }

  return (
    <Tabs
      value={activeTabId ?? allTabs[0]?.id}
      onValueChange={handleValueChange}
      className="flex h-full min-h-0 flex-col gap-0"
    >
      <div className="border-border flex shrink-0 items-center gap-1 border-b px-2 py-1">
        <TabsList variant="line" className="h-8 overflow-x-auto">
          {allTabs.map((tab) => {
            switch (tab.kind) {
              case WorkbenchTabKind.AgentSession:
                return (
                  <AgentSessionTabTrigger
                    key={tab.id}
                    tab={tab}
                    onClose={(closing) => void handleClose(closing)}
                  />
                );
              case WorkbenchTabKind.File:
                return (
                  <FileTabTrigger key={tab.id} tab={tab} worktreeId={worktreeId} />
                );
              case WorkbenchTabKind.Diff:
                return (
                  <DiffTabTrigger key={tab.id} tab={tab} worktreeId={worktreeId} />
                );
            }
          })}
        </TabsList>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="New session"
          className="size-7 cursor-pointer"
          onClick={() => void handleCreate()}
        >
          <Plus aria-hidden className="size-4" />
        </Button>
      </div>

      {allTabs.map((tab) => (
        <TabsContent
          key={tab.id}
          value={tab.id}
          className="flex min-h-0 flex-1 flex-col"
        >
          {tab.kind === WorkbenchTabKind.AgentSession ? (
            <AgentChat
              agentSessionId={tab.agentSessionId}
              socket={socket}
              onLoadEarlier={onLoadEarlier}
            />
          ) : tab.kind === WorkbenchTabKind.Diff ? (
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
