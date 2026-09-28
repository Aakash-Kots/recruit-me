import { describe, expect, test } from "vitest";
import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { isRecordingUploadWindowOpen } from "@/lib/helpers/assessment-recordings/is-recording-upload-window-open";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

const submittedAt = new Date("2026-01-01T10:00:00.000Z");
const withinGrace = new Date(submittedAt.getTime() + ASSESSMENT_RECORDING_UPLOAD_GRACE_MS);
const pastGrace = new Date(withinGrace.getTime() + 1);

describe("isRecordingUploadWindowOpen", () => {
  test("is open while the assessment is in progress", () => {
    expect(
      isRecordingUploadWindowOpen({
        assessmentStatus: AssessmentStatus.InProgress,
        submittedAt: null,
        now: pastGrace,
      }),
    ).toBe(true);
  });

  test("stays open after submission until the grace runs out", () => {
    expect(
      isRecordingUploadWindowOpen({
        assessmentStatus: AssessmentStatus.Submitted,
        submittedAt,
        now: withinGrace,
      }),
    ).toBe(true);
  });

  test("closes once the grace has passed", () => {
    expect(
      isRecordingUploadWindowOpen({
        assessmentStatus: AssessmentStatus.Submitted,
        submittedAt,
        now: pastGrace,
      }),
    ).toBe(false);
  });

  test("stays open for a completed assessment within the grace", () => {
    expect(
      isRecordingUploadWindowOpen({
        assessmentStatus: AssessmentStatus.Completed,
        submittedAt,
        now: withinGrace,
      }),
    ).toBe(true);
  });

  test("is closed for a submitted assessment with no submission time", () => {
    expect(
      isRecordingUploadWindowOpen({
        assessmentStatus: AssessmentStatus.Submitted,
        submittedAt: null,
        now: submittedAt,
      }),
    ).toBe(false);
  });

  test.each([
    AssessmentStatus.Ready,
    AssessmentStatus.Cancelled,
    AssessmentStatus.Expired,
  ])("is closed for a %s assessment", (assessmentStatus) => {
    expect(
      isRecordingUploadWindowOpen({ assessmentStatus, submittedAt, now: submittedAt }),
    ).toBe(false);
  });
});
