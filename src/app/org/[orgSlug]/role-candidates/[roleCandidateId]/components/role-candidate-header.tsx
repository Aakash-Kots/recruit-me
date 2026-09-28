"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { setWorkspaceRoleCandidateStatus } from "@/app/org/[orgSlug]/actions";
import { RoleCandidateDecisionMenu } from "@/app/org/[orgSlug]/components/role-candidate-decision-menu";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import { RoleCandidateDecisionMenuTriggerKind, RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import {
  buildOrgCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidatePerson, RoleCandidateHeaderSummary } from "@/lib/types/role-candidates";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateHeaderProps = {
  organizationId: string;
  orgSlug: string;
  roleCandidate: RoleCandidateHeaderSummary;
  candidate: RoleCandidatePerson;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The decision on this role candidate, and the one menu that changes it. */
export function RoleCandidateHeader({
  organizationId,
  orgSlug,
  roleCandidate,
  candidate,
}: RoleCandidateHeaderProps) {
  const { state: status, commit } = useOptimisticAction(roleCandidate.status);

  function handleSetStatus(nextStatus: RoleCandidateStatus) {
    if (nextStatus === status) return;

    commit({
      apply: () => nextStatus,
      action: () =>
        setWorkspaceRoleCandidateStatus({
          organizationId,
          roleCandidateId: roleCandidate.roleCandidateId,
          status: nextStatus,
        }),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <Link
        href={buildOrgRoleRoute({
          slug: orgSlug,
          roleId: roleCandidate.roleId,
        })}
        className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        {roleCandidate.roleName}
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
                status === RoleCandidateStatus.Active ? "secondary" : "outline"
              }
            >
              {ROLE_CANDIDATE_STATUS_LABELS[status]}
            </Badge>
          </div>

          <span className="text-muted-foreground font-mono text-xs">
            Added {formatCalendarDate(roleCandidate.createdAt)} ·{" "}
            {roleCandidate.ownerName ?? "Unassigned"}
          </span>
        </div>

        <RoleCandidateDecisionMenu
          trigger={{ kind: RoleCandidateDecisionMenuTriggerKind.Icon }}
          status={status}
          onSetStatus={handleSetStatus}
        />
      </div>
    </div>
  );
}
