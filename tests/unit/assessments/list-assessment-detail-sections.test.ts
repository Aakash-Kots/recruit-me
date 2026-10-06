import { describe, expect, test } from "vitest";
import { AssessmentDetailSection } from "@/lib/enums/assessments";
import { listAssessmentDetailSections } from "@/lib/helpers/assessments/list-assessment-detail-sections";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listAssessmentDetailSections", () => {
  test("always leads with Outcomes", () => {
    expect(
      listAssessmentDetailSections({
        workingWithAi: null,
        isRecordingRequired: false,
        hasFollowUp: true,
      })[0],
    ).toBe(AssessmentDetailSection.Outcomes);
  });

  test("shows Recording after Delivered when the attempt records", () => {
    expect(
      listAssessmentDetailSections({
        workingWithAi: null,
        isRecordingRequired: true,
        hasFollowUp: false,
      }),
    ).toEqual([
      AssessmentDetailSection.Outcomes,
      AssessmentDetailSection.Delivered,
      AssessmentDetailSection.Recording,
    ]);
  });

  test("leaves Recording out when the attempt does not record", () => {
    expect(
      listAssessmentDetailSections({
        workingWithAi: null,
        isRecordingRequired: false,
        hasFollowUp: false,
      }),
    ).toEqual([
      AssessmentDetailSection.Outcomes,
      AssessmentDetailSection.Delivered,
    ]);
  });

  test("shows Follow-up last when the attempt has one", () => {
    expect(
      listAssessmentDetailSections({
        workingWithAi: null,
        isRecordingRequired: true,
        hasFollowUp: true,
      }),
    ).toEqual([
      AssessmentDetailSection.Outcomes,
      AssessmentDetailSection.Delivered,
      AssessmentDetailSection.Recording,
      AssessmentDetailSection.FollowUp,
    ]);
  });
});
