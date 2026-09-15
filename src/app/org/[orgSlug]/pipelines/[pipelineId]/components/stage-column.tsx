"use client";

import { LeadCard } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/lead-card";
import { PIPELINE_STAGE_KIND_LABELS } from "@/lib/constants/pipelines";
import type { LeadStatus } from "@/lib/enums/leads";
import { StatusTone } from "@/lib/enums/status";
import type { BoardStage, PipelineStageSummary } from "@/lib/types/pipelines";
import { StageIndicator } from "@/shared-components/stage-indicator";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StageColumnProps = {
  orgSlug: string;
  stage: BoardStage;
  /** 1-based ordinal of this stage in the pipeline's stage order. */
  stageIndex: number;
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
  stageIndex,
  stages,
  busyLeadId,
  onMove,
  onSetStatus,
}: StageColumnProps) {
  return (
    <section
      aria-label={stage.name}
      className="border-border bg-muted/40 dark:bg-card flex w-72 shrink-0 flex-col gap-3 rounded-md border p-3"
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 text-sm font-semibold">
            <StageIndicator
              stageName={stage.name}
              stageIndex={stageIndex}
              stageCount={stages.length}
            />
          </h2>
          <span className="bg-muted min-w-5 rounded-full px-1.5 text-center text-xs font-medium tabular-nums">
            {stage.leads.length}
          </span>
        </div>
        <div>
          <StatusLabel
            tone={StatusTone.Gray}
            label={PIPELINE_STAGE_KIND_LABELS[stage.kind]}
          />
        </div>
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
