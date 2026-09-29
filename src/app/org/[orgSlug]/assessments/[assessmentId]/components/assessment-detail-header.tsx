"use client";

import { GithubLogo, Key, UserCircle } from "@phosphor-icons/react";
import Link from "next/link";
import {
  cancelWorkspaceAssessment,
  completeWorkspaceAssessment,
} from "@/app/org/[orgSlug]/actions";
import { AssessmentActionsMenu } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-actions-menu";
import { CompleteAssessmentDialog } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/complete-assessment-dialog";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { AssessmentStatus, DashboardAudience } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { describeAssessmentHeaderStatus } from "@/lib/helpers/assessments/describe-assessment-header-status";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import {
  buildOrgCandidateRoute,
  buildOrgRoleCandidateRoute,
  buildOrgRoleAssessmentRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailHeaderProps = {
  orgSlug: string;
  organizationId: string;
  detail: AssessmentBusinessDetail;
  /** Managers may open the assessment editor; members see its title only. */
  isManager: boolean;
  /** Managers may cancel until the assessment reaches a terminal status. */
  canCancel: boolean;
};

type HeaderMetaProps = {
  orgSlug: string;
  detail: AssessmentBusinessDetail;
  isManager: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Assessment, version, role, repository and AI spend on one line: what was asked,
// which edit of it was sent, what it is for, where the code lives, what it cost.
function HeaderMeta({ orgSlug, detail, isManager }: HeaderMetaProps) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {isManager ? (
        <Link
          href={buildOrgRoleAssessmentRoute({
            slug: orgSlug,
            roleId: detail.roleId,
            roleAssessmentId: detail.roleAssessmentId,
          })}
          className="hover:text-foreground cursor-pointer transition-colors"
        >
          {detail.briefTitle}
        </Link>
      ) : (
        <span>{detail.briefTitle}</span>
      )}
      <span aria-hidden>·</span>
      <span className="font-mono text-xs">v{detail.roleAssessmentVersion}</span>
      {detail.roleName === "" ? null : (
        <>
          <span aria-hidden>·</span>
          <Link
            href={buildOrgRoleCandidateRoute({ slug: orgSlug, roleCandidateId: detail.roleCandidateId })}
            className="hover:text-foreground cursor-pointer transition-colors"
          >
            {detail.roleName}
          </Link>
        </>
      )}
      {detail.repository === null ? null : (
        <>
          <span aria-hidden>·</span>
          <a
            href={detail.repository.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="hover:text-foreground inline-flex cursor-pointer items-center gap-1 font-mono text-xs transition-colors"
          >
            <GithubLogo aria-hidden className="size-3.5" />
            {detail.repository.fullName}
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </>
      )}
      {detail.aiSpend === null ? null : (
        <>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1 text-xs">
            <Key aria-hidden className="size-3.5" />
            AI spend {formatUsd(detail.aiSpend.spentUsd)} of {formatUsd(detail.aiSpend.budgetUsd)}
          </span>
        </>
      )}
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The header owns the status so Complete and Cancel flip its dot the moment they
// are confirmed; the actions refresh the route with the real one.
/** Who took the assessment, where it stands, and the assessment, role, repository and AI spend behind it. */
export function AssessmentDetailHeader({
  orgSlug,
  organizationId,
  detail,
  isManager,
  canCancel,
}: AssessmentDetailHeaderProps) {
  const { state: status, commit } = useOptimisticAction(detail.status);
  const isCancellable =
    canCancel && !ASSESSMENT_TERMINAL_STATUSES.includes(status);

  function handleComplete() {
    commit({
      apply: () => AssessmentStatus.Completed,
      action: () =>
        completeWorkspaceAssessment({
          organizationId,
          assessmentId: detail.id,
        }),
    });
  }

  function handleCancel() {
    commit({
      apply: () => AssessmentStatus.Cancelled,
      action: () =>
        cancelWorkspaceAssessment({
          organizationId,
          assessmentId: detail.id,
        }),
    });
  }

  return (
    <PageHeader
      title={detail.candidateName}
      leading={
        <UserAvatar
          name={detail.candidateName}
          image={detail.candidateImage}
          size={AvatarSize.Lg}
        />
      }
      status={describeAssessmentHeaderStatus({
        status,
        isOverdue: detail.isOverdue,
        audience: DashboardAudience.Business,
      })}
      meta={
        <HeaderMeta orgSlug={orgSlug} detail={detail} isManager={isManager} />
      }
      actions={
        <>
          <GlassIconButton
            variant={GlassIconButtonVariant.Secondary}
            label="View candidate"
            href={buildOrgCandidateRoute({
              slug: orgSlug,
              candidateProfileId: detail.candidateProfileId,
              assessmentId: detail.id,
            })}
          >
            <UserCircle aria-hidden />
          </GlassIconButton>
          {status === AssessmentStatus.Submitted ? (
            <CompleteAssessmentDialog
              candidateName={detail.candidateName}
              followUp={detail.followUp}
              displayTimeZone={detail.displayTimeZone}
              onComplete={handleComplete}
            />
          ) : null}
          {isCancellable ? (
            <AssessmentActionsMenu onCancel={handleCancel} />
          ) : null}
        </>
      }
    />
  );
}
