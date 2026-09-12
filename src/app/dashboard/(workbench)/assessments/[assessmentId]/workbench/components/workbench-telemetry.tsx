"use client";

import { type ReactNode, useCallback, useEffect, useRef } from "react";
import {
  WORKBENCH_HEARTBEAT_INTERVAL_MS,
  WORKBENCH_IDLE_CHECK_INTERVAL_MS,
  WORKBENCH_TELEMETRY_BEACON_MAX_BYTES,
  WORKBENCH_TELEMETRY_FLUSH_EVENT_COUNT,
  WORKBENCH_TELEMETRY_FLUSH_INTERVAL_MS,
  WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  WORKBENCH_TELEMETRY_QUEUE_MAX_EVENTS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  IdleMachineInputKind,
  IdleTransitionKind,
  WorkbenchPane,
} from "@/lib/enums/workbench";
import { computeIdleTransitions } from "@/lib/helpers/workbench/compute-idle-transitions";
import { createBrowserTelemetryTransport } from "@/lib/helpers/workbench/create-browser-telemetry-transport";
import { createTelemetryQueue } from "@/lib/helpers/workbench/create-telemetry-queue";
import { toTelemetrySurface } from "@/lib/helpers/workbench/to-telemetry-surface";
import { WorkbenchTelemetryContext } from "@/hooks/use-telemetry";
import type {
  IdleMachineInput,
  IdleMachineState,
  TelemetryQueue,
  TelemetryQueueConfig,
  TrackWorkbenchEvent,
} from "@/lib/types/workbench";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchTelemetryProviderProps = {
  assessmentId: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The byte budget is what lets a hidden or closing page still send: keepalive
// requests and beacons share a small in-flight allowance per page.
const BROWSER_TELEMETRY_QUEUE_CONFIG: TelemetryQueueConfig = {
  flushEventCount: WORKBENCH_TELEMETRY_FLUSH_EVENT_COUNT,
  flushIntervalMs: WORKBENCH_TELEMETRY_FLUSH_INTERVAL_MS,
  maxEvents: WORKBENCH_TELEMETRY_QUEUE_MAX_EVENTS,
  maxBatchEvents: WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  beaconMaxBytes: WORKBENCH_TELEMETRY_BEACON_MAX_BYTES,
};

// Only the fact that input happened is read: never a key, a code, or a target.
const IDLE_INPUT_EVENT_TYPES = [
  "pointermove",
  "pointerdown",
  "keydown",
  "wheel",
] as const;

const TELEMETRY_SURFACE_ATTRIBUTE = "data-telemetry-surface";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Presence is read off the DOM and the store so no pane has to know telemetry
// exists; `track` is published for the few events only a pane can recognise.
/** Records the candidate's presence in the workbench and hands panes the queue's `track`. */
export function WorkbenchTelemetryProvider({
  assessmentId,
  children,
}: WorkbenchTelemetryProviderProps) {
  // Behind a ref so `track` is one identity for the life of the provider: a new
  // callback on every reconnect would re-run every effect that tracks an event.
  const queueRef = useRef<TelemetryQueue | null>(null);

  const track = useCallback<TrackWorkbenchEvent>((draft, occurredAt) => {
    queueRef.current?.track(draft, occurredAt);
  }, []);

  // The external systems are the queue's timers, the window's listeners and the
  // store subscription, all of which live exactly as long as this mount.
  useEffect(() => {
    const queue = createTelemetryQueue({
      config: BROWSER_TELEMETRY_QUEUE_CONFIG,
      transport: createBrowserTelemetryTransport(assessmentId),
      onDropped: (droppedCount) => {
        console.warn(`[telemetry] dropped ${droppedCount} events`);
      },
    });

    queueRef.current = queue;

    let idleState: IdleMachineState = {
      lastInputAt: Date.now(),
      idleSince: null,
    };

    // Each transition is tracked at the moment it describes, which for a late
    // tick is well before now.
    const feedIdleMachine = (input: IdleMachineInput): void => {
      const step = computeIdleTransitions(idleState, input);
      idleState = step.state;
      if (step.transition === null) return;

      const worktreeId = useWorkbenchStore.getState().worktrees.activeWorktreeId;
      switch (step.transition.kind) {
        case IdleTransitionKind.Started:
          queue.track(
            {
              kind: AssessmentSessionEventKind.IdleStarted,
              worktreeId,
              agentSessionId: null,
              payload: { thresholdMs: step.transition.thresholdMs },
            },
            new Date(step.transition.at),
          );
          return;

        case IdleTransitionKind.Ended:
          queue.track(
            {
              kind: AssessmentSessionEventKind.IdleEnded,
              worktreeId,
              agentSessionId: null,
              payload: { idleMs: step.transition.idleMs },
            },
            new Date(step.transition.at),
          );
          return;
      }
    };

    const handleInput = (): void =>
      feedIdleMachine({ kind: IdleMachineInputKind.Input, at: Date.now() });

    // Hidden is when mobile browsers stop running the page, so what is queued
    // leaves now, on a request that outlives it.
    const handleVisibilityChange = (): void => {
      const visible = document.visibilityState === "visible";
      queue.track({
        kind: AssessmentSessionEventKind.VisibilityChanged,
        worktreeId: useWorkbenchStore.getState().worktrees.activeWorktreeId,
        agentSessionId: null,
        payload: { visible },
      });

      if (visible) {
        feedIdleMachine({ kind: IdleMachineInputKind.BecameVisible, at: Date.now() });
      } else {
        queue.flushKeepalive();
      }
    };

    const handlePageHide = (): void => queue.unload();

    queue.track({
      kind: AssessmentSessionEventKind.WorkbenchOpened,
      worktreeId: useWorkbenchStore.getState().worktrees.activeWorktreeId,
      agentSessionId: null,
      payload: {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      },
    });

    // Paused while hidden: a hidden tab's timers are throttled into sparse,
    // misleading rows, and `visibility_changed` already bounds that time exactly.
    const heartbeatTimer = setInterval(() => {
      const visible = document.visibilityState === "visible";
      if (!visible) return;

      queue.track({
        kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
        worktreeId: useWorkbenchStore.getState().worktrees.activeWorktreeId,
        agentSessionId: null,
        payload: {
          visible,
          focused: document.hasFocus(),
          activeSurface: toTelemetrySurface(
            document.activeElement
              ?.closest(`[${TELEMETRY_SURFACE_ATTRIBUTE}]`)
              ?.getAttribute(TELEMETRY_SURFACE_ATTRIBUTE),
          ),
        },
      });
    }, WORKBENCH_HEARTBEAT_INTERVAL_MS);

    const idleTimer = setInterval(
      () => feedIdleMachine({ kind: IdleMachineInputKind.Tick, at: Date.now() }),
      WORKBENCH_IDLE_CHECK_INTERVAL_MS,
    );

    // Watching the flags rather than the controls covers every writer at once:
    // the header toggles, the keyboard chord, and the drawer's own close button.
    const unsubscribe = useWorkbenchStore.subscribe((state, previous) => {
      if (state.paneLayout === previous.paneLayout) return;

      const worktreeId = state.worktrees.activeWorktreeId;
      if (
        state.paneLayout.isWorktreeRailOpen !==
        previous.paneLayout.isWorktreeRailOpen
      ) {
        queue.track({
          kind: AssessmentSessionEventKind.PanelToggled,
          worktreeId,
          agentSessionId: null,
          payload: {
            panel: WorkbenchPane.WorktreeRail,
            open: state.paneLayout.isWorktreeRailOpen,
          },
        });
      }
      if (
        state.paneLayout.isDiffPanelOpen !== previous.paneLayout.isDiffPanelOpen
      ) {
        queue.track({
          kind: AssessmentSessionEventKind.PanelToggled,
          worktreeId,
          agentSessionId: null,
          payload: {
            panel: WorkbenchPane.DiffPanel,
            open: state.paneLayout.isDiffPanelOpen,
          },
        });
      }
      if (state.paneLayout.isTerminalOpen !== previous.paneLayout.isTerminalOpen) {
        queue.track({
          kind: AssessmentSessionEventKind.TerminalToggled,
          worktreeId,
          agentSessionId: null,
          payload: { open: state.paneLayout.isTerminalOpen },
        });
      }
    });

    for (const type of IDLE_INPUT_EVENT_TYPES) {
      window.addEventListener(type, handleInput, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    // Leaving for the dashboard is a client navigation, not a page close, so the
    // backlog goes out on keepalive before the queue's timer is stopped.
    return () => {
      queueRef.current = null;
      queue.flushKeepalive();
      for (const type of IDLE_INPUT_EVENT_TYPES) {
        window.removeEventListener(type, handleInput);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      clearInterval(heartbeatTimer);
      clearInterval(idleTimer);
      unsubscribe();
      queue.dispose();
    };
  }, [assessmentId]);

  return (
    <WorkbenchTelemetryContext value={track}>
      {children}
    </WorkbenchTelemetryContext>
  );
}
