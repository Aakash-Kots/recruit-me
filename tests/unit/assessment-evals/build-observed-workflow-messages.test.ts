import { describe, expect, test } from "vitest";
import { RECORDING_OBSERVATION_JUDGE_INPUT_CHARS } from "@/lib/constants/recording-observations";
import {
  ObservedActivity,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { buildObservedWorkflowMessages } from "@/lib/helpers/assessment-evals/build-observed-workflow-messages";
import { summarizeObservedWorkflow } from "@/lib/helpers/recording-observations/summarize-observed-workflow";
import type { ObservedWorkflowInputs } from "@/lib/types/assessment-evals";
import type { StoredWindowObservation } from "@/lib/types/recording-observations";
import {
  decision,
  gap,
  iso,
  observation,
  step,
  unhookedMoment,
} from "../recording-observations/_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Judge inputs over the given observations, fully covered, with no timeline. */
function buildInputs(observations: StoredWindowObservation[]): ObservedWorkflowInputs {
  return {
    briefTitle: "Queue",
    briefBody: "Build a queue.",
    observations,
    timeline: null,
    metrics: summarizeObservedWorkflow({
      observations,
      listedWindowCount: observations.length,
      omittedWindowCount: 0,
      coverageRatio: 1,
    }),
    gaps: [gap({ start: 300, end: 360 })],
  };
}

/** The user turn and shown keys built from `observations` with no retry. */
function render(observations: StoredWindowObservation[]) {
  const { messages, shownKeys } = buildObservedWorkflowMessages({
    inputs: buildInputs(observations),
    retry: null,
  });
  return { user: String(messages[1]?.content), shownKeys };
}

/** Every `[O:…]` key rendered at the start of a line. */
function listRenderedKeys(user: string): string[] {
  return [...user.matchAll(/^\[(O:\d+\.\d+)\]/gm)].map((match) => match[1] ?? "");
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildObservedWorkflowMessages", () => {
  test("shows exactly the keys it renders, decisions apart from the rest", () => {
    const window = {
      ...observation({
        ordinal: 1,
        start: 0,
        end: 600,
        steps: [step({ key: "O:1.1", start: 0, end: 60, activity: ObservedActivity.ReadingBrief })],
        decisions: [decision({ key: "O:1.2", asked: 70, reviewDepth: ReviewDepth.Read })],
        unhookedAgentMoments: [
          unhookedMoment({ key: "O:1.3", seconds: 80, reviewDepth: ReviewDepth.None }),
        ],
      }),
      notable: [{ key: "O:1.4", at: iso(90), note: "opened the docs" }],
    };

    const { user, shownKeys } = render([window]);

    expect(listRenderedKeys(user).toSorted()).toEqual([...shownKeys].toSorted());
    expect(shownKeys).toEqual(new Set(["O:1.1", "O:1.2", "O:1.3", "O:1.4"]));
    const decisionsBlock = user.slice(user.indexOf("<decisions>"), user.indexOf("</decisions>"));
    expect(decisionsBlock).toContain("[O:1.2]");
    expect(decisionsBlock).not.toContain("[O:1.1]");
    expect(user).toContain("Recording gap");
  });

  test("says so when no decision was observed", () => {
    const { user } = render([observation({ ordinal: 1, start: 0, end: 600 })]);
    expect(user).toContain("<decisions>\nnone observed\n</decisions>");
  });

  test("drops steps before decisions past the length cap, and counts what it left out", () => {
    const longDescription = "x".repeat(1_000);
    const stepCount = Math.ceil(RECORDING_OBSERVATION_JUDGE_INPUT_CHARS / longDescription.length) + 10;
    const window = observation({
      ordinal: 1,
      start: 0,
      end: 6_000,
      decisions: [
        decision({ key: "O:1.1", asked: 5, reviewDepth: ReviewDepth.Read }),
        decision({ key: "O:1.2", asked: 15, reviewDepth: ReviewDepth.None }),
      ],
      steps: Array.from({ length: stepCount }, (_, index) =>
        step({
          key: `O:1.${index + 3}`,
          start: index * 10,
          end: index * 10 + 5,
          activity: ObservedActivity.EditingCode,
          description: longDescription,
        }),
      ),
    });

    const { user, shownKeys } = render([window]);

    expect(shownKeys.has("O:1.1")).toBe(true);
    expect(shownKeys.has("O:1.2")).toBe(true);
    expect(shownKeys.has(`O:1.${stepCount + 2}`)).toBe(false);
    expect(listRenderedKeys(user).toSorted()).toEqual([...shownKeys].toSorted());
    const droppedSteps = stepCount - (shownKeys.size - 2);
    expect(droppedSteps).toBeGreaterThan(0);
    expect(user).toContain(`Steps left out for length: ${droppedSteps}.`);
    expect(user).toContain("Decisions and notes left out for length: 0.");
  });
});
