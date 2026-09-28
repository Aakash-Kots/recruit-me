import Link from "next/link";
import {
  ROLE_CANDIDATE_ASSESSMENT_MILESTONE_LABELS,
  ROLE_CANDIDATE_STATUS_LABELS,
} from "@/lib/constants/role-candidates";
import { RoleCandidateStatus, RoleCandidateTimelineEntryKind } from "@/lib/enums/role-candidates";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidateTimelineEntry } from "@/lib/types/role-candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateTimelineProps = {
  orgSlug: string;
  entries: RoleCandidateTimelineEntry[];
};

type RoleCandidateTimelineEntryLineProps = {
  orgSlug: string;
  entry: RoleCandidateTimelineEntry;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RoleCandidateTimelineEntryLine({ orgSlug, entry }: RoleCandidateTimelineEntryLineProps) {
  switch (entry.kind) {
    case RoleCandidateTimelineEntryKind.Created:
      return (
        <>
          <span className="text-sm">Added to the role</span>
          <span className="text-muted-foreground font-mono text-xs">
            {entry.actorName ?? "Someone no longer in the workspace"} ·{" "}
            {formatCalendarDate(entry.occurredAt)}
          </span>
        </>
      );
    case RoleCandidateTimelineEntryKind.Assessment:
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
            assessment {ROLE_CANDIDATE_ASSESSMENT_MILESTONE_LABELS[entry.milestone]}
          </span>
          <span className="text-muted-foreground font-mono text-xs">
            {formatCalendarDate(entry.occurredAt)}
          </span>
        </>
      );
    case RoleCandidateTimelineEntryKind.StatusChanged:
      return (
        <>
          <span className="text-sm">
            {entry.status === RoleCandidateStatus.Active
              ? "Reopened"
              : `Marked ${ROLE_CANDIDATE_STATUS_LABELS[entry.status].toLowerCase()}`}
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

/** When the role candidate was added, each assessment step it reached, and its decision, newest first. */
export function RoleCandidateTimeline({ orgSlug, entries }: RoleCandidateTimelineProps) {
  if (entries.length === 0) return null;

  return (
    <ol className="flex flex-col gap-3">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-0.5">
          <RoleCandidateTimelineEntryLine orgSlug={orgSlug} entry={entry} />
        </li>
      ))}
    </ol>
  );
}
