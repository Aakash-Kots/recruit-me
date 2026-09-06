"use client";

import { CallCard } from "@/app/org/[orgSlug]/leads/[leadId]/components/call-card";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { LeadStatus, LeadTimelineEntryKind } from "@/lib/enums/leads";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type {
  LeadCallControls,
  LeadTimelineEntry,
  LeadTransitionEntry,
} from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadTimelineProps = {
  entries: LeadTimelineEntry[];
  controls: LeadCallControls;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A stage can be deleted long after the move that went through it, and the
// history is kept rather than rewritten, so the name is sometimes gone.
/** A stage name, or what to call one that no longer exists. */
function toStageLabel(stageName: string | null): string {
  return stageName ?? "a removed stage";
}

/** What one move or outcome says happened. */
function toEntryDescription(entry: LeadTransitionEntry): string {
  switch (entry.kind) {
    case LeadTimelineEntryKind.Created:
      return `Added to ${toStageLabel(entry.stageName)}`;
    case LeadTimelineEntryKind.StageChanged:
      return `${toStageLabel(entry.fromStageName)} → ${toStageLabel(entry.toStageName)}`;
    case LeadTimelineEntryKind.StatusChanged:
      return entry.status === LeadStatus.Active
        ? "Reopened"
        : `Marked ${LEAD_STATUS_LABELS[entry.status].toLowerCase()}`;
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Calls sit in the same list as the moves rather than in a column of their
// own, because a call is usually the reason the move underneath it happened.
/** Every move, outcome, and call on this lead, newest first. */
export function LeadTimeline({ entries, controls }: LeadTimelineProps) {
  if (entries.length === 0) return null;

  return (
    <ol className="flex flex-col gap-3">
      {entries.map((entry) =>
        entry.kind === LeadTimelineEntryKind.Call ? (
          <li key={entry.id}>
            <CallCard
              call={entry.call}
              isUpcoming={entry.isUpcoming}
              controls={controls}
            />
          </li>
        ) : (
          <li key={entry.id} className="flex flex-col gap-0.5">
            <span className="text-sm">{toEntryDescription(entry)}</span>
            <span className="text-muted-foreground font-mono text-xs">
              {entry.actorName ?? "Someone no longer in the workspace"} ·{" "}
              {formatCalendarDate(entry.occurredAt)}
            </span>
          </li>
        ),
      )}
    </ol>
  );
}
