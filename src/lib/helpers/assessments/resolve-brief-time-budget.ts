import { AssessmentFormat } from "@/lib/enums/assessments";
import type {
  BriefTimeBudget,
  BriefTimeBudgetInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MINUTES_PER_HOUR = 60;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A take-home keeps no timed fields, and a timed brief keeps a whole-hour
// `expectedHours` so lists and the copilot still read a number.
/** The time fields a brief is stored with, whatever was left in the others. */
export function resolveBriefTimeBudget({
  format,
  expectedHours,
  timeLimitMinutes,
  startWindowHours,
}: BriefTimeBudgetInput): BriefTimeBudget {
  if (format !== AssessmentFormat.Timed) {
    return { expectedHours, timeLimitMinutes: null, startWindowHours: null };
  }
  return {
    expectedHours:
      timeLimitMinutes === null
        ? expectedHours
        : Math.ceil(timeLimitMinutes / MINUTES_PER_HOUR),
    timeLimitMinutes,
    startWindowHours,
  };
}
