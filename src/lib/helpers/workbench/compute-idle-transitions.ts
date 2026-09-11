import { WORKBENCH_IDLE_THRESHOLD_MS } from "@/lib/constants/workbench";
import { IdleMachineInputKind, IdleTransitionKind } from "@/lib/enums/workbench";
import type {
  IdleMachineInput,
  IdleMachineState,
  IdleMachineStep,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Becoming hidden is deliberately not an input: visibility is its own event, and
// folding it in here would count hidden time twice once sessions are rolled up.
/** Fold one presence signal into the idle machine, reporting any threshold crossing. */
export function computeIdleTransitions(
  state: IdleMachineState,
  input: IdleMachineInput,
): IdleMachineStep {
  switch (input.kind) {
    case IdleMachineInputKind.Input:
    case IdleMachineInputKind.BecameVisible:
      return {
        state: { lastInputAt: input.at, idleSince: null },
        transition:
          state.idleSince === null
            ? null
            : {
                kind: IdleTransitionKind.Ended,
                at: input.at,
                idleMs: input.at - state.idleSince,
              },
      };

    case IdleMachineInputKind.Tick: {
      if (state.idleSince !== null) return { state, transition: null };
      if (input.at - state.lastInputAt < WORKBENCH_IDLE_THRESHOLD_MS) {
        return { state, transition: null };
      }

      // Stamped at the true moment, not the tick's: a tick a throttled tab
      // delivers minutes late must not shorten the idle stretch it reports.
      const idleSince = state.lastInputAt + WORKBENCH_IDLE_THRESHOLD_MS;
      return {
        state: { lastInputAt: state.lastInputAt, idleSince },
        transition: {
          kind: IdleTransitionKind.Started,
          at: idleSince,
          thresholdMs: WORKBENCH_IDLE_THRESHOLD_MS,
        },
      };
    }
  }
}
