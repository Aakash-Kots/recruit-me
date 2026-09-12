import { describe, expect, test } from "vitest";
import {
  WORKBENCH_DWELL_MIN_SEGMENT_MS,
  WORKBENCH_DWELL_TICK_INTERVAL_MS,
} from "@/lib/constants/workbench";
import { DwellMachineInputKind, DwellTransitionKind } from "@/lib/enums/workbench";
import { computeDwellTransitions } from "@/lib/helpers/workbench/compute-dwell-transitions";
import type {
  DwellMachineInput,
  DwellMachineState,
  DwellTransition,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const START_AT = 1_000_000;

const INATTENTIVE_STATE: DwellMachineState = { attendingSince: null };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function gained(offsetMs: number): DwellMachineInput {
  return { kind: DwellMachineInputKind.AttentionGained, at: START_AT + offsetMs };
}

function lost(offsetMs: number): DwellMachineInput {
  return { kind: DwellMachineInputKind.AttentionLost, at: START_AT + offsetMs };
}

function stopped(offsetMs: number): DwellMachineInput {
  return { kind: DwellMachineInputKind.Stopped, at: START_AT + offsetMs };
}

function tick(offsetMs: number): DwellMachineInput {
  return { kind: DwellMachineInputKind.Tick, at: START_AT + offsetMs };
}

// Folds inputs in order and keeps only the crossings, the part a test asserts on.
function transitionsOf(
  inputs: readonly DwellMachineInput[],
  state: DwellMachineState = INATTENTIVE_STATE,
): DwellTransition[] {
  return inputs.reduce<{ state: DwellMachineState; transitions: DwellTransition[] }>(
    (folded, next) => {
      const step = computeDwellTransitions(folded.state, next);
      return {
        state: step.state,
        transitions:
          step.transition === null
            ? folded.transitions
            : [...folded.transitions, step.transition],
      };
    },
    { state, transitions: [] },
  ).transitions;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeDwellTransitions", () => {
  test("gaining attention opens a segment", () => {
    expect(transitionsOf([gained(0)])).toEqual([
      { kind: DwellTransitionKind.Started, at: START_AT },
    ]);
  });

  test("re-gaining attention mid-segment is a no-op", () => {
    expect(transitionsOf([gained(0), gained(500)])).toEqual([
      { kind: DwellTransitionKind.Started, at: START_AT },
    ]);
  });

  test("a segment shorter than the minimum reports no dwell", () => {
    expect(
      transitionsOf([gained(0), lost(WORKBENCH_DWELL_MIN_SEGMENT_MS - 1)]),
    ).toEqual([{ kind: DwellTransitionKind.Started, at: START_AT }]);
  });

  test("losing attention past the minimum ends the segment with its length", () => {
    expect(transitionsOf([gained(0), lost(4_000)]).at(-1)).toEqual({
      kind: DwellTransitionKind.Ended,
      at: START_AT + 4_000,
      dwellMs: 4_000,
    });
  });

  test("a hard stop closes the segment the same as attention loss", () => {
    expect(transitionsOf([gained(0), stopped(2_000)]).at(-1)).toEqual({
      kind: DwellTransitionKind.Ended,
      at: START_AT + 2_000,
      dwellMs: 2_000,
    });
  });

  test("losing attention while inattentive emits nothing", () => {
    expect(transitionsOf([lost(1_000)])).toEqual([]);
  });

  test("a tick before the interval accrues silently", () => {
    expect(
      transitionsOf([gained(0), tick(WORKBENCH_DWELL_TICK_INTERVAL_MS - 1)]),
    ).toEqual([{ kind: DwellTransitionKind.Started, at: START_AT }]);
  });

  test("a tick past the interval chunks the dwell and keeps attending", () => {
    expect(
      transitionsOf([
        gained(0),
        tick(WORKBENCH_DWELL_TICK_INTERVAL_MS),
        lost(WORKBENCH_DWELL_TICK_INTERVAL_MS + 2_000),
      ]),
    ).toEqual([
      { kind: DwellTransitionKind.Started, at: START_AT },
      {
        kind: DwellTransitionKind.Ended,
        at: START_AT + WORKBENCH_DWELL_TICK_INTERVAL_MS,
        dwellMs: WORKBENCH_DWELL_TICK_INTERVAL_MS,
      },
      {
        kind: DwellTransitionKind.Ended,
        at: START_AT + WORKBENCH_DWELL_TICK_INTERVAL_MS + 2_000,
        dwellMs: 2_000,
      },
    ]);
  });

  test("a tick while inattentive emits nothing", () => {
    expect(transitionsOf([tick(10_000)])).toEqual([]);
  });
});
