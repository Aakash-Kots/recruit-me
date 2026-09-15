"use client";

import Link from "next/link";
import { MoveLeadMenu } from "@/app/org/[orgSlug]/components/move-lead-menu";
import { AvatarSize } from "@/lib/enums/avatar";
import { LeadStatus, MoveLeadMenuTriggerKind } from "@/lib/enums/leads";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  PipelineLeadRow,
  PipelineStageSummary,
} from "@/lib/types/pipelines";
import { ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { StageIndicator } from "@/shared-components/stage-indicator";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineLeadListProps = {
  orgSlug: string;
  rows: PipelineLeadRow[];
  stages: PipelineStageSummary[];
  busyLeadId: string | null;
  onMove: (leadId: string, toStageId: string) => void;
  onSetStatus: (leadId: string, status: LeadStatus) => void;
};

type LeadListRowProps = {
  orgSlug: string;
  row: PipelineLeadRow;
  stages: PipelineStageSummary[];
  isBusy: boolean;
  onMove: (toStageId: string) => void;
  onSetStatus: (status: LeadStatus) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function LeadListRow({
  orgSlug,
  row,
  stages,
  isBusy,
  onMove,
  onSetStatus,
}: LeadListRowProps) {
  const { lead, stage, stageIndex, stageCount } = row;
  const { candidate } = lead;
  const facts = [
    candidate.location,
    candidate.yearsExperience === null ? null : `${candidate.yearsExperience} yrs`,
  ].filter((fact): fact is string => fact !== null && fact.length > 0);
  const summary = [
    candidate.headline,
    lead.languages.length === 0 ? null : lead.languages.join(", "),
  ].filter((part): part is string => part !== null && part.length > 0);

  return (
    <div className={cn("transition-opacity", isBusy && "opacity-60")} aria-busy={isBusy}>
      <ListBoxRow isInteractive>
        <UserAvatar name={candidate.name} image={candidate.image} size={AvatarSize.Md} />

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <Link
              href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
              className="hover:text-primary focus-visible:ring-ring/50 min-w-0 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
            >
              {candidate.name}
            </Link>
            {facts.length === 0 ? null : (
              <span className="text-muted-foreground text-xs">{facts.join(" · ")}</span>
            )}
          </div>
          {summary.length === 0 ? null : (
            <p className="text-muted-foreground truncate text-xs">{summary.join(" · ")}</p>
          )}
        </div>

        <div className="hidden w-44 shrink-0 md:block">
          <StageIndicator stageName={stage.name} stageIndex={stageIndex} stageCount={stageCount} />
        </div>

        <span className="text-muted-foreground hidden w-28 shrink-0 text-right text-xs tabular-nums sm:block">
          {pluralize(lead.daysInStage, "day")} in stage
        </span>

        <MoveLeadMenu
          trigger={{ kind: MoveLeadMenuTriggerKind.Icon }}
          currentStageId={stage.id}
          stages={stages}
          status={LeadStatus.Active}
          isBusy={isBusy}
          onMove={onMove}
          onSetStatus={onSetStatus}
        />
      </ListBoxRow>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A pipeline's active leads as issue-style rows, each with its stage and move menu. */
export function PipelineLeadList({
  orgSlug,
  rows,
  stages,
  busyLeadId,
  onMove,
  onSetStatus,
}: PipelineLeadListProps) {
  return (
    <ListBoxRows>
      {rows.map((row) => (
        <LeadListRow
          key={row.lead.leadId}
          orgSlug={orgSlug}
          row={row}
          stages={stages}
          isBusy={busyLeadId === row.lead.leadId}
          onMove={(toStageId) => onMove(row.lead.leadId, toStageId)}
          onSetStatus={(status) => onSetStatus(row.lead.leadId, status)}
        />
      ))}
    </ListBoxRows>
  );
}
