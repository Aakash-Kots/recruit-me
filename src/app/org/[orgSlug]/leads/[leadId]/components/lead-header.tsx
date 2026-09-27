"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { setWorkspaceLeadStatus } from "@/app/org/[orgSlug]/actions";
import { LeadDecisionMenu } from "@/app/org/[orgSlug]/components/lead-decision-menu";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { LeadDecisionMenuTriggerKind, LeadStatus } from "@/lib/enums/leads";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import {
  buildOrgCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { LeadCandidateSummary, LeadHeaderSummary } from "@/lib/types/leads";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadHeaderProps = {
  organizationId: string;
  orgSlug: string;
  lead: LeadHeaderSummary;
  candidate: LeadCandidateSummary;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The decision on this lead, and the one menu that changes it. */
export function LeadHeader({
  organizationId,
  orgSlug,
  lead,
  candidate,
}: LeadHeaderProps) {
  const { state: status, commit } = useOptimisticAction(lead.status);

  function handleSetStatus(nextStatus: LeadStatus) {
    if (nextStatus === status) return;

    commit({
      apply: () => nextStatus,
      action: () =>
        setWorkspaceLeadStatus({
          organizationId,
          leadId: lead.leadId,
          status: nextStatus,
        }),
    });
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
                status === LeadStatus.Active ? "secondary" : "outline"
              }
            >
              {LEAD_STATUS_LABELS[status]}
            </Badge>
          </div>

          <span className="text-muted-foreground font-mono text-xs">
            Added {formatCalendarDate(lead.createdAt)} ·{" "}
            {lead.ownerName ?? "Unassigned"}
          </span>
        </div>

        <LeadDecisionMenu
          trigger={{ kind: LeadDecisionMenuTriggerKind.Icon }}
          status={status}
          onSetStatus={handleSetStatus}
        />
      </div>
    </div>
  );
}
