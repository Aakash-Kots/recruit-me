import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { toAssessmentDeadline } from "@/lib/helpers/organizations/to-assessment-deadline";
import { buildAssessment } from "./_build-overview-inputs";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INVITATION_EXPIRES_AT = new Date("2026-09-10T00:00:00Z");
const START_BY = new Date("2026-09-11T00:00:00Z");
const DUE_AT = new Date("2026-09-12T00:00:00Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentDeadline", () => {
  test.each([
    [AssessmentStatus.Invited, INVITATION_EXPIRES_AT],
    [AssessmentStatus.Accepted, DUE_AT],
    [AssessmentStatus.Ready, START_BY],
    [AssessmentStatus.InProgress, DUE_AT],
  ])("reads the %s deadline", (status, expected) => {
    expect(
      toAssessmentDeadline(
        buildAssessment({
          id: "a1",
          status,
          invitationExpiresAt: INVITATION_EXPIRES_AT,
          startBy: START_BY,
          dueAt: DUE_AT,
        }),
      ),
    ).toEqual(expected);
  });

  test("is null when the status's deadline is unset", () => {
    expect(
      toAssessmentDeadline(
        buildAssessment({ id: "a1", status: AssessmentStatus.Ready, dueAt: DUE_AT }),
      ),
    ).toBeNull();
  });
});
