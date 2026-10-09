import {
  CAPTURE_AGENT_CODE_CHANGE_ORIGINS,
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
} from "@/lib/constants/capture";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import { AgentTurnOutcome, CaptureMetricName } from "@/lib/enums/capture";
import type {
  CaptureRowSet,
  CaptureScopeSpan,
  MediaCoverageRow,
  RecordingCaptureFeature,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The screen is what the coverage stamp judges; the camera only rides along.
function toScreenCoverage(
  rows: CaptureRowSet,
  isCovered: boolean,
): MediaCoverageRow[] {
  return rows.mediaCoverage.filter(
    ({ stream, covered }) =>
      stream === AssessmentRecordingStream.Screen && covered === isCovered,
  );
}

// Clipped to the span and merged, so two takes overlapping at a hand-off never
// count the same second twice.
/** How many milliseconds of a span the screen recording covered. */
export function toCoveredMs(rows: CaptureRowSet, scopeSpan: CaptureScopeSpan): number {
  const clipped = toScreenCoverage(rows, true)
    .map(({ startedAt, endedAt }) => ({
      startMs: Math.max(startedAt.getTime(), scopeSpan.startedAt.getTime()),
      endMs: Math.min(endedAt.getTime(), scopeSpan.endedAt.getTime()),
    }))
    .filter(({ startMs, endMs }) => endMs > startMs)
    .toSorted((left, right) => left.startMs - right.startMs);
  return clipped.reduce(
    ({ total, reachedMs }, { startMs, endMs }) => ({
      total: total + Math.max(0, endMs - Math.max(startMs, reachedMs)),
      reachedMs: Math.max(reachedMs, endMs),
    }),
    { total: 0, reachedMs: Number.NEGATIVE_INFINITY },
  ).total;
}

function countInGaps(
  rows: CaptureRowSet,
  startedAts: readonly (Date | null)[],
): number {
  const gaps = toScreenCoverage(rows, false);
  return startedAts.filter(
    (startedAt) =>
      startedAt !== null &&
      gaps.some((gap) => gap.startedAt <= startedAt && startedAt < gap.endedAt),
  ).length;
}

// /////////////////////////////////////////////
/* Features */
// /////////////////////////////////////////////

// Before the coverage stamp, only the holes between uploaded segments are
// gaps, so a live value is provisional until the recording is finalized.
/** The rule metrics read off a recorded scope's media coverage. */
export const RECORDING_FEATURES: readonly RecordingCaptureFeature[] = [
  {
    name: CaptureMetricName.RecordingCoverageRatio,
    version: 1,
    compute: (rows, scopeSpan) => {
      const spanMs =
        scopeSpan.endedAt.getTime() - scopeSpan.startedAt.getTime();
      return spanMs <= 0 ? null : toCoveredMs(rows, scopeSpan) / spanMs;
    },
  },
  // A prompt the gate blocked never reached the agent, so it did no unseen work.
  {
    name: CaptureMetricName.UnrecordedPromptCount,
    version: 2,
    compute: (rows) =>
      countInGaps(
        rows,
        rows.turns
          .filter(({ outcome }) => outcome !== AgentTurnOutcome.Blocked)
          .map(({ startedAt }) => startedAt),
      ),
  },
  // Only the agent's edits count, at the moment they reached the file: a hand
  // edit off camera is the candidate's own work, not unseen agent activity.
  {
    name: CaptureMetricName.UnrecordedEditCount,
    version: 2,
    compute: (rows) =>
      countInGaps(
        rows,
        rows.codeChanges
          .filter(
            ({ origin, status }) =>
              CAPTURE_AGENT_CODE_CHANGE_ORIGINS.has(origin) &&
              CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(status),
          )
          .map(({ resolvedAt }) => resolvedAt),
      ),
  },
];
