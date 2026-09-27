import { GithubLogo } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { AssessmentActionsMenu } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-actions-menu";
import { CompleteAssessmentDialog } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/complete-assessment-dialog";
import { AssessmentStatus, DashboardAudience } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import {
  buildOrgCandidateRoute,
  buildOrgLeadRoute,
  buildOrgRoleAssessmentRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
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

// Assessment, version, role and repository on one line: what was asked, which edit
// of it was sent, what it is for, and where the code lives.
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
            href={buildOrgLeadRoute({ slug: orgSlug, leadId: detail.leadId })}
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
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Who took the assessment, where it stands, and the assessment, role and repository behind it. */
export function AssessmentDetailHeader({
  orgSlug,
  organizationId,
  detail,
  isManager,
  canCancel,
}: AssessmentDetailHeaderProps) {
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
      state={
        <AssessmentStatusLabel
          status={detail.status}
          isOverdue={detail.isOverdue}
          audience={DashboardAudience.Business}
        />
      }
      meta={
        <HeaderMeta orgSlug={orgSlug} detail={detail} isManager={isManager} />
      }
      actions={
        <>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="cursor-pointer"
          >
            <Link
              href={buildOrgCandidateRoute({
                slug: orgSlug,
                candidateProfileId: detail.candidateProfileId,
                assessmentId: detail.id,
              })}
            >
              View candidate
            </Link>
          </Button>
          {detail.status === AssessmentStatus.Submitted ? (
            <CompleteAssessmentDialog
              organizationId={organizationId}
              assessmentId={detail.id}
            />
          ) : null}
          {canCancel ? (
            <AssessmentActionsMenu
              organizationId={organizationId}
              assessmentId={detail.id}
            />
          ) : null}
        </>
      }
    />
  );
}
