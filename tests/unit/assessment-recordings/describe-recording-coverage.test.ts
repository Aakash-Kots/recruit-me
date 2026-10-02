import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingKind,
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import {
  AssessmentAnswerCardVariant,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import {
  describeRecordingCoverage,
  describeUnrecordedAgentActivity,
} from "@/lib/helpers/assessment-recordings/describe-recording-coverage";
import type {
  AssessmentRecordingPlayback,
  RecordingGapView,
  UnrecordedAgentActivity,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const windowStartMs = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE_MS = 60_000;
const WINDOW_MS = 100 * MINUTE_MS;
const DELETED_AT = new Date("2026-07-01T03:00:00.000Z");

function at(minute: number): Date {
  return new Date(windowStartMs + minute * MINUTE_MS);
}

function playbackCovering(
  coveredMs: number,
  segmentCount = 1,
): AssessmentRecordingPlayback {
  return {
    kind: AssessmentRecordingKind.WorkSession,
    clockWindow: { startedAt: at(0), endedAt: at(100) },
    takes: [],
    screenSegments: Array.from({ length: segmentCount }, (_, index) => ({
      id: `segment-${index}`,
      recordingId: "take-1",
      stream: AssessmentRecordingStream.Screen,
      startedAt: at(index),
      endedAt: at(index + 1),
      mimeType: "video/webm",
    })),
    cameraSegments: [],
    urls: { signedUrls: {}, expiresAt: at(200) },
    coverage: {
      windowMs: WINDOW_MS,
      coveredMs,
      coverageRatio: coveredMs / WINDOW_MS,
      gaps: [],
    },
    stamp: null,
  };
}

function purgedPlaybackCovering(coveredMs: number): AssessmentRecordingPlayback {
  return {
    ...playbackCovering(coveredMs, 0),
    stamp: {
      gaps: [],
      unrecordedActivity: null,
      finalizedAt: at(110),
      footageDeletedAt: DELETED_AT,
    },
  };
}

function stampedPlaybackCovering(
  coveredMs: number,
  unrecordedActivity: UnrecordedAgentActivity | null,
): AssessmentRecordingPlayback {
  return {
    ...playbackCovering(coveredMs),
    stamp: {
      gaps: [],
      unrecordedActivity,
      finalizedAt: at(110),
      footageDeletedAt: null,
    },
  };
}

function gapOf(reason: RecordingGapReason): RecordingGapView {
  return {
    startedAt: at(10),
    endedAt: at(11),
    durationMs: MINUTE_MS,
    reason,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeRecordingCoverage", () => {
  test("waits on the start before the candidate begins", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Ready,
        startedAt: null,
        playback: null,
        gaps: [],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Gray, label: "Not started" },
    });
  });

  test("says nothing was recorded when an unstarted attempt ends", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Expired,
        startedAt: null,
        playback: null,
        gaps: [],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Gray, label: "Not recorded" },
    });
  });

  test("reads as live while the first segments upload", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.InProgress,
        startedAt: at(0),
        playback: playbackCovering(0, 0),
        gaps: [],
        isUploadWindowOpen: true,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Green, label: "Live" },
    });
  });

  test("reads as uploading after submission with no segments yet", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(0, 0),
        gaps: [],
        isUploadWindowOpen: true,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Amber, label: "Uploading" },
    });
  });

  test("reads as no recording once uploads close with nothing landed", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(0, 0),
        gaps: [],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Red, label: "No recording" },
    });
  });

  test("reads a live recording's share so far", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.InProgress,
        startedAt: at(0),
        playback: playbackCovering(50 * MINUTE_MS),
        gaps: [gapOf(RecordingGapReason.ShareStopped)],
        isUploadWindowOpen: true,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Content,
      pill: { tone: StatusTone.Green, label: "Live" },
      answer: "Recorded 50% so far",
    });
  });

  test("reads a gapless recording as complete", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(WINDOW_MS),
        gaps: [],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      pill: { tone: StatusTone.Purple, label: "Complete" },
      answer: "Recorded 100% of the clock",
      gapCount: 0,
    });
  });

  test("counts gaps at the partial boundary as amber", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(90 * MINUTE_MS),
        gaps: [
          gapOf(RecordingGapReason.ShareStopped),
          gapOf(RecordingGapReason.PageClosed),
        ],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      pill: { tone: StatusTone.Amber, label: "2 gaps" },
      gapCount: 2,
    });
  });

  test("reads coverage below the boundary as partial", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(89 * MINUTE_MS),
        gaps: [gapOf(RecordingGapReason.ShareStopped)],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({ pill: { tone: StatusTone.Red, label: "Partial" } });
  });

  test("floors the share so a near-full recording never reads as 100%", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(WINDOW_MS - 1_000),
        gaps: [gapOf(RecordingGapReason.NotUploaded)],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({ percent: 99, answer: "Recorded 99% of the clock" });
  });

  test("leaves the stretch still uploading out of the gap count", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: playbackCovering(99 * MINUTE_MS),
        gaps: [gapOf(RecordingGapReason.StillUploading)],
        isUploadWindowOpen: true,
      }),
    ).toMatchObject({
      pill: { tone: StatusTone.Purple, label: "Complete" },
      gapCount: 0,
      isStillUploading: true,
    });
  });

  test("reads deleted footage from its stamped coverage", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Completed,
        startedAt: at(0),
        playback: purgedPlaybackCovering(95 * MINUTE_MS),
        gaps: [gapOf(RecordingGapReason.PageClosed)],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Content,
      pill: { tone: StatusTone.Gray, label: "Footage deleted" },
      percent: 95,
      gapCount: 1,
      footageDeletedAt: DELETED_AT,
    });
  });

  test("still reads no recording when the deleted footage covered nothing", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Completed,
        startedAt: at(0),
        playback: purgedPlaybackCovering(0),
        gaps: [],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Red, label: "No recording" },
    });
  });

  test("carries no unrecorded activity before the recording is finalized", () => {
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.InProgress,
        startedAt: at(0),
        playback: playbackCovering(50 * MINUTE_MS),
        gaps: [],
        isUploadWindowOpen: true,
      }),
    ).toMatchObject({ unrecordedActivity: null });
  });

  test("carries the stamped unrecorded activity once finalized", () => {
    const unrecordedActivity = { promptCount: 6, editCount: 3 };
    expect(
      describeRecordingCoverage({
        status: AssessmentStatus.Submitted,
        startedAt: at(0),
        playback: stampedPlaybackCovering(90 * MINUTE_MS, unrecordedActivity),
        gaps: [gapOf(RecordingGapReason.ShareStopped)],
        isUploadWindowOpen: false,
      }),
    ).toMatchObject({ unrecordedActivity });
  });
});

describe("describeUnrecordedAgentActivity", () => {
  test("names prompts and agent edits together", () => {
    expect(
      describeUnrecordedAgentActivity({ promptCount: 6, editCount: 3 }),
    ).toBe("6 prompts and 3 agent edits happened while nothing was recording.");
  });

  test("names prompts alone, in the singular for one", () => {
    expect(
      describeUnrecordedAgentActivity({ promptCount: 1, editCount: 0 }),
    ).toBe("1 prompt was sent while nothing was recording.");
  });

  test("names agent edits alone", () => {
    expect(
      describeUnrecordedAgentActivity({ promptCount: 0, editCount: 2 }),
    ).toBe("2 agent edits landed while nothing was recording.");
  });

  test("has no line when nothing happened off camera", () => {
    expect(
      describeUnrecordedAgentActivity({ promptCount: 0, editCount: 0 }),
    ).toBeNull();
  });

  test("has no line on a stamp written before activity was counted", () => {
    expect(describeUnrecordedAgentActivity(null)).toBeNull();
  });
});
