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
        step(2, CopilotToolName.ListCommits, {
          assessmentId: "a1",
          cursor: null,
        }),
        step(3, CopilotToolName.ListPrompts, { assessmentId: "a2" }),
      ],
      durationMs: 4_200,
    });

    expect(summary).toEqual({
      label: "Looked at 2 assessments · 4.2s",
      failedCount: 0,
    });
  });

  test("joins several record kinds into one list", () => {
    const summary = summarizeCopilotSteps({
      steps: [
        step(1, CopilotToolName.GetCandidate, { candidateProfileId: "c1" }),
        step(2, CopilotToolName.GetCandidateResume, {
          candidateProfileId: "c2",
        }),
        step(3, CopilotToolName.GetRole, { roleId: "r1" }),
        step(4, CopilotToolName.GetAssessmentOverview, { assessmentId: "a1" }),
      ],
      durationMs: 6_200,
    });

    expect(summary.label).toBe(
      "Looked at 1 assessment, 2 candidates and 1 role · 6.2s",
    );
  });

  test("a turn that reads no record says it searched", () => {
    const summary = summarizeCopilotSteps({
      steps: [step(1, CopilotToolName.SearchWorkspace, { query: "Priya" })],
      durationMs: null,
    });

    expect(summary.label).toBe("Searched the workspace");
  });

  test("ignores args that carry no usable id", () => {
    const summary = summarizeCopilotSteps({
      steps: [
        step(1, CopilotToolName.ListCommits, null),
        step(2, CopilotToolName.ListCommits, { assessmentId: 42 }),
      ],
      durationMs: null,
    });

    expect(summary.label).toBe("Searched the workspace");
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
      label: "Looked at 1 assessment · 0.8s",
      failedCount: 1,
    });
  });

  test("switches to minutes at a minute, rounding up to it from just under", () => {
    const steps = [step(1, CopilotToolName.SearchWorkspace, { query: "x" })];

    expect(summarizeCopilotSteps({ steps, durationMs: 59_960 }).label).toBe(
      "Searched the workspace · 1m 0s",
    );
    expect(summarizeCopilotSteps({ steps, durationMs: 65_400 }).label).toBe(
      "Searched the workspace · 1m 5s",
    );
  });
});
