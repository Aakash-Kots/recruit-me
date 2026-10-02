import { ASSESSMENT_RECORDING_PARTIAL_COVERAGE_RATIO } from "@/lib/constants/assessment-recordings";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { RecordingGapReason } from "@/lib/enums/assessment-recordings";
import {
  AssessmentAnswerCardVariant,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  DescribeRecordingCoverageInput,
  RecordingCoverageReading,
  UnrecordedAgentActivity,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The percentage is floored, so a recording that missed a few seconds never
// reads as 100%. The trailing stretch still uploading is left out of the gap
// count: it is expected to fill, and counting it would alarm for nothing. Once
// retention deletes the footage, the stamped coverage is what was recorded.
/** The recording card's pill and answer, or the line it waits on. */
export function describeRecordingCoverage({
  status,
  startedAt,
  playback,
  gaps,
  isUploadWindowOpen,
}: DescribeRecordingCoverageInput): RecordingCoverageReading {
  if (startedAt === null || playback === null) {
    return ASSESSMENT_TERMINAL_STATUSES.includes(status)
      ? {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Gray, label: "Not recorded" },
          note: "They never started, so nothing was recorded.",
        }
      : {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Gray, label: "Not started" },
          note: "Recording starts when they press Start.",
        };
  }

  const isLive = status === AssessmentStatus.InProgress;
  const footageDeletedAt = playback.stamp?.footageDeletedAt ?? null;
  const hasRecording =
    footageDeletedAt === null
      ? playback.screenSegments.length > 0
      : playback.coverage.coveredMs > 0;

  if (!hasRecording) {
    if (isLive) {
      return {
        variant: AssessmentAnswerCardVariant.Pending,
        pill: { tone: StatusTone.Green, label: "Live" },
        note: "The first segments are still uploading.",
      };
    }
    return isUploadWindowOpen
      ? {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Amber, label: "Uploading" },
          note: "The recording is still uploading.",
        }
      : {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Red, label: "No recording" },
          note: "The candidate started, but no part of the recording finished uploading.",
        };
  }

  const { coverageRatio, coveredMs, windowMs } = playback.coverage;
  const percent = Math.floor(coverageRatio * 100);
  const gapCount = gaps.filter(
    (gap) => gap.reason !== RecordingGapReason.StillUploading,
  ).length;
  const pill = isLive
    ? { tone: StatusTone.Green, label: "Live" }
    : footageDeletedAt !== null
      ? { tone: StatusTone.Gray, label: "Footage deleted" }
      : gapCount === 0
        ? { tone: StatusTone.Purple, label: "Complete" }
        : coverageRatio < ASSESSMENT_RECORDING_PARTIAL_COVERAGE_RATIO
          ? { tone: StatusTone.Red, label: "Partial" }
          : { tone: StatusTone.Amber, label: pluralize(gapCount, "gap") };

  return {
    variant: AssessmentAnswerCardVariant.Content,
    pill,
    answer: isLive
      ? `Recorded ${percent}% so far`
      : `Recorded ${percent}% of the clock`,
    percent,
    clockWindow: playback.clockWindow,
    recordedMs: coveredMs,
    windowMs,
    gapCount,
    isStillUploading: gaps.some(
      (gap) => gap.reason === RecordingGapReason.StillUploading,
    ),
    footageDeletedAt,
    unrecordedActivity: playback.stamp?.unrecordedActivity ?? null,
  };
}

/** The card's line on prompts and agent edits made while nothing was recording, or null when there were none. */
export function describeUnrecordedAgentActivity(
  activity: UnrecordedAgentActivity | null,
): string | null {
  if (activity === null) return null;
  const { promptCount, editCount } = activity;
  if (promptCount > 0 && editCount > 0) {
    return `${pluralize(promptCount, "prompt")} and ${pluralize(editCount, "agent edit")} happened while nothing was recording.`;
  }
  if (promptCount > 0) {
    return `${pluralize(promptCount, "prompt")} ${promptCount === 1 ? "was" : "were"} sent while nothing was recording.`;
  }
  if (editCount > 0) {
    return `${pluralize(editCount, "agent edit")} landed while nothing was recording.`;
  }
  return null;
}
