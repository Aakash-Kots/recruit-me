import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import type {
  RecordingCoverage,
  RecordingSpan,
  ResolveRecordingCoverageInput,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Spans closer than the tolerance merge, and so do spans that close to the
// window's edges, so a rotation seam never reads as a gap.
/** How much of a clock window a set of recorded spans covers, and the gaps they leave. */
export function resolveRecordingCoverage({
  clockWindow,
  spans,
}: ResolveRecordingCoverageInput): RecordingCoverage {
  const windowStartMs = clockWindow.startedAt.getTime();
  const windowEndMs = clockWindow.endedAt.getTime();
  const windowMs = Math.max(0, windowEndMs - windowStartMs);
  if (windowMs === 0) {
    return { windowMs: 0, coveredMs: 0, coverageRatio: 0, gaps: [] };
  }

  const merged = spans
    .map((span) => ({
      startMs: Math.max(windowStartMs, span.startedAt.getTime()),
      endMs: Math.min(windowEndMs, span.endedAt.getTime()),
    }))
    .filter((span) => span.endMs > span.startMs)
    .toSorted((left, right) => left.startMs - right.startMs)
    .reduce<{ startMs: number; endMs: number }[]>((runs, span) => {
      const last = runs.at(-1);
      if (last && span.startMs - last.endMs <= ASSESSMENT_RECORDING_GAP_TOLERANCE_MS) {
        return [
          ...runs.slice(0, -1),
          { startMs: last.startMs, endMs: Math.max(last.endMs, span.endMs) },
        ];
      }
      return [...runs, span];
    }, [])
    .map((run, index, runs) => ({
      startMs:
        index === 0 &&
        run.startMs - windowStartMs <= ASSESSMENT_RECORDING_GAP_TOLERANCE_MS
          ? windowStartMs
          : run.startMs,
      endMs:
        index === runs.length - 1 &&
        windowEndMs - run.endMs <= ASSESSMENT_RECORDING_GAP_TOLERANCE_MS
          ? windowEndMs
          : run.endMs,
    }));

  const boundaries = [
    { startMs: windowStartMs, endMs: windowStartMs },
    ...merged,
    { startMs: windowEndMs, endMs: windowEndMs },
  ];
  const gaps: RecordingSpan[] = boundaries
    .slice(1)
    .map((next, index) => ({
      startMs: boundaries[index]?.endMs ?? windowStartMs,
      endMs: next.startMs,
    }))
    .filter((gap) => gap.endMs > gap.startMs)
    .map((gap) => ({
      startedAt: new Date(gap.startMs),
      endedAt: new Date(gap.endMs),
    }));

  const coveredMs = merged.reduce((total, run) => total + run.endMs - run.startMs, 0);
  return { windowMs, coveredMs, coverageRatio: coveredMs / windowMs, gaps };
}
