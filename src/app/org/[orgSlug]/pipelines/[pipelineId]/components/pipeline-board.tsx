"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  moveWorkspaceLead,
  setWorkspaceLeadStatus,
} from "@/app/org/[orgSlug]/actions";
import { StageColumn } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/stage-column";
import type { LeadStatus } from "@/lib/enums/leads";
import type { BoardStage } from "@/lib/types/pipelines";
import { Alert, AlertDescription } from "@/shadcn-components/alert";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineBoardProps = {
  organizationId: string;
  orgSlug: string;
  stages: BoardStage[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Moved on screen first and rolled back on failure: a move is almost always
// accepted, and waiting for a round trip to redraw a column reads as a stall.
/** The stage columns, with the moves and outcomes a recruiter makes on them. */
export function PipelineBoard({
  organizationId,
  orgSlug,
  stages: initialStages,
}: PipelineBoardProps) {
  const router = useRouter();
  const [stages, setStages] = useState(initialStages);
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stageSummaries = stages.map(({ leads: _leads, ...stage }) => stage);

  async function handleMove(leadId: string, toStageId: string) {
    const moved = stages.flatMap((stage) =>
      stage.leads.filter((lead) => lead.leadId === leadId),
    )[0];
    if (!moved) return;

    const previousStages = stages;
    setStages(
      stages.map((stage) => ({
        ...stage,
        leads:
          stage.id === toStageId
            ? [...stage.leads.filter((lead) => lead.leadId !== leadId), moved]
            : stage.leads.filter((lead) => lead.leadId !== leadId),
      })),
    );
    setBusyLeadId(leadId);
    setErrorMessage(null);

    const result = await moveWorkspaceLead({
      organizationId,
      leadId,
      toStageId,
    });
    setBusyLeadId(null);
    if (!result.ok) {
      setStages(previousStages);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  async function handleSetStatus(leadId: string, status: LeadStatus) {
    const previousStages = stages;
    // A terminal status takes the lead off the board entirely; it is still
    // reachable from the Closed list and from its own page.
    setStages(
      stages.map((stage) => ({
        ...stage,
        leads: stage.leads.filter((lead) => lead.leadId !== leadId),
      })),
    );
    setBusyLeadId(leadId);
    setErrorMessage(null);

    const result = await setWorkspaceLeadStatus({
      organizationId,
      leadId,
      status,
    });
    setBusyLeadId(null);
    if (!result.ok) {
      setStages(previousStages);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {/* Scrolls sideways rather than wrapping: a process read out of order is
          not a process. */}
      <div className="flex gap-4 overflow-x-auto pb-2">
        {stages.map((stage) => (
          <StageColumn
            key={stage.id}
            orgSlug={orgSlug}
            stage={stage}
            stages={stageSummaries}
            busyLeadId={busyLeadId}
            onMove={handleMove}
            onSetStatus={handleSetStatus}
          />
        ))}
      </div>
    </div>
  );
}
