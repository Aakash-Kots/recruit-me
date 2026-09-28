import { describe, expect, test } from "vitest";
import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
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
        kind: AssessmentRecordingKind.WorkSession,
        assessmentStatus: AssessmentStatus.InProgress,
        submittedAt: null,
        now: pastGrace,
      }),
    ).toBe(true);
  });

  test("stays open after submission until the grace runs out", () => {
    expect(
      isRecordingUploadWindowOpen({
        kind: AssessmentRecordingKind.WorkSession,
        assessmentStatus: AssessmentStatus.Submitted,
        submittedAt,
        now: withinGrace,
      }),
    ).toBe(true);
  });

  test("closes once the grace has passed", () => {
    expect(
      isRecordingUploadWindowOpen({
        kind: AssessmentRecordingKind.WorkSession,
        assessmentStatus: AssessmentStatus.Submitted,
        submittedAt,
        now: pastGrace,
      }),
    ).toBe(false);
  });

  test("stays open for a completed assessment within the grace", () => {
    expect(
      isRecordingUploadWindowOpen({
        kind: AssessmentRecordingKind.WorkSession,
        assessmentStatus: AssessmentStatus.Completed,
        submittedAt,
        now: withinGrace,
      }),
    ).toBe(true);
  });

  test("is closed for a submitted assessment with no submission time", () => {
    expect(
      isRecordingUploadWindowOpen({
        kind: AssessmentRecordingKind.WorkSession,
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
      isRecordingUploadWindowOpen({
        kind: AssessmentRecordingKind.WorkSession,
        assessmentStatus,
        submittedAt,
        now: submittedAt,
      }),
    ).toBe(false);
  });
});

describe("isRecordingUploadWindowOpen for a follow-up", () => {
  test.each([AssessmentFollowUpStatus.Pending, AssessmentFollowUpStatus.InProgress])(
    "is open while the follow-up is %s",
    (followUpStatus) => {
      expect(
        isRecordingUploadWindowOpen({
          kind: AssessmentRecordingKind.FollowUp,
          followUpStatus,
          closedAt: null,
          now: pastGrace,
        }),
      ).toBe(true);
    },
  );

  test.each([AssessmentFollowUpStatus.Completed, AssessmentFollowUpStatus.Expired])(
    "stays open for a %s follow-up until the grace after it closed runs out",
    (followUpStatus) => {
      expect(
        isRecordingUploadWindowOpen({
          kind: AssessmentRecordingKind.FollowUp,
          followUpStatus,
          closedAt: submittedAt,
          now: withinGrace,
        }),
      ).toBe(true);
      expect(
        isRecordingUploadWindowOpen({
          kind: AssessmentRecordingKind.FollowUp,
          followUpStatus,
          closedAt: submittedAt,
          now: pastGrace,
        }),
      ).toBe(false);
    },
  );

  test("is closed when the assessment has no follow-up", () => {
    expect(
      isRecordingUploadWindowOpen({
        kind: AssessmentRecordingKind.FollowUp,
        followUpStatus: null,
        closedAt: null,
        now: submittedAt,
      }),
    ).toBe(false);
  });
});
