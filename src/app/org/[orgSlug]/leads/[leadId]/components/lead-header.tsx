"use client";

import { ArrowLeft, Warning } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  moveWorkspaceLead,
  setWorkspaceLeadStatus,
} from "@/app/org/[orgSlug]/actions";
import { MoveLeadMenu } from "@/app/org/[orgSlug]/components/move-lead-menu";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { LeadStatus, MoveLeadMenuTriggerKind } from "@/lib/enums/leads";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { LeadCandidateSummary, LeadHeaderSummary } from "@/lib/types/leads";
import type { RoleStageSummary } from "@/lib/types/roles";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadHeaderProps = {
  organizationId: string;
  orgSlug: string;
  lead: LeadHeaderSummary;
  candidate: LeadCandidateSummary;
  stages: RoleStageSummary[];
};

/** Everything a move rewrites at once, so a failure can put all of it back. */
type LeadPosition = {
  stage: RoleStageSummary;
  status: LeadStatus;
  daysInStage: number;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Where this lead stands, and the one menu that changes it. */
export function LeadHeader({
  organizationId,
  orgSlug,
  lead,
  candidate,
  stages,
}: LeadHeaderProps) {
  const router = useRouter();
  const [position, setPosition] = useState<LeadPosition>({
    stage: lead.currentStage,
    status: lead.status,
    daysInStage: lead.daysInStage,
  });
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleMove(toStageId: string) {
    const target = stages.find((stage) => stage.id === toStageId);
    if (target === undefined || target.id === position.stage.id) return;

    // A move resets the clock, so the day count moves with the stage rather
    // than sitting there contradicting it until the refresh lands.
    const previous = position;
    setPosition({ ...position, stage: target, daysInStage: 0 });
    setIsBusy(true);
    setErrorMessage(null);

    const result = await moveWorkspaceLead({
      organizationId,
      leadId: lead.leadId,
      toStageId,
    });
    setIsBusy(false);
    if (!result.ok) {
      setPosition(previous);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  async function handleSetStatus(status: LeadStatus) {
    if (status === position.status) return;

    const previous = position;
    setPosition({ ...position, status });
    setIsBusy(true);
    setErrorMessage(null);

    const result = await setWorkspaceLeadStatus({
      organizationId,
      leadId: lead.leadId,
      status,
    });
    setIsBusy(false);
    if (!result.ok) {
      setPosition(previous);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <Link
        href={buildOrgRoleRoute({
          slug: orgSlug,
          roleId: lead.roleId,
        })}
        className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        {lead.roleName}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              <Link
                href={buildOrgCandidateRoute({
                  slug: orgSlug,
                  candidateProfileId: candidate.candidateProfileId,
                })}
                className="hover:text-primary cursor-pointer transition-colors"
              >
                {candidate.name}
              </Link>
            </h1>
            <Badge
              variant={
                position.status === LeadStatus.Active ? "secondary" : "outline"
              }
            >
              {LEAD_STATUS_LABELS[position.status]}
            </Badge>
          </div>

          <span className="text-muted-foreground font-mono text-xs">
            in {position.stage.name} · {pluralize(position.daysInStage, "day")} ·{" "}
            {lead.ownerName ?? "Unassigned"}
          </span>
        </div>

        <MoveLeadMenu
          trigger={{ kind: MoveLeadMenuTriggerKind.Icon }}
          currentStageId={position.stage.id}
          stages={stages}
          status={position.status}
          isBusy={isBusy}
          onMove={handleMove}
          onSetStatus={handleSetStatus}
        />
      </div>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
