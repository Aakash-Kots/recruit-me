import { describe, expect, test } from "vitest";
import {
  AssessmentEvalMilestone,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import { summarizeGithubEvidence } from "@/lib/helpers/assessment-evals/summarize-github-evidence";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const AT = new Date("2026-09-26T10:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeGithubEvidence", () => {
  test("summarizes each resolved kind on one line", () => {
    expect(
      [
        {
          kind: EvalCitationKind.Commit,
          key: "C:abc",
          sha: "abcdef1234",
          subject: "Add a",
        } as const,
        {
          kind: EvalCitationKind.PullRequest,
          key: "P:3",
          number: 3,
          title: "Feature",
        } as const,
        {
          kind: EvalCitationKind.Milestone,
          key: "T:started",
          milestone: AssessmentEvalMilestone.Started,
          at: AT,
        } as const,
      ].map(summarizeGithubEvidence),
    ).toEqual([
      { key: "C:abc", found: true, summary: "commit abcdef1: Add a" },
      { key: "P:3", found: true, summary: "pull request #3: Feature" },
      {
        key: "T:started",
        found: true,
        summary: "started milestone at 2026-09-26T10:00:00.000Z",
      },
    ]);
  });

  test("reports an unresolved key as not found", () => {
    expect(
      summarizeGithubEvidence({
        kind: EvalCitationKind.Unresolved,
        key: "C:gone",
      }),
    ).toEqual({
      key: "C:gone",
      found: false,
      summary: null,
    });
  });
});
