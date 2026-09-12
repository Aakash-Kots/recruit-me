"use client";

import { useEffect, useRef } from "react";
import { useTelemetry } from "@/hooks/use-telemetry";
import { WORKBENCH_DWELL_TICK_INTERVAL_MS } from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  DwellMachineInputKind,
  DwellTransitionKind,
} from "@/lib/enums/workbench";
import { computeDwellTransitions } from "@/lib/helpers/workbench/compute-dwell-transitions";
import type {
  DwellMachineInput,
  DwellMachineState,
  DiffRefreshMark,
  UseDwellTelemetryInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external systems are the page's visibility and focus, plus a tick: a segment
// is open only while the surface is open and the tab is both visible and focused.
/** Reports how long the candidate dwells on one diff surface, panel-wide or per file. */
export function useDwellTelemetry({
  worktreeId,
  isOpen,
  lastRefresh,
  path,
}: UseDwellTelemetryInput): void {
  const track = useTelemetry();

  // Read at the moment a segment closes rather than at setup, so a refresh that
  // lands mid-read still attributes the segment to the reason that preceded it.
  const lastRefreshRef = useRef<DiffRefreshMark | null>(lastRefresh);
  useEffect(() => {
    lastRefreshRef.current = lastRefresh;
  }, [lastRefresh]);

  const stateRef = useRef<DwellMachineState>({ attendingSince: null });

  useEffect(() => {
    if (worktreeId === null) return;

    const feed = (input: DwellMachineInput): void => {
      const step = computeDwellTransitions(stateRef.current, input);
      stateRef.current = step.state;
      if (step.transition === null) return;
      if (step.transition.kind !== DwellTransitionKind.Ended) return;

      const occurredAt = new Date(step.transition.at);
      const dwellMs = step.transition.dwellMs;
      if (path === null) {
        track(
          {
            kind: AssessmentSessionEventKind.DiffPanelDwell,
            worktreeId,
            agentSessionId: null,
            payload: {
              ms: dwellMs,
              startedAfter: lastRefreshRef.current?.reason ?? null,
            },
          },
          occurredAt,
        );
        return;
      }

      track(
        {
          kind: AssessmentSessionEventKind.DiffFileViewed,
          worktreeId,
          agentSessionId: null,
          payload: { path, ms: dwellMs },
        },
        occurredAt,
      );
    };

    const isAttending = (): boolean =>
      isOpen &&
      document.visibilityState === "visible" &&
      document.hasFocus();

    const syncAttention = (): void =>
      feed({
        kind: isAttending()
          ? DwellMachineInputKind.AttentionGained
          : DwellMachineInputKind.AttentionLost,
        at: Date.now(),
      });

    syncAttention();

    const tick = setInterval(
      () => feed({ kind: DwellMachineInputKind.Tick, at: Date.now() }),
      WORKBENCH_DWELL_TICK_INTERVAL_MS,
    );
    window.addEventListener("focus", syncAttention);
    window.addEventListener("blur", syncAttention);
    document.addEventListener("visibilitychange", syncAttention);

    return () => {
      clearInterval(tick);
      window.removeEventListener("focus", syncAttention);
      window.removeEventListener("blur", syncAttention);
      document.removeEventListener("visibilitychange", syncAttention);
      feed({ kind: DwellMachineInputKind.Stopped, at: Date.now() });
    };
  }, [isOpen, path, track, worktreeId]);
}
