"use client";

import { LeadCard } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/lead-card";
import { PIPELINE_STAGE_KIND_LABELS } from "@/lib/constants/pipelines";
import type { LeadStatus } from "@/lib/enums/leads";
import type { BoardStage, PipelineStageSummary } from "@/lib/types/pipelines";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StageColumnProps = {
  orgSlug: string;
  stage: BoardStage;
  /** Every stage of the pipeline, so each card's move menu is complete. */
  stages: PipelineStageSummary[];
  busyLeadId: string | null;
  onMove: (leadId: string, toStageId: string) => void;
  onSetStatus: (leadId: string, status: LeadStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One column of the board: a stage and the people waiting in it. */
export function StageColumn({
  orgSlug,
  stage,
  stages,
  busyLeadId,
  onMove,
  onSetStatus,
}: StageColumnProps) {
  return (
    <section className="bg-muted/40 flex w-72 shrink-0 flex-col gap-3 rounded-lg p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-medium">{stage.name}</h2>
          <Badge variant="outline">
            {PIPELINE_STAGE_KIND_LABELS[stage.kind]}
          </Badge>
        </div>
        <span className="text-muted-foreground font-mono text-xs">
          {stage.leads.length}
        </span>
      </div>

      {stage.leads.length === 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">
          No leads
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {stage.leads.map((lead) => (
            <LeadCard
              key={lead.leadId}
              orgSlug={orgSlug}
              lead={lead}
              currentStageId={stage.id}
              stages={stages}
              isBusy={busyLeadId === lead.leadId}
              onMove={(toStageId) => onMove(lead.leadId, toStageId)}
              onSetStatus={(status) => onSetStatus(lead.leadId, status)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
