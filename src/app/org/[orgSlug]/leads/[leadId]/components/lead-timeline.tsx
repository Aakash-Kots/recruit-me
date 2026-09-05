import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { LeadStatus, LeadTimelineEntryKind } from "@/lib/enums/leads";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { LeadTimelineEntry } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadTimelineProps = {
  entries: LeadTimelineEntry[];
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

/** What one entry says happened. */
function toEntryDescription(entry: LeadTimelineEntry): string {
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

/** Every move and outcome on this lead, newest first. */
export function LeadTimeline({ entries }: LeadTimelineProps) {
  if (entries.length === 0) return null;

  return (
    <ol className="flex flex-col gap-3">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-0.5">
          <span className="text-sm">{toEntryDescription(entry)}</span>
          <span className="text-muted-foreground font-mono text-xs">
            {entry.actorName ?? "Someone no longer in the workspace"} ·{" "}
            {formatCalendarDate(entry.occurredAt)}
          </span>
        </li>
      ))}
    </ol>
  );
}
