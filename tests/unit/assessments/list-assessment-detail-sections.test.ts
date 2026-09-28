import { describe, expect, test } from "vitest";
import { AssessmentDetailSection } from "@/lib/enums/assessments";
import { listAssessmentDetailSections } from "@/lib/helpers/assessments/list-assessment-detail-sections";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listAssessmentDetailSections", () => {
  test("shows Recording after Delivered when the attempt records", () => {
    expect(
      listAssessmentDetailSections({ workbench: null, isRecordingRequired: true }),
    ).toEqual([
      AssessmentDetailSection.Delivered,
      AssessmentDetailSection.Recording,
    ]);
  });

  test("leaves Recording out when the attempt does not record", () => {
    expect(
      listAssessmentDetailSections({
        workbench: null,
        isRecordingRequired: false,
      }),
    ).toEqual([AssessmentDetailSection.Delivered]);
  });
});
