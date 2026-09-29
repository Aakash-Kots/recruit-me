import { describe, expect, test } from "vitest";
import {
  AssessmentEvalMilestone,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { summarizeAssessmentEvidence } from "@/lib/helpers/assessment-evals/summarize-assessment-evidence";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const AT = new Date("2026-09-26T10:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeAssessmentEvidence", () => {
  test("summarizes each resolved kind on one line", () => {
    expect(
      [
        { kind: EvalCitationKind.Prompt, key: "E:p", eventId: "p", text: "add tests", occurredAt: AT } as const,
        {
          kind: EvalCitationKind.Event,
          key: "E:e",
          eventKind: AssessmentSessionEventKind.TerminalCommandExecuted,
          occurredAt: AT,
        } as const,
        { kind: EvalCitationKind.Message, key: "M:s#1", snippet: "user: hi" } as const,
        { kind: EvalCitationKind.Commit, key: "C:abc", sha: "abcdef1234", subject: "Add a" } as const,
        { kind: EvalCitationKind.PullRequest, key: "P:3", number: 3, title: "Feature" } as const,
        { kind: EvalCitationKind.Milestone, key: "T:started", milestone: AssessmentEvalMilestone.Started, at: AT } as const,
        { kind: EvalCitationKind.RecordingMoment, key: "O:2.3", at: AT, label: "Running tests: npm test" } as const,
      ].map(summarizeAssessmentEvidence),
    ).toEqual([
      { key: "E:p", found: true, summary: "prompt at 2026-09-26T10:00:00.000Z: add tests" },
      { key: "E:e", found: true, summary: "terminal_command_executed event at 2026-09-26T10:00:00.000Z" },
      { key: "M:s#1", found: true, summary: "user: hi" },
      { key: "C:abc", found: true, summary: "commit abcdef1: Add a" },
      { key: "P:3", found: true, summary: "pull request #3: Feature" },
      { key: "T:started", found: true, summary: "started milestone at 2026-09-26T10:00:00.000Z" },
      { key: "O:2.3", found: true, summary: "screen recording at 2026-09-26T10:00:00.000Z: Running tests: npm test" },
    ]);
  });

  test("reports an unresolved key as not found", () => {
    expect(summarizeAssessmentEvidence({ kind: EvalCitationKind.Unresolved, key: "E:gone" })).toEqual({
      key: "E:gone",
      found: false,
      summary: null,
    });
  });
});
