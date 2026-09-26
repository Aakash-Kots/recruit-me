import { describe, expect, test } from "vitest";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { summarizeCopilotSteps } from "@/lib/helpers/copilot/summarize-copilot-steps";
import type { CopilotToolMessageView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function step(
  ordinal: number,
  name: CopilotToolName,
  args: unknown,
  isError = false,
): CopilotToolMessageView {
  return {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal,
    status: CopilotMessageStatus.Completed,
    callId: `call_${ordinal}`,
    name,
    args,
    result: "{}",
    truncated: false,
    isError,
    action: null,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeCopilotSteps", () => {
  test("counts each assessment once however many calls read it", () => {
    const summary = summarizeCopilotSteps({
      steps: [
        step(1, CopilotToolName.GetAssessmentOverview, { assessmentId: "a1" }),
        step(2, CopilotToolName.ListCommits, { assessmentId: "a1", cursor: null }),
        step(3, CopilotToolName.ListPrompts, { assessmentId: "a2" }),
      ],
      durationMs: 4_200,
    });

    expect(summary).toEqual({
      label: "Read 2 assessments · 3 lookups · 4.2s",
      failedCount: 0,
    });
  });

  test("a search that reads no record leaves out the Read clause", () => {
    const summary = summarizeCopilotSteps({
      steps: [step(1, CopilotToolName.SearchWorkspace, { query: "Priya" })],
      durationMs: null,
    });

    expect(summary.label).toBe("1 lookup");
  });

  test("ignores args that carry no usable id", () => {
    const summary = summarizeCopilotSteps({
      steps: [
        step(1, CopilotToolName.ListCommits, null),
        step(2, CopilotToolName.ListCommits, { assessmentId: 42 }),
      ],
      durationMs: null,
    });

    expect(summary.label).toBe("2 lookups");
  });

  test("counts the calls that failed", () => {
    const summary = summarizeCopilotSteps({
      steps: [
        step(1, CopilotToolName.GetAssessmentOverview, { assessmentId: "a1" }),
        step(2, CopilotToolName.ListCommits, { assessmentId: "a1" }, true),
      ],
      durationMs: 800,
    });

    expect(summary).toEqual({
      label: "Read 1 assessment · 2 lookups · 0.8s",
      failedCount: 1,
    });
  });

  test("switches to minutes at a minute, rounding up to it from just under", () => {
    const steps = [step(1, CopilotToolName.SearchWorkspace, { query: "x" })];

    expect(summarizeCopilotSteps({ steps, durationMs: 59_960 }).label).toBe(
      "1 lookup · 1m 0s",
    );
    expect(summarizeCopilotSteps({ steps, durationMs: 65_400 }).label).toBe(
      "1 lookup · 1m 5s",
    );
  });
});
