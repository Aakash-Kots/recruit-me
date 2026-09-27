import Link from "next/link";
import {
  LEAD_ASSESSMENT_MILESTONE_LABELS,
  LEAD_STATUS_LABELS,
} from "@/lib/constants/leads";
import { LeadStatus, LeadTimelineEntryKind } from "@/lib/enums/leads";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { LeadTimelineEntry } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadTimelineProps = {
  orgSlug: string;
  entries: LeadTimelineEntry[];
};

type LeadTimelineEntryLineProps = {
  orgSlug: string;
  entry: LeadTimelineEntry;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function LeadTimelineEntryLine({ orgSlug, entry }: LeadTimelineEntryLineProps) {
  switch (entry.kind) {
    case LeadTimelineEntryKind.Created:
      return (
        <>
          <span className="text-sm">Added to the role</span>
          <span className="text-muted-foreground font-mono text-xs">
            {entry.actorName ?? "Someone no longer in the workspace"} ·{" "}
            {formatCalendarDate(entry.occurredAt)}
          </span>
        </>
      );
    case LeadTimelineEntryKind.Assessment:
      return (
        <>
          <span className="text-sm">
            <Link
              href={buildOrgAssessmentRoute({
                slug: orgSlug,
                assessmentId: entry.assessmentId,
              })}
              className="hover:text-primary cursor-pointer transition-colors"
            >
              {entry.briefTitle}
            </Link>{" "}
            assessment {LEAD_ASSESSMENT_MILESTONE_LABELS[entry.milestone]}
          </span>
          <span className="text-muted-foreground font-mono text-xs">
            {formatCalendarDate(entry.occurredAt)}
          </span>
        </>
      );
    case LeadTimelineEntryKind.StatusChanged:
      return (
        <>
          <span className="text-sm">
            {entry.status === LeadStatus.Active
              ? "Reopened"
              : `Marked ${LEAD_STATUS_LABELS[entry.status].toLowerCase()}`}
          </span>
          <span className="text-muted-foreground font-mono text-xs">
            {formatCalendarDate(entry.occurredAt)}
          </span>
        </>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** When the lead was added, each assessment step it reached, and its decision, newest first. */
export function LeadTimeline({ orgSlug, entries }: LeadTimelineProps) {
  if (entries.length === 0) return null;

  return (
    <ol className="flex flex-col gap-3">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-0.5">
          <LeadTimelineEntryLine orgSlug={orgSlug} entry={entry} />
        </li>
      ))}
    </ol>
  );
}
