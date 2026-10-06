import { describe, expect, test } from "vitest";
import { AssessmentStatus, DashboardAudience } from "@/lib/enums/assessments";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { resolveWorkingWithAiKind } from "@/lib/helpers/capture-query/resolve-working-with-ai-kind";
import type { ResolveWorkingWithAiKindInput } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function resolve(
  overrides: Partial<ResolveWorkingWithAiKindInput>,
): WorkingWithAiKind {
  return resolveWorkingWithAiKind({
    audience: DashboardAudience.Business,
    status: AssessmentStatus.Completed,
    hasCapture: true,
    hasReadyRecord: true,
    ...overrides,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveWorkingWithAiKind", () => {
  test("an attempt with no capture is NoCapture for either audience", () => {
    expect(resolve({ hasCapture: false })).toBe(WorkingWithAiKind.NoCapture);
    expect(
      resolve({
        audience: DashboardAudience.Candidate,
        status: AssessmentStatus.InProgress,
        hasCapture: false,
      }),
    ).toBe(WorkingWithAiKind.NoCapture);
  });

  test("a candidate sees nothing until the work leaves their hands", () => {
    expect(
      resolve({
        audience: DashboardAudience.Candidate,
        status: AssessmentStatus.InProgress,
      }),
    ).toBe(WorkingWithAiKind.PendingSubmission);
  });

  test("the business watches a live attempt land", () => {
    expect(resolve({ status: AssessmentStatus.InProgress })).toBe(
      WorkingWithAiKind.InProgress,
    );
  });

  test("a finished attempt is Processing until its record is ready", () => {
    expect(
      resolve({ status: AssessmentStatus.Submitted, hasReadyRecord: false }),
    ).toBe(WorkingWithAiKind.Processing);
    expect(
      resolve({
        audience: DashboardAudience.Candidate,
        status: AssessmentStatus.Submitted,
        hasReadyRecord: false,
      }),
    ).toBe(WorkingWithAiKind.Processing);
  });

  test("a ready record is Available to a released candidate and the business", () => {
    expect(resolve({})).toBe(WorkingWithAiKind.Available);
    expect(resolve({ audience: DashboardAudience.Candidate })).toBe(
      WorkingWithAiKind.Available,
    );
  });
});
