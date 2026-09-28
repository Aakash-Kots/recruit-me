import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingEndReason,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { resolveRecordingResumeReason } from "@/lib/helpers/assessment-recordings/resolve-recording-resume-reason";
import type { ResolveRecordingResumeReasonInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RUNNING: ResolveRecordingResumeReasonInput = {
  assessmentStatus: AssessmentStatus.InProgress,
  isRecordingRequired: true,
  recorderStatus: RecorderStatus.Recording,
  lastEndReason: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveRecordingResumeReason", () => {
  test("asks for nothing while a take is capturing or stopping", () => {
    expect(resolveRecordingResumeReason(RUNNING)).toBeNull();
    expect(
      resolveRecordingResumeReason({ ...RUNNING, recorderStatus: RecorderStatus.Stopping }),
    ).toBeNull();
  });

  test("asks for nothing once the take finished at submission or time-up", () => {
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        recorderStatus: RecorderStatus.Finished,
        lastEndReason: AssessmentRecordingEndReason.Completed,
      }),
    ).toBeNull();
  });

  test("reads an idle recorder on a running attempt as a closed page", () => {
    expect(
      resolveRecordingResumeReason({ ...RUNNING, recorderStatus: RecorderStatus.Idle }),
    ).toBe(AssessmentRecordingEndReason.PageClosed);
  });

  test("names the interruption that ended the take", () => {
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        recorderStatus: RecorderStatus.Interrupted,
        lastEndReason: AssessmentRecordingEndReason.ShareStopped,
      }),
    ).toBe(AssessmentRecordingEndReason.ShareStopped);
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        recorderStatus: RecorderStatus.Interrupted,
        lastEndReason: AssessmentRecordingEndReason.DeviceLost,
      }),
    ).toBe(AssessmentRecordingEndReason.DeviceLost);
  });

  test("keeps asking after a resume that failed to begin", () => {
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        recorderStatus: RecorderStatus.Failed,
        lastEndReason: AssessmentRecordingEndReason.ShareStopped,
      }),
    ).toBe(AssessmentRecordingEndReason.ShareStopped);
    expect(
      resolveRecordingResumeReason({ ...RUNNING, recorderStatus: RecorderStatus.Failed }),
    ).toBe(AssessmentRecordingEndReason.PageClosed);
  });

  test("asks for nothing outside a running recorded attempt", () => {
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        assessmentStatus: AssessmentStatus.Ready,
        recorderStatus: RecorderStatus.Idle,
      }),
    ).toBeNull();
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        assessmentStatus: AssessmentStatus.Submitted,
        recorderStatus: RecorderStatus.Idle,
      }),
    ).toBeNull();
    expect(
      resolveRecordingResumeReason({
        ...RUNNING,
        isRecordingRequired: false,
        recorderStatus: RecorderStatus.Idle,
      }),
    ).toBeNull();
  });
});
