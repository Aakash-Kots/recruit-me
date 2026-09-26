import { pluralize } from "@/lib/helpers/common/pluralize";
import type { DescribeTimedFormatInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HOURS_PER_DAY = 24;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A start window in whole days when it divides evenly, otherwise in hours. */
export function describeStartWindow(startWindowHours: number): string {
  return startWindowHours % HOURS_PER_DAY === 0
    ? pluralize(startWindowHours / HOURS_PER_DAY, "day")
    : pluralize(startWindowHours, "hour");
}

/** One sentence pair stating a timed brief's working time and when it must be started. */
export function describeTimedFormat({
  timeLimitMinutes,
  startWindowHours,
}: DescribeTimedFormatInput): string {
  const startRule =
    startWindowHours === null
      ? "Start before your invitation expires."
      : `Start within ${describeStartWindow(startWindowHours)} of accepting.`;
  return `${timeLimitMinutes}-minute timed assessment. ${startRule}`;
}
