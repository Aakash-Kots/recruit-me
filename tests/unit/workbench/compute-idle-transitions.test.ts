import { describe, expect, test } from "vitest";
import { WORKBENCH_IDLE_THRESHOLD_MS } from "@/lib/constants/workbench";
import { IdleMachineInputKind, IdleTransitionKind } from "@/lib/enums/workbench";
import { computeIdleTransitions } from "@/lib/helpers/workbench/compute-idle-transitions";
import type {
  IdleMachineInput,
  IdleMachineState,
  IdleTransition,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const START_AT = 1_000_000;

const ACTIVE_STATE: IdleMachineState = { lastInputAt: START_AT, idleSince: null };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function tick(offsetMs: number): IdleMachineInput {
  return { kind: IdleMachineInputKind.Tick, at: START_AT + offsetMs };
}

function input(offsetMs: number): IdleMachineInput {
  return { kind: IdleMachineInputKind.Input, at: START_AT + offsetMs };
}

// Folds inputs in order and keeps only the crossings, the part a test asserts on.
function transitionsOf(
  inputs: readonly IdleMachineInput[],
  state: IdleMachineState = ACTIVE_STATE,
): IdleTransition[] {
  return inputs.reduce<{ state: IdleMachineState; transitions: IdleTransition[] }>(
    (folded, next) => {
      const step = computeIdleTransitions(folded.state, next);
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

describe("computeIdleTransitions", () => {
  test("goes idle at exactly the threshold, not at the tick that noticed", () => {
    expect(transitionsOf([tick(59_000), tick(61_000)])).toEqual([
      {
        kind: IdleTransitionKind.Started,
        at: START_AT + WORKBENCH_IDLE_THRESHOLD_MS,
        thresholdMs: WORKBENCH_IDLE_THRESHOLD_MS,
      },
    ]);
  });

  test("a tick minutes late still stamps the true moment", () => {
    expect(transitionsOf([tick(300_000)])).toEqual([
      {
        kind: IdleTransitionKind.Started,
        at: START_AT + WORKBENCH_IDLE_THRESHOLD_MS,
        thresholdMs: WORKBENCH_IDLE_THRESHOLD_MS,
      },
    ]);
  });

  test("input while idle ends it with how long it lasted", () => {
    expect(transitionsOf([tick(61_000), input(90_000)])).toEqual([
      {
        kind: IdleTransitionKind.Started,
        at: START_AT + WORKBENCH_IDLE_THRESHOLD_MS,
        thresholdMs: WORKBENCH_IDLE_THRESHOLD_MS,
      },
      {
        kind: IdleTransitionKind.Ended,
        at: START_AT + 90_000,
        idleMs: 90_000 - WORKBENCH_IDLE_THRESHOLD_MS,
      },
    ]);
  });

  test("becoming visible counts as coming back", () => {
    expect(
      transitionsOf([
        tick(61_000),
        { kind: IdleMachineInputKind.BecameVisible, at: START_AT + 120_000 },
      ]).at(-1),
    ).toEqual({
      kind: IdleTransitionKind.Ended,
      at: START_AT + 120_000,
      idleMs: 120_000 - WORKBENCH_IDLE_THRESHOLD_MS,
    });
  });

  test("repeated ticks while idle emit nothing more", () => {
    expect(
      transitionsOf([tick(61_000), tick(66_000), tick(71_000), tick(600_000)]),
    ).toHaveLength(1);
  });

  test("input exactly at the threshold keeps the candidate active", () => {
    expect(
      transitionsOf([input(WORKBENCH_IDLE_THRESHOLD_MS), tick(61_000), tick(90_000)]),
    ).toEqual([]);
  });

  test("input while active ends nothing", () => {
    expect(transitionsOf([input(10_000), input(20_000)])).toEqual([]);
  });
});
