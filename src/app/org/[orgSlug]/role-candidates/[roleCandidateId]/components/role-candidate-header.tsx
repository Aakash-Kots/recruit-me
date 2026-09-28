"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { setWorkspaceRoleCandidateStatus } from "@/app/org/[orgSlug]/actions";
import { RoleCandidateDecisionMenu } from "@/app/org/[orgSlug]/components/role-candidate-decision-menu";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_STATUS_TONES,
} from "@/lib/constants/role-candidates";
import { RoleCandidateDecisionMenuTriggerKind, RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import {
  buildOrgCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidatePerson, RoleCandidateHeaderSummary } from "@/lib/types/role-candidates";
import { StatusDot } from "@/shared-components/status-dot";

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

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <h1 className="min-w-0 truncate text-[1.75rem] leading-tight font-semibold tracking-tight">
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
          <RoleCandidateDecisionMenu
            trigger={{ kind: RoleCandidateDecisionMenuTriggerKind.HeaderIcon }}
            status={status}
            onSetStatus={handleSetStatus}
          />
        </div>

        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <StatusDot
            tone={ROLE_CANDIDATE_STATUS_TONES[status]}
            label={ROLE_CANDIDATE_STATUS_LABELS[status]}
          />
          <span aria-hidden>·</span>
          <span>Added {formatCalendarDate(roleCandidate.createdAt)}</span>
          <span aria-hidden>·</span>
          <span>{roleCandidate.ownerName ?? "Unassigned"}</span>
        </div>
      </div>
    </div>
  );
}
