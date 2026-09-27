import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { computeMedian } from "@/lib/helpers/common/compute-median";
import type {
  BriefCohortTimeSummary,
  CohortTimeRow,
  TimedCohortTimeSummary,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_MINUTE = 60_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Time-up rows used the whole clock by definition, so they are counted but kept
// out of the median; a pre-T3 row with no reason counts by its measured time.
/** How a cohort's collected timed rows used their limit, or null when there are none. */
function summarizeTimedRows(rows: readonly CohortTimeRow[]): TimedCohortTimeSummary | null {
  if (rows.length === 0) return null;

  const limits = new Set(rows.map((row) => row.timeLimitMinutes));
  const [onlyLimit] = limits;
  const sharedLimitMinutes = limits.size === 1 && onlyLimit !== undefined ? onlyLimit : null;
  const earlyFinishes = rows.flatMap((row) => {
    if (
      row.collectionReason === AssessmentCollectionReason.TimeExpired ||
      row.startedAt === null ||
      row.timeLimitMinutes === null ||
      row.timeLimitMinutes <= 0
    ) {
      return [];
    }
    const minutesUsed = Math.min(
      (row.submittedAt.getTime() - row.startedAt.getTime()) / MS_PER_MINUTE,
      row.timeLimitMinutes,
    );
    return [{ minutesUsed, share: minutesUsed / row.timeLimitMinutes }];
  });

  return {
    collectedCount: rows.length,
    timeUpCount: rows.filter(
      (row) => row.collectionReason === AssessmentCollectionReason.TimeExpired,
    ).length,
    sharedLimitMinutes,
    medianEarlyFinishMinutes:
      sharedLimitMinutes === null
        ? null
        : computeMedian(earlyFinishes.map((finish) => finish.minutesUsed)),
    medianEarlyFinishShare: computeMedian(earlyFinishes.map((finish) => finish.share)),
  };
}

/** How long a cohort's collected assessments took: the timed clock's use, and take-home turnaround. */
export function summarizeCohortTime(rows: readonly CohortTimeRow[]): BriefCohortTimeSummary {
  const turnarounds = rows.flatMap((row) =>
    row.format === AssessmentFormat.TakeHome && row.acceptedAt !== null
      ? [row.submittedAt.getTime() - row.acceptedAt.getTime()]
      : [],
  );

  return {
    timed: summarizeTimedRows(rows.filter((row) => row.format === AssessmentFormat.Timed)),
    medianTurnaroundMs: computeMedian(turnarounds),
  };
}
