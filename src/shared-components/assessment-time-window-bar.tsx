import {
  ASSESSMENT_TIME_WINDOW_END_LABELS,
  ASSESSMENT_TIME_WINDOW_START_LABELS,
  ASSESSMENT_TIMED_WINDOW_END_LABEL,
  ASSESSMENT_TIMED_WINDOW_START_LABEL,
} from "@/lib/constants/assessments";
import {
  AssessmentFormat,
  AssessmentTimeWindowKind,
} from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type { AssessmentTimeWindow } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentTimeWindowBarProps = {
  timeWindow: AssessmentTimeWindow;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The bar measures time, not steps: the status label already names the step,
// so the space goes to how much of the window is used. Ticks mark opened PRs.
/** How much of an assessment's invitation or working window is used, with a tick per opened PR. */
export function AssessmentTimeWindowBar({
  timeWindow,
  displayTimeZone,
}: AssessmentTimeWindowBarProps) {
  const {
    kind,
    startAt,
    endAt,
    elapsedFraction,
    isOverrun,
    pullRequestFractions,
  } = timeWindow;
  const isTimed = timeWindow.format === AssessmentFormat.Timed;
  // A timed window runs out rather than runs late: the server collects at time-up.
  const isLate =
    !isTimed && isOverrun && kind !== AssessmentTimeWindowKind.Delivered;
  const startLabel = isTimed
    ? `${ASSESSMENT_TIMED_WINDOW_START_LABEL} ${formatTimeOfDay({ value: startAt, timeZone: displayTimeZone })}`
    : `${ASSESSMENT_TIME_WINDOW_START_LABELS[kind]} ${formatCalendarDate(startAt)}`;
  const endLabel = isTimed
    ? ASSESSMENT_TIMED_WINDOW_END_LABEL
    : ASSESSMENT_TIME_WINDOW_END_LABELS[kind];

  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-muted-foreground flex flex-wrap justify-between gap-x-3 text-xs">
        <span>{startLabel}</span>
        <span className={cn(isLate && "text-destructive")}>
          {endLabel}{" "}
          {formatDateTime({ value: endAt, timeZone: displayTimeZone })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Share of the window used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(elapsedFraction * 100)}
        className="bg-muted relative h-2 overflow-hidden rounded-full"
      >
        <div
          className={cn(
            "h-full rounded-full",
            isLate ? "bg-destructive" : "bg-primary",
          )}
          style={{ width: `${elapsedFraction * 100}%` }}
        />
        {pullRequestFractions.map((fraction, index) => (
          <span
            key={`pull-request-${index}`}
            aria-hidden
            className="bg-background absolute inset-y-0 w-0.5 -translate-x-1/2"
            style={{ left: `${fraction * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}
