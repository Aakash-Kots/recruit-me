import {
  WORKBENCH_DWELL_MIN_SEGMENT_MS,
  WORKBENCH_DWELL_TICK_INTERVAL_MS,
} from "@/lib/constants/workbench";
import { DwellMachineInputKind, DwellTransitionKind } from "@/lib/enums/workbench";
import type {
  DwellMachineInput,
  DwellMachineState,
  DwellMachineStep,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A hard stop and a soft loss close the segment the same way; the two kinds only
// let the hook say which it meant. A tick chunks a long read so a crash keeps most.
/** Fold one attention signal into the dwell machine, reporting any closed segment. */
export function computeDwellTransitions(
  state: DwellMachineState,
  input: DwellMachineInput,
): DwellMachineStep {
  switch (input.kind) {
    case DwellMachineInputKind.AttentionGained:
      if (state.attendingSince !== null) return { state, transition: null };
      return {
        state: { attendingSince: input.at },
        transition: { kind: DwellTransitionKind.Started, at: input.at },
      };

    case DwellMachineInputKind.AttentionLost:
    case DwellMachineInputKind.Stopped: {
      if (state.attendingSince === null) return { state, transition: null };

      const dwellMs = input.at - state.attendingSince;
      return {
        state: { attendingSince: null },
        transition:
          dwellMs >= WORKBENCH_DWELL_MIN_SEGMENT_MS
            ? { kind: DwellTransitionKind.Ended, at: input.at, dwellMs }
            : null,
      };
    }

    // Reports the accrued chunk and keeps attending from now, so a long read still
    // lands most of its dwell even if the segment never gets to close cleanly.
    case DwellMachineInputKind.Tick: {
      if (state.attendingSince === null) return { state, transition: null };

      const dwellMs = input.at - state.attendingSince;
      if (dwellMs < WORKBENCH_DWELL_TICK_INTERVAL_MS) return { state, transition: null };

      return {
        state: { attendingSince: input.at },
        transition: { kind: DwellTransitionKind.Ended, at: input.at, dwellMs },
      };
    }
  }
}
