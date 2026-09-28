import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored take kind back as the enum, defaulting to the work session. */
export function toAssessmentRecordingKind(value: string): AssessmentRecordingKind {
  return (
    Object.values(AssessmentRecordingKind).find((entry) => entry === value) ??
    AssessmentRecordingKind.WorkSession
  );
}

/** Read a stored take status back as the enum, defaulting to ended. */
export function toAssessmentRecordingStatus(
  value: string,
): AssessmentRecordingStatus {
  return (
    Object.values(AssessmentRecordingStatus).find((entry) => entry === value) ??
    AssessmentRecordingStatus.Ended
  );
}

/** Read a stored end reason back as the enum, or null for a take still recording. */
export function toAssessmentRecordingEndReason(
  value: string | null,
): AssessmentRecordingEndReason | null {
  return (
    Object.values(AssessmentRecordingEndReason).find(
      (entry) => entry === value,
    ) ?? null
  );
}

/** Read a stored segment stream back as the enum, defaulting to screen. */
export function toAssessmentRecordingStream(
  value: string,
): AssessmentRecordingStream {
  return (
    Object.values(AssessmentRecordingStream).find((entry) => entry === value) ??
    AssessmentRecordingStream.Screen
  );
}
