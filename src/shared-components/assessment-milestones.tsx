import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { AssessmentMilestones as AssessmentMilestonesData } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentMilestonesProps = {
  milestones: AssessmentMilestonesData;
};

type MilestoneRow = {
  label: string;
  at: Date | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The order the lifecycle reaches them, so a reader sees the timeline top to
// bottom. closedAt is labelled generically because it stands for decline,
// expiry, and cancellation alike.
/** The milestones in lifecycle order, ready to render. */
function toMilestoneRows(milestones: AssessmentMilestonesData): MilestoneRow[] {
  return [
    { label: "Invited", at: milestones.invitedAt },
    { label: "Accepted", at: milestones.acceptedAt },
    { label: "Started", at: milestones.startedAt },
    { label: "Submitted", at: milestones.submittedAt },
    { label: "Completed", at: milestones.completedAt },
    { label: "Closed", at: milestones.closedAt },
  ];
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The dated milestones an assessment has reached, in order. */
export function AssessmentMilestones({ milestones }: AssessmentMilestonesProps) {
  const rows = toMilestoneRows(milestones).filter((row) => row.at !== null);

  return (
    <ol className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.label} className="flex items-center justify-between gap-3">
          <span className="text-sm">{row.label}</span>
          <span className="text-muted-foreground font-mono text-xs">
            {row.at === null ? "" : formatCalendarDate(row.at)}
          </span>
        </li>
      ))}
    </ol>
  );
}
